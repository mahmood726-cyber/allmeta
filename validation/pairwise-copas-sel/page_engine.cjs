'use strict';
// Evaluates the Pairwiseai Copas / fixed-weight selection / selection-CRVE / CR2 functions on the datasets in argv[2]
// (optionally also the likelihood at R's selmodel solutions, argv[4]); writes JSON to argv[3].
const fs = require('fs');
const { get } = require('./load_page.cjs');
const reml = get('estimateTau2_REML'), sel = get('selectionModel'), bounds = get('copasSelectionSensitivityBounds'),
  adj = get('copasSelectionModelAdjusted'), crve = get('stepSelectionCRVE'), cr2 = get('clubSandwichCR2'),
  copasFull = get('copasSelectionModel');
const num = (x) => (typeof x === 'number' && isFinite(x) ? x : null);
const inp = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), out = {}, R = process.argv[4] ? JSON.parse(fs.readFileSync(process.argv[4], 'utf8')) : null;
const fw = get('fixedWeightSelectionML');
const one = (x) => Array.isArray(x) ? x[0] : x;
for (const d of inp.datasets) {
  const y = d.yi, v = d.vi, o = { };
  const tryit = (f) => { try { return f(); } catch (e) { return { error: String(e && e.message || e) }; } };
  o.tau2 = reml(y, v).tau2;
  o.step = tryit(() => { const r = sel(y, v, 'step'); return { unadj: r.unadjusted, theta: r.adjusted.theta, se: r.adjusted.se }; });
  // likelihood of the page's optimum and at R's selmodel solution (same objective), to tell a flat ridge from a different optimum
  const STEP = [[.025, .05, .1, .5, 1], [1, .9, .7, .5, .4]], BETA = [[.05, 1], [1, .5]];
  const lik = (spec, rs) => tryit(() => { if (!R || !rs || rs.error || one(rs.theta) == null || one(rs.tau2) == null) return null;
    const best = fw(y, v, spec[0], spec[1]), atR = fw(y, v, spec[0], spec[1], [one(rs.theta), one(rs.tau2)]);
    return { page: best.negLogLik, atR: atR.negLogLik, tau2: best.tau2, llR: one(rs.ll) }; });
  o.stepLik = lik(STEP, R && R[d.id].step_selmodel); o.betaLik = lik(BETA, R && R[d.id].beta_selmodel);
  o.beta = tryit(() => { const r = sel(y, v, 'beta'); return { theta: r.adjusted.theta, se: r.adjusted.se }; });
  o.copasBounds = tryit(() => { const r = bounds(y, v); return { contour: r.sensitivityContour, lower: r.bounds.lower, upper: r.bounds.upper }; });
  o.copasAdj = tryit(() => { const r = adj(y, v); return { success: r.success, theta_unadj: r.theta_unadj, theta_adj: r.theta_adj, se_adj: r.se_adj, gamma0: r.gamma0, gamma1: r.gamma1 }; });
  o.copasModel = tryit(() => { const r = copasFull(y, v); return { success: r.success, theta_unadj: r.theta_unadj, theta_adj: r.theta_adj, se_adj: r.se_adj, gamma0: r.gamma0, gamma1: r.gamma1, rho: r.rho, tau: r.tau }; });
  o.crve = {};
  for (const [nm, cl] of Object.entries(d.clusters)) {
    o.crve[nm] = tryit(() => { const r = crve(y, v, cl); return { thetaAdjusted: r.thetaAdjusted, seAdjusted: r.seAdjusted, seRobust: r.seRobust, df: r.df, weights: r.weights }; });
  }
  // CR2 of the inverse-variance mean (weights 1/vi, working variances vi), the model clubSandwich's lm(y ~ 1, weights = 1/vi) fits
  const w = v.map(x => 1 / x), W = w.reduce((a, b) => a + b, 0), th = w.reduce((a, x, i) => a + x * y[i], 0) / W;
  o.cr2 = {};
  for (const [nm, cl] of Object.entries(d.clusters)) {
    o.cr2[nm] = tryit(() => { const r = cr2(y, v, cl, th); return { theta: r.theta, se: r.se_robust_CR2, df: r.df, p: r.pValue }; });
  }
  // CR2 with estimating weights that are not 1 / working variance (w_i = 1 / (v_i (1 + i mod 3))), working variances v_i
  const wb = v.map((x, i) => 1 / (x * (1 + (i % 3)))), Wb = wb.reduce((a, b) => a + b, 0), thb = wb.reduce((a, x, i) => a + x * y[i], 0) / Wb;
  o.cr2w = {};
  for (const [nm, cl] of Object.entries(d.clusters)) {
    o.cr2w[nm] = tryit(() => { const r = cr2(y, v, cl, thb, wb); return { theta: r.theta, se: r.se_robust_CR2, df: r.df, p: r.pValue }; });
  }
  out[d.id] = o;
}
fs.writeFileSync(process.argv[3], JSON.stringify(out));
