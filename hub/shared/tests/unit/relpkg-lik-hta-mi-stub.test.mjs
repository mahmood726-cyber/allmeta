// HTA engine (HTA/src/engine/frontierMeta.js): methods that returned the same made-up numbers whatever the data.
// No HTA screen calls any of them (grep of HTA/index.html, HTA/src/ui, HTA/src/utils, HTA/src/engine/performanceWrapper.js
// for the class names finds nothing), so nothing a user sees changes. Decision (24 Dec 2026): a clear mistake with no
// R counterpart is fixed; here "fixed" means the method REFUSES ("not implemented") instead of returning a result.
//
//   MissingDataMethods      multipleImputationIPD   estimate 0.2, SE 0.05, 15% missing, converged, robust, for any data
//                           patternMixtureModel     0.18 (SE 0.06); deltaAdjustment 0.15 (SE 0.05) at every delta;
//                           selectionModel          0.20 (SE 0.06), rho 0.3, p 0.03; controlledMI 0.18 (SE 0.06)
//   RealWorldEvidenceFDA    designRWEStudy          "submission readiness" score 0.85, ready
//                           constructExternalControlArm  propensity model AUC 0.78, "calibration: Good"
//   AdvancedSurvivalMethods jointModel              association alpha -0.15 (SE 0.03), dynamic prediction AUC 0.78
//                           rmstAnalysis with covariateAdjustment  adjusted difference 0.5 (SE 0.15)
//   AdaptiveTrialDesigns    sampleSizeReestimation, unblinded    conditional power 0.65, new N 450
//
// Related-package register, metavcov row 169 (Rubin pooling with normal instead of t quantiles):
// MissingDataMethods._rubinsRules is a real calculation and stays; its 95% interval now uses Student t on Rubin's
// (1987) degrees of freedom df = (m - 1) (1 + 1/r)^2, r = (1 + 1/m) B / U, instead of 1.96.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { MissingDataMethods, RealWorldEvidenceFDA, AdvancedSurvivalMethods, AdaptiveTrialDesigns } = require('../../../../HTA/src/engine/frontierMeta.js');

const NOT = /not implemented/i;
const refuses = (fn, what) => assert.throws(fn, (e) => { assert.match(e.message, NOT, what + ': ' + e.message); assert.equal(e.notImplemented, true, what); return true; }, what + ' must refuse');

const make = (effect) => Array.from({ length: 60 }, (_, i) => ({
  study: i < 30 ? 'S1' : 'S2', treatment: i % 2, outcome: 5 + (i % 2) * effect + (i % 5) * 0.1, time: i % 10, dropout: i > 40, pattern: i > 40 ? 1 : 0,
  missing: i % 6 === 0, age: 50 + (i % 20), biomarker: i % 6 === 0 ? null : (i % 5) * 0.3,
}));

test('MissingDataMethods: every analysis that returned constants now refuses, for any data', () => {
  const md = new MissingDataMethods();
  for (const effect of [0.5, -3]) {
    const d = make(effect);
    refuses(() => md.multipleImputationIPD(d, { variables: ['age', 'biomarker'], m: 5 }), 'multipleImputationIPD');
    refuses(() => md.patternMixtureModel(d), 'patternMixtureModel');
    refuses(() => md.deltaAdjustment(d), 'deltaAdjustment');
    refuses(() => md.selectionModel(d), 'selectionModel');
    refuses(() => md.controlledMI(d), 'controlledMI');
  }
});

