#!/usr/bin/env python3
"""fc-lint: a zero-dependency pre-flight linter for Lean 4 files in the
``google-deepmind/formal-conjectures`` style.

Run it directly::

    python3 fc_lint.py FormalConjectures/OEIS/12345.lean

or install it (``pip install .``) and use the ``fc-lint`` command.
The tool only reads files; it never modifies them.
"""

from __future__ import annotations

import argparse
import difflib
import json
import os
import re
import sys
from dataclasses import dataclass, field, asdict
from typing import Iterable, Iterator

__version__ = "0.1.0"

ERROR = "error"
WARNING = "warning"
INFO = "info"

VALID_AMS_CODES = frozenset({
    0, 1, 3, 5, 6, 8, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 26, 28, 30,
    31, 32, 33, 34, 35, 37, 39, 40, 41, 42, 43, 44, 45, 46, 47, 49, 51, 52, 53,
    54, 55, 57, 58, 60, 62, 65, 68, 70, 74, 76, 78, 80, 81, 82, 83, 85, 86, 90,
    91, 92, 93, 94, 97,
})

VALID_CATEGORIES = (
    "research open", "research solved", "textbook", "API", "test",
)
DOCSTRING_REQUIRED_CATEGORIES = {"research open", "research solved", "textbook"}

COPYRIGHT_OWNER = "The Formal Conjectures Authors."
_LICENSE_BODY = """
Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    https://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
-/"""

RULES = {
    "FC001": "copyright header missing, malformed, or has the wrong owner",
    "FC002": "copyright year is not a four-digit year",
    "FC101": "unknown problem category",
    "FC102": "statement has no @[category ...] attribute",
    "FC103": "statement has more than one @[category ...] attribute",
    "FC104": "invalid AMS subject classification code",
    "FC105": "statement has no @[AMS ...] subject tag",
    "FC106": "duplicate AMS subject code",
    "FC107": "@[question ...] used outside research open/solved",
    "FC108": "malformed @[question ...] attribute",
    "FC201": "missing module docstring (/-! ... -/)",
    "FC202": "more than one module docstring",
    "FC203": "research/textbook statement has no declaration docstring (/-- ... -/)",
    "FC204": "empty docstring",
    "FC205": "malformed Markdown reference link in a docstring",
    "FC206": "module docstring has no reference to a source",
    "FC207": "missing `module` header or `@[expose] public section`",
    "FC301": "`admit` is not allowed",
    "FC302": "new `axiom` declarations are not allowed",
    "FC303": "deprecated `answer(...)` syntax",
    "FC304": "`sorry` used outside a proof or a `<name>.answer` definition",
    "FC305": "`@[category research open]` statement proved without `sorry`",
    "FC306": "`<name>.answer` definition without a `@[question value]` statement",
    "FC401": "module name component needs guillemets; suggested `lake build` command",
    "FC402": "OEIS file name has leading zeros",
}


@dataclass
class Diagnostic:
    path: str
    line: int
    column: int
    severity: str
    code: str
    message: str


@dataclass
class LintResult:
    path: str
    diagnostics: list = field(default_factory=list)
    build_command: str | None = None


def mask_source(src: str):
    """Return ``(code, nocomments, comments)``.

    ``code`` has every comment and string literal replaced by spaces (newlines
    kept), so keyword searches never match inside comments or strings.
    ``nocomments`` keeps string literals but blanks comments.
    ``comments`` lists ``(start, end, kind)`` for each comment, where kind is
    ``line``, ``block``, ``doc`` (``/-- -/``) or ``module_doc`` (``/-! -/``).
    Block comments nest, as in Lean.
    """
    n = len(src)
    code = list(src)
    nocom = list(src)
    comments: list = []

    def blank(buf, a, b):
        for k in range(a, b):
            if buf[k] != "\n":
                buf[k] = " "

    i = 0
    while i < n:
        two = src[i:i + 2]
        if two == "--":
            j = src.find("\n", i)
            j = n if j == -1 else j
            blank(code, i, j)
            blank(nocom, i, j)
            comments.append((i, j, "line"))
            i = j
            continue
        if two == "/-":
            kind = "block"
            if src[i:i + 3] == "/--" and src[i:i + 4] != "/--/":
                kind = "doc"
            elif src[i:i + 3] == "/-!":
                kind = "module_doc"
            depth = 1
            j = i + 2
            while j < n and depth:
                if src[j:j + 2] == "/-":
                    depth += 1
                    j += 2
                elif src[j:j + 2] == "-/":
                    depth -= 1
                    j += 2
                else:
                    j += 1
            blank(code, i, j)
            blank(nocom, i, j)
            comments.append((i, j, kind))
            i = j
            continue
        if src[i] == '"':
            j = i + 1
            while j < n and src[j] != '"':
                if src[j] == "\\":
                    j += 1
                if src[j] == "\n":
                    break
                j += 1
            j = min(j + 1, n)
            blank(code, i, j)
            i = j
            continue
        i += 1
    return "".join(code), "".join(nocom), comments


