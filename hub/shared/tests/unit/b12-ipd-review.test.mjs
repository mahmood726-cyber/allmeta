// IPD-Meta-Pro review fixes (B12). Loads the page's own scripts (simulated DOM) and checks them against R.
// Set IPD_TEST_PAGE to test another copy of the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../../../../IPD-Meta-Pro/', import.meta.url));
const file = process.env.IPD_TEST_PAGE || path.join(app, 'ipd-meta-pro.html');
const html = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const { page } = createRequire(import.meta.url)(path.join(app, 'tests', 'lane-harness.cjs'));
process.env.IPD_TEST_PAGE = file;
const p = page();
p.run(`var __alerts = []; alert = m => __alerts.push(String(m)); window.alert = alert;`);
const realAvailability = p.run('getBeyondR40MethodAvailability'); // dispatch() below replaces it; test 17 puts it back

const near = (a, b, tol = 1e-6, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} got ${a}, R gives ${b}`);
const call = (code, data) => { p.sandbox.__d = data; return JSON.parse(p.run(`JSON.stringify(${code})`)); };
const el = (id) => p.document.getElementById(id);
// Run what is queued now, once (the page's own start-up timers re-arm themselves)
const runTimers = () => { for (const f of p.timers.splice(0)) f(); };
p.timers.length = 0;
// What a button writes into its pop-up window
const popup = (code) => {
  const made = [];
  const old = p.document.createElement;
  p.document.createElement = () => { const e = { style: {}, classList: { add() {} }, setAttribute() {}, appendChild() {}, querySelector: () => null, remove() {} }; made.push(e); return e; };
  try { p.run(code); runTimers(); } finally { p.document.createElement = old; }
  return made.map(e => e.innerHTML || '').join('\n');
};
const dispatch = (method) => {
  p.run('typeof getBeyondR40MethodAvailability === "function" && (getBeyondR40MethodAvailability = () => ({}))');
  const out = { style: {}, innerHTML: '' };
  const old = p.document.getElementById;
  p.document.getElementById = id => id === 'beyondR40Output' || id === 'beyondR40Results' ? out : old(id);
  try { p.run(`runBeyondR40(${JSON.stringify(method)})`); runTimers(); } finally { p.document.getElementById = old; }
  return out.innerHTML;
};

// Six trials (log hazard ratios and SEs), used below
const yi = [-0.1248132019715506, -0.013405128465418829, -0.4794680694742562, 0.5838027692777582, -0.5856161510009914, -0.5712323342014761];
const se = [0.4869487842900821, 0.3352616384606636, 0.31933362293345496, 0.23918396443017526, 0.36227070171162756, 0.23954647846025612];
const year = [2012, 2008, 2004, 2014, 2006, 2011];
const vi = se.map(s => s * s);
const setResults = (y, s, extra = {}) => call(`(APP.results = __d, 1)`, {
  studies: y.map((e, i) => ({ study: 'T' + i, effect: e, se: s[i], variance: s[i] * s[i], n: 75, events: 20, p: undefined })),
  pooled: { pooled: 0.437948851775, se: 0.08, ci_lower: 0.1, ci_upper: 0.8, pValue: 0.01, tau2: 0.1, I2: 30, k: y.length, ...extra },
  outcomeType: 'survival',
});

test('1: no statistic is written into the page before an analysis', () => {
  for (const id of ['globalConsistency', 'consistencyQ', 'consistencyP', 'bayesMean', 'bayesMedian', 'bayesCrI', 'bayesProb', 'bayesDIC', 'bayesRhat', 'bayesESS', 'bayesGeweke', 'metaregR2', 'metaregTau2', 'metaregQM', 'networkNodes', 'networkEdges']) {
    const m = html.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`));
    assert.ok(m, id);
    assert.ok(['-', 'Not computed'].includes(m[1].trim()), `${id} shows ${m[1]}`);
  }
  assert.ok(!html.includes('QM (p=0.015)'));
  for (const m of ['generatePseudoIPD', 'calibrationHierarchy']) {
    setResults(yi, se);
    p.run(`APP.data = [0,1,2,3,4,5].flatMap(s => Array.from({length: 20}, (_, i) => ({study_id: 'T'+s, treatment: i % 2, event: i % 3 ? 0 : 1, time: 1 + i, age: 50 + i})))`);
    assert.match(dispatch(m), /Not computed/, m);
  }
});

test('2: a blank, negative or text survival time is refused; 0 is kept', () => {
  const rows = () => ['A', 'B', 'C'].flatMap((study, s) => Array.from({ length: 24 }, (_, i) => ({ study, treatment: i % 2, event: Math.floor(i / 2) % 3 === 0 ? 1 : 0, time: 1 + i + s })));
  assert.ok(p.analyse(rows(), 'survival').results);
  for (const bad of [null, undefined, '', ' ', -1, 'x', NaN]) {
    const d = rows(); d[4].time = bad;
    const o = p.analyse(d, 'survival');
    assert.equal(o.results, null, 'accepted ' + String(bad));
    assert.ok(o.notes.some(n => /row 5\b/.test(n[0]) && /time/.test(n[0])), JSON.stringify(o.notes));
  }
  const d = rows(); d[4].time = 0;
  assert.ok(p.analyse(d, 'survival').results);
});

// d <- expand.grid(i=0:29, s=0:3); d$trt <- d$i%%2; d$time <- 1+((d$i*7+d$s*5)%%29)+d$trt*d$s; d$event <- ifelse((d$i*3+d$s)%%4==0,0,1)
const rmstRows = [0, 1, 2, 3].flatMap(s => Array.from({ length: 30 }, (_, i) => ({ study_id: 'T' + s, trt: i % 2, time: 1 + ((i * 7 + s * 5) % 29) + (i % 2) * s, event: (i * 3 + s) % 4 === 0 ? 0 : 1 })));
test('3: RMST standard error and the average over trials match R', () => {
  // summary(survfit(Surv(time,event)~1, d[s==0 & trt==1,]), rmean=22)$table
  const r = call(`computeRMSTFromRecords(__d, 22, 'time', 'event')`, rmstRows.filter(d => d.study_id === 'T0' && d.trt === 1));
  near(r.rmst, 11.266666667); near(Math.sqrt(r.variance), 1.949282869);
  // difference per trial, then rma(diff, sei=se, method="REML"): 2.864790743, se 3.301421171
  p.sandbox.__d = rmstRows;
  p.run(`APP.data = __d; APP.config.studyVar = 'study_id'; APP.config.treatmentVar = 'trt'; APP.config.timeVar = 'time'; APP.config.eventVar = 'event'; confLevel = 0.95`);
  for (const [id, v] of Object.entries({ varStudy: 'study_id', varTreatment: 'trt', varTime: 'time', varEvent: 'event' })) el(id).value = v;
  const out = popup('runRMSTAnalysis()') + JSON.stringify(p.run('__notes'));
  assert.match(out, /22\.00|22\b/, out.slice(0, 300));
  assert.match(out, /2\.865/, out.slice(0, 600));
});

test('3b: RMST reads the study column chosen on the page and refuses a row with no study', () => {
  // the PR's own rows, columns renamed, RMST clicked before the main analysis (APP.config still names the old columns)
  // survRM2::rmst2 per trial at tau 22, then rma(diff, sei=se, method="REML"): 2.864791, se 3.301421, CI -3.605875 to 9.335457, p 0.3855
  const renamed = rmstRows.map(d => ({ trial: d.study_id, treatment: d.trt, time: d.time, event: d.event }));
  p.sandbox.__d = renamed;
  p.run(`APP.data = __d; APP.config.studyVar = 'study_id'; APP.config.treatmentVar = 'trt'; APP.config.timeVar = undefined; APP.config.eventVar = undefined; __notes = []`);
  for (const [id, v] of Object.entries({ varStudy: 'trial', varTreatment: 'treatment', varTime: 'time', varEvent: 'event' })) el(id).value = v;
  let out = popup('runRMSTAnalysis()');
  assert.match(out, /Average of 4 trials/, out.slice(0, 600));
  assert.match(out, /22\.0/); assert.match(out, /2\.865/); assert.match(out, /-3\.606 to 9\.335/); assert.match(out, /0\.3855/);
  // a row with no trial is not put into a trial called "undefined"
  const gap = renamed.map((d, i) => i === 7 ? { ...d, trial: '' } : d);
  p.sandbox.__d = gap;
  p.run('APP.data = __d; __notes = []');
  out = popup('runRMSTAnalysis()');
  assert.doesNotMatch(out, /RMST Difference/, out.slice(0, 300));
  assert.ok(call('__notes').some(n => /row 8\b/.test(n[0]) && /trial/.test(n[0])), JSON.stringify(call('__notes')));
  assert.match(call(`ipdStratifiedRMST(__d, { studyVar: 'trial', treatmentVar: 'treatment', timeVar: 'time', eventVar: 'event' }).error`, gap), /row 8\b/);
});