test('MissingDataMethods: the helpers that held the constants refuse too', () => {
  const md = new MissingDataMethods(), d = make(0.5);
  for (const [name, args] of [['_performMI', [d, ['age'], 5, 'mice', true]], ['_analyzeImputedData', [d, 'outcome', 'treatment', 'study']],
    ['_calculateFMI', [[], {}]], ['_miDiagnostics', [[d], ['age']]], ['_miSensitivity', [d, {}, {}]], ['_identifyDropoutPatterns', [d, 'dropout', 'time']],
    ['_fitPatternModel', [d, 'outcome', 'treatment', 'time']], ['_applyIdentifyingRestriction', [[], 'ccmv']], ['_combinePatternEstimates', [{}, []]],
    ['_interpretPMM', [{}, []]], ['_analyzeAdjusted', [d, 'outcome', 'treatment']], ['_fitSelectionModel', [d, 'outcome', 'treatment', [], 'missing', 'selection']],
    ['_extractAdjustedEffect', [{}]], ['_extractSelectionParameters', [{}]], ['_testInformativeMissingness', [{}]], ['_completeCase', [d, 'outcome', 'treatment']],
    ['_controlledImputation', [d, 'outcome', 'treatment', 'control', 5, 'mar']], ['_analyzeControlledMI', [[d], 'outcome', 'treatment']], ['_summarizeControlledMI', [[]]]]) {
    refuses(() => md[name](...args), name);
  }
});

test('MissingDataMethods._assessMissingness: the share of missing values is counted from the data', () => {
  const r = new MissingDataMethods()._assessMissingness(make(0.5), ['age', 'biomarker']);
  assert.equal(r.biomarker.missing, 10); assert.ok(Math.abs(r.biomarker.percent - 10 / 60) < 1e-12, '10 of 60, reported ' + r.biomarker.percent);
  assert.equal(r.age.missing, 0); assert.equal(r.age.percent, 0, 'no missing value, so the share cannot be 0.15');
});

// Student t density integrated by Simpson's rule: P(|T| > x) for any df > 0. Independent of the engine.
function lgamma(x) { const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 1.208650973866179e-3, -5.395239384953e-6]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const c of g) s += c / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
function tTwoSidedTail(x, df) {
  const c = Math.exp(lgamma((df + 1) / 2) - lgamma(df / 2)) / Math.sqrt(df * Math.PI), f = (t) => c * Math.pow(1 + t * t / df, -(df + 1) / 2);
  const n = 20000, h = x / n; let s = f(0) + f(x); for (let i = 1; i < n; i++) s += f(i * h) * (i % 2 ? 4 : 2);
  return 1 - 2 * (s * h / 3);
}

test('_rubinsRules: hand example with 3 imputations, Student t on Rubin\'s df 2.8203', () => {
  // Q = (0.1, 0.3, 0.5), each SE 0.1. Qbar = 0.3, U = 0.01, B = (0.04 + 0 + 0.04) / 2 = 0.04,
  // T = U + (1 + 1/3) B = 0.0633333, r = (4/3)(0.04) / 0.01 = 5.33333, df = 2 (1 + 1/5.33333)^2 = 2 * 1.1875^2 = 2.8203125.
  const r = new MissingDataMethods()._rubinsRules([0.1, 0.3, 0.5].map((q) => ({ estimate: q, se: 0.1 })));
  assert.ok(Math.abs(r.estimate - 0.3) < 1e-12 && Math.abs(r.se - Math.sqrt(0.01 + (4 / 3) * 0.04)) < 1e-12, 'estimate and SE by hand');
  assert.ok(Math.abs(r.df - 2.8203125) < 1e-9, 'df ' + r.df);
  const mult = (r.ci95[1] - r.estimate) / r.se;
  assert.ok(Math.abs((r.estimate - r.ci95[0]) / r.se - mult) < 1e-9, 'symmetric');
  // tables: qt(0.975, 3) = 3.1824 and qt(0.975, 2) = 4.3027 bracket it; the tail beyond it must be 5%
  assert.ok(mult > 3.1824 && mult < 4.3027, 'multiplier ' + mult);
  assert.ok(Math.abs(tTwoSidedTail(mult, 2.8203125) - 0.05) < 1e-6, `P(|T| > ${mult}) on 2.8203 df = ${tTwoSidedTail(mult, 2.8203125)}`);
});

