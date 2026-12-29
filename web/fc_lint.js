// fc_lint.js: faithful JavaScript port of fc_lint.py (v0.1.0) for the web checker.
// Offsets are Unicode code points (as in Python strings), so columns match the
// Python linter even when a line contains astral characters.
(function (root) {
"use strict";

const ERROR = "error", WARNING = "warning", INFO = "info";

const VALID_AMS_CODES = new Set([
  0, 1, 3, 5, 6, 8, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 26, 28, 30,
  31, 32, 33, 34, 35, 37, 39, 40, 41, 42, 43, 44, 45, 46, 47, 49, 51, 52, 53,
  54, 55, 57, 58, 60, 62, 65, 68, 70, 74, 76, 78, 80, 81, 82, 83, 85, 86, 90,
  91, 92, 93, 94, 97]);
const VALID_CATEGORIES = ["research open", "research solved", "textbook", "API", "test"];
const DOCSTRING_REQUIRED_CATEGORIES = new Set(["research open", "research solved", "textbook"]);
const COPYRIGHT_OWNER = "The Formal Conjectures Authors.";
const LICENSE_BODY = "\n" +
"Licensed under the Apache License, Version 2.0 (the \"License\");\n" +
"you may not use this file except in compliance with the License.\n" +
"You may obtain a copy of the License at\n" +
"\n" +
"    https://www.apache.org/licenses/LICENSE-2.0\n" +
"\n" +
"Unless required by applicable law or agreed to in writing, software\n" +
"distributed under the License is distributed on an \"AS IS\" BASIS,\n" +
"WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.\n" +
"See the License for the specific language governing permissions and\n" +
"limitations under the License.\n" +
"-/";

const RULES = {
  FC001: "copyright header missing, malformed, or has the wrong owner",
  FC002: "copyright year is not a four-digit year",
  FC101: "unknown problem category",
  FC102: "statement has no @[category ...] attribute",
  FC103: "statement has more than one @[category ...] attribute",
  FC104: "invalid AMS subject classification code",
  FC105: "statement has no @[AMS ...] subject tag",
  FC106: "duplicate AMS subject code",
  FC107: "@[question ...] used outside research open/solved",
  FC108: "malformed @[question ...] attribute",
  FC201: "missing module docstring (/-! ... -/)",
  FC202: "more than one module docstring",
  FC203: "research/textbook statement has no declaration docstring (/-- ... -/)",
  FC204: "empty docstring",
  FC205: "malformed Markdown reference link in a docstring",
  FC206: "module docstring has no reference to a source",
  FC207: "missing \`module\` header or \`@[expose] public section\`",
  FC301: "\`admit\` is not allowed",
  FC302: "new \`axiom\` declarations are not allowed",
  FC303: "deprecated \`answer(...)\` syntax",
  FC304: "\`sorry\` used outside a proof or a \`<name>.answer\` definition",
  FC305: "\`@[category research open]\` statement proved without \`sorry\`",
  FC306: "\`<name>.answer\` definition without a \`@[question value]\` statement",
  FC401: "module name component needs guillemets; suggested \`lake build\` command",
  FC402: "OEIS file name has leading zeros",
};

// Python str.isspace()/strip() whitespace set.
const PY_WS = "\\t\\n\\x0b\\x0c\\r\\x1c\\x1d\\x1e\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const S = "[" + PY_WS + "]";
const NOTS = "[^" + PY_WS + "]";
function pyStrip(s) {
  return s.replace(new RegExp("^" + S + "+|" + S + "+$", "g"), "");
}
function pySplit(s) {
  const t = pyStrip(s);
  return t === "" ? [] : t.split(new RegExp(S + "+"));
}
function pyRstrip(s) {
  return s.replace(new RegExp(S + "+$"), "");
}
function pyIsDigit(s) {
  return s.length > 0 && /^\p{Nd}+$/u.test(s);
}

// ---------- difflib port ----------
function calcRatio(matches, length) {
  return length ? 2.0 * matches / length : 1.0;
}
class SequenceMatcher {
  constructor(a, b) { this.a = a; this.b = b; this.chainB(); }
  chainB() {
    const b = this.b;
    const b2j = new Map();
    for (let i = 0; i < b.length; i++) {
      const elt = b[i];
      if (!b2j.has(elt)) b2j.set(elt, []);
      b2j.get(elt).push(i);
    }
    const n = b.length;
    if (n >= 200) {
      const ntest = Math.floor(n / 100) + 1;
      for (const [elt, idxs] of Array.from(b2j.entries())) {
        if (idxs.length > ntest) b2j.delete(elt);
      }
    }
    this.b2j = b2j;
  }
  findLongestMatch(alo, ahi, blo, bhi) {
    const a = this.a, b = this.b, b2j = this.b2j;
    let besti = alo, bestj = blo, bestsize = 0;
    let j2len = new Map();
    for (let i = alo; i < ahi; i++) {
      const newj2len = new Map();
      for (const j of (b2j.get(a[i]) || [])) {
        if (j < blo) continue;
        if (j >= bhi) break;
        const k = (j2len.get(j - 1) || 0) + 1;
        newj2len.set(j, k);
        if (k > bestsize) { besti = i - k + 1; bestj = j - k + 1; bestsize = k; }
      }
      j2len = newj2len;
    }
    while (besti > alo && bestj > blo && a[besti - 1] === b[bestj - 1]) {
      besti--; bestj--; bestsize++;
    }
    while (besti + bestsize < ahi && bestj + bestsize < bhi &&
           a[besti + bestsize] === b[bestj + bestsize]) {
      bestsize++;
    }
    return [besti, bestj, bestsize];
  }
  getMatchingBlocks() {
    if (this.matching_blocks) return this.matching_blocks;
    const la = this.a.length, lb = this.b.length;
    const queue = [[0, la, 0, lb]];
    let mb = [];
    while (queue.length) {
      const [alo, ahi, blo, bhi] = queue.pop();
      const x = this.findLongestMatch(alo, ahi, blo, bhi);
      const [i, j, k] = x;
      if (k) {
        mb.push(x);
        if (alo < i && blo < j) queue.push([alo, i, blo, j]);
        if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
      }
    }
    mb.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
    let i1 = 0, j1 = 0, k1 = 0;
    const nonAdj = [];
    for (const [i2, j2, k2] of mb) {
      if (i1 + k1 === i2 && j1 + k1 === j2) {
        k1 += k2;
      } else {
        if (k1) nonAdj.push([i1, j1, k1]);
        i1 = i2; j1 = j2; k1 = k2;
      }
    }
    if (k1) nonAdj.push([i1, j1, k1]);
    nonAdj.push([la, lb, 0]);
    this.matching_blocks = nonAdj;
    return nonAdj;
  }
  getOpcodes() {
    if (this.opcodes) return this.opcodes;
    let i = 0, j = 0;
    const answer = [];
    for (const [ai, bj, size] of this.getMatchingBlocks()) {
      let tag = "";
      if (i < ai && j < bj) tag = "replace";
      else if (i < ai) tag = "delete";
      else if (j < bj) tag = "insert";
      if (tag) answer.push([tag, i, ai, j, bj]);
      i = ai + size; j = bj + size;
      if (size) answer.push(["equal", ai, i, bj, j]);
    }
    this.opcodes = answer;
    return answer;
  }
  getGroupedOpcodes(n) {
    let codes = this.getOpcodes().map(c => c.slice());
    if (!codes.length) codes = [["equal", 0, 1, 0, 1]];
    if (codes[0][0] === "equal") {
      const c = codes[0];
      codes[0] = [c[0], Math.max(c[1], c[2] - n), c[2], Math.max(c[3], c[4] - n), c[4]];
    }
    if (codes[codes.length - 1][0] === "equal") {
      const c = codes[codes.length - 1];
      codes[codes.length - 1] = [c[0], c[1], Math.min(c[2], c[1] + n), c[3], Math.min(c[4], c[3] + n)];
    }
    const nn = n + n;
    const groups = [];
    let group = [];
    for (let [tag, i1, i2, j1, j2] of codes) {
      if (tag === "equal" && i2 - i1 > nn) {
        group.push([tag, i1, Math.min(i2, i1 + n), j1, Math.min(j2, j1 + n)]);
        groups.push(group);
        group = [];
        i1 = Math.max(i1, i2 - n); j1 = Math.max(j1, j2 - n);
      }
      group.push([tag, i1, i2, j1, j2]);
    }
    if (group.length && !(group.length === 1 && group[0][0] === "equal")) groups.push(group);
    return groups;
  }
  ratio() {
    let m = 0;
    for (const t of this.getMatchingBlocks()) m += t[2];
    return calcRatio(m, this.a.length + this.b.length);
  }
  quickRatio() {
    const full = new Map();
    for (const e of this.b) full.set(e, (full.get(e) || 0) + 1);
    const avail = new Map();
    let matches = 0;
    for (const e of this.a) {
      const numb = avail.has(e) ? avail.get(e) : (full.get(e) || 0);
      avail.set(e, numb - 1);
      if (numb > 0) matches++;
    }
    return calcRatio(matches, this.a.length + this.b.length);
  }
  realQuickRatio() {
    const la = this.a.length, lb = this.b.length;
    return calcRatio(Math.min(la, lb), la + lb);
  }
}
function unifiedDiff(a, b, n) {
  const out = [];
  let started = false;
  for (const group of new SequenceMatcher(a, b).getGroupedOpcodes(n)) {
    if (!started) { started = true; out.push("--- "); out.push("+++ "); }
    out.push("@@");
    for (const [tag, i1, i2, j1, j2] of group) {
      if (tag === "equal") continue;
      if (tag === "replace" || tag === "delete") for (const line of a.slice(i1, i2)) out.push("-" + line);
      if (tag === "replace" || tag === "insert") for (const line of b.slice(j1, j2)) out.push("+" + line);
    }
  }
  return out;
}
function cmpTuple(p, q) { // Python tuple comparison (score, str)
  if (p[0] !== q[0]) return p[0] < q[0] ? -1 : 1;
  const x = Array.from(p[1]), y = Array.from(q[1]);
  const m = Math.min(x.length, y.length);
  for (let i = 0; i < m; i++) {
    const cx = x[i].codePointAt(0), cy = y[i].codePointAt(0);
    if (cx !== cy) return cx < cy ? -1 : 1;
  }
  return x.length === y.length ? 0 : (x.length < y.length ? -1 : 1);
}
function getCloseMatches(word, possibilities, n, cutoff) {
  n = n || 3; cutoff = cutoff === undefined ? 0.6 : cutoff;
  const result = [];
  for (const x of possibilities) {
    const s = new SequenceMatcher(x, word);
    if (s.realQuickRatio() >= cutoff && s.quickRatio() >= cutoff && s.ratio() >= cutoff) {
      result.push([s.ratio(), x]);
    }
  }
  // stable sort descending like sorted(..., reverse=True)
  const idx = result.map((r, i) => [r, i]);
  idx.sort((p, q) => cmpTuple(q[0], p[0]) || p[1] - q[1]);
  return idx.slice(0, n).map(p => p[0][1]);
}

// ---------- masking ----------
function maskSource(src) {
  const n = src.length;
  const code = src.slice(), nocom = src.slice();
  const comments = [];
  const blank = (buf, a, b) => { for (let k = a; k < b; k++) if (buf[k] !== "\n") buf[k] = " "; };
  const at = (i, s) => { for (let k = 0; k < s.length; k++) if (src[i + k] !== s[k]) return false; return true; };
  let i = 0;
  while (i < n) {
    if (at(i, "--")) {
      let j = src.indexOf("\n", i);
      j = j === -1 ? n : j;
      blank(code, i, j); blank(nocom, i, j);
      comments.push([i, j, "line"]);
      i = j; continue;
    }
    if (at(i, "/-")) {
      let kind = "block";
      if (at(i, "/--") && !at(i, "/--/")) kind = "doc";
      else if (at(i, "/-!")) kind = "module_doc";
      let depth = 1;
      let j = i + 2;
      while (j < n && depth) {
        if (at(j, "/-")) { depth++; j += 2; }
        else if (at(j, "-/")) { depth--; j += 2; }
        else j++;
      }
      blank(code, i, j); blank(nocom, i, j);
      comments.push([i, j, kind]);
      i = j; continue;
    }
    if (src[i] === '"') {
      let j = i + 1;
      while (j < n && src[j] !== '"') {
        if (src[j] === "\\") j++;
        if (src[j] === "\n") break;
        j++;
      }
      j = Math.min(j + 1, n);
      blank(code, i, j);
      i = j; continue;
    }
    i++;
  }
  return [code, nocom, comments];
}

// Build a string whose UTF-16 indices equal code-point indices, by replacing
// every astral code point with a single private-use BMP character.
function idxStr(arr) {
  let astral = false;
  for (const c of arr) if (c.length > 1) { astral = true; break; }
  if (!astral) return arr.join("");
  return arr.map(c => c.length > 1 ? "" : c).join("");
}

class LineIndex {
  constructor(src) {
    this.starts = [0];
    for (let i = 0; i < src.length; i++) if (src[i] === "\n") this.starts.push(i + 1);
  }
  lineCol(offset) {
    let lo = 0, hi = this.starts.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.starts[mid] <= offset) lo = mid + 1; else hi = mid; }
    const ln = lo;
    return [ln, offset - this.starts[ln - 1] + 1];
  }
}

