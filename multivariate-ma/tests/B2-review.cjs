'use strict';
// B2 review of PR #810 (C11 / B23), further defects found after the PR's own fix commit.
//  (1) the unit standardisation band [2^-20, 2^20] (typical SD) was too wide: inside it the optimizer and the
//      boundary diagnostic still work in absolute units, so data with variances about 1e-9 .. 1e-12 gave a false
//      "boundary maximum" verdict and G off metafor by ~1.6e-6 relative.
//  (2) with the main fit now working at variances 1e+-200, the inference and estimator panels refused it as
//      "These rows are not the studies this fit used": their stale-fit check multiplied two 1e-200 variances
//      (underflow to a zero tolerance), and inference.js inverted 2x2 matrices with an unscaled determinant.
//  (3) the ML estimator's simplex and Newton tolerances are absolute, so at variances near 1e300 its G was 1.7e-6
//      off the scale-1 (mvmeta-parity) estimate. It now runs in the engine's standardised units outside the engine's
//      band (inside it, i.e. every R parity fixture, nothing changes). MM and VC are NOT rescaled: they keep mvmeta's
//      absolute eigenvalue floor sqrt(eps), which tests/estimators.cjs P1-1 pins as the intended R-faithful behaviour.
//  (4) the estimator panel's between-study correlation multiplied two variances (see test group 4).
const { test } = require('node:test'), assert = require('node:assert/strict');
const E = require('../../shared/multivariate-ma.js');
const ref = require('./b2-extreme-scale-reference.json');
const INF = require('../inference.js'), EST = require('../estimators.js');
const m1 = ref.berkey.metafor_scale1;
const near = (actual, expected, tol, label) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
  `${label}: ${actual} versus ${expected} (tolerance ${tol})`);
const rel = (actual, expected, tol, label) => near(actual, expected, tol * Math.max(1e-300, Math.abs(expected)), label);
const pd = [.47, .20, .40, .26, .56], al = [-.32, -.60, -.12, -.31, -.39];
const vp = [.0075, .0057, .0021, .0029, .0148], va = [.0077, .0008, .0014, .0015, .0304], cv = [.0030, .0009, .0007, .0009, .0072];
// Outcome 1 in units scaled by s1, outcome 2 by s2.
const berkey2 = (s1, s2) => pd.map((_, i) => ({ y: [pd[i] * s1, al[i] * s2], S: [[vp[i] * s1 * s1, cv[i] * s1 * s2], [cv[i] * s1 * s2, va[i] * s2 * s2]] }));

// ---- (1) standardisation band ----------------------------------------------------------
for (const [s1, s2] of [[2e-5, 2e-5], [3e-5, 3e-5], [1e-5, 1], [1, 3e-5]]) {
  test(`B2 review (1) plant: Berkey with outcome units x${s1}, x${s2} equals metafor x scale with an interior verdict`, () => {
    const f = E.fit(berkey2(s1, s2)), s = [s1, s2];
    for (let j = 0; j < 2; j++) {
      rel(f.mu[j] / s[j], m1.mu[j], 1e-6, `mu[${j}]`);
      rel(f.muSE[j] / s[j], m1.muSE[j], 1e-6, `SE[${j}]`);
      for (let k = 0; k < 2; k++) rel(f.G[j][k] / s[j] / s[k], m1.G[j][k], 1e-6, `G[${j}][${k}]`);
    }
    near(f.logLik, m1.logLik - 4 * Math.log(s1 * s2), 1e-6, 'logLik');
    assert.equal(f.diagnostic.verdict, 'interior maximum');
  });
}
test('B2 review (1) control: Berkey at scale 1 and x0.1 is still fitted in its own units (no rescaling)', () => {
  for (const s of [1, 0.1]) assert.equal(E.fit(berkey2(s, s)).optimizer.unitScale, undefined);
});