test('4: meta-regression matches R; a trial without the number is left out', () => {
  const f = (m) => call(`MetaAnalysis.metaRegression(__d.y, __d.v, __d.x, '${m}')`, { y: yi, v: vi, x: year });
  // rma(yi, sei=se, mods=~x, method="REML"); "FE"; "DL"
  let r = f('REML');
  near(r.slope, 0.08445404801); near(r.seSlope, 0.05234681418); near(r.intercept, -169.87653486, 1e-2); near(r.seIntercept, 105.18384941, 1e-2); near(r.tau2, 0.10490945884, 5e-6); near(r.pValue, 0.10666718, 5e-6);
  // plain Fisher scoring oscillates here (it returned tau2 3.4328, slope -0.3318). rma(yi, vi, mods=~x, method="REML")
  // stops too ("did not converge"); with control=list(stepadj=.5) and optimize() on the REML likelihood: tau2 1.7226052146;
  // rma(..., tau2=1.7226052146): slope -0.3668580699 (se 0.2957682442, z p 0.2148435558), intercept 1.8077212198 (se 1.5558255869)
  const osc = call(`MetaAnalysis.metaRegression(__d.y, __d.v, __d.x, 'REML')`, { y: [-.04, -1.68, .18, 1.85, -.07, -.16, 1.62], v: [10, .1, 10, .1, 1, 10, 10], x: [1, 8, 4, 4, 2, 6, 1] });
  assert.ok(!osc.error, osc.error);
  near(osc.tau2, 1.7226052146, 1e-6, 'tau2'); near(osc.slope, -0.3668580699, 1e-6, 'slope'); near(osc.seSlope, 0.2957682442, 1e-6, 'se');
  near(osc.pValue, 0.2148435558, 1e-6, 'p'); near(osc.intercept, 1.8077212198, 1e-6); near(osc.seIntercept, 1.5558255869, 1e-6);
  // REML on its bound: the likelihood is highest at tau2 0 (score -4.42 there). rma(..., method="REML") gives tau2 2.8e-6
  // (6e-13 with threshold=1e-12); rma(..., tau2=0): slope 0.1285489834 (se 0.1057496783, p 0.2241385074), intercept -1.9016451017 (se 0.0980399406)
  const bound = call(`MetaAnalysis.metaRegression(__d.y, __d.v, __d.x, 'REML')`, { y: [-1.91, -1.74, .2, -1.65], v: [.01, .1, 1, .1], x: [0, 1, 2, 3] });
  assert.ok(!bound.error, bound.error);
  near(bound.tau2, 0, 1e-9, 'tau2'); near(bound.slope, 0.1285489834, 1e-8); near(bound.seSlope, 0.1057496783, 1e-8);
  near(bound.pValue, 0.2241385074, 1e-8); near(bound.intercept, -1.9016451017, 1e-8); near(bound.seIntercept, 0.0980399406, 1e-8);
  r = f('FE'); near(r.slope, 0.09051786607); near(r.seSlope, 0.03486748149); near(r.pValue, 0.00943012);
  r = f('DL'); near(r.slope, 0.0843026); near(r.seSlope, 0.05321532); near(r.tau2, 0.1113628);
  near(call('MetaAnalysis.metaRegressionR2(__d.y, __d.v, 0.10490945884)', { y: yi, v: vi }), 0.3664601, 1e-5);
  assert.ok(f.length && call(`MetaAnalysis.metaRegression([1,2],[1,1],[1,2],'REML')`).error);
  assert.ok(call(`MetaAnalysis.metaRegression([1,2,3],[1,1,1],[5,5,5],'REML')`).error);

  // the button itself: a seventh trial has no year
  setResults([...yi, 5], [...se, 0.2]);
  call(`(APP.data = __d, APP.config.studyVar = 'study_id', 1)`, [...year, ''].flatMap((x, i) => [{ study_id: 'T' + i, year: x }, { study_id: 'T' + i, year: x }]));
  el('metaregType').value = 'mixed';
  p.run(`plotMetaRegressionBubble = function () {}; runMetaRegression('year')`);
  assert.equal(el('metaregR2').textContent, '36.6%');
  assert.equal(el('metaregTau2').textContent, '0.1049');
  assert.match(String(el('metaregQM').textContent), /^2\.60/);
});

test('5: trim-and-fill matches metafor', () => {
  const f = (y, v) => call('PublicationBias.trimAndFill(__d.y, __d.v)', { y, v });
  // BCG: trimfill(rma(yi, vi, method="DL", data=escalc("RR", ..., data=dat.bcg))), yi and vi rounded to 4 places
  let r = f([-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.0120, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173], [.3256, .1946, .4154, .02, .0512, .0069, .2230, .0040, .0564, .0730, .0124, .5325, .0714]);
  assert.equal(r.k0, 1); assert.equal(r.side, 'right'); near(r.adjusted.pooled, -0.6560545784); near(r.adjusted.se, 0.1733889151);
  // trimfill(rma(c(.1,.15,.2,.3,.45,.5,.7,.8,.9,1.1), sei=c(.05,.08,.1,.15,.2,.25,.3,.35,.4,.5), method="DL"))
  const y = [.1, .15, .2, .3, .45, .5, .7, .8, .9, 1.1], v = [.05, .08, .1, .15, .2, .25, .3, .35, .4, .5].map(s => s * s);
  r = f(y, v); assert.equal(r.k0, 5); assert.equal(r.side, 'left'); near(r.adjusted.pooled, 0.1907149704); near(r.adjusted.se, 0.07816453478);
  r = f(y.map(a => -a), v); assert.equal(r.k0, 5); assert.equal(r.side, 'right'); near(r.adjusted.pooled, -0.1907149704);
  // Ties: metafor sorts yi, then rank(abs(yi - beta), ties.method = "first") (metafor 5.2-1 source), so tied distances
  // are NOT averaged. trimfill(rma(c(-1,-1,1,1), c(.1,.1,.1,.1), method="DL"), side="left"): k0 1, beta -0.3333333
  // (same for the inputs in any order)
  // k0 alternating 1, 2, 1, 2: trimfill(rma(y, v, method="DL")) and side="left" stop: "Trim and fill algorithm did not
  // converge."; side="right": k0 0, beta 0.4861355, se 0.2398857. No estimate is offered as settled.
  const ay = [0.2, 0.3, -1.1, 2, 1.8, 0.8], av = [0.01, 10, 10, 1, 10, 0.1];
  for (const side of ['auto', 'left']) {
    r = call(`PublicationBias.trimAndFill(__d.y, __d.v, '${side}')`, { y: ay, v: av });
    assert.match(String(r.error), /not converge/i, side); assert.equal(r.adjusted, undefined); assert.equal(r.k0, undefined);
  }
  r = call(`PublicationBias.trimAndFill(__d.y, __d.v, 'right')`, { y: ay, v: av });
  assert.equal(r.k0, 0); near(r.adjusted.pooled, 0.4861355, 1e-6); near(r.adjusted.se, 0.2398857, 1e-6);
  assert.match(call('runTrimAndFill(__d)', ay.map((e, i) => ({ effect: e, se: Math.sqrt(av[i]) }))).message, /not converge/i);
  for (const yy of [[-1, -1, 1, 1], [1, 1, -1, -1], [1, -1, 1, -1]]) {
    r = call("PublicationBias.trimAndFill(__d, [.1, .1, .1, .1], 'left')", yy);
    assert.equal(r.k0, 1); near(r.adjusted.pooled, -1 / 3);
  }
});

test('6: excess significance matches metafor tes', () => {
  // ten trials, yi -0.4776, vi 0.1079: tes(test="chi2", alternative="greater"): O 0, E 3.068, p 0.982
  setResults(Array(10).fill(-0.4776), Array(10).fill(Math.sqrt(0.1079)), { pooled: -0.4776 });
  let out = popup('runExcessSignificanceTest()');
  assert.match(out, /No excess/); assert.match(out, />3\.1</); assert.match(out, />0\.982</);
  // O 8, E 3.8788, p 0.003740913
  setResults([.1, .5, .6, .55, .7, .62, .2, .58, .9, .66], [.04, .06, .08, .07, .1, .09, .03, .08, .15, .1].map(Math.sqrt));
  out = popup('runExcessSignificanceTest()');
  assert.match(out, /More significant studies than expected/); assert.match(out, />8</); assert.match(out, />3\.9</); assert.match(out, />0\.004</);
  // BCG rounded as in test 5: tes(yi, vi, test="chi2") uses the fixed-effect estimate: theta -0.4321372401, O 8, E 6.1121541909, p 0.1470758029
  const by = [-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.0120, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173];
  const bv = [.3256, .1946, .4154, .02, .0512, .0069, .2230, .0040, .0564, .0730, .0124, .5325, .0714];
  setResults(by, bv.map(Math.sqrt), { pooled: -0.7145 });
  out = popup('runExcessSignificanceTest()');
  assert.match(out, />8</); assert.match(out, />6\.1</); assert.match(out, />0\.147</); assert.match(out, /-0\.432/);
  // every trial is expected to be significant (E = k = 10): tes(rep(1.2,10), sei=rep(.1,10), test="chi2") stops with
  // "elements of 'p' must be in (0,1)"; the test is undefined, so neither a P-value nor "No excess" may be shown
  setResults(Array(10).fill(1.2), Array(10).fill(0.1), { pooled: 1.2 });
  out = popup('runExcessSignificanceTest()');
  assert.doesNotMatch(out, /NaN|Infinity|No excess/, out);
  assert.match(out, /Not computed/); assert.match(out, /expected/i);
  const t = call('ipdExcessSignificance(__d, 1.2)', Array(10).fill(0).map(() => ({ effect: 1.2, se: 0.1 })));
  assert.equal(t.pValue, null); assert.match(t.notComputed, /expected/);
});

