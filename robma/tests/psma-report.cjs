// Full registered comparison with denominators: node robma/tests/psma-report.cjs [out.json]
// Prints n_pass / n_checks per class and lists every failing check; writes the per-check table as JSON.
"use strict";
const fs = require("node:fs"), path = require("node:path");
const E = require("../../shared/robma-psma.js");
const C = require("./psma-compare.cjs");
const fx = C.loadFixture();
const out = process.argv[2] || path.join(__dirname, "fixtures", "psma-comparison.json");
const bayes = [], ml = [], coverage = [], perDataset = [];
for (const D of fx.datasets) {
  const t0 = Date.now(), b = C.bayesChecks(E, D), m = C.mlChecks(E, D);
  bayes.push(...b.checks); coverage.push(...b.coverage); ml.push(...m);
  perDataset.push({ dataset: D.name, k: D.yi.length, seconds: (Date.now() - t0) / 1000, bayesPass: b.checks.filter(c => c.pass).length,
    bayesChecks: b.checks.length, maxAbsLogMLDiff: Math.max(...b.coverage.map(c => c.diff)), maxAppErr: Math.max(...b.coverage.map(c => c.appErr)),
    logBf: b.result.inclusion && { effect: b.result.inclusion.effect.logBf, hetero: b.result.inclusion.hetero.logBf, bias: b.result.inclusion.bias.logBf },
    muMA: b.result.muMA, mlPass: m.filter(c => c.pass).length, mlChecks: m.length });
  console.log(D.name, "k =", D.yi.length, `${perDataset.at(-1).seconds.toFixed(1)} s`, `bayes ${perDataset.at(-1).bayesPass}/${b.checks.length}`, `ml ${perDataset.at(-1).mlPass}/${m.length}`);
}
const refFlag = bayes.filter(c => c.what.startsWith("logML") && c.refErr > c.tol / 10);
const summary = {
  bayes: { pass: bayes.filter(c => c.pass).length, n: bayes.length },
  ml: { pass: ml.filter(c => c.pass).length, n: ml.length, refusals: ml.filter(c => /refuses/.test(c.what)).length },
  coverage: { covered: coverage.filter(c => c.covered).length, n: coverage.length },
  referenceErrorAboveTenthOfTolerance: refFlag.map(c => `${c.dataset} ${c.what} ref rel. err ${c.refErr}`),
  failures: bayes.concat(ml).filter(c => !c.pass),
  uncovered: coverage.filter(c => !c.covered),
};
console.log(JSON.stringify({ bayes: summary.bayes, ml: summary.ml, coverage: summary.coverage, refFlagged: refFlag.length, failures: summary.failures.length }, null, 1));
for (const f of summary.failures) console.log("FAIL", f.dataset, f.what, "app", f.app, "ref", f.ref, "diff", f.diff);
for (const u of summary.uncovered) console.log("UNCOVERED", u.dataset, u.model, "diff", u.diff, "est", u.appErr, "refErr", u.refErr);
fs.writeFileSync(out, JSON.stringify({ engine: "shared/robma-psma.js", fixture: "robma/tests/fixtures/oracle-psma.json", summary, perDataset, coverage }, null, 1) + "\n");
console.log("wrote", out);