class LineIndex:
    def __init__(self, src: str) -> None:
        self.starts = [0]
        for m in re.finditer("\n", src):
            self.starts.append(m.end())

    def line_col(self, offset: int):
        import bisect
        ln = bisect.bisect_right(self.starts, offset)
        return ln, offset - self.starts[ln - 1] + 1


_PLAIN_IDENT = re.compile(r"[A-Za-z_][A-Za-z0-9_'!?]*\Z")
_LIB_ROOTS = ("FormalConjectures", "FormalConjecturesFrontier",
              "FormalConjecturesForMathlib", "FormalConjecturesUtil")


def module_name_for_path(path: str) -> str:
    """Lean module name for a file path, relative to the project root or any
    path that contains a ``FormalConjectures*`` library directory. Components
    that are not plain Lean identifiers are wrapped in guillemets."""
    p = path.replace(os.sep, "/")
    if p.endswith(".lean"):
        p = p[:-len(".lean")]
    parts = [c for c in p.split("/") if c not in ("", ".")]
    for k, comp in enumerate(parts):
        if comp in _LIB_ROOTS:
            parts = parts[k:]
            break
    else:
        parts = [c for c in parts if c != ".."]
    return ".".join(c if _PLAIN_IDENT.match(c) else "\u00ab" + c + "\u00bb" for c in parts)


def needs_guillemets(path: str) -> bool:
    return "\u00ab" in module_name_for_path(path)


_MODIFIERS = {
    "private", "protected", "noncomputable", "scoped", "public", "local",
    "nonrec", "partial", "unsafe", "meta",
}
_DECL_KEYWORDS = {
    "theorem", "lemma", "def", "abbrev", "example", "instance", "opaque",
    "axiom", "structure", "inductive", "class",
}
_CATEGORISED = {"theorem", "lemma", "example"}

_TOKEN = re.compile(
    r"@\[|\u00ab[^\u00bb]*\u00bb|[A-Za-z_][A-Za-z0-9_'!?]*|\d+|[^\s]",
)


@dataclass
class Attribute:
    text: str
    start: int


@dataclass
class Decl:
    keyword: str
    start: int
    name: str | None
    attrs: list
    doc: str | None
    doc_start: int | None
    end: int = 0
    categories: list = field(default_factory=list)
    questions: list = field(default_factory=list)


def _match_bracket(code: str, open_pos: int) -> int:
    depth = 0
    k = open_pos + 1
    while k < len(code):
        c = code[k]
        if c in "[({":
            depth += 1
        elif c in "])}":
            depth -= 1
            if depth == 0:
                return k + 1
        k += 1
    return len(code)


def scan_declarations(src: str, code: str, comments) -> list:
    docs = {s: (s, e) for s, e, kind in comments if kind == "doc"}
    positions = sorted(docs)
    decls: list = []
    pending_attrs: list = []
    pending_doc = None
    i = 0
    n = len(code)
    while i < n:
        if i in docs:
            pending_doc = docs[i]
            i = docs[i][1]
            continue
        m = _TOKEN.search(code, i)
        if m is None:
            break
        nxt_doc = next((p for p in positions if i <= p < m.start()), None)
        if nxt_doc is not None:
            pending_doc = docs[nxt_doc]
            i = docs[nxt_doc][1]
            continue
        tok = m.group(0)
        i = m.end()
        # Only keywords at the start of a line can begin a command; this skips
        # `example` inside proofs and names such as `foo.example`.
        ls = code.rfind("\n", 0, m.start()) + 1
        prefix = code[ls:m.start()].split()
        at_line_start = all(w in _MODIFIERS or w == "@" for w in prefix)
        if tok == "@[":
            end = _match_bracket(code, m.start())
            pending_attrs.append(Attribute(code[m.start() + 2:end - 1], m.start()))
            i = end
            continue
        if tok in _MODIFIERS:
            continue
        if tok == "set_option":
            mm = re.compile(r"\bin\b").search(code, i)
            if mm:
                i = mm.end()
            continue
        if tok in _DECL_KEYWORDS and not at_line_start:
            continue
        if tok in _DECL_KEYWORDS:
            name = None
            nm = re.compile(r"\s*(\u00ab[^\u00bb]*\u00bb|[^\s:({\[\u2983]+)\s*(?:\.\s*(\w+))?").match(code, i)
            if nm and tok not in ("example",):
                name = nm.group(1)
                if nm.group(2) and code[nm.end(1):nm.end(1) + 1] == ".":
                    name = name + "." + nm.group(2)
            d = Decl(tok, m.start(), name, pending_attrs,
                     src[pending_doc[0] + 3:pending_doc[1] - 2] if pending_doc else None,
                     pending_doc[0] if pending_doc else None)
            decls.append(d)
            pending_attrs, pending_doc = [], None
            continue
        pending_attrs, pending_doc = [], None
    for a, b in zip(decls, decls[1:]):
        a.end = b.start
    if decls:
        decls[-1].end = n
    return decls