test('7: Smart Interpretation uses the interval of the main result', () => {
  setResults(yi, se, { pooled: -0.2, se: 0.05, ci_lower: -0.7, ci_upper: 0.3 });
  const t = JSON.stringify(call(`SmartInterpretation.generate(APP.results, {outcomeType: 'survival', effectMeasure: 'HR'})`));
  assert.match(t, /0\.50/); assert.match(t, /1\.35/);
});

test('8: sequential analysis is refused without an effect chosen in advance', () => {
  // A required size taken from the same data's effect and SE makes N/RIS = (z/2.80)^2 whatever the n.
  setResults([-0.3, -0.2, -0.25, -0.22], [0.2, 0.2, 0.2, 0.2]);
  p.run('var __seq = null; displaySequentialResults = r => { __seq = r; }; __notes = []; runSequentialAnalysis()');
  runTimers();
  assert.equal(call('__seq'), null);
  assert.ok(call('__notes').some(n => /Not computed/.test(n[0])));
  assert.match(dispatch('trialSequentialAnalysis'), /Not computed/);
});

test('9: IPD and published data are never split from the same trials', () => {
  setResults(yi, se);
  p.run('APP.aggregateData = []');
  assert.match(dispatch('ipdADSynthesis'), /Not computed/);
  p.run(`var __got = null, __realSynthesis = BeyondR40.ipdADSynthesis; BeyondR40.ipdADSynthesis = (a, b) => { __got = [a, b]; return {}; }; APP.aggregateData = [{ study: 'Pub', effect: 0.3, se: 0.2, variance: 0.04, measure: 'HR' }]; APP.analysisSettings = { outcomeType: 'survival' }`);
  dispatch('ipdADSynthesis');
  const [ipd, ad] = call('__got');
  assert.equal(ipd.length, 6);
  assert.deepEqual(ad, [{ study: 'Pub', yi: 0.3, vi: 0.04 }]);
  p.run('BeyondR40.ipdADSynthesis = __realSynthesis');
});

test('9b: a published trial that is also in the patient data is refused, unless it replaces it', () => {
  // IPD A 0 (var .04) and B .4 (var .04); published B again. Counted twice the page gave 3 studies, 0.2667 [0.0053, 0.5280].
  const ipdRes = { studies: [{ study: 'A', effect: 0, se: 0.2, variance: 0.04 }, { study: 'B', effect: 0.4, se: 0.2, variance: 0.04 }],
    pooled: { pooled: 0.2, se: 0.2, ci_lower: -0.19, ci_upper: 0.59, pValue: 0.3, tau2: 0, I2: 0, k: 2 }, outcomeType: 'binary' };
  call('(APP.results = __d, APP.aggregateData = [], __notes = [], APP.analysisSettings = { outcomeType: "binary" }, 1)', ipdRes);
  p.run('addAggregateData("B", .4, .2, 100, null, { measure: "OR" })');
  let out = dispatch('ipdADSynthesis');
  assert.match(out, /Not computed/, out); assert.match(out, /\bB\b/); assert.doesNotMatch(out, /0\.2666|0\.267/);
  // the same identifier written differently is the same trial
  call('(APP.aggregateData = [], 1)'); p.run('addAggregateData(" b ", .4, .2, 100, null, { measure: "OR" })');
  assert.match(dispatch('ipdADSynthesis'), /Not computed/);
  // a published trial listed twice is refused; entering it again in the dialog replaces the earlier entry
  call('(APP.aggregateData = [{ study: "C", effect: .1, se: .2, variance: .04, measure: "OR" }, { study: "C", effect: .1, se: .2, variance: .04, measure: "OR" }], 1)');
  assert.match(dispatch('ipdADSynthesis'), /Not computed.*\bC\b/s);
  call('(APP.aggregateData = [], 1)'); p.run('addAggregateData("C", .1, .2, 100, null, { measure: "OR" }); addAggregateData("C", .3, .2, 100, null, { measure: "OR" })');
  assert.deepEqual(call('APP.aggregateData.map(a => [a.study, a.effect])'), [['C', 0.3]]);
  // the synthesis itself refuses an overlap whoever calls it
  assert.match(call(`BeyondR40.ipdADSynthesis([{study:'A',yi:0,vi:.04},{study:'B',yi:.4,vi:.04}], [{study:'B',yi:.4,vi:.04}]).error`), /\bB\b/);
  // as the refusal says: enter B again with the box ticked; it replaces B's patient data: A (IPD) + B (published) = 2
  call('(APP.aggregateData = [], 1)'); p.run('addAggregateData("B", .4, .2, 100, null, { measure: "OR" })');
  assert.match(dispatch('ipdADSynthesis'), /use these published numbers in place of its patient data/);
  p.run('addAggregateData("B", .4, .2, 100, null, { replacesIPD: true, measure: "OR" })');
  assert.equal(call('APP.aggregateData.length'), 1);
  out = dispatch('ipdADSynthesis');
  assert.doesNotMatch(out, /Not computed/, out);
  assert.match(out, /&quot;total&quot;: 2|"total": 2/, out); assert.match(out, /&quot;ipd&quot;: 1|"ipd": 1/);
  // the yes/no button runs the same check
  p.sandbox.__d = ['A', 'B'].flatMap((study, s) => Array.from({ length: 24 }, (_, i) => ({ study, treatment: i % 2, event: Math.floor(i / 2) % 3 === 0 ? 1 : 0, time: 1 + i })));
  p.run(`APP.data = __d; APP.aggregateData = []; __notes = []; addAggregateData("A", .1, .3, 50, null, { measure: "OR" })`);
  for (const [id, v] of Object.entries({ varStudy: 'study', varTreatment: 'treatment', varEvent: 'event', outcomeType: 'binary' })) el(id).value = v;
  p.run('__notes = []; runCombinedIPDADAnalysis()');
  assert.ok(call('__notes').some(n => /Not computed/.test(n[0]) && /\bA\b/.test(n[0])), JSON.stringify(call('__notes')));
});

