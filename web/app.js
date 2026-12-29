/* global FCLint, FC_EXPLANATIONS, FC_EXAMPLES */
(function () {
  "use strict";
  const EXPLAIN_URL = window.FCLINT_EXPLAIN_URL || "https://fclint-explain.lemsnj.workers.dev/explain";
  const $ = (id) => document.getElementById(id);
  const srcEl = $("src"), pathEl = $("path"), findingsEl = $("findings"), summaryEl = $("summary");

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function snippet(lines, line) {
    const out = [];
    for (let n = Math.max(1, line - 1); n <= Math.min(lines.length, line + 1); n++) {
      const text = esc(String(n).padStart(4) + " | " + lines[n - 1]);
      out.push(n === line ? '<span class="hl">' + text + "</span>" : text);
    }
    return out.join("\n");
  }

  let current = { lines: [], diags: [] };

  function run() {
    const src = srcEl.value.replace(/\r\n?/g, "\n");
    const path = pathEl.value.trim() || "<input>";
    if (!src.trim()) {
      summaryEl.textContent = "Paste or upload a Lean file first.";
      findingsEl.innerHTML = "";
      return;
    }
    const res = FCLint.lintSource(src, path);
    const showInfo = $("show-info").checked;
    const diags = res.diagnostics.filter((d) => showInfo || d.severity !== "info");
    const counts = { error: 0, warning: 0, info: 0 };
    res.diagnostics.forEach((d) => counts[d.severity]++);
    current = { lines: src.split("\n"), diags };
    summaryEl.innerHTML = '<div class="counts"><span style="color:var(--error)">' + counts.error + ' error(s)</span>' +
      '<span style="color:var(--warning)">' + counts.warning + ' warning(s)</span>' +
      '<span style="color:var(--info)">' + counts.info + ' info note(s)</span></div>' +
      (counts.error + counts.warning === 0 ? '<div class="ok">No problems found.</div>' : "") +
      (res.build_command ? '<div class="muted">Build hint: <code>' + esc(res.build_command) + "</code></div>" : "");
    findingsEl.innerHTML = diags.map((d, i) =>
      '<li class="finding ' + d.severity + '">' +
        '<div class="head"><span class="sev">' + d.severity + '</span><span class="code">' + esc(d.code) + '</span>' +
        '<span class="loc">line ' + d.line + ", column " + d.column + "</span></div>" +
        '<div class="msg">' + esc(d.message) + "</div>" +
        '<div class="snippet">' + snippet(current.lines, d.line) + "</div>" +
        '<button type="button" class="explain-btn" data-i="' + i + '">Explain</button>' +
        '<div class="explain" id="ex-' + i + '" hidden></div>' +
      "</li>").join("");
  }

  function contextFor(line) {
    const L = current.lines;
    return L.slice(Math.max(0, line - 3), Math.min(L.length, line + 2)).join("\n").slice(0, 1500);
  }

  async function explain(i, btn) {
    const d = current.diags[i];
    const box = $("ex-" + i);
    box.hidden = false;
    const fallback = FC_EXPLANATIONS[d.code] || "No explanation is available for this rule.";
    box.textContent = "Asking for an explanation…";
    btn.disabled = true;
    let text = null, note = "";
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 25000);
      const resp = await fetch(EXPLAIN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: d.code, message: d.message, line: d.line, context: contextFor(d.line) }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      const data = await resp.json().catch(() => ({}));
      if (data && data.explanation) {
        text = data.explanation;
        note = data.source === "nim" ? "Explained by NVIDIA NIM (" + (data.model || "AI") + "). AI text can be wrong; the rule description is authoritative."
          : data.source === "cache" ? "Explained by NVIDIA NIM (cached answer). AI text can be wrong; the rule description is authoritative."
          : (data.reason === "rate_limited" ? "Daily AI explanation limit reached for your connection; showing the built-in explanation."
            : "AI explanation unavailable right now; showing the built-in explanation.");
      }
    } catch (e) {
      note = "AI explanation unavailable right now; showing the built-in explanation.";
    }
    if (!text) { text = fallback; if (!note) note = "Built-in explanation."; }
    box.innerHTML = esc(text) + '<span class="src">' + esc(note) + "</span>" +
      (text !== fallback ? '<details><summary class="src">Built-in explanation</summary>' + esc(fallback) + "</details>" : "");
    btn.disabled = false;
  }

  findingsEl.addEventListener("click", (ev) => {
    const b = ev.target.closest(".explain-btn");
    if (b) explain(Number(b.dataset.i), b);
  });

  function loadFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      srcEl.value = String(reader.result);
      if (file.name) {
        const p = pathEl.value.trim();
        const dir = p.includes("/") ? p.slice(0, p.lastIndexOf("/") + 1) : "";
        pathEl.value = dir + file.name;
      }
      run();
    };
    reader.readAsText(file);
  }

  $("run").addEventListener("click", run);
  $("show-info").addEventListener("change", run);
  $("file").addEventListener("change", (e) => loadFile(e.target.files[0]));
  $("load-bad").addEventListener("click", () => { srcEl.value = FC_EXAMPLES.before; pathEl.value = "FormalConjectures/Wikipedia/TwinPrimes.lean"; run(); });
  $("load-good").addEventListener("click", () => { srcEl.value = FC_EXAMPLES.after; pathEl.value = "FormalConjectures/Wikipedia/TwinPrimes.lean"; run(); });
  $("clear").addEventListener("click", () => { srcEl.value = ""; findingsEl.innerHTML = ""; summaryEl.textContent = "Nothing checked yet."; });
  srcEl.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") run(); });
  ["dragenter", "dragover"].forEach((t) => srcEl.addEventListener(t, (e) => { e.preventDefault(); srcEl.classList.add("drag"); }));
  ["dragleave", "drop"].forEach((t) => srcEl.addEventListener(t, (e) => { e.preventDefault(); srcEl.classList.remove("drag"); }));
  srcEl.addEventListener("drop", (e) => { const f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) loadFile(f); });

  // Rules table
  const rules = FCLint.RULES;
  $("rule-table").innerHTML = "<table><thead><tr><th>Code</th><th>Rule</th><th>Explanation</th></tr></thead><tbody>" +
    Object.keys(rules).map((c) => "<tr><td class=\"code\">" + c + "</td><td>" + esc(rules[c]) + "</td><td>" + esc(FC_EXPLANATIONS[c] || "") + "</td></tr>").join("") +
    "</tbody></table>";

  // Start with the "before" example so visitors see results immediately.
  srcEl.value = FC_EXAMPLES.before;
  run();
})();