def split_attrs(text: str) -> list:
    """Split an attribute list on top-level commas."""
    out, depth, cur, in_str = [], 0, [], False
    for ch in text:
        if ch == '"':
            in_str = not in_str
        if not in_str:
            if ch in "([{":
                depth += 1
            elif ch in ")]}":
                depth -= 1
            elif ch == "," and depth == 0:
                out.append("".join(cur).strip())
                cur = []
                continue
        cur.append(ch)
    if "".join(cur).strip():
        out.append("".join(cur).strip())
    return out


def _norm_ws(s: str) -> str:
    return "\n".join(line.rstrip() for line in s.replace("\r\n", "\n").split("\n"))


class _Checker:
    def __init__(self, path: str, src: str) -> None:
        self.path = path
        self.src = src
        self.code, self.nocom, self.comments = mask_source(src)
        self.idx = LineIndex(src)
        self.out: list = []

    def add(self, offset: int, severity: str, code: str, message: str) -> None:
        ln, col = self.idx.line_col(max(offset, 0))
        self.out.append(Diagnostic(self.path, ln, col, severity, code, message))

    def check_copyright(self) -> None:
        src = self.src.lstrip("\ufeff")
        shift = len(self.src) - len(src)
        if not src.startswith("/-"):
            self.add(shift, ERROR, "FC001",
                     "missing copyright header: the file must start with the Apache 2.0 "
                     "header comment")
            return
        end = src.find("-/")
        header = src[: end + 2] if end != -1 else src
        m = re.match(r"/-\nCopyright (\S+) ([^\n]*)\n", header)
        if not m:
            self.add(shift, ERROR, "FC001",
                     "malformed copyright header: expected `/-` followed by "
                     "`Copyright YYYY The Formal Conjectures Authors.` on the second line")
            return
        year, owner = m.group(1), m.group(2)
        if owner.strip() != COPYRIGHT_OWNER:
            self.add(shift + m.start(2), ERROR, "FC001",
                     'copyright owner is "' + owner.strip() + '", expected exactly "'
                     + COPYRIGHT_OWNER + '" (add yourself to AUTHORS instead)')
        if not re.fullmatch(r"2\d{3}", year):
            self.add(shift + m.start(1), ERROR, "FC002",
                     'copyright year "' + year + '" is not a four-digit year')
        expected = "/-\nCopyright " + year + " " + COPYRIGHT_OWNER + "\n" + _LICENSE_BODY
        if _norm_ws(header) != _norm_ws(expected):
            diff = [l for l in difflib.unified_diff(
                _norm_ws(expected).split("\n"), _norm_ws(header).split("\n"),
                lineterm="", n=0) if l[:1] in "+-" and not l.startswith(("+++", "---"))]
            hint = "; ".join(diff[:4])
            self.add(shift, ERROR, "FC001",
                     "copyright header text does not match the Apache 2.0 template"
                     + (" (" + hint + ")" if hint else ""))

    def check_module_structure(self) -> None:
        if not re.search(r"^module\s*$", self.code, re.M):
            self.add(0, WARNING, "FC207",
                     "missing `module` header after the copyright header")
        if not re.search(r"@\[expose\]\s+public\s+section", self.code):
            self.add(0, WARNING, "FC207",
                     "missing `@[expose] public section`; without it the module's "
                     "declarations are private")

    def check_module_doc(self) -> None:
        mdocs = [(s, e) for s, e, k in self.comments if k == "module_doc"]
        if not mdocs:
            self.add(0, WARNING, "FC201", "file has no module docstring (`/-! ... -/`)")
            return
        for s, e in mdocs[1:]:
            self.add(s, WARNING, "FC202",
                     "more than one module docstring; turn later ones into plain "
                     "comments (`/- ... -/`)")
        s, e = mdocs[0]
        body = self.src[s + 3:e - 2]
        if not body.strip():
            self.add(s, WARNING, "FC204", "module docstring is empty")
            return
        if not re.search(r"\]\(|https?://|\breferences?\b|\[[A-Za-z]+\d", body, re.I):
            self.add(s, WARNING, "FC206",
                     "module docstring has no reference; add a `*References:*` list "
                     "linking the source of the problem")

    def check_references(self) -> None:
        for s, e, kind in self.comments:
            if kind not in ("doc", "module_doc"):
                continue
            body = self.src[s:e]
            spans = []
            for m in re.finditer(r"\[([^\]\n]*)\]\(([^)\n]*)\)", body):
                spans.append((m.start(), m.end()))
                text, url = m.group(1).strip(), m.group(2).strip()
                if not url:
                    self.add(s + m.start(), WARNING, "FC205",
                             "reference link `[" + text + "]()` has an empty URL")
                elif not text:
                    self.add(s + m.start(), WARNING, "FC205",
                             "reference link has empty link text")
                elif "://" in url and not re.match(r"https?://", url):
                    self.add(s + m.start(), WARNING, "FC205",
                             "reference URL `" + url + "` uses an unusual scheme")
                elif (re.match(r"(?:https?://|www\.)", url) and
                      " " in re.split(r"\s+[\"']", url)[0]):
                    self.add(s + m.start(), WARNING, "FC205",
                             "reference URL `" + url + "` contains a space")
            for m in re.finditer(r"\[[^\]\n]+\]\(", body):
                if any(a <= m.start() < b for a, b in spans):
                    continue
                para = body[m.end():].split("\n\n")[0]
                if ")" not in para:
                    self.add(s + m.start(), WARNING, "FC205",
                             "reference link is missing its closing `)`")

    def check_attributes(self, decls: list) -> None:
        for d in decls:
            cats: list = []
            ams: list = []
            questions: list = []
            for a in d.attrs:
                for item in split_attrs(a.text):
                    pos = a.start
                    words = item.split()
                    if not words:
                        continue
                    if words[0] == "category":
                        cats.append((" ".join(words[1:]), pos))
                    elif words[0] == "AMS":
                        ams.append((words[1:], pos))
                    elif words[0] == "question":
                        questions.append((" ".join(words[1:]), pos))
            categorised = d.keyword in _CATEGORISED
            if not categorised and not (cats or ams):
                continue
            for value, pos in cats:
                if value not in VALID_CATEGORIES:
                    close = difflib.get_close_matches(value, VALID_CATEGORIES, n=1)
                    self.add(pos, ERROR, "FC101",
                             "unknown category `" + (value or "(empty)") + "`"
                             + ("; did you mean `" + close[0] + "`?" if close else
                                "; expected one of: " + ", ".join(VALID_CATEGORIES)))
            if not cats:
                self.add(d.start, WARNING, "FC102",
                         (d.keyword + " " + (d.name or "")).strip()
                         + " has no `@[category ...]` attribute")
            elif len(cats) > 1:
                self.add(cats[1][1], ERROR, "FC103",
                         "statement has more than one `@[category ...]` attribute; "
                         "every statement must have exactly one")
            codes: list = []
            for lst, pos in ams:
                if not lst:
                    self.add(pos, ERROR, "FC104", "`AMS` attribute has no subject code")
                for c in lst:
                    codes.append(c)
                    if not c.isdigit():
                        self.add(pos, ERROR, "FC104",
                                 "AMS subject `" + c + "` is not a number")
                    elif int(c) not in VALID_AMS_CODES:
                        self.add(pos, ERROR, "FC104",
                                 c + " is not an AMS MSC2020 main subject code")
            if not codes:
                self.add(d.start, WARNING, "FC105",
                         (d.keyword + " " + (d.name or "")).strip()
                         + " has no `@[AMS ...]` subject tag")
            seen = set()
            for c in codes:
                if c in seen:
                    self.add(d.start, WARNING, "FC106", "duplicate AMS subject code " + c)
                seen.add(c)
            for q, pos in questions:
                if q not in ("", "value"):
                    self.add(pos, ERROR, "FC108",
                             "malformed `@[question " + q + "]`; use `@[question]` or "
                             "`@[question value]`")
                if cats and cats[0][0] not in ("research open", "research solved"):
                    self.add(pos, WARNING, "FC107",
                             "`@[question]` belongs on a `research open` or "
                             "`research solved` problem")
            if any(v in DOCSTRING_REQUIRED_CATEGORIES for v, _ in cats):
                if d.doc is None:
                    self.add(d.start, WARNING, "FC203",
                             (d.keyword + " " + (d.name or "")).strip()
                             + " is tagged `" + cats[0][0] + "` but has no docstring "
                             "(`/-- ... -/`)")
                elif not d.doc.strip():
                    self.add(d.doc_start or d.start, WARNING, "FC204",
                             "declaration docstring is empty")
            d.categories = [v for v, _ in cats]
            d.questions = [q for q, _ in questions]

    def check_placeholders(self, decls: list) -> None:
        for m in re.finditer(r"(?<![\w.'])admit(?![\w'!?])", self.code):
            self.add(m.start(), ERROR, "FC301",
                     "`admit` is not allowed; use `sorry` in conjecture statements")
        axiom_offsets = set()
        for m in re.finditer(r"(?m)^[ \t]*(?:(?:private|protected|public)[ \t]+)*axiom\s", self.code):
            axiom_offsets.add(m.start())
            self.add(m.start(), ERROR, "FC302", "new `axiom` declarations are not allowed")
        for d in decls:
            if d.keyword == "axiom" and not any(abs(o - d.start) < 40 and o <= d.start for o in axiom_offsets):
                self.add(d.start, ERROR, "FC302", "new `axiom` declarations are not allowed")
        for m in re.finditer(r"(?<![\w.'])answer\s*\(", self.code):
            self.add(m.start(), WARNING, "FC303",
                     "deprecated `answer(...)` syntax: state a yes/no question as a plain "
                     "proposition tagged `@[question]`, or put the unknown of a value "
                     "question in `def <theorem>.answer : T := sorry` tagged "
                     "`@[question value]`")

        sorry_re = re.compile(r"(?<![\w.'])sorry(?![\w'!?])")
        for m in sorry_re.finditer(self.code):
            owner = None
            for d in decls:
                if d.start <= m.start() < d.end:
                    owner = d
                    break
            if owner is None:
                self.add(m.start(), WARNING, "FC304", "`sorry` outside any declaration")
                continue
            name = owner.name or ""
            if owner.keyword in ("theorem", "lemma", "example", "instance"):
                continue
            if owner.keyword in ("def", "abbrev", "opaque") and name.endswith(".answer"):
                continue
            self.add(m.start(), WARNING, "FC304",
                     "`sorry` in `" + owner.keyword + " " + name + "`: placeholder "
                     "definitions are not allowed; only `<theorem>.answer` definitions "
                     "of value questions may be defined with `sorry`")

        for d in decls:
            if "research open" in d.categories and d.keyword in ("theorem", "lemma"):
                body = self.code[d.start:d.end]
                if ":=" in body and not sorry_re.search(body):
                    self.add(d.start, INFO, "FC305",
                             "`" + (d.name or "") + "` is tagged `research open` but its "
                             "proof has no `sorry`; if it is proved, retag it "
                             "`research solved`")

        value_qs = {(d.name or "").split(".")[-1] for d in decls if "value" in d.questions}
        for d in decls:
            if d.keyword in ("def", "abbrev") and (d.name or "").endswith(".answer"):
                short = d.name[:-len(".answer")].split(".")[-1]
                if short not in value_qs:
                    self.add(d.start, INFO, "FC306",
                             "`" + d.name + "` has no matching `@[question value]` "
                             "statement `" + short + "`")