test('9c: published data on another scale, or with no usable uncertainty, are refused by name', () => {
  const ipdRes = { studies: [{ study: 'A', effect: 0, se: 0.2, variance: 0.04 }, { study: 'B', effect: 0.4, se: 0.2, variance: 0.04 }],
    pooled: { pooled: 0.2, se: 0.2, ci_lower: -0.19, ci_upper: 0.59, pValue: 0.3, tau2: 0, I2: 0, k: 2 }, outcomeType: 'survival' };
  call('(APP.results = __d, APP.aggregateData = [], __notes = [], APP.analysisSettings = { outcomeType: "survival", effectMeasure: "HR" }, 1)', ipdRes);
  // a mean difference pooled with log hazard ratios
  p.run('addAggregateData("P", .3, .1, 100, null, { measure: "MD" })');
  let out = dispatch('ipdADSynthesis');
  assert.match(out, /Not computed/, out); assert.match(out, /\bP\b/); assert.match(out, /MD/); assert.match(out, /HR/);
  // no measure recorded: not assumed
  call('(APP.aggregateData = [{ study: "Q", effect: .3, se: .1, variance: .01 }], 1)');
  assert.match(dispatch('ipdADSynthesis'), /Not computed.*\bQ\b/s);
  // same measure runs
  call('(APP.aggregateData = [], 1)'); p.run('addAggregateData("P", .3, .1, 100, null, { measure: "HR" })');
  assert.doesNotMatch(dispatch('ipdADSynthesis'), /Not computed/);
  // an SE of 0, below 0 or not a number is refused when entered, and never floored to 1e-10 in the synthesis
  for (const bad of [0, -0.1, NaN, Infinity]) {
    call('(APP.aggregateData = [], __notes = [], 1)');
    p.sandbox.__bad = bad;
    p.run('addAggregateData("Z", .3, __bad, 100, null, { measure: "HR" })');
    assert.equal(call('APP.aggregateData.length'), 0, 'accepted SE ' + bad);
    assert.ok(call('__notes').some(n => /\bZ\b/.test(n[0]) && /standard error/i.test(n[0])), JSON.stringify(call('__notes')));
  }
  call('(APP.aggregateData = [{ study: "Z", effect: .3, se: 0, variance: 0, measure: "HR" }], 1)');
  out = dispatch('ipdADSynthesis');
  assert.match(out, /Not computed.*\bZ\b/s, out); assert.match(out, /standard error/i);
  assert.match(call(`BeyondR40.ipdADSynthesis([{study:'A',yi:0,vi:.04},{study:'B',yi:.4,vi:.04}], [{study:'Z',yi:.3,vi:0}]).error`), /\bZ\b/);
  // the yes/no button: its patient data give log odds ratios, so a published HR is refused
  p.sandbox.__d = ['A', 'B'].flatMap((study, s) => Array.from({ length: 24 }, (_, i) => ({ study, treatment: i % 2, event: Math.floor(i / 2) % 3 === 0 ? 1 : 0, time: 1 + i })));
  p.run('APP.data = __d; APP.aggregateData = []; addAggregateData("C", .1, .3, 50, null, { measure: "HR" })');
  for (const [id, v] of Object.entries({ varStudy: 'study', varTreatment: 'treatment', varEvent: 'event', outcomeType: 'binary' })) el(id).value = v;
  p.run('__notes = []; runCombinedIPDADAnalysis()');
  assert.ok(call('__notes').some(n => /Not computed/.test(n[0]) && /\bC\b/.test(n[0]) && /HR/.test(n[0])), JSON.stringify(call('__notes')));
  // without patient data the published measure is used and kept on its own scale: two MD studies -2 (SE .2) pool to
  // MD -2 (REML tau2 0, SE .1414): -2.00 (-2.28 to -1.72); it used to print "Pooled ratio 0.14"
  p.run('APP.data = []; APP.aggregateData = []; addAggregateData("M1", -2, .2, 50, null, { measure: "MD" }); addAggregateData("M2", -2, .2, 50, null, { measure: "MD" }); __notes = []; runCombinedIPDADAnalysis()');
  const msg = call('__notes').map(n => n[0]).join(' | ');
  assert.match(msg, /Pooled MD[^:]*: -2\.00 \(-2\.28 to -1\.72\)/, msg); assert.doesNotMatch(msg, /0\.14|ratio/i, msg);
  // ratio measures are shown as ratios: two log HR 0.3 -> HR 1.35
  p.run('APP.aggregateData = []; addAggregateData("H1", .3, .2, 50, null, { measure: "HR" }); addAggregateData("H2", .3, .2, 50, null, { measure: "HR" }); __notes = []; runCombinedIPDADAnalysis()');
  assert.match(call('__notes').map(n => n[0]).join(' | '), /Pooled HR[^:]*: 1\.35 \(1\.02 to 1\.78\)/);
  // the dialog asks for the measure
  assert.match(p.run('String(showAddAggregateDataModal)'), /id="adMeasure"/);
  // its effect box says log only for ratios
  assert.match(call("ipdPublishedEffectLabel('HR')"), /^Log effect \(log HR/); assert.match(call("ipdPublishedEffectLabel('OR')"), /^Log effect/);
  for (const m of ['MD', 'SMD', 'RD']) assert.match(call(`ipdPublishedEffectLabel('${m}')`), /not logged/);
  assert.doesNotMatch(p.run('String(showAddAggregateDataModal)'), /Log Effect \(log OR, log HR, etc\.\)/);
});

test('10: model averaging uses maximum likelihood fits', () => {
  // rma(yi, sei=se, method="ML"): tau2 0.1294112, ll -3.7633567; with mean 0: optimize gives tau2 0.1501930877, ll -4.1685703
  const st = yi.map((y, i) => ({ yi: y, vi: vi[i] }));
  p.run(`var __ll = []; { const f = BeyondR40._logLikelihood; BeyondR40._logLikelihood = function (s, m, t) { const x = f.call(this, s, m, t); __ll.push([m, t, x]); return x; }; }`);
  const r = call(`BeyondR40.bayesianModelAveraging(__d)`, st);
  assert.ok(r);
  const ll = call('__ll');
  const best = (f) => ll.filter(f).reduce((a, b) => b[2] > a[2] ? b : a, [0, 0, -Infinity]);
  const h0 = best(x => x[0] === 0), h1 = best(() => true);
  near(h0[1], 0.1501930877, 1e-5); near(h0[2], -4.1685703, 1e-6); near(h1[1], 0.1294112, 1e-5); near(h1[2], -3.7633567, 1e-6);
});

test('11: numbers the page cannot support are refused', () => {
  const st = yi.map((y, i) => ({ yi: y, vi: vi[i] }));
  assert.match(call('BeyondR40.threeParamSelectionModel(__d)', st).error, /Not computed/);
  assert.match(call('BeyondR40.automatedGRADE({ pooled: 0.1, se: 0.1, k: 5 })').error, /Not rated/);
  const r = call('BeyondR40.robustBayesianMA(__d)', st);
  assert.doesNotMatch(JSON.stringify(r), /NaN/);
  assert.ok(!r.error, r.error);
});

test('12: power with differences between trials matches R', () => {
  // e=.3; s=sqrt(1/sum(1/(se^2+.1))); s0=sqrt(1/sum(1/se^2)); pw=function(s) pnorm(e/s-1.959964)+pnorm(-e/s-1.959964)
  // pw(s) 0.3723758743; pw(s0) 0.6797600376; studies for 80%: ceiling(17.6389)
  for (const e of [0.3, -0.3]) {
    const r = call(`BeyondR40.heterogeneityPower(${e}, 0.1836023306, 0.1, 6, 0.05, 0.1236106266)`);
    const t = JSON.stringify(r);
    assert.match(t, /"?0?\.?372|37\.2/, t); assert.match(t, /0?\.680|68\.0|0\.6797/, t); assert.match(t, /\b18\b/, t);
  }
});

test('13: the IPD and published data button runs, for yes/no outcomes only', () => {
  assert.doesNotMatch(html, /MetaAnalysis\.randomEffects\(/);
  const body = p.run('String(runCombinedIPDADAnalysis)');
  assert.match(body, /outcomeType !== 'binary'/); assert.match(body, /ipdMainInputIssues/);
  // a trial with fewer than 5 patients in an arm is named when it is left out
  p.sandbox.__d = ['A', 'B', 'C'].flatMap((study, s) => Array.from({ length: s === 2 ? 6 : 24 }, (_, i) => ({ study, treatment: i % 2, event: Math.floor(i / 2) % 3 === 0 ? 1 : 0, time: 1 + i })));
  p.run(`APP.data = __d; APP.aggregateData = []; __notes = []`);
  for (const [id, v] of Object.entries({ varStudy: 'study', varTreatment: 'treatment', varEvent: 'event', outcomeType: 'binary' })) el(id).value = v;
  p.run('runCombinedIPDADAnalysis()');
  assert.ok(call('__notes').some(n => /Left out.*\bC\b/.test(n[0]) && /Pooled OR/.test(n[0])), JSON.stringify(call('__notes')));
});

test('14: unlinked toolbar buttons do not say Run analysis first', () => {
  assert.doesNotMatch(html, /analysisResults\)\s*\{\s*alert\('Run analysis first'\)/);
});

test('15: units and order do not change any result (y*c, v*c^2, x rescaled or shifted, studies permuted)', () => {
  // Each base case is R-checked above or here; every transform must give the equivalent result.
  const rel = (a, b, what, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b), 1e-300), `${what}: ${a} vs ${b}`);
  const perm = [3, 0, 5, 1, 4, 2, 6, 9, 7, 8, 12, 10, 11];
  const P = (a) => perm.filter(i => i < a.length).map(i => a[i]);
  const C = [1e-6, 1e6];
  const mr = (y, v, x, m) => call(`MetaAnalysis.metaRegression(__d.y, __d.v, __d.x, '${m}')`, { y, v, x });
  // meta-regression: the six trials of test 4 (R: REML slope 0.08445404801, FE 0.09051786607, DL 0.0843026);
  // rma(c(1,2,4,3), c(.1,.2,.15,.3), mods=~1:4, method="REML"): tau2 0.7052365703, slope 0.8395750102, se 0.4235007780, p 0.0474273423;
  // FE with v = .1 each: slope 0.8, se 0.1414213562; and the two R-checked hard cases of test 4
  const cases = [[yi, vi, year], [[1, 2, 4, 3], [.1, .2, .15, .3], [1, 2, 3, 4]], [[1, 2, 4, 3], [.1, .1, .1, .1], [1, 2, 3, 4]],
    [[-.04, -1.68, .18, 1.85, -.07, -.16, 1.62], [10, .1, 10, .1, 1, 10, 10], [1, 8, 4, 4, 2, 6, 1]], [[-1.91, -1.74, .2, -1.65], [.01, .1, 1, .1], [0, 1, 2, 3]]];
  let b = mr(...cases[1], 'REML'); near(b.tau2, 0.7052365703, 1e-6); near(b.slope, 0.8395750102, 1e-6); near(b.seSlope, 0.4235007780, 1e-6); near(b.pValue, 0.0474273423, 1e-6);
  b = mr(...cases[2], 'FE'); near(b.slope, 0.8, 1e-9); near(b.seSlope, 0.1414213562, 1e-9);
  for (const [y, v, x] of cases) for (const m of ['REML', 'FE', 'DL']) {
    const base = mr(y, v, x, m);
    assert.ok(!base.error, `${m} ${base.error}`);
    const same = (r, cy, ax, bx, what) => {
      assert.ok(!r.error, `${what}: ${r.error}`);
      rel(r.slope, base.slope * cy / ax, what + ' slope'); rel(r.seSlope, base.seSlope * cy / Math.abs(ax), what + ' se');
      rel(r.intercept, cy * (base.intercept) - r.slope * bx, what + ' intercept');
      assert.ok(Math.abs(r.tau2 - base.tau2 * cy * cy) <= 1e-6 * cy * cy * Math.max(base.tau2, 1e-6 * Math.max(...v)), `${what} tau2 ${r.tau2} vs ${base.tau2 * cy * cy}`);
      assert.ok(Math.abs(r.pValue - base.pValue) <= 1e-6, `${what} p ${r.pValue} vs ${base.pValue}`);
    };
    for (const c of C) same(mr(y.map(a => a * c), v.map(a => a * c * c), x, m), c, 1, 0, `${m} y*${c}`);
    for (const [ax, bx] of [[1e-12, 0], [1e12, 0], [1, 1e6], [1, 1e12], [-3, 7]]) same(mr(y, v, x.map(a => a * ax + bx), m), 1, ax, bx, `${m} x*${ax}+${bx}`);
    same(mr(P(y), P(v), P(x), m), 1, 1, 0, `${m} permuted`);
  }
  // trim-and-fill: BCG (test 5, R: k0 1 right, -0.6560545784) and the ten-study left case (k0 5)
  const tfCases = [[[-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.0120, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173], [.3256, .1946, .4154, .02, .0512, .0069, .2230, .0040, .0564, .0730, .0124, .5325, .0714]],
    [[.1, .15, .2, .3, .45, .5, .7, .8, .9, 1.1], [.05, .08, .1, .15, .2, .25, .3, .35, .4, .5].map(s => s * s)]];
  for (const [y, v] of tfCases) {
    const tf = (yy, vv) => call('PublicationBias.trimAndFill(__d.y, __d.v)', { y: yy, v: vv });
    const base = tf(y, v);
    for (const [c, yy, vv] of [...C.map(c => [c, y.map(a => a * c), v.map(a => a * c * c)]), [1, P(y), P(v)]]) {
      const r = tf(yy, vv);
      assert.equal(r.k0, base.k0, 'k0 ' + c); assert.equal(r.side, base.side);
      rel(r.adjusted.pooled, base.adjusted.pooled * c, 'tf pooled ' + c); rel(r.adjusted.se, base.adjusted.se * c, 'tf se ' + c);
    }
  }
  // RMST: test 3's trials (R: 2.864791, se 3.301421); times * c, rows permuted
  const rm = (rows) => call(`ipdStratifiedRMST(__d, { studyVar: 'study_id', treatmentVar: 'trt', timeVar: 'time', eventVar: 'event' })`, rows);
  const rb = rm(rmstRows); near(rb.difference, 2.864790743, 1e-5); near(rb.se, 3.301421171, 1e-5);
  for (const c of C) {
    const r = rm(rmstRows.map(d => ({ ...d, time: d.time * c })));
    assert.ok(!r.error, r.error); rel(r.tau, rb.tau * c, 'tau'); rel(r.difference, rb.difference * c, 'rmst ' + c); rel(r.se, rb.se * c, 'rmst se ' + c); assert.ok(Math.abs(r.pValue - rb.pValue) < 1e-6);
  }
  const shuffled = rmstRows.map((d, i) => [((i * 37) % 120), d]).sort((a, b) => a[0] - b[0]).map(a => a[1]);
  const rs = rm(shuffled); rel(rs.difference, rb.difference, 'rmst permuted'); rel(rs.se, rb.se, 'rmst se permuted');
  // IPD + published synthesis, four trials: rma(c(0,.4,.1,.7), c(.04,.04,.09,.02), method="REML"): 0.3366160995, se 0.1726213365, tau2 0.0764207096
  const syn = (ipd, ad) => call('BeyondR40.ipdADSynthesis(__d.ipd, __d.ad)', { ipd, ad });
  const ipd0 = [{ study: 'A', yi: 0, vi: .04 }, { study: 'B', yi: .4, vi: .04 }], ad0 = [{ study: 'P', yi: .1, vi: .09 }, { study: 'Q', yi: .7, vi: .02 }];
  const sb = syn(ipd0, ad0);
  near(sb.combined.estimate, 0.3366160995, 1e-6); near(sb.combined.se, 0.1726213365, 1e-6); near(sb.combined.tau2, 0.0764207096, 1e-6);
  const sc = (s, c) => s.map(a => ({ ...a, yi: a.yi * c, vi: a.vi * c * c }));
  for (const c of C) {
    const r = syn(sc(ipd0, c), sc(ad0, c));
    assert.ok(!r.error, r.error);
    rel(r.combined.estimate, sb.combined.estimate * c, 'syn est ' + c); rel(r.combined.se, sb.combined.se * c, 'syn se ' + c); rel(r.combined.tau2, sb.combined.tau2 * c * c, 'syn tau2 ' + c);
    rel(r.informationContribution.ipd, sb.informationContribution.ipd, 'syn share ' + c);
  }
  const sp = syn([ipd0[1], ipd0[0]], [ad0[1], ad0[0]]); rel(sp.combined.estimate, sb.combined.estimate, 'syn permuted'); rel(sp.combined.se, sb.combined.se, 'syn se permuted');
  // excess significance (test 6, BCG: O 8, E 6.1121541909, p 0.1470758029)
  const es = (y, s) => call('ipdExcessSignificance(__d.st, MetaAnalysis.fixedEffect(__d.y, __d.v).pooled)', { st: y.map((e, i) => ({ effect: e, se: s[i] })), y, v: s.map(a => a * a) });
  const by = tfCases[0][0], bs = tfCases[0][1].map(Math.sqrt);
  const eb = es(by, bs); assert.equal(eb.observed, 8); near(eb.expected, 6.1121541909, 1e-4); near(eb.pValue, 0.1470758029, 1e-4);
  for (const [y, s] of [...C.map(c => [by.map(a => a * c), bs.map(a => a * c)]), [P(by), P(bs)]]) {
    const r = es(y, s); assert.equal(r.observed, eb.observed); rel(r.expected, eb.expected, 'E'); rel(r.pValue, eb.pValue, 'p');
  }
});

test('16: a study with a variance near 0 next to ordinary ones, and x far from 0', () => {
  // References: R where R is stable, otherwise exact (mpmath, 60 digits; R loses the digits at vi 1e-16:
  // C = sum w - sum w^2 / sum w cancels). R: rma(c(0,.3), c(v1,.01), method="REML"): tau2 0.04, 0.1333333333, se 0.1490711985
  const fixed = (y, v, m) => call(`MetaAnalysis.${m}(__d.y, __d.v)`, { y, v });
  const rel = (a, b, what, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-12), `${what}: ${a}, reference ${b}`);
  const ref = {
    '1e-16': { k2: [0.04, 0.1333333333333335, 0.14907119849998599],
      FE: [0, 0.10000000000000311, 9.999999999999967e-09], DL: [0.0796810079901655, 0.44923236586832554, 0.15056518885633197], REML: [0.05351938558628675, 0.42607456487692136, 0.13296641963902503],
      mr: [0.1442953861584753, 0.0397459333473623] },
    '1e-12': { k2: [0.0399999999995, 0.133333333335, 0.1490711985001723],
      FE: [0, 0.10000000003112301, 9.999999999677183e-07], DL: [0.07968100798576837, 0.4492323658667519, 0.15056518885391182], REML: [0.05351938558523744, 0.42607456487765033, 0.1329664196386468],
      mr: [0.14429538615701368, 0.03974593334838027] },
    '1e-8': { k2: [0.039999995, 0.13333335, 0.149071200363375],
      FE: [0, 0.10000031122995778, 9.99999677182696e-05], DL: [0.079680964014412, 0.4492323501306454, 0.15056516465233377], REML: [0.05351937509213636, 0.42607457216708433, 0.13296641585640037],
      mr: [0.14429537154085353, 0.03974594352802123] } };
  // R agrees with these where it is stable: REML (rma, control stepadj .5) 0.0535193856 / 0.4260745629 / 0.1329664185 at 1e-12,
  // FE 0.1 / se 1e-6 at 1e-12, DL 0.0796809123 / 0.4492323045 at 1e-12, meta-regression FE slope 0.1442953871 se 0.0397459333 at 1e-12
  const y6 = [.1, .5, .6, .55, .7, .62], v6 = [.04, .06, .08, .07, .1, .09];
  for (const [e, r] of Object.entries(ref)) {
    const v1 = Number(e);
    const k2 = fixed([0, .3], [v1, .01], 'randomEffectsREML');
    near(k2.tau2, r.k2[0], 1e-8, 'k2 tau2 ' + e); rel(k2.pooled, r.k2[1], 'k2 ' + e); rel(k2.se, r.k2[2], 'k2 se ' + e);
    const vv = [v1, ...v6.slice(1)];
    for (const [m, fn] of [['FE', 'fixedEffect'], ['DL', 'randomEffectsDL'], ['REML', 'randomEffectsREML']]) {
      const o = fixed(y6, vv, fn);
      near(o.tau2, r[m][0], 1e-7, `${m} tau2 ${e}`); rel(o.pooled, r[m][1], `${m} ${e}`); rel(o.se, r[m][2], `${m} se ${e}`);
    }
    // meta-regression on x = 1..6: tau2 0 for REML and DL (exact), slope and SE as FE
    for (const m of ['FE', 'DL', 'REML']) {
      const o = call(`MetaAnalysis.metaRegression(__d.y, __d.v, [1, 2, 3, 4, 5, 6], '${m}')`, { y: y6, v: vv });
      assert.ok(!o.error, `${m} ${e} ${o.error}`); near(o.tau2, 0, 1e-9, `mr ${m} tau2 ${e}`);
      rel(o.slope, r.mr[0], `mr ${m} slope ${e}`, 1e-5); rel(o.seSlope, r.mr[1], `mr ${m} se ${e}`, 1e-5);
    }
    // the same with every unit change: near-zero variance times c^2
    for (const c of [1e-6, 1e6]) {
      const o = fixed(y6.map(a => a * c), vv.map(a => a * c * c), 'randomEffectsREML');
      rel(o.pooled, r.REML[1] * c, `REML ${e} y*${c}`); rel(o.se, r.REML[2] * c, `REML se ${e} y*${c}`);
    }
  }
  // the published MD button with SE 1e-8 and 0.1 (effects 0 and .3): 0.13 (-0.16 to 0.43), not "0.00 (-0.00 to 0.00)"
  p.run('APP.data = []; APP.aggregateData = []; addAggregateData("N1", 0, 1e-8, 50, null, { measure: "MD" }); addAggregateData("N2", .3, .1, 50, null, { measure: "MD" }); __notes = []; runCombinedIPDADAnalysis()');
  assert.match(call('__notes').map(n => n[0]).join(' | '), /Pooled MD[^:]*: 0\.13 \(-0\.16 to 0\.43\)/);
  // x far from 0: x + 1e12 fits (R returns NA there); only the intercept moves. R: rma(c(1,2,4,3), rep(.1,4), mods=~1:4, method="FE"): slope 0.8, se 0.1414213562
  const xs = call(`MetaAnalysis.metaRegression([1, 2, 4, 3], [.1, .1, .1, .1], [1e12 + 1, 1e12 + 2, 1e12 + 3, 1e12 + 4], 'FE')`);
  assert.ok(!xs.error, xs.error); near(xs.slope, 0.8, 1e-9); near(xs.seSlope, 0.1414213562, 1e-9);
  const x0 = call(`MetaAnalysis.metaRegression([1, 2, 4, 3], [.1, .1, .1, .1], [1, 2, 3, 4], 'FE')`);
  rel(xs.intercept, x0.intercept - 0.8 * 1e12, 'intercept moves by slope * shift');
  // a moderator is constant only when its stored values are exactly equal; distinct doubles are data
  assert.match(String(call(`MetaAnalysis.metaRegression([1, 2, 4, 3], [.1, .1, .1, .1], [1e12, 1e12, 1e12, 1e12], 'FE')`).error), /same value/);
  // Codex repro: 2^40 + i/1024 (exact doubles) = the fit on i/1024: slope 819.2, se 144.81547, p 1.54173e-8
  const b40 = call(`MetaAnalysis.metaRegression([1, 2, 4, 3], [.1, .1, .1, .1], [0, 1, 2, 3].map(i => 2 ** 40 + i / 1024), 'FE')`);
  assert.ok(!b40.error, b40.error); near(b40.slope, 819.2, 1e-9); near(b40.seSlope, 144.81546878700493, 1e-9); near(b40.pValue, 1.5417257900279904e-8, 1e-15);
  // property: offset + spread * i, offsets 0, 1e12, 2^40, spreads i/1024 and 1e-10; FE, DL, REML. The requirement is
  // translation invariance on the values actually stored: the fit equals the fit on (x - offset), which is exact here
  // (Sterbenz). Where the stored values all coincide (1e-10 at 1e12 or 2^40) the moderator is constant and refused.
  const yP = [1, 2, 4, 3, 2.5, 5], vP = [.1, .2, .15, .1, .3, .12], iP = [0, 1, 2, 3, 4, 5];
  for (const off of [0, 1e12, 2 ** 40]) for (const sp of [1 / 1024, 1e-10]) for (const m of ['FE', 'DL', 'REML']) {
    const xs = iP.map(i => off + i * sp), what = `${m} offset ${off} spread ${sp}`;
    const got = call(`MetaAnalysis.metaRegression(__d.y, __d.v, __d.x, '${m}')`, { y: yP, v: vP, x: xs });
    if (Math.max(...xs) === Math.min(...xs)) { assert.match(String(got.error), /same value/, what); continue; }
    const ref = call(`MetaAnalysis.metaRegression(__d.y, __d.v, __d.x, '${m}')`, { y: yP, v: vP, x: xs.map(a => a - off) });
    assert.ok(!got.error && !ref.error, `${what}: ${got.error || ref.error}`);
    rel(got.slope, ref.slope, what + ' slope', 1e-8); rel(got.seSlope, ref.seSlope, what + ' se', 1e-8);
    near(got.tau2, ref.tau2, 1e-9 * (1 + ref.tau2), what + ' tau2'); rel(got.pValue, ref.pValue, what + ' p', 1e-7);
  }
});