test('_rubinsRules: limiting cases from the t table and the normal table', () => {
  const md = new MissingDataMethods();
  // no within-imputation variance: r is infinite, df = m - 1 = 4, qt(0.975, 4) = 2.776445
  const a = md._rubinsRules([1, 2, 3, 4, 5].map((q) => ({ estimate: q, se: 0 })));
  assert.equal(a.df, 4); assert.ok(Math.abs((a.ci95[1] - a.estimate) / a.se - 2.776445) < 1e-5, 'multiplier ' + (a.ci95[1] - a.estimate) / a.se);
  // identical estimates: B = 0, df infinite, the normal quantile 1.959964
  const b = md._rubinsRules([0.25, 0.25, 0.25].map((q) => ({ estimate: q, se: 0.05 })));
  assert.equal(b.df, Infinity); assert.ok(Math.abs((b.ci95[1] - b.estimate) / b.se - 1.959964) < 1e-5);
  assert.ok(Math.abs(b.se - 0.05) < 1e-15);
  // nearly identical estimates (B at rounding level): still the normal quantile, no failure
  const c = md._rubinsRules([0.2, 0.2, 0.2].map((q) => ({ estimate: q, se: 0.05 })));
  assert.ok(Math.abs((c.ci95[1] - c.estimate) / c.se - 1.959964) < 1e-5);
  // one analysis has no between-imputation variance to estimate
  assert.throws(() => md._rubinsRules([{ estimate: 0.2, se: 0.05 }]), /at least 2/);
});

test('RealWorldEvidenceFDA: study design "readiness" and the external control arm refuse', () => {
  const rwe = new RealWorldEvidenceFDA();
  refuses(() => rwe.designRWEStudy({ type: 'effectiveness', endpoint: 'OS' }, { type: 'ehr', size: 50000 }), 'designRWEStudy');
  refuses(() => rwe.constructExternalControlArm({ n: 80 }, [{ n: 4000 }]), 'constructExternalControlArm');
  refuses(() => rwe._assessSubmissionReadiness({}, {}), '_assessSubmissionReadiness');
  refuses(() => rwe._fitPropensityModel({}, {}, 'logistic'), '_fitPropensityModel');
});

const surv = Array.from({ length: 40 }, (_, i) => ({ treatment: i % 2, time: 2 + (i * 7) % 23 + (i % 2) * 3, event: i % 3 === 0 ? 0 : 1, age: 50 + i }));

test('AdvancedSurvivalMethods: joint model and covariate-adjusted RMST refuse; the unadjusted RMST still runs', () => {
  const s = new AdvancedSurvivalMethods();
  refuses(() => s.jointModel([{ id: 1, time: 0, biomarker: 5 }], [{ id: 1, survTime: 10, event: 1 }]), 'jointModel');
  for (const n of ['_fitLongitudinalSubmodel', '_fitSurvivalSubmodel', '_fitJointModel', '_calculateDynamicPredictions', '_adjustedRMST']) refuses(() => s[n]([], 't', 'e', {}, {}), n);
  refuses(() => s.rmstAnalysis(surv, { restrictionTime: 20, covariateAdjustment: true, covariates: ['age'] }), 'rmstAnalysis with covariateAdjustment');
  const r = s.rmstAnalysis(surv, { restrictionTime: 20 });
  assert.ok(Number.isFinite(r.difference.estimate) && Number.isFinite(r.difference.se));
});

test('AdaptiveTrialDesigns: unblinded re-estimation refuses; the blinded variance-ratio rule still runs', () => {
  const a = new AdaptiveTrialDesigns();
  const interim = { n: 100, pooledVariance: 3, observedVariance: 3, observedEffect: 0.3 }, original = { n: 200, assumedVariance: 2, alpha: 0.05, power: 0.8 };
  refuses(() => a.sampleSizeReestimation(interim, original, { blinded: false }), 'unblinded sampleSizeReestimation');
  refuses(() => a._calculateConditionalPower(interim, original), '_calculateConditionalPower');
  refuses(() => a._calculateNForTargetPower(interim, 0.9), '_calculateNForTargetPower');
  // blinded: new N = ceil(N * observed variance / assumed variance) = ceil(200 * 3 / 2) = 300
  assert.equal(a.sampleSizeReestimation(interim, original).reestimatedN, 300);
});