// ---- (2) inference and estimator panels at extreme scales -------------------------------
const panelRows = (s) => pd.map((_, i) => ({ y: [pd[i] * s, al[i] * s], v: [vp[i] * s * s, va[i] * s * s], cov: cv[i] * s * s }));
const fitRows = rows => E.fit(rows.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]] })));
const r1 = panelRows(1), f1 = fitRows(r1), inf1 = INF.compute(r1, f1, 95), est1 = EST.compute(r1, f1, 95);
for (const s of [1e-100, 1e-80, 1e80, 1e100]) {
  test(`B2 review (2) plant: inference panel at SD scale ${s} is the scale-1 panel x scale`, () => {
    const rs = panelRows(s), f = fitRows(rs), r = INF.compute(rs, f, 95);
    assert.equal(r.status, 'ok', r.reason);
    for (let j = 0; j < 3; j++) { rel(r.het.Q[j], inf1.het.Q[j], 1e-9, `Q[${j}]`); near(r.het.I2[j], inf1.het.I2[j], 1e-7, `I2[${j}]`); }
    for (let j = 0; j < 2; j++) {
      rel(r.fe.mu[j] / s, inf1.fe.mu[j], 1e-9, `FE mu[${j}]`); rel(r.fe.se[j] / s, inf1.fe.se[j], 1e-9, `FE se[${j}]`);
      rel(r.pi.lo[j] / s, inf1.pi.lo[j], 1e-6, `PI lo[${j}]`); rel(r.pi.hi[j] / s, inf1.pi.hi[j], 1e-6, `PI hi[${j}]`);
    }
    rel(r.omnibus.QM, inf1.omnibus.QM, 1e-6, 'QM'); rel(r.contrast.se / s, inf1.contrast.se, 1e-6, 'contrast SE');
    near(r.fitstats.logLik, inf1.fitstats.logLik - 8 * Math.log(s), 1e-6 * Math.abs(r.fitstats.logLik), 'logLik');
  });
  test(`B2 review (2) plant: estimator panel (REML block, BLUPs, residuals) at SD scale ${s} is the scale-1 panel x scale`, () => {
    const rs = panelRows(s), f = fitRows(rs), r = EST.compute(rs, f, 95);
    assert.equal(r.status, 'ok', r.reason);
    const a = r.estimators.REML, b = est1.estimators.REML;
    for (let j = 0; j < 2; j++) {
      rel(a.mu[j] / s, b.mu[j], 1e-6, `mu[${j}]`); rel(a.se[j] / s, b.se[j], 1e-6, `se[${j}]`);
      rel(a.blup[0].blup[j] / s, b.blup[0].blup[j], 1e-6, `BLUP[0][${j}]`); rel(a.blup[0].se[j] / s, b.blup[0].se[j], 1e-6, `BLUP se[0][${j}]`);
      rel(r.resid.pearson[0][j], est1.resid.pearson[0][j], 1e-6, `pearson[0][${j}]`);
    }
  });
}

// ---- (3) ML estimator is equivariant ----------------------------------------------------
for (const s of [1e-5, 1e-100, 1e100, 1e150]) {
  test(`B2 review (3) plant: ML at SD scale ${s} equals the scale-1 (mvmeta-parity) estimate x scale`, () => {
    const rs = panelRows(s), f = fitRows(rs), r = EST.compute(rs, f, 95);
    assert.equal(r.status, 'ok', r.reason);
    const a = r.estimators.ML, b = est1.estimators.ML;
    assert.equal(a.status, 'ok', a.reason); assert.equal(a.boundary, b.boundary);
    for (let j = 0; j < 2; j++) {
      for (let k = 0; k < 2; k++) rel(a.G[j][k] / s / s, b.G[j][k], 1e-6, `ML G[${j}][${k}]`);
      rel(a.mu[j] / s, b.mu[j], 1e-6, `ML mu[${j}]`); rel(a.se[j] / s, b.se[j], 1e-6, `ML se[${j}]`);
    }
    // ML logLik: -1/2 sum log|S_i + G| shifts by -k log(s^2) per outcome pair.
    near(a.logLik, b.logLik - 10 * Math.log(s), 1e-6 * Math.abs(a.logLik), 'ML logLik');
  });
}

// ---- (4) estimator panel between-study correlation at extreme scales ---------------------
// estimators.js formed rho as G12 / sqrt(G11 * G22): the product underflows (SD scale 1e-100: rho shown as 1.0000)
// or overflows (1e+100: rho 0.0000) although every G entry is finite.
for (const s of [1e-100, 1e100]) {
  test(`B2 review (4) plant: estimator-panel correlations at SD scale ${s} equal the scale-1 correlations`, () => {
    const rs = panelRows(s), f = fitRows(rs), r = EST.compute(rs, f, 95);
    assert.equal(r.status, 'ok', r.reason);
    for (const m of ['REML', 'ML', 'MM', 'VC']) if (est1.estimators[m].rho !== null && m !== 'MM' && m !== 'VC') near(r.estimators[m].rho, est1.estimators[m].rho, 1e-6, m + ' rho');
    near(r.estimators.REML.rho, f.rho, 1e-12, 'REML rho equals the fit');
    if (s > 1) near(r.estimators.MM.rho, est1.estimators.MM.rho, 1e-9, 'MM rho'); // MM is equivariant at large scales (floor not reached)
  });
}

