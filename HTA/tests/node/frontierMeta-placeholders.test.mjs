// Draft #1645 regressions, adapted to current main and kept with the HTA page.
// Main already removed joint-model placeholders and rejects covariate-adjusted RMST.
// The remaining placeholder APIs must refuse; none is called from an HTA screen.
// Rubin pooling remains a calculation and uses Student t on Rubin (1987) degrees of freedom.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { MissingDataMethods, RealWorldEvidenceFDA, AdvancedSurvivalMethods, AdaptiveTrialDesigns } = require('../../src/engine/frontierMeta.js');

const NOT = /not implemented/i;
const refuses = (fn, what) => assert.throws(fn, (e) => { assert.match(e.message, NOT, what + ': ' + e.message); assert.equal(e.notImplemented, true, what); assert.equal(e.code, 'NOT_IMPLEMENTED', what); assert.match(e.message, /No result is returned/); return true; }, what + ' must refuse');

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
  assert.deepEqual(new MissingDataMethods()._assessMissingness([], ['age']), { age: { missing: 0, percent: 0 } });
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

test('AdvancedSurvivalMethods: main removed joint placeholders and rejects adjusted RMST; unadjusted RMST still runs', () => {
  const s = new AdvancedSurvivalMethods();
  assert.equal(s.jointModel, undefined, 'main removed the joint-model placeholder');
  for (const n of ['_fitLongitudinalSubmodel', '_fitSurvivalSubmodel', '_fitJointModel', '_calculateDynamicPredictions', '_adjustedRMST']) assert.equal(s[n], undefined, n + ' was removed on main');
  assert.throws(() => s.rmstAnalysis(surv, { restrictionTime: 20, covariateAdjustment: true, covariates: ['age'] }), NOT);
  const r = s.rmstAnalysis(surv, { restrictionTime: 20 });
  assert.ok(Number.isFinite(r.difference.estimate) && Number.isFinite(r.difference.se));
});

test('AdaptiveTrialDesigns: unblinded re-estimation refuses; the blinded variance-ratio rule still runs', () => {
  const a = new AdaptiveTrialDesigns();
  const interim = { n: 100, pooledVariance: 3, observedVariance: 3, observedEffect: 0.3 }, original = { n: 200, assumedVariance: 2, alpha: 0.05, power: 0.8 };
  refuses(() => a.sampleSizeReestimation(interim, original, { blinded: false }), 'unblinded sampleSizeReestimation');
  refuses(() => a._unblindedSSR(interim, original, 'promising-zone'), '_unblindedSSR');
  refuses(() => a._calculateConditionalPower(interim, original), '_calculateConditionalPower');
  refuses(() => a._calculateNForTargetPower(interim, 0.9), '_calculateNForTargetPower');
  // blinded: new N = ceil(N * observed variance / assumed variance) = ceil(200 * 3 / 2) = 300
  assert.equal(a.sampleSizeReestimation(interim, original).reestimatedN, 300);
});

// Refusal messages and documented availability stay accurate.
import { readFileSync } from 'node:fs';
const messageOf = (fn) => { try { fn(); } catch (e) { return e.message; } return ''; };

test('a refusal says what the old placeholder really did; "made-up numbers" only where numbers were made up', () => {
  const md = new MissingDataMethods();
  // main: _performMI and _controlledImputation returned m copies of the data with nothing imputed; _fitSelectionModel
  // returned {}; _identifyDropoutPatterns returned 70% / 20% / 10% of the row count. None of these is "the same numbers".
  const copies = [messageOf(() => md._performMI([], [], 5)), messageOf(() => md._controlledImputation([], 'y', 't', 'ref', 5, 'J2R'))];
  for (const m of copies) { assert.match(m, NOT); assert.doesNotMatch(m, /made-up|same .*numbers/); assert.match(m, /copies of the data/); assert.match(m, /nothing imputed/); }
  const sel = messageOf(() => md._fitSelectionModel([], 'y', 't', [], 'm', 'heckman'));
  assert.match(sel, NOT); assert.doesNotMatch(sel, /made-up|numbers/); assert.match(sel, /empty object/);
  const drop = messageOf(() => md._identifyDropoutPatterns([], 'd', 't'));
  assert.match(drop, NOT); assert.doesNotMatch(drop, /made-up|same .*numbers/); assert.match(drop, /70%/); assert.match(drop, /20%/); assert.match(drop, /10%/);
  // helpers that did return constants say which
  assert.match(messageOf(() => md._analyzeImputedData([], 'y', 't', 's')), /0\.2.*0\.05/);
  assert.match(messageOf(() => md._completeCase([], 'y', 't')), /0\.22.*0\.05/);
  for (const n of ['_calculateFMI', '_miDiagnostics', '_miSensitivity', '_fitPatternModel', '_applyIdentifyingRestriction', '_combinePatternEstimates', '_interpretPMM', '_analyzeAdjusted',
    '_extractAdjustedEffect', '_extractSelectionParameters', '_testInformativeMissingness', '_analyzeControlledMI', '_summarizeControlledMI']) {
    const m = messageOf(() => md[n]([], 'y', 't', 's', 5, 'x'));
    assert.match(m, NOT, n); assert.doesNotMatch(m, /made-up/, n + ': ' + m);
  }
});