def lint_source(src: str, path: str = "<input>") -> LintResult:
    c = _Checker(path, src)
    c.check_copyright()
    c.check_module_structure()
    c.check_module_doc()
    c.check_references()
    decls = scan_declarations(src, c.code, c.comments)
    c.check_attributes(decls)
    c.check_placeholders(decls)
    res = LintResult(path, sorted(c.out, key=lambda d: (d.line, d.column, d.code)))
    norm = path.replace(os.sep, "/")
    if path.endswith(".lean") and needs_guillemets(path):
        res.build_command = "lake build " + module_name_for_path(path)
        base = os.path.basename(path)
        if "/OEIS/" in "/" + norm and re.match(r"0\d+\.lean$", base):
            res.diagnostics.append(Diagnostic(
                path, 1, 1, WARNING, "FC402",
                "OEIS files are named without leading zeros (e.g. `56777.lean`)"))
        res.diagnostics.append(Diagnostic(
            path, 1, 1, INFO, "FC401",
            "module name needs guillemets; build it with `" + res.build_command + "`"))
    return res


def lint_file(path: str) -> LintResult:
    with open(path, encoding="utf-8") as fh:
        src = fh.read()
    return lint_source(src, path)


def iter_lean_files(paths: Iterable[str]) -> Iterator[str]:
    for p in paths:
        if os.path.isdir(p):
            for root, dirs, files in os.walk(p):
                dirs[:] = sorted(d for d in dirs if not d.startswith("."))
                for f in sorted(files):
                    if f.endswith(".lean"):
                        yield os.path.join(root, f)
        else:
            yield p