// ---- independent metafor reference (b2-review-reference.R / .json) ------------------------
// rma.mv's nlminb stops at about 1e-6 relative in G on flat surfaces, so the checks are: the page reaches at least
// metafor's (RE)ML logLik (and not more than 1e-9 above it), means within 1e-5 SE, SEs within 1e-5 relative,
// between-study variances within 1e-5 of max(tau2, mean within-study variance). FE means and Q are closed form: 1e-12.
const RREF = require('./b2-review-reference.json');
for (const s of RREF.sets) {
  test(`B2 review metafor reference: ${s.name} (k = ${s.data.y1.length}) REML, ML, FE means and Cochran Q`, () => {
    const d = s.data, rows = d.y1.map((_, i) => ({ y: [d.y1[i], d.y2[i]], v: [d.v1[i], d.v2[i]], cov: d.cv[i] }));
    const f = fitRows(rows), est = EST.compute(rows, f, 95), inf = INF.compute(rows, f, 95);
    assert.equal(est.status, 'ok'); assert.equal(inf.status, 'ok');
    const vbar = [0, 1].map(j => rows.reduce((t, r) => t + r.v[j], 0) / rows.length);
    const check = (label, fit, R) => {
      assert.ok(fit.ll >= R.logLik - 1e-10 && fit.ll <= R.logLik + 1e-9, `${label} logLik ${fit.ll} versus metafor ${R.logLik}`);
      for (let j = 0; j < 2; j++) {
        near(fit.mu[j], R.mu[j], 1e-5 * R.se[j], `${label} mu[${j}]`); rel(fit.se[j], R.se[j], 1e-5, `${label} se[${j}]`);
        near(fit.G[j][j], R.tau2[j], 1e-5 * Math.max(R.tau2[j], vbar[j]), `${label} tau2[${j}]`);
      }
    };
    if (s.REML.status === 'ok') check('REML', { ll: f.logLik, mu: f.mu, se: f.muSE, G: f.G }, s.REML);
    else {
      // advantage: metafor's nlminb does not converge here (outcome scale x0.002); the page fits, at a stationary point
      assert.equal(s.name, 'k12_small'); assert.match(s.REML.error, /did not achieve convergence/);
      assert.equal(f.diagnostic.verdict, 'interior maximum'); assert.ok(f.optimizer.polish.maxAbsScore < 1e-6, 'REML score at the fit');
    }
    const ml = est.estimators.ML;
    check('ML', { ll: ml.logLik, mu: ml.mu, se: ml.se, G: ml.G }, s.ML);
    for (let j = 0; j < 2; j++) { rel(inf.fe.mu[j], s.FE.mu[j], 1e-12, `FE mu[${j}]`); rel(inf.fe.se[j], s.FE.se[j], 1e-12, `FE se[${j}]`); }
    for (let j = 0; j < 3; j++) rel(inf.het.Q[j], s.Q[j], 1e-12, `Q[${j}]`);
  });
}

// ---- Codex round on #810 -----------------------------------------------------------------
test('Codex #810: a null outcome is refused before unit standardisation (it was fitted as 0)', () => {
  const S = [[1e-8, 0], [0, 1e-8]];
  for (const y of [[null, 0], [0, undefined], [NaN, 0], ['', 0]])
    assert.throws(() => E.fit([{ y, S }, { y: [1e-4, 0], S }]), /Outcomes must be finite/, JSON.stringify(y));
  assert.throws(() => E.fit([{ y: [0, 0], S: [[null, 0], [0, 1e-8]] }, { y: [1e-4, 0], S }]), /Outcomes must be finite/);
});
test('Codex #810: exported R scripts avoid prod(diag(G)) and log(det(V)), which overflow at a 1e100 scale', () => {
  // In R, prod(diag(G)) with variances 1e200 is Inf (rho 0) and det(V) is Inf (logLik -Inf).
  const src = [require('fs').readFileSync(require.resolve('../inference.js'), 'utf8'), require('fs').readFileSync(require.resolve('../estimators.js'), 'utf8')].join('\n');
  assert.doesNotMatch(src, /prod\(diag\(/); assert.doesNotMatch(src, /log\(det\(/);
  assert.match(src, /sqrt\(G\[1, 1\]\) \* sqrt\(G\[2, 2\]\)/); assert.match(src, /determinant\(V, logarithm = TRUE\)\$modulus/);
});