test('17: with the page own availability check, the buttons reach the paths the dispatch tests check', () => {
  // dispatch() above switches getBeyondR40MethodAvailability off; here it is the page's own
  const real = (method) => {
    const out = { style: {}, innerHTML: '' };
    const old = p.document.getElementById;
    p.document.getElementById = id => id === 'beyondR40Output' || id === 'beyondR40Results' ? out : old(id);
    try { p.run(`runBeyondR40(${JSON.stringify(method)})`); runTimers(); } finally { p.document.getElementById = old; }
    return out.innerHTML;
  };
  p.sandbox.__realAvail = realAvailability; p.run('getBeyondR40MethodAvailability = __realAvail');
  assert.equal(p.run('typeof getBeyondR40MethodAvailability'), 'function');
  assert.doesNotMatch(p.run('String(getBeyondR40MethodAvailability)'), /^\(\) => \(\{\}\)$/);
  const avail = () => call('getBeyondR40MethodAvailability()');
  setResults(yi, se);
  p.run(`APP.data = [0,1,2,3,4,5].flatMap(s => Array.from({length: 20}, (_, i) => ({study_id: 'T'+s, treatment: i % 2, event: i % 3 ? 0 : 1, time: 1 + i, age: 50 + i}))); APP.analysisSettings = { outcomeType: 'survival' }; APP.aggregateData = []`);
  for (const m of ['ipdADSynthesis', 'generatePseudoIPD', 'calibrationHierarchy', 'trialSequentialAnalysis']) {
    const a = avail()[m];
    assert.ok(!a || a.enabled, `${m} is switched off for the user: ${a && a.reason}`);
  }
  assert.match(real('generatePseudoIPD'), /Not computed/);
  assert.match(real('calibrationHierarchy'), /Not computed/);
  assert.match(real('trialSequentialAnalysis'), /Not computed/);
  assert.match(real('ipdADSynthesis'), /Add Published Data/);
  p.run('addAggregateData("T1", .2, .3, 80, null, { measure: "HR" })');
  assert.match(real('ipdADSynthesis'), /Not computed.*\bT1\b/s);
  p.run('APP.aggregateData = []; addAggregateData("Pub", .2, .3, 80, null, { measure: "HR" })');
  const ok = real('ipdADSynthesis');
  assert.doesNotMatch(ok, /Not computed|alert-warning/, ok); assert.match(ok, /&quot;total&quot;: 7|"total": 7/, ok);
});

