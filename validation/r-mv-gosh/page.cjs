'use strict';
// Loads the page's own functions from the bundle (verbatim text, evaluated in a vm) and runs the
// synthetic cases in inputs.json. Writes page.json. Seeded: Math.random is replaced by a fixed LCG.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..', '..');
const bundle = fs.readFileSync(path.join(root, 'Pairwiseai', 'TruthCert-PairwisePro-v1.0-bundle.html'), 'utf8');
const inputs = JSON.parse(fs.readFileSync(path.join(__dirname, 'inputs.json'), 'utf8'));

function grab(name, kind) {
  const re = new RegExp('(^|\\n)' + (kind === 'const' ? 'const ' + name + ' = ' : 'function ' + name + '\\('));
  const m = re.exec(bundle); if (!m) throw new Error('not found: ' + name);
  const a = m.index + m[1].length;
  const b = kind === 'const' ? bundle.indexOf('{', a) : a + /\)\s*\{/.exec(bundle.slice(a)).index + bundle.slice(a).match(/\)\s*\{/)[0].length - 1;
  let d = 0;
  for (let k = b; k < bundle.length; k++) {
    if (bundle[k] === '{') d++; else if (bundle[k] === '}' && --d === 0) return bundle.slice(a, k + 1) + (kind === 'const' ? ';' : '');
  }
  throw new Error('unbalanced: ' + name);
}
let seed = 12345;
const ctx = vm.createContext({ console, Math: Object.assign(Object.create(Math), { random() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; } }) });
ctx.window = ctx; ctx.globalThis = ctx;
for (const f of ['upper-tail.js', 'ma-core.js', 'heterogeneity-ci.js', 'stats-qt.js'])
  vm.runInContext(fs.readFileSync(path.join(root, 'shared', f), 'utf8'), ctx, { filename: f });
// inlined multilevel engine
const a0 = bundle.indexOf('// ---- shared/multilevel-reml.js, inlined unchanged'), a1 = bundle.indexOf('// ---- end of shared/multilevel-reml.js ----');
const fnames = ['resolveGenQWeights','convertToEffectSizes','getContinuityCorrection','pairwiseNonZeroOR','sum','pnorm','qnorm','dnorm','lgamma','qt','pairwiseDLCoefficient','estimateTau2_DL','estimateTau2_REML_local','estimateTau2_REML','calculatePooledEstimate','correlationStructure','varCovFromCorr','rma_mv_multivariate','multivariateMA','threeLevelMA','goshAnalysis','detectGOSHClusters','clubSandwichCR2','clubSandwichCR2Weighted','zCurveAnalysis','metaAnalyticZCurve','betaBinomialMA','calculateLogOR','calculateLogRR','calculateRD','calculateSMD','calculateMD','calculateLogitProportion','calculateArcsineProportion','calculateFreemanTukeyProportion','calculateRawProportion','convertEffectSize','calculateLnCVR'];
let code = 'var tQuantile, pooledEstimate_RE;\n' + grab('Matrix', 'const').replace(/^const /, 'var ') + '\n' + bundle.slice(a0, a1) + '\n';
const missing = [];
for (const n of fnames) { try { code += grab(n) + '\n'; } catch (e) { missing.push(n); } }
code += 'var AppState = {settings:{dataType:"hr",continuityCorrection:"constant"}}, CONFIG={CONTINUITY_CORRECTION:.5};\ntQuantile = qt; pooledEstimate_RE = calculatePooledEstimate;\n';
try { vm.runInContext(code, ctx); } catch (e) { console.error('load failed:', e.message); process.exit(2); }
if (missing.length) console.error('not extracted:', missing.join(','));

const out = {};
const call = (f) => { try { return f(); } catch (e) { return { error: String(e.message || e) }; } };

out.threelevel = inputs.threelevel.map(c => call(() => {
  const r = ctx.threeLevelMA(c.yi, c.vi, c.cluster);
  return { estimate: r.pooled.estimate, se: r.pooled.se, sigma2_between: r.varianceComponents.sigma2_between, sigma2_within: r.varianceComponents.sigma2_within, logLik: r.fit.logLik };
}));
out.multivariate = inputs.multivariate.map(c => call(() => {
  const r = ctx.rma_mv_multivariate(c.yi, c.vi, c.study, c.outcome, { rho: c.rho, struct: 'CS' });
  return { outcomes: r.outcomeResults.map(o => ({ outcome: o.outcome, estimate: o.estimate, se: o.se, tau2: o.tau2 })), QM: r.moderatorTest && r.moderatorTest.QM };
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
