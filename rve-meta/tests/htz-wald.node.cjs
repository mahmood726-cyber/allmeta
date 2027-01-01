// node --test rve-meta/tests/htz-wald.node.cjs
// Joint robust Wald tests (HTZ, naive F, chi-square) in rve-meta/wald.js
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
const Wald = require('../wald.js');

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
  const small = readRows('small5.csv');
  assert.throws(() => Wald.waldTest(small, RVE.fitHIER(small), [[0, 1, 0]]), /only the CORR/);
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

// Codex re-review of fb15a24e: an uncentred (year-like) moderator broke the joint test ("Cannot read
// properties of null" for small5, "invalid comparison with complex values" for sim14) because the test
// worked on the raw, ill-conditioned design. Shifting a moderator by a constant leaves every slope (and
// so every slope-only hypothesis) unchanged; only hypotheses involving the intercept change meaning.
// Expected values printed by the real clubSandwich 0.7.0 (pc2) for the shifted data, identical to the
// centred data: small5 (dose_weeks + 2000) F 5.128, df (2, 1.049), p 0.287; sim14 (x1 + 2000) F 3.007, p 0.125.
function shiftCol(rows, col, a) { return rows.map(r => { const X = r.X.slice(); X[col] += a; return { ...r, X }; }); }
function scaleCol(rows, col, s) { return rows.map(r => { const X = r.X.slice(); X[col] *= s; return { ...r, X }; }); }
const isSlopeOnly = C => C.every(r => r[0] === 0);

test('uncentred moderator (+2000): small5 and sim14 joint tests match clubSandwich and the centred data', () => {
  const s5 = REF.cases.find(c => c.name === 'small5');
  const rows5 = shiftCol(readRows(s5.csv), 2, 2000); // dose_weeks
  const r5 = Wald.waldTest(rows5, RVE.fitCORR(rows5, { rho: s5.rho }), s5.tests[0].C);
  const c5 = { F: 5.12807901214309, df2: 1.04906013886479, p: 0.287365050664569 };
  assert.ok(Math.abs(r5.HTZ.F - c5.F) <= 1e-6 * c5.F, `small5 F ${r5.HTZ.F}`);
  assert.equal(r5.HTZ.df1, 2);
  assert.ok(Math.abs(r5.HTZ.df2 - c5.df2) <= 1e-6 * c5.df2, `small5 df2 ${r5.HTZ.df2}`);
  assert.ok(Math.abs(r5.HTZ.p - c5.p) <= 1e-8, `small5 p ${r5.HTZ.p}`);

  const s14 = REF.cases.find(c => c.name === 'sim14');
  const rows14 = shiftCol(readRows(s14.csv), 1, 2000); // x1
  const r14 = Wald.waldTest(rows14, RVE.fitCORR(rows14, { rho: s14.rho }), s14.tests[0].C);
  const t = s14.tests[0]; // reference.json values for the unshifted data (agree with clubSandwich)
  assert.equal(r14.HTZ.F.toFixed(3), '3.007'); assert.equal(r14.HTZ.p.toFixed(3), '0.125');
  assert.ok(Math.abs(r14.HTZ.F - t.F_HTZ) <= 1e-6 * t.F_HTZ, `sim14 F ${r14.HTZ.F}`);
  assert.ok(Math.abs(r14.HTZ.df2 - t.df2_HTZ) <= 1e-6 * t.df2_HTZ, `sim14 df2 ${r14.HTZ.df2}`);
  assert.ok(Math.abs(r14.HTZ.p - t.p_HTZ) <= 1e-8, `sim14 p ${r14.HTZ.p}`);

  // ... and equal the unshifted slope-only results to 1e-8.
  for (const [cs, rows] of [[s5, rows5], [s14, rows14]]) {
    const base = readRows(cs.csv), fit0 = RVE.fitCORR(base, { rho: cs.rho }), fit = RVE.fitCORR(rows, { rho: cs.rho });
    cs.tests.filter(x => isSlopeOnly(x.C)).forEach(x => {
      const a = Wald.waldTest(rows, fit, x.C), b = Wald.waldTest(base, fit0, x.C);
      for (const k of ['Q', 'eta']) assert.ok(Math.abs(a[k] - b[k]) <= 1e-8 * Math.max(1, Math.abs(b[k])), `${cs.name} ${k} ${a[k]} vs ${b[k]}`);
      for (const k of ['F', 'df2']) assert.ok(Math.abs(a.HTZ[k] - b.HTZ[k]) <= 1e-8 * Math.max(1, Math.abs(b.HTZ[k])), `${cs.name} HTZ ${k}`);
      assert.ok(Math.abs(a.HTZ.p - b.HTZ.p) <= 1e-8, `${cs.name} HTZ p`);
    });
  }
});