test('the unblinded re-estimation message gives the old placeholder\'s real rule, not "N 450 for any interim data"', () => {
  // main: conditional power 0.65 always; "promising-zone": new N = min(450, maxN or 2 n), so 400 for n = 200 and 450 for
  // n = 300; any other method: new N = n.
  const a = new AdaptiveTrialDesigns();
  const m = messageOf(() => a.sampleSizeReestimation({ n: 100, observedVariance: 3, observedEffect: 0.3 }, { n: 200, assumedVariance: 2 }, { blinded: false }));
  assert.match(m, NOT); assert.doesNotMatch(m, /N 450 for any interim data/);
  assert.match(m, /0\.65/); assert.match(m, /smaller of 450 and/); assert.match(m, /planned/);
});

test('HTA/BENCHMARK_VS_TREEAGE.md does not list the refused methods as validated or fully implemented', () => {
  const lines = readFileSync(new URL('../../BENCHMARK_VS_TREEAGE.md', import.meta.url), 'utf8').split('\n');
  const tableRows = (name) => lines.filter((l) => l.startsWith('|') && l.includes('`' + name + '()`'));
  for (const name of ['multipleImputationIPD', 'patternMixtureModel', 'deltaAdjustment', 'controlledMI', 'constructExternalControlArm', 'designRWEStudy']) {
    const rows = tableRows(name);
    assert.ok(rows.length >= 1, name + ' has a table row');
    for (const r of rows) { assert.doesNotMatch(r, /Validated|✓ FULL/, r); assert.match(r, /not implemented/i, r); }
  }
  // selectionModel() appears twice: the missing-data one (row 302, refused) and an unrelated publication-bias row (14)
  const sm = tableRows('selectionModel').filter((r) => /Diggle/.test(r));
  assert.equal(sm.length, 1); assert.doesNotMatch(sm[0], /Validated/); assert.match(sm[0], /not implemented/i);
  const ssr = tableRows('sampleSizeReestimation');
  assert.equal(ssr.length, 1); assert.match(ssr[0], /unblinded[^|]*not implemented/i);
});


test('Rubin estimate, SE, df and 95% interval agree with R 4.6.0 on eight synthetic cases', () => {
  const cases = [
    [[.1, .3, .5], [.1, .1, .1]],
    [[1, 2, 3, 4, 5], [0, 0, 0, 0, 0]],
    [[-1, 1], [0, 0]],
    [[.25, .25, .25], [.05, .05, .05]],
    [[.2, .2, .2], [.05, .05, .05]],
    [[0, 0, 0], [0, 0, 0]],
    [[-.4, .1, .2, .8], [.1, .3, .2, .4]],
    [[.1, .1001, .1002], [.5, .5, .5]],
  ];
  const rows = readFileSync(new URL('./frontierMeta-rubin-reference.csv', import.meta.url), 'utf8').trim().split(/\r?\n/).slice(1);
  assert.equal(rows.length, cases.length);
  const md = new MissingDataMethods();
  for (const row of rows) {
    const [id, estimate, se, df, lower, upper] = row.split(',').map(v => v === 'Inf' ? Infinity : Number(v));
    const [q, ses] = cases[id - 1];
    const r = md._rubinsRules(q.map((estimate, i) => ({ estimate, se: ses[i] })));
    for (const [got, want] of [[r.estimate, estimate], [r.se, se], [r.ci95[0], lower], [r.ci95[1], upper]]) {
      assert.ok(Math.abs(got - want) < 1e-8, `case ${id}: ${got} vs R ${want}`);
    }
    // At roundoff-level between variance, the engine and R both use the normal limit.
    if (df === Infinity) assert.ok(r.df > 1e6);
    else assert.ok(Math.abs(r.df / df - 1) < 1e-10, `case ${id}: df ${r.df} vs R ${df}`);
  }
});

test('robustness reports only the observed range, without claiming validity', () => {
  assert.deepEqual(new MissingDataMethods()._assessRobustness([{ estimate: -.7 }, { estimate: .2 }]), { min: -.7, max: .2 });
});
