// node --test rve-meta/tests/htz-wald.node.cjs
// Joint robust Wald tests (HTZ, naive F, chi-square) in shared/rve-wald.js
// against the independent base-R reference htz-wald-reference.R
// (fixtures/htz-wald/reference.json). The same fixtures are checked against
// robumeta + clubSandwich by htz-wald-pc2-clubSandwich.R.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('../../shared/stats-qt.js');
require('../../shared/upper-tail.js');
const RVE = require('../../shared/rve.js');
const Wald = require('../../shared/rve-wald.js');

const DIR = path.join(__dirname, 'fixtures/htz-wald');
const REF = JSON.parse(fs.readFileSync(path.join(DIR, 'reference.json'), 'utf8'));

// Relative to max(1, |R|) for statistics and df; absolute for p-values.
const TOL = 1e-8, TOL_P = 1e-10;
const maxDiff = {};
function close(a, b, label, kind = 'rel') {
  const d = Math.abs(a - b) / (kind === 'abs' ? 1 : Math.max(1, Math.abs(b)));
  maxDiff[kind] = Math.max(maxDiff[kind] || 0, d);
  assert.ok(Number.isFinite(a) && Number.isFinite(b) && d <= (kind === 'abs' ? TOL_P : TOL), `${label}: app=${a}, R=${b}`);
}

function readRows(file) {
  const lines = fs.readFileSync(path.join(DIR, file), 'utf8').trim().split(/\r?\n/);
  return lines.slice(1).map(l => {
    const c = l.split(',');
    const cl = /^-?\d+(\.\d+)?$/.test(c[0]) ? Number(c[0]) : c[0];
    return { cluster: cl, yi: Number(c[1]), vi: Number(c[2]), X: [1].concat(c.slice(3).map(Number)) };
  });
}

assert.ok(REF.cases.length >= 4);
for (const cs of REF.cases) {
  test(`${cs.name}: CORR fit matches the base-R reference`, () => {
    const rows = readRows(cs.csv);
    const fit = RVE.fitCORR(rows, { rho: cs.rho });
    assert.equal(fit.m_clusters, cs.m); assert.equal(fit.k_total, cs.k);
    close(fit.tau2, cs.tau2, 'tau2');
    cs.beta.forEach((b, j) => close(fit.beta[j], b, `beta[${j}]`));
    cs.se.forEach((s, j) => close(fit.se_robust[j], s, `se[${j}]`));
    cs.df_satt.forEach((d, j) => close(fit.df[j], d, `df[${j}] (reference eta with q = 1)`));
  });

  test(`${cs.name}: HTZ / naive F / chi-square match the base-R reference`, () => {
    const rows = readRows(cs.csv);
    const fit = RVE.fitCORR(rows, { rho: cs.rho });
    for (const [i, t] of cs.tests.entries()) {
      const r = Wald.waldTest(rows, fit, t.C);
      const L = `${cs.name} test ${i} (q=${t.q})`;
      assert.equal(r.q, t.q);
      close(r.Q, t.Q, `${L} Q`);
      close(r.eta, t.eta, `${L} eta`);
      close(r.HTZ.F, t.F_HTZ, `${L} F_HTZ`);
      close(r.HTZ.df2, t.df2_HTZ, `${L} df2_HTZ`);
      close(r.HTZ.p, t.p_HTZ, `${L} p_HTZ`, 'abs');
      close(r.naiveF.F, t.F_naive, `${L} F_naive`);
      assert.equal(r.naiveF.df2, t.df2_naive);
      close(r.naiveF.p, t.p_naive, `${L} p_naive`, 'abs');
      close(r.chisq.p, t.p_chisq, `${L} p_chisq`, 'abs');
    }
  });
}

test('q = 1: HTZ reduces to the coefficient table (eta = Satterthwaite df, F = t^2, same p)', () => {
  for (const cs of REF.cases) {
    const rows = readRows(cs.csv);
    const fit = RVE.fitCORR(rows, { rho: cs.rho });
    const sm = RVE.summary(fit);
    for (let j = 0; j < fit.p; j++) {
      const r = Wald.waldTest(rows, fit, Wald.zeroConstraints(fit.p, [j]));
      assert.ok(Math.abs(r.eta - fit.df[j]) <= 1e-9 * Math.max(1, fit.df[j]), `${cs.name} eta[${j}] ${r.eta} vs df ${fit.df[j]}`);
      assert.ok(Math.abs(r.HTZ.F - sm[j].t ** 2) <= 1e-9 * Math.max(1, sm[j].t ** 2));
      assert.ok(Math.abs(r.HTZ.p - sm[j].p) <= 1e-9, `${cs.name} p[${j}] ${r.HTZ.p} vs ${sm[j].p}`);
    }
  }
});

test('row order does not change the test', () => {
  const cs = REF.cases.find(c => c.name === 'sim14');
  const rows = readRows(cs.csv).reverse();
  const fit = RVE.fitCORR(rows, { rho: cs.rho });
  const r = Wald.waldTest(rows, fit, cs.tests[0].C);
  close(r.HTZ.F, cs.tests[0].F_HTZ, 'reversed F_HTZ');
  close(r.eta, cs.tests[0].eta, 'reversed eta');
});

test('refuses or flags tests that cannot be computed', () => {
  const cs = REF.cases.find(c => c.name === 'assink2016');
  const rows = readRows(cs.csv);
  const fit = RVE.fitCORR(rows, { rho: cs.rho });
  assert.throws(() => Wald.zeroConstraints(fit.p, []), /at least one/);
  assert.throws(() => Wald.zeroConstraints(fit.p, [1, 1]), /twice/);
  assert.throws(() => Wald.zeroConstraints(fit.p, [9]), /out of range/);
  // Linearly dependent constraints (row 3 = row 1 + row 2).
  assert.throws(() => Wald.waldTest(rows, fit, [[0, 1, 0, 0, 0], [0, 0, 1, 0, 0], [0, 1, 1, 0, 0]]), /linearly dependent/);
  assert.throws(() => Wald.waldTest(rows, fit, [[0, 1, 0]]), /columns/);
  assert.throws(() => Wald.waldTest(rows.slice(1), fit, [[0, 1, 0, 0, 0]]), /do not match/);
  // All five coefficients: the CR2 covariance has rank 4 here, so no test.
  assert.throws(() => Wald.waldTest(rows, fit, Wald.zeroConstraints(fit.p, [0, 1, 2, 3, 4])), /singular/);
  // A low-df HTZ test carries a warning (assink q = 4: df2 ~ 1.16).
  const low = Wald.waldTest(rows, fit, cs.tests[1].C);
  assert.ok(low.HTZ.df2 < 4); assert.match(low.warnings.join(' '), /< 4/);
  const cr1 = RVE.fitCORR(rows, { rho: cs.rho, method: 'CR1' });
  assert.throws(() => Wald.waldTest(rows, cr1, cs.tests[0].C), /CR2/);
});

test.after(() => console.log(`max relative diff ${maxDiff.rel?.toExponential(2)}, max abs p diff ${maxDiff.abs?.toExponential(2)}`));