def _color(enabled: bool):
    codes = {ERROR: "31", WARNING: "33", INFO: "36"}

    def paint(sev: str) -> str:
        return "\x1b[" + codes[sev] + "m" + sev + "\x1b[0m" if enabled else sev
    return paint


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(
        prog="fc-lint",
        description="Pre-flight checks for Lean files following the "
                    "google-deepmind/formal-conjectures conventions. Read-only.")
    ap.add_argument("paths", nargs="*", help=".lean files or directories")
    ap.add_argument("--strict", action="store_true",
                    help="treat warnings as errors for the exit code")
    ap.add_argument("--show-info", action="store_true",
                    help="also print info-level notes (e.g. guillemet build commands)")
    ap.add_argument("--build-commands", action="store_true",
                    help="print the `lake build` command for each file whose module "
                         "name needs guillemets, then exit")
    ap.add_argument("--format", choices=("text", "github", "json"), default="text")
    ap.add_argument("--color", choices=("auto", "always", "never"), default="auto")
    ap.add_argument("--list-rules", action="store_true", help="list rule codes and exit")
    ap.add_argument("--version", action="version", version="fc-lint " + __version__)
    args = ap.parse_args(argv)

    if args.list_rules:
        for code, desc in RULES.items():
            print(code + "  " + desc)
        return 0
    if not args.paths:
        ap.error("no input files")

    files = list(iter_lean_files(args.paths))
    if args.build_commands:
        for f in files:
            if f.endswith(".lean") and needs_guillemets(f):
                print("lake build " + module_name_for_path(f))
        return 0

    results: list = []
    had_io_error = False
    for f in files:
        try:
            results.append(lint_file(f))
        except (OSError, UnicodeDecodeError) as exc:
            had_io_error = True
            print("fc-lint: cannot read " + f + ": " + str(exc), file=sys.stderr)

    counts = {ERROR: 0, WARNING: 0, INFO: 0}
    payload: list = []
    use_color = args.color == "always" or (
        args.color == "auto" and sys.stdout.isatty() and not os.environ.get("NO_COLOR"))
    paint = _color(use_color)
    for r in results:
        for d in r.diagnostics:
            counts[d.severity] += 1
            if args.format == "json":
                payload.append(asdict(d))
                continue
            if d.severity == INFO and not args.show_info:
                continue
            if args.format == "github":
                level = {"error": "error", "warning": "warning", "info": "notice"}[d.severity]
                print("::" + level + " file=" + d.path + ",line=" + str(d.line)
                      + ",col=" + str(d.column) + ",title=" + d.code + "::" + d.message)
            else:
                print(d.path + ":" + str(d.line) + ":" + str(d.column) + ": "
                      + paint(d.severity) + " " + d.code + ": " + d.message)
    if args.format == "json":
        print(json.dumps(payload, indent=2, ensure_ascii=False))
    elif results:
        if not args.show_info:
            for r in results:
                if r.build_command:
                    print("hint: " + r.build_command)
        print("fc-lint: " + str(len(results)) + " file(s), " + str(counts[ERROR])
              + " error(s), " + str(counts[WARNING]) + " warning(s)")
    if had_io_error:
        return 2
    if counts[ERROR] or (args.strict and counts[WARNING]):
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
