// Runs the NMA Pro v8.0 engines on the shared synthetic / public inputs and writes page.json and inputs.json.
// Usage: node page_harness.cjs OUTDIR [nIter] [burnin]
'use strict';
const fs = require('fs'), path = require('path');
const { get, root } = require('./page_env.cjs');
const outDir = process.argv[2] || '.';
const NITER = +(process.argv[3] || 30000), BURN = +(process.argv[4] || 2000);
const SEED = 20270101, NCHAIN = 4, THIN = 1;
const fx = f => path.join(root, 'tests', 'fixtures', f);
const readCsv = f => {
  const [head, ...rows] = fs.readFileSync(fx(f), 'utf8').trim().split(/\r?\n/);
  const h = head.split(',').map(x => x.replace(/"/g, ''));
  return rows.map(l => Object.fromEntries(l.split(',').map((v, i) => [h[i], v.replace(/"/g, '')])));
};
const F = get('FrequentistNMA'), B = get('BayesianNMA'), TH = get('ThresholdAnalysis'), ML = get('MLNMR'), SV = get('SurvivalNMA');

// ---------------------------------------------------------------- inputs (shared with reference.R)
const senn2 = readCsv('nmapro2-senn2013-2arm.csv').map(r => ({ study: r.study, t1: r.treat1, t2: r.treat2, yi: +r.yi, se: +r.sei }));
// Dias smoking-cessation network (public, as shipped in netmeta/gemtc examples) without the two studies that have a zero cell
const smokAll = readCsv('nmapro3-smoking.csv').map(r => ({ study: r.study, t1: r.treat1, t2: r.treat2, e1: +r.e1, n1: +r.n1, e2: +r.e2, n2: +r.n2 }));
const zeroStudies = new Set(smokAll.filter(r => r.e1 === 0 || r.e2 === 0).map(r => r.study));
const smoking = smokAll.filter(r => !zeroStudies.has(r.study));
const mlnmr = readCsv('nmapro3-mlnmr.csv').map(r => ({ study: r.study, t1: r.treat1, t2: r.treat2, yi: +r.yi, se: +r.sei, age: +r.age }));
// synthetic hazard-ratio network (seeded, 5 treatments, 22 two-arm trials), entered as HR with 95% CI like the page's table
function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
const rnd = lcg(7); const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const truth = { S: 0, A: -0.25, B: -0.4, C: -0.1, D: -0.55 }, tau = 0.15;
const pairs = [['A', 'S'], ['B', 'S'], ['C', 'S'], ['D', 'S'], ['B', 'A'], ['C', 'A'], ['D', 'B'], ['D', 'C']];
const surv = [];
for (let i = 0; i < 22; i++) {
  const [a, b] = pairs[i % pairs.length]; const se = 0.08 + 0.2 * rnd();
  const lhr = truth[a] - truth[b] + tau * gauss() + se * gauss();
  const r4 = x => Math.round(x * 1e4) / 1e4;
  surv.push({ study: 'T' + (i + 1), t1: a, t2: b, hr: r4(Math.exp(lhr)), lo: r4(Math.exp(lhr - 1.959964 * se)), hi: r4(Math.exp(lhr + 1.959964 * se)) });
}
// second ML-NMR input with real between-study heterogeneity (tau = 0.12) so that tau2 > 0 is exercised
const mlHet = []; { const r2 = lcg(11), g2 = () => Math.sqrt(-2 * Math.log(r2() + 1e-12)) * Math.cos(2 * Math.PI * r2());
  const eff = { A: 0, B: -0.3, C: -0.2, D: -0.4 }, slope = { A: 0, B: 0.02, C: -0.015, D: 0.01 };
  const pr = [['B', 'A'], ['C', 'A'], ['D', 'A'], ['C', 'B'], ['D', 'B'], ['D', 'C']];
  for (let i = 0; i < 24; i++) { const [a, b] = pr[i % pr.length], age = 38 + Math.round(r2() * 30), se = 0.08 + 0.12 * r2();
    const yi = eff[a] - eff[b] + (slope[a] - slope[b]) * (age - 50) + 0.12 * g2() + se * g2();
    mlHet.push({ study: 'H' + (i + 1), t1: a, t2: b, yi: Math.round(yi * 1e4) / 1e4, se: Math.round(se * 1e4) / 1e4, age }); } }
const inputs = { senn2, smoking, zeroStudiesDropped: [...zeroStudies], mlnmr, mlHet, surv,
  bayes: { nChains: NCHAIN, nIter: NITER, burnin: BURN, thin: THIN, seed: SEED, tauPriorHalfNormalSD: 0.5 } };

// ---------------------------------------------------------------- MCSE (initial positive sequence, Geyer 1992)
function asympVar(x) {
  const n = x.length; let m = 0; for (const v of x) m += v; m /= n;
  const gam = k => { let s = 0; for (let i = 0; i + k < n; i++) s += (x[i] - m) * (x[i + k] - m); return s / n; };
  const g0 = gam(0); if (!(g0 > 0)) return 0;
  let sum = -g0, prev = Infinity;
  for (let t = 0; 2 * t + 1 < n; t++) {
    let G = gam(2 * t) + gam(2 * t + 1); if (G <= 0) break;
    G = Math.min(G, prev); prev = G; sum += 2 * G;
  }
  return sum;
}
function mcseOf(chains, f) { // chains: arrays of draws; returns {mean, mcse}
  const arr = chains.map(c => c.map(f)); const n = arr[0].length;
  const mean = arr.reduce((s, c) => s + c.reduce((a, b) => a + b, 0) / n, 0) / arr.length;
  const av = arr.reduce((s, c) => s + asympVar(c), 0) / arr.length;
  return { mean, mcse: Math.sqrt(av / (n * arr.length)) };
}
function summarise(chains) {
  const m = mcseOf(chains, x => x);
  const z = mcseOf(chains, x => (x - m.mean) ** 2);
  const sd = Math.sqrt(z.mean * chains[0].length * chains.length / (chains[0].length * chains.length - 1));
  return { mean: m.mean, mcse_mean: m.mcse, sd, mcse_sd: z.mcse / (2 * sd) };
}
const rowsFromContrast = s => s.map(r => ({ name: r.study, treatment1: r.t1, treatment2: r.t2, yi: r.yi, se: r.se, vi: r.se ** 2,
  events1: '', n1: '', events2: '', n2: '' }));
const rowsFromBinary = s => s.map(r => ({ name: r.study, treatment1: r.t1, treatment2: r.t2, events1: r.e1, n1: r.n1, events2: r.e2, n2: r.n2,
  yi: '', se: '', vi: '' }));
function bayes(rows, ref, em) {
  const t0 = Date.now();
  const r = B.analyze(rows, { reference: ref, effectMeasure: em, nChains: NCHAIN, nIter: NITER, burnin: BURN, thin: THIN, seed: SEED,
    modelType: 'random', priorTau: { type: 'halfnormal', scale: 0.5 } });
  const out = { settings: r.settings, seconds: (Date.now() - t0) / 1000, treatments: r.treatments, effects: {}, rhatMax: null };
  const keep = c => { const o = []; for (let i = BURN; i < c.beta.length; i += THIN) o.push(i); return o; };
  r.treatments.slice(1).forEach((t, j) => {
    out.effects[t] = summarise(r.chains.map(c => keep(c).map(i => c.beta[i][j])));
  });
  out.tau2 = summarise(r.chains.map(c => keep(c).map(i => c.tau2[i])));
  out.tau = summarise(r.chains.map(c => keep(c).map(i => Math.sqrt(c.tau2[i]))));
  out.diagnostics = { rhat: r.diagnostics.rhat, acceptance: r.diagnostics.acceptance };
  return out;
}
const page = { versions: { node: process.version } };
page.bayes = {
  senn2: bayes(rowsFromContrast(senn2), 'plac', 'MD'),
  smoking: bayes(rowsFromBinary(smoking), 'A', 'OR'),
  surv: null
};
const survRows = surv.map(s => { const x = SV.hrToLog(s.hr, s.lo, s.hi); return { study: s.study, t1: s.t1, t2: s.t2, logHR: x.logHR, se: x.se, yi: x.logHR, vi: x.se ** 2 }; });
page.bayes.surv = bayes(survRows.map(s => ({ name: s.study, treatment1: s.t1, treatment2: s.t2, yi: s.yi, se: s.se, vi: s.vi, events1: '', n1: '', events2: '', n2: '' })), 'S', 'HR');

// ---------------------------------------------------------------- survival / HR network (frequentist engine on log HR)
const effs = r => Object.fromEntries(r.treatments.filter(t => t !== r.reference).map(t => [t, { TE: r.effects.effects[t].estimate, seTE: r.effects.effects[t].se,
  lo: r.effects.effects[t].ci_lower, hi: r.effects.effects[t].ci_upper }]));
page.surv = { hrToLog: surv.map(s => SV.hrToLog(s.hr, s.lo, s.hi)), fits: {} };
for (const est of ['DL', 'REML']) {
  const r = SV.analyze(survRows, { estimator: est, reference: 'S' });
  page.surv.fits[est + '_hksj_page_default'] = { tau2: r.tau2, Q: r.heterogeneity.Q, df: r.heterogeneity.df, effects: effs(r), correction: r.effects.correctionMethod, factor: r.effects.correctionFactor };
  const r2 = F.analyze(survRows.map(s => ({ name: s.study, treatment1: s.t1, treatment2: s.t2, yi: s.yi, se: s.se, vi: s.vi, events1: '', n1: '', events2: '', n2: '' })),
    { reference: 'S', effectMeasure: 'HR', estimator: est, smallStudyCorrection: 'none', predictionIntervals: false });
  page.surv.fits[est + '_none'] = { tau2: r2.tau2, Q: r2.heterogeneity.Q, df: r2.heterogeneity.df, effects: effs(r2) };
}
const sf = SV.survivalFunctions, hf = SV.hazardFunctions;
const ts = [0.5, 1, 2, 5, 10, 24, 60];
page.surv.curves = {
  weibull: { shape: 1.3, scale: 20, S: ts.map(t => sf.weibull(t, 1.3, 20)), h: ts.map(t => hf.weibull(t, 1.3, 20)) },
  gompertz: { shape: 0.05, scale: 0.02, S: ts.map(t => sf.gompertz(t, 0.05, 0.02)), h: ts.map(t => hf.gompertz(t, 0.05, 0.02)) },
  lognormal: { mu: 3, sigma: 0.8, S: ts.map(t => sf.lognormal(t, 3, 0.8)), h: ts.map(t => hf.lognormal(t, 3, 0.8)) },
  loglogistic: { shape: 2, scale: 15, S: ts.map(t => sf.loglogistic(t, 2, 15)), h: ts.map(t => hf.loglogistic(t, 2, 15)) },
  t: ts };
page.surv.rmst = { tMax: 60, nPoints: 200,
  weibull: SV.computeRMST(sf.weibull, 1.3, 20, 60, 200), gompertz: SV.computeRMST(sf.gompertz, 0.05, 0.02, 60, 200),
  lognormal: SV.computeRMST(sf.lognormal, 3, 0.8, 60, 200), loglogistic: SV.computeRMST(sf.loglogistic, 2, 15, 60, 200),
  weibull_2000: SV.computeRMST(sf.weibull, 1.3, 20, 60, 2000),
  weibull_200000: SV.computeRMST(sf.weibull, 1.3, 20, 60, 200000), gompertz_200000: SV.computeRMST(sf.gompertz, 0.05, 0.02, 60, 200000),
  lognormal_200000: SV.computeRMST(sf.lognormal, 3, 0.8, 60, 200000), loglogistic_200000: SV.computeRMST(sf.loglogistic, 2, 15, 60, 200000) };

// ---------------------------------------------------------------- threshold / robustness panel (on the frequentist fit)
page.threshold = {};
for (const [nm, rows, ref, em] of [['senn2', rowsFromContrast(senn2), 'plac', 'MD'], ['smoking', rowsFromBinary(smoking), 'A', 'OR'], ['surv', survRows.map(s => ({ name: s.study, treatment1: s.t1, treatment2: s.t2, yi: s.yi, se: s.se, vi: s.vi, events1: '', n1: '', events2: '', n2: '' })), 'S', 'HR']]) {
  for (const thr of [1.0, 1.25]) {
    const fit = F.analyze(rows, { reference: ref, effectMeasure: em, estimator: 'DL', smallStudyCorrection: 'none', predictionIntervals: false });
    const a = TH.analyze(fit, thr, em);
    page.threshold[nm + '_' + thr] = { em, thr, tau2: fit.tau2, comparisons: a.comparisons.map(c => ({ treatment: c.treatment, estimate: c.estimate, se: c.se,
      biasThresholdSE: +c.biasThresholdSE, crosses: c.crossesDecisionThreshold, robustness: c.robustness, ci: c.invariantInterval.map(Number) })),
      overall: a.robustness.overallAssessment, minBias: a.robustness.minimumBiasToChangeDecision };
  }
}

// ---------------------------------------------------------------- ML-NMR (aggregate-level treatment x covariate model)
page.mlnmr = {};
const mlRows = mlnmr.map(r => ({ name: r.study, treatment1: r.t1, treatment2: r.t2, yi: r.yi, se: r.se, vi: r.se ** 2, age: r.age, events1: '', n1: '', events2: '', n2: '' }));
const mlHetRows = mlHet.map(r => ({ name: r.study, treatment1: r.t1, treatment2: r.t2, yi: r.yi, se: r.se, vi: r.se ** 2, age: r.age, events1: '', n1: '', events2: '', n2: '' }));
for (const [ds, rowsX, target] of [['', mlRows, 50], ['', mlRows, 40], ['', mlRows, 64], ['het_', mlHetRows, 50], ['het_', mlHetRows, 42]]) {
  const r = ML.analyze(rowsX, { age: target }, { reference: 'A', effectMeasure: 'MD', estimator: 'DL', smallStudyCorrection: 'none', effectModifiers: ['age'] });
  page.mlnmr[ds + 'age' + target] = r.error ? { error: r.error } : {
    tau2: r.adjusted.tau2, Q: r.adjusted.modelFit.Q, df: r.adjusted.modelFit.df,
    effects: Object.fromEntries(Object.entries(r.adjusted.effects.effects).filter(([t]) => t !== 'A').map(([t, e]) => [t, { est: e.estimate, se: e.se }])),
    interactions: r.adjusted.interactions.map(i => ({ treatment: i.treatment, slope: i.slope, se: i.se })) };
}
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'inputs.json'), JSON.stringify(inputs, null, 1));
fs.writeFileSync(path.join(outDir, 'page.json'), JSON.stringify(page, (k, v) => (typeof v === 'number' && !Number.isFinite(v)) ? String(v) : v, 1));
console.log('page.json written; bayes seconds', Object.entries(page.bayes).map(([k, v]) => k + ':' + v.seconds));
