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
      assert.equal(r.naiveFp.df2, t.df2_naivep);
      close(r.naiveFp.p, t.p_naivep, `${L} p_naivep`, 'abs');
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

// Codex blocker on 155cbe1e: HTZ changed with the measurement units (small5 with yi x 1e-7, vi x 1e-14 gave
// p 0.891 instead of 0.287) because shared/rve.js symEig stopped on an absolute off-diagonal threshold.
// A change of units multiplies Q's pieces by constants, so every statistic, df and p must be unchanged.
test('units: rescaling yi by s and vi by s^2 leaves Q, eta, F, df and p unchanged (s = 1e-60 .. 1e60)', () => {
  for (const cs of REF.cases) {
    const base = readRows(cs.csv);
    const fit0 = RVE.fitCORR(base, { rho: cs.rho });
    const ref = cs.tests.map(t => Wald.waldTest(base, fit0, t.C));
    for (const s of [1e-60, 1e-30, 1e-7, 1e7, 1e30, 1e60]) {
      const rows = base.map(r => ({ ...r, yi: r.yi * s, vi: r.vi * s * s }));
      const fit = RVE.fitCORR(rows, { rho: cs.rho });
      cs.tests.forEach((t, i) => {
        const r = Wald.waldTest(rows, fit, t.C), r0 = ref[i], L = `${cs.name} test ${i} scale ${s}`;
        for (const [a, b, what] of [[r.Q, r0.Q, 'Q'], [r.eta, r0.eta, 'eta'], [r.HTZ.F, r0.HTZ.F, 'F_HTZ'], [r.HTZ.df2, r0.HTZ.df2, 'df2_HTZ']])
          assert.ok(Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(b)), `${L} ${what}: ${a} vs ${b}`);
        for (const [a, b, what] of [[r.HTZ.p, r0.HTZ.p, 'p_HTZ'], [r.naiveF.p, r0.naiveF.p, 'p_naive'], [r.naiveFp.p, r0.naiveFp.p, 'p_naivep'], [r.chisq.p, r0.chisq.p, 'p_chisq']])
          assert.ok(Math.abs(a - b) <= 1e-10, `${L} ${what}: ${a} vs ${b}`);
      });
    }
  }
});

// Codex blocker on 155cbe1e: the page's "naive F" used df2 = m - p, which is clubSandwich's "Naive-Fp"; its
// "Naive-F" uses df2 = m - 1. Expected values printed by the real clubSandwich 0.7.0 (R 4.6.0, pc2, 9 Dec 2026):
// Wald_test(robu CORR fit of small5, vcov = "CR2", test = c("HTZ", "Naive-F", "Naive-Fp", "chi-sq")).
test('small5: Naive-F (df m - 1) and Naive-Fp (df m - p) as clubSandwich 0.7.0 prints them', () => {
  const cs = REF.cases.find(c => c.name === 'small5');
  const rows = readRows(cs.csv);
  const fit = RVE.fitCORR(rows, { rho: cs.rho });
  const club = [
    { F: 10.01633929595514, naiveF: { df2: 4, p: 0.0277022871071135 }, naiveFp: { df2: 2, p: 0.0907742556882910 },
      HTZ: { F: 5.12807901214309, df2: 1.04906013886479, p: 0.287365050664569 }, chisq: 4.46641542697703e-05 },
    { F: 51.98701839150088, naiveF: { df2: 4, p: 0.00116262664436889 }, naiveFp: { df2: 2, p: 0.0189317794231275 },
      HTZ: { F: 7.86380433139593, df2: 0.356447484568273, p: 0.521212954714689 }, chisq: 1.36362090683105e-33 },
  ];
  cs.tests.forEach((t, i) => {
    const r = Wald.waldTest(rows, fit, t.C), c = club[i], L = `small5 test ${i}`;
    assert.ok(r.naiveF && r.naiveFp, `${L}: both naive tests reported`);
    for (const k of ['naiveF', 'naiveFp']) {
      assert.equal(r[k].df2, c[k].df2, `${L} ${k} df2`);
      assert.ok(Math.abs(r[k].F - c.F) <= 1e-9 * c.F, `${L} ${k} F ${r[k].F}`);
      assert.ok(Math.abs(r[k].p - c[k].p) <= 1e-10, `${L} ${k} p ${r[k].p} vs ${c[k].p}`);
    }
    assert.ok(Math.abs(r.HTZ.F - c.HTZ.F) <= 1e-8 * c.HTZ.F && Math.abs(r.HTZ.df2 - c.HTZ.df2) <= 1e-8 && Math.abs(r.HTZ.p - c.HTZ.p) <= 1e-10, `${L} HTZ`);
    assert.ok(Math.abs(r.chisq.p - c.chisq) <= 1e-10 * Math.max(c.chisq, 1e-300) + 1e-15, `${L} chisq p`);
  });
});
