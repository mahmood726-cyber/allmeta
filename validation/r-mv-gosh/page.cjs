'use strict';
const fs = require('node:fs'), path = require('node:path');
const { ctx, missing } = require('./load.cjs');
const inputs = JSON.parse(fs.readFileSync(path.join(__dirname, 'inputs.json'), 'utf8'));
const out = {};
const call = (f) => { try { return f(); } catch (e) { return { error: String(e.message || e) }; } };

out.threelevel = inputs.threelevel.map(c => call(() => {
  const r = ctx.threeLevelMA(c.yi, c.vi, c.cluster);
  return { estimate: r.pooled.estimate, se: r.pooled.se, sigma2_between: r.varianceComponents.sigma2_between, sigma2_within: r.varianceComponents.sigma2_within, logLik: r.fit.logLik };
}));
out.multivariate = inputs.multivariate.map(c => call(() => {
  const r = ctx.rma_mv_multivariate(c.yi, c.vi, c.study, c.outcome, { rho: c.rho, struct: 'CS' });
  return { logLik: r.fit.logLik, outcomes: r.outcomeResults.map(o => ({ outcome: o.outcome, estimate: o.estimate, se: o.se, tau2: o.tau2 })), QM: r.moderatorTest && r.moderatorTest.QM };
}));
out.cr2 = inputs.cr2.map(c => call(() => {
  const ph = c.mode === 'cluster' ? c.vi : c.vi.map(v => v + (c.tau2 || 0)); const ww = ph.map(v => 1 / v); const th = ww.reduce((a, x, i) => a + x * c.yi[i], 0) / ww.reduce((a, x) => a + x, 0); c.theta = th;
  const w = c.mode === 'cluster'
    ? ctx.clubSandwichCR2(c.yi, c.vi, c.cluster, c.theta)
    : ctx.clubSandwichCR2Weighted(c.yi, c.vi.map(v => v + c.tau2), c.vi.map(v => 1 / (v + c.tau2)), c.theta);
  return { theta: w.theta, se_cr2: w.se_robust_CR2, df: w.df, t: w.tStat, p: w.pValue, ci_lower: w.ci_lower, ci_upper: w.ci_upper };
}));
out.gosh = inputs.gosh.map(c => call(() => {
  const r = ctx.goshAnalysis(c.yi, c.vi, null, c.max);
  return { fullEnumeration: r.fullEnumeration, n: r.nSubsets, results: r.results.map(x => ({ idx: x.indices, k: x.k, theta: x.theta, tau2: x.tau2, I2: x.I2, Q: x.Q })) };
}));
out.zcurve = inputs.zcurve.map(c => call(() => {
  const r = ctx.zCurveAnalysis(c.yi.map((y, i) => ({ yi: y, sei: c.sei[i], name: 's' + i })));
  const m = ctx.metaAnalyticZCurve(c.yi, c.sei.map(s => s * s));
  return { ok: r.ok, nSignificant: r.nSignificant, meanObservedPower: r.meanObservedPower, expectedReplicationRate: r.expectedReplicationRate, edr_meta: m.expectedDiscoveryRate, err_meta: m.expectedReplicability, odr: m.observedDiscoveryRate };
}));
out.betabin = inputs.betabin.map(c => call(() => {
  const r = ctx.betaBinomialMA(c.ai, c.bi, c.ci, c.di);
  return { logOR: r.estimate.logOR, se: r.estimate.se, rho1: r.overdispersion.treatment, rho2: r.overdispersion.control };
}));
out.conv = inputs.conv.map(c => call(() => {
  const o = {};
  const put = (k, r) => { o[k + '_yi'] = r.yi; o[k + '_vi'] = r.vi; };
  if (c.kind === 'binary') {
    const [a, b, cc, d] = c.cells, cc5 = { cc_t: .5, cc_c: .5 };
    put('OR', ctx.calculateLogOR(a, b, cc, d, cc5)); put('RR', ctx.calculateLogRR(a, b, cc, d, cc5)); put('RD', ctx.calculateRD(a, b, cc, d, cc5));
  } else if (c.kind === 'cont') {
    const [m1, s1, n1, m2, s2, n2] = c.v;
    put('SMD', ctx.calculateSMD(m1, s1, n1, m2, s2, n2)); put('MD', ctx.calculateMD(m1, s1, n1, m2, s2, n2));
  } else if (c.kind === 'prop') {
    put('PLO', ctx.calculateLogitProportion(c.x, c.n)); put('PAS', ctx.calculateArcsineProportion(c.x, c.n));
    put('PFT', ctx.calculateFreemanTukeyProportion(c.x, c.n)); put('PR', ctx.calculateRawProportion(c.x, c.n));
  }
  return o;
}));
out.hrconv = inputs.hrconv.map(c => call(() => { const r = ctx.convertToEffectSizes([{ hr: c.hr, ci_lower: c.lo, ci_upper: c.hi }], 'HR')[0]; return { yi: r.yi, vi: r.vi }; }));
out.orrr = inputs.orrr.map(c => call(() => ({ rr_from_or: ctx.convertEffectSize(c.or, 'OR', 'RR', c.p0), or_from_rr: ctx.convertEffectSize(c.rr, 'RR', 'OR', c.p0) })));
fs.writeFileSync(path.join(__dirname, 'page.json'), JSON.stringify(out));
console.log('page.json written; missing:', missing.join(',') || 'none');