const PLAIN_IDENT = /^[A-Za-z_][A-Za-z0-9_'!?]*$/;
const LIB_ROOTS = ["FormalConjectures", "FormalConjecturesFrontier",
  "FormalConjecturesForMathlib", "FormalConjecturesUtil"];

function moduleNameForPath(path) {
  let p = path.replace(/\\/g, "/"); // os.sep is "/" on the platforms we target; also normalise Windows paths
  if (p.endsWith(".lean")) p = p.slice(0, -5);
  let parts = p.split("/").filter(c => c !== "" && c !== ".");
  let found = -1;
  for (let k = 0; k < parts.length; k++) if (LIB_ROOTS.includes(parts[k])) { found = k; break; }
  if (found >= 0) parts = parts.slice(found);
  else parts = parts.filter(c => c !== "..");
  return parts.map(c => PLAIN_IDENT.test(c) ? c : "\u00ab" + c + "\u00bb").join(".");
}
function needsGuillemets(path) { return moduleNameForPath(path).includes("\u00ab"); }
function baseName(path) {
  const p = path.replace(/\\/g, "/");
  const parts = p.split("/");
  // os.path.basename: trailing slashes give ""
  return parts[parts.length - 1];
}

const MODIFIERS = new Set(["private", "protected", "noncomputable", "scoped", "public", "local",
  "nonrec", "partial", "unsafe", "meta"]);
const DECL_KEYWORDS = new Set(["theorem", "lemma", "def", "abbrev", "example", "instance", "opaque",
  "axiom", "structure", "inductive", "class"]);
const CATEGORISED = new Set(["theorem", "lemma", "example"]);

const TOKEN = new RegExp("@\\[|\u00ab[^\u00bb]*\u00bb|[A-Za-z_][A-Za-z0-9_'!?]*|\\p{Nd}+|" + NOTS, "gu");

function matchBracket(code, openPos) {
  let depth = 0;
  let k = openPos + 1;
  while (k < code.length) {
    const c = code[k];
    if ("[({".includes(c)) depth++;
    else if ("])}".includes(c)) { depth--; if (depth === 0) return k + 1; }
    k++;
  }
  return code.length;
}

function scanDeclarations(src, codeArr, comments) {
  const code = idxStr(codeArr);
  const docs = new Map();
  for (const [s, e, kind] of comments) if (kind === "doc") docs.set(s, [s, e]);
  const positions = Array.from(docs.keys()).sort((a, b) => a - b);
  const decls = [];
  let pendingAttrs = [];
  let pendingDoc = null;
  let i = 0;
  const n = code.length;
  while (i < n) {
    if (docs.has(i)) { pendingDoc = docs.get(i); i = docs.get(i)[1]; continue; }
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(code);
    if (m === null) break;
    let nxt = undefined;
    for (const p of positions) { if (i <= p && p < m.index) { nxt = p; break; } }
    if (nxt !== undefined) { pendingDoc = docs.get(nxt); i = docs.get(nxt)[1]; continue; }
    const tok = m[0];
    i = m.index + tok.length;
    const ls = code.lastIndexOf("\n", m.index - 1) + 1;
    const prefix = pySplit(code.slice(ls, m.index));
    const atLineStart = prefix.every(w => MODIFIERS.has(w) || w === "@");
    if (tok === "@[") {
      const end = matchBracket(code, m.index);
      pendingAttrs.push({ text: codeArr.slice(m.index + 2, end - 1).join(""), start: m.index });
      i = end; continue;
    }
    if (MODIFIERS.has(tok)) continue;
    if (tok === "set_option") {
      const re = /\bin\b/g; re.lastIndex = i;
      const mm = re.exec(code);
      if (mm) i = mm.index + mm[0].length;
      continue;
    }
    if (DECL_KEYWORDS.has(tok) && !atLineStart) continue;
    if (DECL_KEYWORDS.has(tok)) {
      let name = null;
      const nm = new RegExp(S + "*(«[^»]*»|[^\\s:({\[\u2983]+)" + S + "*(?:\\." + S + "*(\\w+))?", "uy");
      nm.lastIndex = i;
      const r = nm.exec(code);
      if (r && tok !== "example") {
        const g1start = r.index + r[0].indexOf(r[1]);
        name = codeArr.slice(g1start, g1start + r[1].length).join("");
        if (r[2] && code[g1start + r[1].length] === ".") {
          name = name + "." + r[2];
        }
      }
      decls.push({
        keyword: tok, start: m.index, name, attrs: pendingAttrs,
        doc: pendingDoc ? src.slice(pendingDoc[0] + 3, pendingDoc[1] - 2).join("") : null,
        doc_start: pendingDoc ? pendingDoc[0] : null,
        end: 0, categories: [], questions: [],
      });
      pendingAttrs = []; pendingDoc = null;
      continue;
    }
    pendingAttrs = []; pendingDoc = null;
  }
  for (let k = 0; k + 1 < decls.length; k++) decls[k].end = decls[k + 1].start;
  if (decls.length) decls[decls.length - 1].end = n;
  return decls;
}

function splitAttrs(text) {
  const out = [];
  let depth = 0, cur = [], inStr = false;
  for (const ch of text) {
    if (ch === '"') inStr = !inStr;
    if (!inStr) {
      if ("([{".includes(ch)) depth++;
      else if (")]}".includes(ch)) depth--;
      else if (ch === "," && depth === 0) {
        out.push(pyStrip(cur.join("")));
        cur = [];
        continue;
      }
    }
    cur.push(ch);
  }
  if (pyStrip(cur.join("")) !== "") out.push(pyStrip(cur.join("")));
  return out;
}

function normWs(s) {
  return s.replace(/\r\n/g, "\n").split("\n").map(pyRstrip).join("\n");
}

function search(re, str, from) {
  re.lastIndex = from || 0;
  return re.exec(str);
}
function findAll(re, str) {
  const out = [];
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(str)) !== null) {
    out.push(m);
    if (m[0] === "") re.lastIndex++;
  }
  return out;
}