test('18: the main analysis does not depend on the outcome unit (y*c, v*c^2)', () => {
  // continuous IPD with the outcome in units c: every MD scales by c, its variance by c^2; tau2 by c^2; z and p unchanged.
  // It refused any study variance below an absolute 1e-10 (c = 1e-6 gives variances ~1e-12).
  const rel = (a, b, what, tol) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-300), `${what}: ${a}, reference ${b}`);
  const rowsC = c => ['A', 'B', 'C', 'D', 'E'].flatMap((study, s) => Array.from({ length: 24 + 4 * s }, (_, i) => ({
    study, treatment: i % 2, event: c * (10 + 1.5 * (i % 2) * (1 + s / 3) + ((i * 7 + s * 5) % 11) / 2), time: 1 })));
  const base = p.analyse(rowsC(1), 'continuous').results;
  assert.ok(base && base.pooled, 'base analysis ran');
  for (const c of [1e-6, 1e6]) {
    const r = p.analyse(rowsC(c), 'continuous');
    assert.ok(r.results && r.results.pooled, `c = ${c}: ${JSON.stringify(r.notes).slice(0, 300)}`);
    const a = r.results.pooled, b = base.pooled;
    rel(a.pooled, b.pooled * c, `pooled c=${c}`, 1e-7); rel(a.se, b.se * c, `se c=${c}`, 1e-7);
    near(a.tau2, b.tau2 * c * c, 1e-7 * (b.tau2 * c * c + 1e-300), `tau2 c=${c}`);
    r.results.studies.forEach((st, i) => { rel(st.effect, base.studies[i].effect * c, `study ${i} c=${c}`, 1e-7); rel(st.variance, base.studies[i].variance * c * c, `var ${i} c=${c}`, 1e-7); });
  }
});