// The Wald engine uses only the fit's weights, which are mathematically unchanged by these transformations,
// so it is checked with the untransformed fit (shared/rve.js fitCORR itself refuses x + 1e6 as computationally
// singular, and its weights drift by up to ~2e-8 at x + 1e3). Where fitCORR accepts the transformed data the
// whole pipeline is checked too, to a tolerance that allows for that drift.
test('invariance: shifting a moderator by 1e3 or 1e6, or scaling it by 1e-4 or 1e4, leaves slope-only tests unchanged', () => {
  let endToEnd = 0, worst = 0;
  for (const cs of REF.cases) {
    const base = readRows(cs.csv), p = base[0].X.length;
    const fit0 = RVE.fitCORR(base, { rho: cs.rho });
    const tests = cs.tests.filter(t => isSlopeOnly(t.C));
    const ref = tests.map(t => Wald.waldTest(base, fit0, t.C));
    for (let col = 1; col < p; col++) {
      for (const [kind, a] of [['shift', 1e3], ['shift', 1e6], ['scale', 1e-4], ['scale', 1e4]]) {
        const rows = kind === 'shift' ? shiftCol(base, col, a) : scaleCol(base, col, a);
        let fit = null;
        try { fit = RVE.fitCORR(rows, { rho: cs.rho }); } catch (e) { /* fitCORR's own refusal; engine still checked */ }
        tests.forEach((t, i) => {
          // Scaling column col by a divides beta_col by a, so the same hypothesis has column col of C times a.
          const C = kind === 'scale' ? t.C.map(r => r.map((v, j) => (j === col ? v * a : v))) : t.C;
          const r0 = ref[i], L = `${cs.name} test ${cs.tests.indexOf(t)} ${kind} x${col} by ${a}`;
          for (const [f, tolS, tolP, tag] of [[fit0, 1e-8, 1e-8, 'engine'], [fit, 1e-6, 1e-7, 'end-to-end']]) {
            if (!f) continue;
            const r = Wald.waldTest(rows, f, C);
            for (const [x, y, what] of [[r.Q, r0.Q, 'Q'], [r.eta, r0.eta, 'eta'], [r.HTZ.F, r0.HTZ.F, 'F_HTZ'], [r.HTZ.df2, r0.HTZ.df2, 'df2_HTZ']]) {
              const d = Math.abs(x - y) / Math.max(1, Math.abs(y)); if (tag === 'engine') worst = Math.max(worst, d);
              assert.ok(d <= tolS, `${L} ${tag} ${what}: ${x} vs ${y}`);
            }
            for (const [x, y, what] of [[r.HTZ.p, r0.HTZ.p, 'p_HTZ'], [r.naiveF.p, r0.naiveF.p, 'p_naive'], [r.chisq.p, r0.chisq.p, 'p_chisq']])
              assert.ok(Math.abs(x - y) <= tolP, `${L} ${tag} ${what}: ${x} vs ${y}`);
            if (tag === 'end-to-end') endToEnd++;
          }
        });
      }
    }
  }
  assert.ok(endToEnd >= 40, `end-to-end checks run: ${endToEnd}`);
  console.log(`invariance: worst engine rel diff ${worst.toExponential(2)}; ${endToEnd} end-to-end checks`);
});

