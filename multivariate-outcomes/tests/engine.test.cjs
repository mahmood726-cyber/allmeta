// Input parsing, refusals, the Riley mode for p > 2 and the R-script export.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../../shared/multivariate-outcomes.js");
const { ORACLE } = require("./compare.cjs");

const TXT = `outcomes: A, B, C
s1, 0.1, 0.04, 0.3, 0.05, -0.2, 0.06, 0.5, 0.3, 0.4
s2, 0.2, 0.03, NA, NA, -0.1, 0.05, , 0.2,
s3, 0.0, 0.05, 0.4, 0.04, NA, NA, 0.6, ,
s4, 0.3, 0.02, 0.2, 0.06, 0.1, 0.04, 0.5, 0.3, 0.4`;

test("parseText reads names, missing outcomes and per-study correlations", () => {
  const p = E.parseText(TXT);
  assert.equal(p.error, undefined);
  assert.deepEqual(p.outcomes, ["A", "B", "C"]);
  assert.equal(p.rows.length, 4);
  assert.equal(p.rows[1].y[1], null);
  assert.equal(p.rows[0].r[0][1], 0.5);
  assert.equal(p.rows[1].r[0][2], 0.2);
});

test("parseText infers p from row width and rejects malformed rows", () => {
  assert.equal(E.parseText("a, 1, 0.1, 2, 0.2, 3, 0.3\nb, 1, 0.1, 2, 0.2, 3, 0.3").p, 3);
  assert.match(E.parseText("outcomes: A, B\na, 1, 0.1, 2").error, /expected 4 values/);
  assert.match(E.parseText("outcomes: A, B\na, 1, 0.1, x, 0.2").error, /"x" is not a number/);
  assert.match(E.parseText("outcomes: A, B\na, 1, -0.1, 2, 0.2").error, /variance must be positive/);
  assert.match(E.parseText("outcomes: A, B\na, 1, 0.1, 2, 0.2, 1.2").error, /strictly between -1 and 1/);
  assert.match(E.parseText("outcomes: A, B\na, 1, NA, 2, 0.2").error, /both the effect and its variance/);
});

test("buildData: a missing within-study correlation is refused unless a common value is given", () => {
  // in TXT every correlation between two REPORTED outcomes is given, so it fits as is
  assert.equal(E.fit(E.buildData(E.parseText(TXT).outcomes, E.parseText(TXT).rows, null)).ok, true);
  // blank the A-C correlation of s2, which reports A and C
  const p = E.parseText(TXT.replace("s2, 0.2, 0.03, NA, NA, -0.1, 0.05, , 0.2,", "s2, 0.2, 0.03, NA, NA, -0.1, 0.05, , ,"));
  const f = E.fit(E.buildData(p.outcomes, p.rows, null));
  assert.equal(f.ok, false);
  assert.match(f.error, /within-study covariance between A and C is missing|between A and B is missing/);
  const g = E.fit(E.buildData(p.outcomes, p.rows, 0.4));
  assert.equal(g.ok, true);
});

test("refusals: p < 2, non-PD within-study covariance, non-finite effect", () => {
  assert.match(E.fit({ outcomes: ["A"], studies: [] }).error, /At least 2 outcomes/);
  const bad = { outcomes: ["A", "B"], studies: [{ label: "x", y: [0, 0], S: [[1, 2], [2, 1]] }, { label: "y", y: [1, 1], S: [[1, 0], [0, 1]] }] };
  assert.match(E.fit(bad).error, /Study "x".*not positive definite/);
  const inf = { outcomes: ["A", "B"], studies: [{ label: "x", y: [Infinity, 0], S: [[1, 0], [0, 1]] }] };
  assert.match(E.fit(inf).error, /not a finite number/);
});

test("a refused fit carries no numbers (stale-result guard for the page)", () => {
  const f = E.fit(ORACLE.edges.E3);
  assert.equal(f.ok, false);
  for (const k of ["mu", "outcomes", "Sigma", "logLik"]) assert.equal(f[k], undefined);
});

test("Riley mode runs for p = 3 and p = 6 (a missing outcome); R is a valid correlation matrix", () => {
  // C4 (p = 4) ends on the boundary unconverged and is refused (Codex #797); C2 is p = 6 with missing outcomes
  assert.equal(E.fitRiley(ORACLE.datasets.C4).ok, false);
  for (const id of ["C1", "C2"]) {
    const d = ORACLE.datasets[id];
    const f = E.fitRiley(d);
    assert.equal(f.ok, true, f.error);
    const ev = E._jacobiEigen(f.R).values;
    assert.ok(ev[ev.length - 1] > -1e-10);
    f.R.forEach((r, j) => assert.ok(Math.abs(r[j] - 1) < 1e-12));
    assert.equal(f.outcomes.length, d.outcomes.length);
  }
});

test("REML log-likelihood is invariant to the order of outcomes", () => {
  const d = ORACLE.datasets.C4, perm = [2, 0, 3, 1];
  const dp = { outcomes: perm.map((j) => d.outcomes[j]), studies: d.studies.map((s) => ({ label: s.label, y: perm.map((j) => s.y[j]), S: perm.map((a) => perm.map((b) => s.S[a][b])) })) };
  const f = E.fit(d), g = E.fit(dp);
  assert.ok(Math.abs(f.logLik - g.logLik) < 1e-6);
  perm.forEach((j, a) => assert.ok(Math.abs(g.mu[a] - f.mu[j]) < 1e-4 * f.outcomes[j].se));
});

test("rScript builds an rma.mv(struct = 'UN') call with the observed outcomes only", () => {
  const s = E.rScript(ORACLE.datasets.C6, "REML");
  assert.match(s, /rma\.mv\(yi, V, mods = ~ 0 \+ outcome, random = ~ outcome \| study, struct = "UN", method = "REML"/);
  assert.equal((s.match(/Vb\[\[length\(Vb\) \+ 1\]\]/g) || []).length, 8);
  assert.ok(!/null|NaN|undefined/.test(s));
});