test('19: trim-and-fill with equal standard errors: no automatic side (as metafor), explicit sides work', () => {
  // R 4.6.0, metafor: trimfill(rma(c(-1,-1,1,1), rep(.1,4), method="FE")) and method="REML" both stop:
  // "Error in if (res$beta[2] < 0) : missing value where TRUE/FALSE needed" (the sei coefficient is NA, dropped as
  // redundant). side="left": k0 1, -0.3333333 (FE se 0.1414214); side="right": k0 1, 0.3333333.
  // The page read .slope from the regression's {error}, undefined < 0 is false, so it chose 'left' and returned -1/3.
  const y = [-1, -1, 1, 1], v = [.1, .1, .1, .1];
  const r = call('PublicationBias.trimAndFill(__d.y, __d.v)', { y, v });
  assert.match(String(r.error), /Not computed.*same standard error/, JSON.stringify(r));
  assert.equal(r.adjusted, undefined); assert.equal(r.k0, undefined); assert.equal(r.side, null);
  for (const [side, est] of [['left', -1 / 3], ['right', 1 / 3]]) {
    const o = call(`PublicationBias.trimAndFill(__d.y, __d.v, '${side}')`, { y, v });
    assert.equal(o.k0, 1, side); near(o.adjusted.pooled, est, 1e-9, side);
  }
  // the sensitivity summary and the main results panel say so; no adjusted number
  const s = call('runTrimAndFill(__d)', y.map(e => ({ effect: e, se: Math.sqrt(.1) })));
  assert.equal(s.adjustedEffect, null); assert.match(s.message, /same standard error/);
  // the main results panel, through the real analysis: continuous IPD, four trials with the same within-arm data,
  // treatment shifts -1, -1, +1, +1, so the trial MDs are -1, -1, 1, 1 with equal variances. It showed 1 imputed,
  // "-0.33 (-1.43-0.76)".
  const base = [3, 5, 4, 6, 5, 7, 4, 5, 6, 3, 5, 4];
  const o = p.analyse(['A', 'B', 'C', 'D'].flatMap((study, k) => base.flatMap(b => [{ study, treatment: 0, event: b, time: 1 }, { study, treatment: 1, event: b + [-1, -1, 1, 1][k], time: 1 }])), 'continuous');
  runTimers();
  assert.equal(JSON.stringify(o.results.studies.map(st => st.effect)), '[-1,-1,1,1]');
  assert.equal(new Set(o.results.studies.map(st => st.variance)).size, 1);
  const txt = id => p.run(`(document.getElementById(${JSON.stringify(id)}) || {}).textContent`);
  assert.equal(String(txt('imputedStudies')), 'not computed');
  assert.match(String(txt('adjustedEffect')), /Not computed: equal standard errors/);
  assert.doesNotMatch(String(txt('adjustedEffect')), /-0\.33/);
  // one trial with a different SE: the side is chosen again
  const ok = call('PublicationBias.trimAndFill(__d.y, __d.v)', { y, v: [.1, .1, .1, .2] });
  assert.ok(!ok.error && (ok.side === 'left' || ok.side === 'right'), JSON.stringify(ok));
});

test('20: model averaging uses the maximum likelihood tau2 (global, over the whole scale), with and without the mean', () => {
  // _mlFit (added in this PR) searched a quadratic grid up to max (y - mean)^2 and refined only the best cell: for
  // yi 0, 1e-5, 1 and vi 1e-12, 1e-12, 0.025 it returned tau2 0.196 (logL -1.9398) where tau2 2.4e-11 gives +2.4999694.
  // References: exact global maxima (mpmath, 50 digits: dense log scan, every local maximum refined, tau2 = 0 included).
  // R 4.6.0 rma(method="ML") agrees where it finds the global maximum: BCG tau2 0.280035986 mu -0.7112022526
  // ll -12.6652362527; k6 sets tau2 0, ll 11.6170304676 / 7.0118602821 / 2.4066949388. On the repro R stops at the
  // local peak (tau2 0.196171792, ll -1.9397606524). R cannot hold the mean at 0 (intercept=FALSE with no moderators
  // coerces an intercept), so the null fits are exact references only.
  const cases = [{"name": "repro", "y": [0, 1e-05, 1], "v": [1e-12, 1e-12, 0.025], "ml": [2.4000000737492544e-11, 5.00049999751402e-06, 2.4999694467230067], "null": [4.900000195000015e-11, 1.8066222761633537]}, {"name": "bcg", "y": [-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.012, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173], "v": [0.3256, 0.1946, 0.4154, 0.02, 0.0512, 0.0069, 0.223, 0.004, 0.0564, 0.073, 0.0124, 0.5325, 0.0714], "ml": [0.2800359523611235, -0.7112022488784113, -12.665236252691722], "null": [0.8035837940590109, -18.216744036634285]}, {"name": "k6_1e-16", "y": [0.1, 0.5, 0.6, 0.55, 0.7, 0.62], "v": [1e-16, 0.06, 0.08, 0.07, 0.1, 0.09], "ml": [0.0, 0.10000000000000311, 11.617030467563744], "null": [0.19733826635982554, -4.711406520431854]}, {"name": "k6_1e-12", "y": [0.1, 0.5, 0.6, 0.55, 0.7, 0.62], "v": [1e-12, 0.06, 0.08, 0.07, 0.1, 0.09], "ml": [0.0, 0.10000000003112303, 7.011860282059926], "null": [0.19733826636012974, -4.7114065204342594]}, {"name": "k6_1e-8", "y": [0.1, 0.5, 0.6, 0.55, 0.7, 0.62], "v": [1e-08, 0.06, 0.08, 0.07, 0.1, 0.09], "ml": [0.0, 0.1000003112299578, 2.406694938794972], "null": [0.19733826940219915, -4.71140654448511]}];
  const LL = (st, mu, t) => call('BeyondR40._logLikelihood(__d.s, __d.mu, __d.t)', { s: st, mu, t });
  const fitOf = (st, mu) => call(`BeyondR40._mlFit(__d, ${mu === null ? 'null' : mu})`, st);
  for (const c of cases) {
    const st = c.y.map((yi, i) => ({ yi, vi: c.v[i] }));
    for (const [mu, refT, refLL] of [[null, c.ml[0], c.ml[2]], [0, c.null[0], c.null[1]]]) {
      const what = `${c.name} ${mu === null ? 'ML' : 'null'}`;
      const f = fitOf(st, mu), l = LL(st, f.estimate, f.tau2);
      assert.ok(Math.abs(l - refLL) <= 1e-8 * (1 + Math.abs(refLL)), `${what}: logL ${l} at tau2 ${f.tau2}, exact ${refLL} at ${refT}`);
      assert.ok(refT === 0 ? f.tau2 <= 1e-12 * Math.max(...c.v) : Math.abs(f.tau2 - refT) <= 1e-5 * refT, `${what}: tau2 ${f.tau2}, exact ${refT}`);
      if (mu === null) assert.ok(Math.abs(f.estimate - c.ml[1]) <= 1e-7 * (1e-12 + Math.abs(c.ml[1])), `${what}: mean ${f.estimate}, exact ${c.ml[1]}`);
      // property: no point of a 2,000-point log grid over 1e-9 min v .. 1e4 (var y + max v), nor tau2 = 0, is higher
      const my = c.y.reduce((a, b) => a + b, 0) / c.y.length, vy = c.y.reduce((s, a) => s + (a - my) ** 2, 0) / (c.y.length - 1);
      const lo = Math.log(1e-9 * Math.min(...c.v)), hi = Math.log(1e4 * (vy + Math.max(...c.v)));
      const grid = call(`(() => { const st = __d.st, out = []; for (let i = 0; i <= 2000; i++) { const t = Math.exp(__d.lo + (__d.hi - __d.lo) * i / 2000);
        const m = __d.mu === null ? st.reduce((s, x) => s + x.yi / (x.vi + t), 0) / st.reduce((s, x) => s + 1 / (x.vi + t), 0) : __d.mu;
        out.push(BeyondR40._logLikelihood(st, m, t)); } return out; })()`, { st, lo, hi, mu });
      grid.push(LL(st, mu === null ? st.reduce((s, x) => s + x.yi / x.vi, 0) / st.reduce((s, x) => s + 1 / x.vi, 0) : 0, 0));
      const worse = grid.findIndex(g => g > l + 1e-9 * (1 + Math.abs(l)));
      assert.equal(worse, -1, `${what}: grid point ${worse} has logL ${grid[worse]} above the fit ${l}`);
      // order and units: permuted studies, y*c with v*c^2 (logL shifts by -k log c)
      const perm = st.map((_, i) => st[(i * 2 + 1) % st.length]);
      if (new Set(perm).size === st.length) { const g = fitOf(perm, mu); assert.ok(Math.abs(LL(perm, g.estimate, g.tau2) - l) <= 1e-9 * (1 + Math.abs(l)), what + ' permuted'); }
      for (const k of [1e-3, 1e3]) {
        const sc = st.map(s => ({ yi: s.yi * k, vi: s.vi * k * k })), g = fitOf(sc, mu === null ? null : 0);
        assert.ok(Math.abs(g.tau2 - f.tau2 * k * k) <= 1e-5 * f.tau2 * k * k + 1e-12 * Math.max(...c.v) * k * k, `${what} x${k}: tau2 ${g.tau2} vs ${f.tau2 * k * k}`);
        assert.ok(Math.abs(LL(sc, g.estimate, g.tau2) - (l - st.length * Math.log(k))) <= 1e-8 * (1 + Math.abs(l)), `${what} x${k}: logL`);
      }
    }
  }
  // downstream: the BIC model likelihoods use these fits (repro: H1_RE -2 ll + 2 log 3, H0_RE -2 ll + log 3)
  const st = cases[0].y.map((yi, i) => ({ yi, vi: cases[0].v[i] }));
  const bma = call('BeyondR40.bayesianModelAveraging(__d)', st);
  const bic = m => bma.modelProbabilities.find(x => x.model === m).bic;
  assert.ok(Math.abs(bic('H1_RE') - (-2 * cases[0].ml[2] + 2 * Math.log(3))) < 1e-6, 'H1_RE bic ' + bic('H1_RE'));
  assert.ok(Math.abs(bic('H0_RE') - (-2 * cases[0].null[1] + Math.log(3))) < 1e-6, 'H0_RE bic ' + bic('H0_RE'));
});