// Codex (16fa0021): 16-digit numeric study IDs that differ only in the last digit made the panel throw
// ("cluster count does not match the fit"). The fit groups numeric IDs as R does (as.character of a double:
// 15 significant digits, so 8047309218000000 and 8047309218000001 are one cluster); the joint test must use the fit's grouping.
test('16-digit numeric cluster IDs: the joint test groups clusters exactly as the fit does', () => {
  const cs = REF.cases.find(c => c.name === 'small5');
  const ids = { study1: 8047309218000000, study2: 8047309218000001, study3: 8047309219000000, study4: 8047309220000000, study5: 8047309221000000 };
  const num = readRows(cs.csv).map(r => ({ ...r, cluster: ids[r.cluster] }));
  const fit = RVE.fitCORR(num, { rho: cs.rho });
  assert.equal(fit.m_clusters, 4, 'R merges 8047309218000000 and 8047309218000001 (as.character gives 8.047309218e+15 for both)');
  const asR = RVE._reductions.rAsCharacterDouble;
  const str = num.map(r => ({ ...r, cluster: 'id' + asR(r.cluster) }));
  const fitS = RVE.fitCORR(str, { rho: cs.rho });
  for (const t of cs.tests.filter(t => t.q <= 2)) {
    const a = Wald.waldTest(num, fit, t.C), b = Wald.waldTest(str, fitS, t.C);
    for (const k of ['Q', 'eta']) assert.ok(Math.abs(a[k] - b[k]) <= 1e-9 * Math.max(1, Math.abs(b[k])), `${k} ${a[k]} vs ${b[k]}`);
    assert.equal(a.naiveF.df2, 3);
  }
});

// m = p + 1 with study-level moderators: eta is exactly (q + 1) / 2, so for q = 3 the HTZ denominator df is exactly 0
// and the test does not exist. Rounding put it at +-1e-14: half of such datasets reported F = 0, p = 1.000.
// (clubSandwich 0.7.0 has the same rounding coin flip; its df_denom here is also 0 to rounding error.)
test('HTZ denominator df of 0 up to rounding error is unavailable, whichever side of 0 it lands', () => {
  const sets = [
    [[1, 0.53, 0.04, 1, 43, 31], [2, 0.16, 0.09, 12, 20, 3.4], [3, -0.3, 0.05, 10, 0, 39], [3, -0.19, 0.11, 10, 0, 39], [4, 0.28, 0.07, 22, 2.5, 15], [4, 0.6, 0.08, 22, 2.5, 15], [5, -0.04, 0.03, 14, 3, 34], [5, 0.2, 0.05, 14, 3, 34], [5, 0.49, 0.06, 14, 3, 34], [5, 0.64, 0.09, 14, 3, 34]],
    [[1, 0.58, 0.01, 35, 4.8, 47], [1, 0.06, 0.05, 35, 4.8, 47], [2, 0.06, 0.09, 2.3, 43, 25], [2, 0.49, 0.05, 2.3, 43, 25], [3, -0.17, 0.06, 18, 0.7, 14], [3, 0.26, 0.08, 18, 0.7, 14], [3, -0.12, 0.01, 18, 0.7, 14], [4, 0.43, 0.09, 43, 9, 0.4], [5, 0.52, 0.01, 5, 0, 0.5], [5, 0.42, 0.08, 5, 0, 0.5], [5, 0.43, 0.08, 5, 0, 0.5], [5, 0.57, 0.05, 5, 0, 0.5]],
  ];
  for (const set of sets) for (const shift of [0, 1, 7, 100]) {
    const rows = set.map(([cluster, yi, vi, ...x]) => ({ cluster, yi, vi, X: [1, x[0] + shift, x[1], x[2]] }));
    const r = Wald.waldTest(rows, RVE.fitCORR(rows, { rho: 0.8 }), Wald.zeroConstraints(4, [1, 2, 3]));
    assert.ok(Math.abs(r.eta - 2) < 1e-6, `eta ${r.eta}`);
    assert.equal(r.HTZ.F, null); assert.equal(r.HTZ.p, null);
    assert.match(r.warnings.join(' '), /HTZ test unavailable/);
    assert.ok(r.naiveF.p > 0 && r.naiveF.p < 1);
    // Two of them: eta = 1.5, df2 = 0.5, still a test.
    const r2 = Wald.waldTest(rows, RVE.fitCORR(rows, { rho: 0.8 }), Wald.zeroConstraints(4, [1, 2]));
    assert.ok(Math.abs(r2.HTZ.df2 - 0.5) < 1e-6 && r2.HTZ.p > 0 && r2.HTZ.p < 1);
  }
});
