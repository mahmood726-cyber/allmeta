// Runs the pre-registered comparison and writes refined-tsa/tests/fixtures/comparison-summary.json.
// Usage: node refined-tsa/tests/run-comparison.cjs [--write]
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const T = require(path.join(__dirname, "..", "..", "shared", "refined-tsa.js"));
const { runComparison, summarise } = require("./compare.cjs");

const O = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle.json"), "utf8"));
const piFile = path.join(__dirname, "fixtures", "oracle-pi.json");
if (fs.existsSync(piFile)) O.piStrict = JSON.parse(fs.readFileSync(piFile, "utf8"));
const t0 = Date.now();
const notCompared = [];
const checks = runComparison(T, O, notCompared);
const s = summarise(checks);
const out = {
  reference: O.versions, oracle_created: O.created, n_checks: s.n, n_pass: s.pass, byKind: s.byKind, byClass: s.byClass,
  failures: checks.filter((c) => !c.pass).map((c) => ({ kind: c.kind, id: c.id, what: c.what, cls: c.cls, app: c.app, ref: c.ref })),
  not_compared: notCompared, seconds: (Date.now() - t0) / 1000,
};
console.log(JSON.stringify({ n_checks: out.n_checks, n_pass: out.n_pass, byKind: out.byKind, byClass: out.byClass, not_compared: notCompared.length, seconds: out.seconds }, null, 1));
for (const f of out.failures.slice(0, 80)) console.log(f.cls.padEnd(15), f.kind.padEnd(9), f.id.padEnd(24), f.what, "| app", JSON.stringify(f.app), "| ref", JSON.stringify(f.ref));
if (process.argv.includes("--write")) fs.writeFileSync(path.join(__dirname, "fixtures", "comparison-summary.json"), JSON.stringify(out, null, 1) + "\n");