test('21: a trim-and-fill refusal says which reason applies', () => {
  // equal SEs (metafor stops: no slope), too few trials for the side regression, k0 alternating (no convergence)
  const base = [3, 5, 4, 6, 5, 7, 4, 5, 6, 3, 5, 4];
  const panel = (shifts, spread) => {
    p.analyse(shifts.flatMap((d, k) => base.flatMap((b, i) => [{ study: 'S' + k, treatment: 0, event: b * spread[k], time: 1 }, { study: 'S' + k, treatment: 1, event: b * spread[k] + d, time: 1 }])), 'continuous');
    runTimers();
    return [String(p.run("document.getElementById('imputedStudies').textContent")), String(p.run("document.getElementById('adjustedEffect').textContent"))];
  };
  let [n, a] = panel([-1, -1, 1, 1], [1, 1, 1, 1]);
  assert.equal(n, 'not computed'); assert.match(a, /equal standard errors/);
  // two trials: the regression on the SE needs three
  const two = call('PublicationBias.trimAndFill([0, 1], [.1, .2])');
  assert.match(String(two.error), /Not computed/); assert.doesNotMatch(String(two.error), /same standard error/);
  [n, a] = panel([0, 1], [1, 2]);
  assert.equal(n, 'not computed'); assert.match(a, /too few trials/i); assert.doesNotMatch(a, /equal standard errors/);
  // k0 alternating (test 5's set): "not converged"
  const ay = [0.2, 0.3, -1.1, 2, 1.8, 0.8], av = [0.01, 10, 10, 1, 10, 0.1];
  const keep = p.run('PublicationBias.trimAndFill');
  p.sandbox.__ay = ay; p.sandbox.__av = av;
  p.run('var __tfReal = PublicationBias.trimAndFill; PublicationBias.trimAndFill = (e, v, s) => __tfReal(__ay, __av, s);');
  try { [n, a] = panel([-1, -1, 1, 1], [1, 1, 1, 1]); } finally { p.run('PublicationBias.trimAndFill = __tfReal'); }
  assert.equal(n, 'not converged'); assert.match(a, /did not converge/); assert.doesNotMatch(a, /equal standard errors/);
  assert.equal(p.run('PublicationBias.trimAndFill'), keep);
});

test('22: minimum numbers of trials follow metafor, direct and through the buttons', () => {
  // R 4.6.0 / metafor, boundary cases (y 0, 1; v .1, .2; x 0, 1 / y 0, 1, .4; v .1, .2, .15; x 0, 1, 2):
  //  rma(y, v, mods=~x, method="FE") k = 2 = p: b0 0, b1 1, se1 0.5477225575 (= sqrt(.3)); DL / REML k = 2: "Number of
  //  parameters to be estimated is larger than the number of observations"; k = 3: FE b1 0.2380952381 se 0.2488066758,
  //  DL and REML b1 0.215625 se 0.4336925094 (tau2 0.251667)
  //  trimfill(rma(y, v, method="DL")): k = 1 "Stopped because k = 1" (any side); k = 2 auto: stops (side regression is
  //  DL with k = p); side="left": k0 1, 0, se 0.5176205507; side="right": k0 0, 0.45, se 0.4974937186;
  //  k = 3 auto = left: k0 2, 0, se 0.3058613985; right: k0 0, 0.3993938653, se 0.2834071053
  //  rma(.3, .1) (FE / DL / REML): 0.3, se 0.3162278, tau2 0
  const mr = (y, v, x, m) => call(`MetaAnalysis.metaRegression(__d.y, __d.v, __d.x, '${m}')`, { y, v, x });
  const y2 = [0, 1], v2 = [.1, .2], y3 = [0, 1, .4], v3 = [.1, .2, .15];
  let r = mr(y2, v2, [0, 1], 'FE');
  assert.ok(!r.error, r.error); near(r.slope, 1, 1e-12); near(r.seSlope, Math.sqrt(.3), 1e-12); near(r.intercept, 0, 1e-12); near(r.tau2, 0, 0);
  for (const m of ['DL', 'REML']) assert.match(String(mr(y2, v2, [0, 1], m).error), /at least 3 trials/, m);
  assert.match(String(mr([.3], [.1], [0], 'FE').error), /at least 2 trials/);
  r = mr(y3, v3, [0, 1, 2], 'FE'); near(r.slope, 0.2380952381, 1e-9); near(r.seSlope, 0.2488066758, 1e-9);
  for (const m of ['DL', 'REML']) { r = mr(y3, v3, [0, 1, 2], m); near(r.slope, 0.215625, 1e-6, m); near(r.seSlope, 0.4336925094, 1e-6, m); near(r.tau2, 0.251667, 1e-6, m); }
  // the meta-regression button with 2 trials: fixed effect fits, random effects refuses
  setResults(y2, v2.map(Math.sqrt));
  p.run(`APP.config.studyVar = 'study_id'; APP.data = [{study_id: 'T0', cov: 0}, {study_id: 'T1', cov: 1}]; __alerts.length = 0;`);
  // the two options the select offers (a real browser ignores any other value)
  const opts = [...html.match(/<select[^>]*id="metaregType"[^>]*>([\s\S]*?)<\/select>/)[1].matchAll(/value="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(opts.sort(), ['fixed', 'mixed']);
  p.run(`document.getElementById('metaregType').value = 'fixed'`); assert.equal(p.run(`document.getElementById('metaregType').value`), 'fixed');
  p.run(`runMetaRegression('cov')`);
  assert.equal(call('__alerts').length, 0, JSON.stringify(call('__alerts')));
  assert.match(String(p.run(`document.getElementById('metaregCoefBody').innerHTML`)), /1\.000/);
  p.run(`document.getElementById('metaregType').value = 'mixed'`); assert.equal(p.run(`document.getElementById('metaregType').value`), 'mixed');
  p.run(`runMetaRegression('cov')`);
  assert.match(call('__alerts').join(' | '), /at least 3 trials/);
  // trim-and-fill
  const tf = (y, v, s) => call(`PublicationBias.trimAndFill(__d.y, __d.v, '${s}')`, { y, v });
  for (const s of ['auto', 'left', 'right']) assert.match(String(tf([.3], [.1], s).error), /at least 2 trials/, s);
  assert.match(String(tf(y2, v2, 'auto').error), /too few trials \(2\)/);
  r = tf(y2, v2, 'left'); assert.equal(r.k0, 1); near(r.adjusted.pooled, 0, 1e-9); near(r.adjusted.se, 0.5176205507, 1e-9);
  r = tf(y2, v2, 'right'); assert.equal(r.k0, 0); near(r.adjusted.pooled, 0.45, 1e-9); near(r.adjusted.se, 0.4974937186, 1e-9);
  for (const s of ['auto', 'left']) { r = tf(y3, v3, s); assert.equal(r.k0, 2, s); near(r.adjusted.pooled, 0, 1e-9, s); near(r.adjusted.se, 0.3058613985, 1e-9, s); }
  r = tf(y3, v3, 'right'); assert.equal(r.k0, 0); near(r.adjusted.pooled, 0.3993938653, 1e-9); near(r.adjusted.se, 0.2834071053, 1e-9);
  // runTrimAndFill (automatic side): k = 2 refused as metafor, k = 3 as metafor
  const run = (y, v) => call('runTrimAndFill(__d)', y.map((e, i) => ({ effect: e, se: Math.sqrt(v[i]) })));
  assert.equal(run(y2, v2).adjustedEffect, null); assert.match(run(y2, v2).message, /too few trials/);
  r = run(y3, v3); assert.equal(r.filledStudies, 2); near(r.adjustedEffect, 0, 1e-9);
  // the main panel, through the real analysis: 2 trials -> "too few trials (2; choosing the side needs 3)"
  const base = [3, 5, 4, 6, 5, 7, 4, 5, 6, 3, 5, 4];
  p.analyse([0, 1].flatMap((d, k) => base.flatMap(b => [{ study: 'S' + k, treatment: 0, event: b * (k + 1), time: 1 }, { study: 'S' + k, treatment: 1, event: b * (k + 1) + d, time: 1 }])), 'continuous');
  runTimers();
  assert.match(String(p.run("document.getElementById('adjustedEffect').textContent")), /too few trials \(2; choosing the side needs 3\)/);
  // pooling one study: the published-data button and the synthesis give the trial itself (rma(.3, .1): 0.3, se 0.3162278)
  p.run('APP.data = []; APP.aggregateData = []; addAggregateData("P1", .3, Math.sqrt(.1), 50, null, { measure: "MD" }); __notes = []; runCombinedIPDADAnalysis()');
  assert.match(call('__notes').map(n => n[0]).join(' | '), /Pooled MD[^:]*: 0\.30 \(-0\.32 to 0\.92\)/);
  const one = call(`BeyondR40.ipdADSynthesis([], [{ study: 'A', yi: .3, vi: .1 }])`);
  assert.ok(!one.error, one.error); near(one.combined.estimate, 0.3, 1e-12); near(one.combined.se, Math.sqrt(.1), 1e-12); near(one.combined.tau2, 0, 0);
  assert.match(String(call(`BeyondR40.ipdADSynthesis([], [])`).error), /no studies/);
});