class Checker {
  constructor(path, srcArr) {
    this.path = path;
    this.srcArr = srcArr;
    this.src = srcArr.join("");
    const [code, nocom, comments] = maskSource(srcArr);
    this.codeArr = code; this.code = idxStr(code); this.nocom = nocom; this.comments = comments;
    this.idx = new LineIndex(srcArr);
    this.out = [];
  }
  add(offset, severity, code, message) {
    const [ln, col] = this.idx.lineCol(Math.max(offset, 0));
    this.out.push({ path: this.path, line: ln, column: col, severity, code, message });
  }
  checkCopyright() {
    let srcArr = this.srcArr;
    let k = 0;
    while (k < srcArr.length && srcArr[k] === "\ufeff") k++;
    srcArr = srcArr.slice(k);
    const src = srcArr.join("");
    const shift = this.srcArr.length - srcArr.length;
    if (!src.startsWith("/-")) {
      this.add(shift, ERROR, "FC001", "missing copyright header: the file must start with the Apache 2.0 header comment");
      return;
    }
    const end = src.indexOf("-/");
    const header = end !== -1 ? src.slice(0, end + 2) : src;
    const m = /^\/-\nCopyright (\S+) ([^\n]*)\n/.exec(header);
    if (!m) {
      this.add(shift, ERROR, "FC001", "malformed copyright header: expected \`/-\` followed by \`Copyright YYYY The Formal Conjectures Authors.\` on the second line");
      return;
    }
    const year = m[1], owner = m[2];
    if (pyStrip(owner) !== COPYRIGHT_OWNER) {
      const start2 = m[0].length - 1 - owner.length;
      this.add(shift + start2, ERROR, "FC001",
        'copyright owner is "' + pyStrip(owner) + '", expected exactly "' + COPYRIGHT_OWNER + '" (add yourself to AUTHORS instead)');
    }
    if (!/^2\p{Nd}{3}$/u.test(year)) {
      const start1 = 3 + "Copyright ".length;
      this.add(shift + start1, ERROR, "FC002", 'copyright year "' + year + '" is not a four-digit year');
    }
    const expected = "/-\nCopyright " + year + " " + COPYRIGHT_OWNER + "\n" + LICENSE_BODY;
    if (normWs(header) !== normWs(expected)) {
      const diff = unifiedDiff(normWs(expected).split("\n"), normWs(header).split("\n"), 0)
        .filter(l => (l[0] === "+" || l[0] === "-") && !l.startsWith("+++") && !l.startsWith("---"));
      const hint = diff.slice(0, 4).join("; ");
      this.add(shift, ERROR, "FC001", "copyright header text does not match the Apache 2.0 template" + (hint ? " (" + hint + ")" : ""));
    }
  }
  checkModuleStructure() {
    if (!new RegExp("^module" + S + "*$", "m").test(this.code)) {
      this.add(0, WARNING, "FC207", "missing \`module\` header after the copyright header");
    }
    if (!new RegExp("@\\[expose\\]" + S + "+public" + S + "+section").test(this.code)) {
      this.add(0, WARNING, "FC207", "missing \`@[expose] public section\`; without it the module's declarations are private");
    }
  }
  checkModuleDoc() {
    const mdocs = this.comments.filter(c => c[2] === "module_doc");
    if (!mdocs.length) {
      this.add(0, WARNING, "FC201", "file has no module docstring (\`/-! ... -/\`)");
      return;
    }
    for (const [s] of mdocs.slice(1)) {
      this.add(s, WARNING, "FC202", "more than one module docstring; turn later ones into plain comments (\`/- ... -/\`)");
    }
    const [s, e] = mdocs[0];
    const body = this.srcArr.slice(s + 3, e - 2).join("");
    if (!pyStrip(body)) { this.add(s, WARNING, "FC204", "module docstring is empty"); return; }
    if (!new RegExp("\\]\\(|https?://|\\breferences?\\b|\\[[A-Za-z]+\\p{Nd}", "iu").test(body)) {
      this.add(s, WARNING, "FC206", "module docstring has no reference; add a \`*References:*\` list linking the source of the problem");
    }
  }
  checkReferences() {
    for (const [s, e, kind] of this.comments) {
      if (kind !== "doc" && kind !== "module_doc") continue;
      const body = this.srcArr.slice(s, e).join("");
      const spans = [];
      for (const m of findAll(/\[([^\]\n]*)\]\(([^)\n]*)\)/g, body)) {
        spans.push([m.index, m.index + m[0].length]);
        const text = pyStrip(m[1]), url = pyStrip(m[2]);
        if (!url) {
          this.add(s + m.index, WARNING, "FC205", "reference link \`[" + text + "]()\` has an empty URL");
        } else if (!text) {
          this.add(s + m.index, WARNING, "FC205", "reference link has empty link text");
        } else if (url.includes("://") && !/^https?:\/\//.test(url)) {
          this.add(s + m.index, WARNING, "FC205", "reference URL \`" + url + "\` uses an unusual scheme");
        } else if (/^(?:https?:\/\/|www\.)/.test(url) &&
                   new RegExp(S + "+[\"']").test(url.split(new RegExp(S + "+[\"']"))[0]) === false &&
                   url.split(new RegExp(S + "+[\"']"))[0].includes(" ")) {
          this.add(s + m.index, WARNING, "FC205", "reference URL \`" + url + "\` contains a space");
        }
      }
      for (const m of findAll(/\[[^\]\n]+\]\(/g, body)) {
        if (spans.some(([a, b]) => a <= m.index && m.index < b)) continue;
        const para = body.slice(m.index + m[0].length).split("\n\n")[0];
        if (!para.includes(")")) {
          this.add(s + m.index, WARNING, "FC205", "reference link is missing its closing \`)\`");
        }
      }
    }
  }
  checkAttributes(decls) {
    for (const d of decls) {
      const cats = [], ams = [], questions = [];
      for (const a of d.attrs) {
        for (const item of splitAttrs(a.text)) {
          const pos = a.start;
          const words = pySplit(item);
          if (!words.length) continue;
          if (words[0] === "category") cats.push([words.slice(1).join(" "), pos]);
          else if (words[0] === "AMS") ams.push([words.slice(1), pos]);
          else if (words[0] === "question") questions.push([words.slice(1).join(" "), pos]);
        }
      }
      const categorised = CATEGORISED.has(d.keyword);
      if (!categorised && !(cats.length || ams.length)) continue;
      for (const [value, pos] of cats) {
        if (!VALID_CATEGORIES.includes(value)) {
          const close = getCloseMatches(value, VALID_CATEGORIES, 1);
          this.add(pos, ERROR, "FC101", "unknown category \`" + (value || "(empty)") + "\`" +
            (close.length ? "; did you mean \`" + close[0] + "\`?" : "; expected one of: " + VALID_CATEGORIES.join(", ")));
        }
      }
      if (!cats.length) {
        this.add(d.start, WARNING, "FC102", (d.keyword + " " + (d.name || "")).trim() + " has no \`@[category ...]\` attribute");
      } else if (cats.length > 1) {
        this.add(cats[1][1], ERROR, "FC103", "statement has more than one \`@[category ...]\` attribute; every statement must have exactly one");
      }
      const codes = [];
      for (const [lst, pos] of ams) {
        if (!lst.length) this.add(pos, ERROR, "FC104", "\`AMS\` attribute has no subject code");
        for (const c of lst) {
          codes.push(c);
          if (!pyIsDigit(c)) this.add(pos, ERROR, "FC104", "AMS subject \`" + c + "\` is not a number");
          else if (!VALID_AMS_CODES.has(parseInt(c, 10))) this.add(pos, ERROR, "FC104", c + " is not an AMS MSC2020 main subject code");
        }
      }
      if (!codes.length) {
        this.add(d.start, WARNING, "FC105", (d.keyword + " " + (d.name || "")).trim() + " has no \`@[AMS ...]\` subject tag");
      }
      const seen = new Set();
      for (const c of codes) {
        if (seen.has(c)) this.add(d.start, WARNING, "FC106", "duplicate AMS subject code " + c);
        seen.add(c);
      }
      for (const [q, pos] of questions) {
        if (q !== "" && q !== "value") {
          this.add(pos, ERROR, "FC108", "malformed \`@[question " + q + "]\`; use \`@[question]\` or \`@[question value]\`");
        }
        if (cats.length && cats[0][0] !== "research open" && cats[0][0] !== "research solved") {
          this.add(pos, WARNING, "FC107", "\`@[question]\` belongs on a \`research open\` or \`research solved\` problem");
        }
      }
      if (cats.some(([v]) => DOCSTRING_REQUIRED_CATEGORIES.has(v))) {
        if (d.doc === null) {
          this.add(d.start, WARNING, "FC203", (d.keyword + " " + (d.name || "")).trim() + " is tagged \`" + cats[0][0] +
            "\` but has no docstring (\`/-- ... -/\`)");
        } else if (!pyStrip(d.doc)) {
          this.add(d.doc_start !== null ? d.doc_start : d.start, WARNING, "FC204", "declaration docstring is empty");
        }
      }
      d.categories = cats.map(([v]) => v);
      d.questions = questions.map(([q]) => q);
    }
  }
  checkPlaceholders(decls) {
    const W = "[\\p{L}\\p{N}_]";
    for (const m of findAll(new RegExp("(?<!" + W + "|\\.|')admit(?!" + W + "|'|!|\\?)", "gu"), this.code)) {
      this.add(m.index, ERROR, "FC301", "\`admit\` is not allowed; use \`sorry\` in conjecture statements");
    }
    const axiomOffsets = new Set();
    for (const m of findAll(new RegExp("^[ \t]*(?:(?:private|protected|public)" + S + "+)*axiom" + S, "gmu"), this.code)) {
      axiomOffsets.add(m.index);
      this.add(m.index, ERROR, "FC302", "new \`axiom\` declarations are not allowed");
    }
    for (const d of decls) {
      if (d.keyword === "axiom" && !Array.from(axiomOffsets).some(o => Math.abs(o - d.start) < 40 && o <= d.start)) {
        this.add(d.start, ERROR, "FC302", "new \`axiom\` declarations are not allowed");
      }
    }
    for (const m of findAll(new RegExp("(?<!" + W + "|\\.|')answer" + S + "*\\(", "gu"), this.code)) {
      this.add(m.index, WARNING, "FC303", "deprecated \`answer(...)\` syntax: state a yes/no question as a plain proposition tagged \`@[question]\`, or put the unknown of a value question in \`def <theorem>.answer : T := sorry\` tagged \`@[question value]\`");
    }
    const sorryRe = () => new RegExp("(?<!" + W + "|\\.|')sorry(?!" + W + "|'|!|\\?)", "gu");
    for (const m of findAll(sorryRe(), this.code)) {
      let owner = null;
      for (const d of decls) { if (d.start <= m.index && m.index < d.end) { owner = d; break; } }
      if (owner === null) { this.add(m.index, WARNING, "FC304", "\`sorry\` outside any declaration"); continue; }
      const name = owner.name || "";
      if (["theorem", "lemma", "example", "instance"].includes(owner.keyword)) continue;
      if (["def", "abbrev", "opaque"].includes(owner.keyword) && name.endsWith(".answer")) continue;
      this.add(m.index, WARNING, "FC304", "\`sorry\` in \`" + owner.keyword + " " + name + "\`: placeholder definitions are not allowed; only \`<theorem>.answer\` definitions of value questions may be defined with \`sorry\`");
    }
    for (const d of decls) {
      if (d.categories.includes("research open") && (d.keyword === "theorem" || d.keyword === "lemma")) {
        const body = this.code.slice(d.start, d.end);
        if (body.includes(":=") && !sorryRe().test(body)) {
          this.add(d.start, INFO, "FC305", "\`" + (d.name || "") + "\` is tagged \`research open\` but its proof has no \`sorry\`; if it is proved, retag it \`research solved\`");
        }
      }
    }
    const valueQs = new Set(decls.filter(d => d.questions.includes("value")).map(d => (d.name || "").split(".").pop()));
    for (const d of decls) {
      if ((d.keyword === "def" || d.keyword === "abbrev") && (d.name || "").endsWith(".answer")) {
        const parts = d.name.slice(0, -".answer".length).split(".");
        const short = parts[parts.length - 1];
        if (!valueQs.has(short)) {
          this.add(d.start, INFO, "FC306", "\`" + d.name + "\` has no matching \`@[question value]\` statement \`" + short + "\`");
        }
      }
    }
  }
}

