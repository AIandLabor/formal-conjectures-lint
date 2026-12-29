#!/usr/bin/env node
// Checks that web/fc_lint.js gives exactly the same diagnostics as fc_lint.py.
//
//   node tests/parity/run_parity.js                 # shared fixtures in this folder
//   node tests/parity/run_parity.js path/to/FormalConjectures   # plus every .lean file there
//
// Regenerate the fixtures with tests/parity/make_fixtures.py.
"use strict";
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const L = require(path.join(__dirname, "..", "..", "web", "fc_lint.js"));

let total = 0, bad = 0;
function compare(name, src, p, expected, build) {
  total++;
  const r = L.lintSource(src, p);
  if (JSON.stringify(r.diagnostics) !== JSON.stringify(expected) || r.build_command !== build) {
    bad++;
    if (bad <= 10) {
      console.log("MISMATCH " + name);
      console.log("  js: " + JSON.stringify(r.diagnostics));
      console.log("  py: " + JSON.stringify(expected));
    }
  }
}

for (const f of ["cases.json", "real_sample.json"]) {
  const fp = path.join(__dirname, f);
  if (!fs.existsSync(fp)) continue;
  for (const c of JSON.parse(fs.readFileSync(fp, "utf8"))) {
    compare(c.name, c.src, c.path, c.expected, c.build_command);
  }
}

const extra = process.argv[2];
if (extra) {
  const root = path.join(__dirname, "..", "..");
  const py = `
import json, sys, os, fc_lint
from dataclasses import asdict
out = []
for d, dirs, files in os.walk(sys.argv[1]):
    dirs.sort()
    for f in sorted(files):
        if f.endswith(".lean"):
            full = os.path.join(d, f)
            rel = os.path.relpath(full, sys.argv[1])
            src = open(full, encoding="utf-8").read()
            r = fc_lint.lint_source(src, rel)
            out.append([rel, src, [asdict(x) for x in r.diagnostics], r.build_command])
print(json.dumps(out))
`;
  const rows = JSON.parse(execFileSync("python3", ["-c", py, extra], {
    cwd: root, maxBuffer: 1 << 30, env: Object.assign({}, process.env, { PYTHONPATH: root }),
  }).toString());
  for (const [rel, src, exp, build] of rows) compare(rel, src, rel, exp, build);
}

console.log(`parity: ${total} file(s) compared, ${bad} mismatch(es)`);
process.exit(bad ? 1 : 0);