function cmpDiag(a, b) {
  if (a.line !== b.line) return a.line - b.line;
  if (a.column !== b.column) return a.column - b.column;
  const x = Array.from(a.code), y = Array.from(b.code);
  const m = Math.min(x.length, y.length);
  for (let i = 0; i < m; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return x.length - y.length;
}

function lintSource(srcStr, path) {
  path = path === undefined ? "<input>" : path;
  const srcArr = Array.from(srcStr);
  const c = new Checker(path, srcArr);
  c.checkCopyright();
  c.checkModuleStructure();
  c.checkModuleDoc();
  c.checkReferences();
  const decls = scanDeclarations(srcArr, c.codeArr, c.comments);
  c.checkAttributes(decls);
  c.checkPlaceholders(decls);
  const res = { path, diagnostics: c.out.slice().sort(cmpDiag), build_command: null };
  const norm = path.replace(/\\/g, "/");
  if (path.endsWith(".lean") && needsGuillemets(path)) {
    res.build_command = "lake build " + moduleNameForPath(path);
    const base = baseName(path);
    if (("/" + norm).includes("/OEIS/") && /^0\p{Nd}+\.lean$/u.test(base)) {
      res.diagnostics.push({ path, line: 1, column: 1, severity: WARNING, code: "FC402",
        message: "OEIS files are named without leading zeros (e.g. \`56777.lean\`)" });
    }
    res.diagnostics.push({ path, line: 1, column: 1, severity: INFO, code: "FC401",
      message: "module name needs guillemets; build it with \`" + res.build_command + "\`" });
  }
  return res;
}

const api = { lintSource, moduleNameForPath, needsGuillemets, RULES, __version__: "0.1.0" };
if (typeof module !== "undefined" && module.exports) module.exports = api;
root.FCLint = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
