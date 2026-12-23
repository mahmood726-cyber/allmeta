// B7: an ICER needs its quadrant. A south-west ICER (cheaper, less effective) printed as "40,000 per QALY gained"
// looks like a north-east one, but its decision rule reverses: in SW the intervention is cost-effective when the
// savings per QALY lost exceed the threshold (ICER > WTP), in NE when ICER < WTP. Both follow from the net
// monetary benefit NMB = dE * WTP - dC > 0, which is the reference used here.
// Also: the microsimulation PSA summary returned Infinity as the ICER when the mean dE is 0; PSA reports none (null).
const {test} = require('node:test'); const assert = require('node:assert/strict');
const {project} = require('./lane-harness.cjs');
const {displayHarness} = require('./held-display-harness.cjs');
const HTAOutputFormat = require('../src/ui/outputFormat.js');

const nmbSays = (dC, dE, wtp) => dE * wtp - dC > 0;

test('icerQuadrant labels the four quadrants and the decision follows NMB in each', () => {
  assert.equal(typeof HTAOutputFormat.icerQuadrant, 'function');
  const cases = [
    // dC, dE, quadrant
    [4000, 0.1, 'NE'], [-4000, -0.1, 'SW'], [4000, -0.1, 'NW'], [-4000, 0.1, 'SE']
  ];
  for (const [dC, dE, quad] of cases) {
    for (const wtp of [30000, 50000]) {
      const q = HTAOutputFormat.icerQuadrant(dC, dE, wtp);
      assert.equal(q.quadrant, quad, `${dC},${dE}`);
      assert.equal(q.costEffective, nmbSays(dC, dE, wtp), `${quad} at ${wtp}`);
    }
  }
  // the same ICER of 40,000 gives opposite decisions in NE and SW
  assert.equal(HTAOutputFormat.icerQuadrant(4000, 0.1, 30000).costEffective, false);
  assert.equal(HTAOutputFormat.icerQuadrant(-4000, -0.1, 30000).costEffective, true);
  assert.equal(HTAOutputFormat.icerQuadrant(4000, 0.1, 50000).costEffective, true);
  assert.equal(HTAOutputFormat.icerQuadrant(-4000, -0.1, 50000).costEffective, false);
  assert.match(HTAOutputFormat.icerQuadrant(-4000, -0.1, 30000).text, /SW.*less costly.*less effective/i);
  assert.match(HTAOutputFormat.icerQuadrant(-4000, -0.1, 30000).text, /saved per QALY lost/i);
  assert.match(HTAOutputFormat.icerQuadrant(4000, -0.1, 30000).text, /NW.*dominated/i);
  assert.match(HTAOutputFormat.icerQuadrant(-4000, 0.1, 30000).text, /SE.*dominant/i);
  // no QALY difference: no quadrant, no ICER
  assert.equal(HTAOutputFormat.icerQuadrant(100, 0, 30000).quadrant, null);
});

// Two-strategy Markov project: totals are 2 x (c, u) for both arms (lane-harness project, 2 cycles, no discounting).
function twoArm(int, comp) {
  const p = project(); p.parameters.u = {value: 1}; p.states.alive.utility = 'u';
  p.strategies = {comp: {label: 'Comparator', is_comparator: true, parameter_overrides: comp},
    int: {label: 'Intervention', parameter_overrides: int}};
  p.settings.wtp_thresholds = [30000]; p.settings.primary_wtp = 30000;
  return p;
}
function showBaseCase(p) {
  const {app, nodes, MarkovEngine} = displayHarness();
  app.project = p; app.results = new MarkovEngine().runAllStrategies(p);
  app.renderTraceChart = () => {}; app.navigateToSection = () => {};
  app.displayResults();
  return {app, nodes};
}

test('Base Case: the same ICER number is labelled NE or SW, with the right unit and decision', () => {
  const ne = showBaseCase(twoArm({c: 3000, u: 0.55}, {c: 1000, u: 0.5}));   // dC = +4000, dE = +0.1: 40,000 > 30,000
  const sw = showBaseCase(twoArm({c: 1000, u: 0.5}, {c: 3000, u: 0.55}));   // dC = -4000, dE = -0.1: 40,000 > 30,000
  const wtp = ne.app.results.primary_wtp;
  assert.equal(wtp, 30000);
  // the ICER cell itself is unchanged (the in-page R check reads it)
  assert.equal(ne.nodes['result-icer'].textContent, 'OMR 40,000');
  assert.equal(sw.nodes['result-icer'].textContent, 'OMR 40,000');
  assert.equal(ne.nodes['result-icer-unit'].textContent, 'per QALY gained');
  assert.equal(sw.nodes['result-icer-unit'].textContent, 'saved per QALY lost');
  assert.match(ne.nodes['result-icer-quadrant'].textContent, /^NE\b/);
  assert.match(sw.nodes['result-icer-quadrant'].textContent, /^SW\b/);
  assert.match(ne.nodes['result-icer-quadrant'].textContent, /not cost-effective/);
  assert.doesNotMatch(sw.nodes['result-icer-quadrant'].textContent, /not cost-effective/);
  assert.match(sw.nodes['result-icer-quadrant'].textContent, /cost-effective/);
});

test('Base Case: dominated and dominant results are labelled NW and SE', () => {
  const nw = showBaseCase(twoArm({c: 3000, u: 0.5}, {c: 1000, u: 0.55}));
  const se = showBaseCase(twoArm({c: 1000, u: 0.55}, {c: 3000, u: 0.5}));
  assert.match(nw.nodes['result-icer-quadrant'].textContent, /^NW\b.*dominated/);
  assert.match(se.nodes['result-icer-quadrant'].textContent, /^SE\b.*dominant/);
});

test('PSA: the ICER card is labelled with the quadrant of the mean increments and the SW rule', () => {
  const {app, nodes} = displayHarness();
  app.project = project();
  for (const k of ['renderCEPlane', 'renderCEAC', 'displayConvergenceDiagnostics', 'updateAuditSummary', 'navigateToSection']) app[k] = () => {};
  app.psaResults = {primary_wtp: 30000, summary: {mean_incremental_costs: -800, mean_incremental_qalys: -0.02, mean_icer: 40000,
    ci_lower_icer: 1, ci_upper_icer: 2, prob_ce: {30000: 0.6}}};
  app.displayPSAResults();
  assert.match(nodes['psa-icer-quadrant'].textContent, /^SW\b/);
  assert.match(nodes['psa-icer-quadrant'].textContent, /saved per QALY lost/);
  assert.doesNotMatch(nodes['psa-icer-quadrant'].textContent, /not cost-effective/);
  app.psaResults.summary = {...app.psaResults.summary, mean_incremental_costs: 800, mean_incremental_qalys: 0.02};
  app.displayPSAResults();
  assert.match(nodes['psa-icer-quadrant'].textContent, /^NE\b.*not cost-effective/);
});

test('text report states the quadrant of the base-case and PSA ICERs', () => {
  const {HTAApp, MarkovEngine} = require('./lane-harness.cjs').harness();
  const app = Object.create(HTAApp.prototype);
  const p = twoArm({c: 1000, u: 0.5}, {c: 3000, u: 0.55});
  Object.assign(app, {project: p, engines: {markov_cohort: new MarkovEngine()}});
  app.results = app.engines.markov_cohort.runAllStrategies(p);
  app.psaResults = {primary_wtp: 30000, iterations: 10, summary: {mean_incremental_costs: -800, mean_incremental_qalys: -0.02, mean_icer: 40000}};
  const text = app.generateNICEReport();
  const base = text.slice(text.indexOf('Incremental Analysis:'), text.indexOf('4. PROBABILISTIC'));
  assert.match(base, /Quadrant: SW/);
  const psa = text.slice(text.indexOf('4. PROBABILISTIC'));
  assert.match(psa, /Quadrant \(mean increments\): SW/);
});

test('microsimulation PSA: no ICER (null, as PSA) when the mean incremental QALY is 0', async () => {
  global.performance = global.performance || require('node:perf_hooks').performance;
  global.PCG32 = require('../src/utils/pcg32').PCG32;
  global.ExpressionParser = require('../src/parser/expression').ExpressionParser;
  const {MicrosimulationEngine} = require('../src/engine/microsimulation');
  const e = new MicrosimulationEngine({seed: 1});
  let k = 0;
  e.run = async () => ({summary: {mean_costs: (k++ % 2 === 0) ? 200 : 100, mean_qalys: 1}});   // int 200, comp 100, same QALYs
  const r = await e.runWithPSA({settings: {}, parameters: {}}, {}, {}, {iterations: 4, patientsPerIteration: 1});
  assert.equal(r.summary.mean_incremental_qalys, 0);
  assert.equal(r.summary.mean_icer, null);
  k = 0; let q = 0;
  e.run = async () => ({summary: {mean_costs: (k++ % 2 === 0) ? 200 : 100, mean_qalys: (q++ % 2 === 0) ? 1.5 : 1}});
  const r2 = await e.runWithPSA({settings: {}, parameters: {}}, {}, {}, {iterations: 4, patientsPerIteration: 1});
  assert.equal(r2.summary.mean_icer, 200);
});

// Codex review of #888: the PSA caption's rule ("cost-effective when the ICER is below the threshold") applies
// to the ratio of the mean increments, not to the Mean ICER card (a mean of per-draw ICERs), so the caption must
// state that ratio; and loading another project must clear the quadrant captions.
const psaSummary = {mean_incremental_costs: 800, mean_incremental_qalys: 0.055, mean_icer: 44000,
  ci_lower_icer: 1, ci_upper_icer: 2, prob_ce: {30000: 0.6}};
test('PSA caption states the ICER of the mean increments its rule applies to', () => {
  const {app, nodes} = displayHarness();
  app.project = project();
  for (const k of ['renderCEPlane', 'renderCEAC', 'displayConvergenceDiagnostics', 'updateAuditSummary', 'navigateToSection']) app[k] = () => {};
  app.psaResults = {primary_wtp: 30000, summary: {...psaSummary}};
  app.displayPSAResults();
  const t = nodes['psa-icer-quadrant'].textContent;
  assert.match(t, /^NE\b/);
  assert.match(t, /ratio of the mean increments[^.]*14,545/);
  assert.match(t, /per-draw ICERs/);
  assert.match(t, /Intervention cost-effective/);
  assert.doesNotMatch(t, /not cost-effective/);
});
test('text report states the ICER of the mean increments beside the PSA quadrant', () => {
  const {HTAApp, MarkovEngine} = require('./lane-harness.cjs').harness();
  const app = Object.create(HTAApp.prototype);
  const p = twoArm({c: 1000, u: 0.5}, {c: 3000, u: 0.55});
  Object.assign(app, {project: p, engines: {markov_cohort: new MarkovEngine()}});
  app.results = app.engines.markov_cohort.runAllStrategies(p);
  app.psaResults = {primary_wtp: 30000, iterations: 10, summary: {...psaSummary}};
  const psa = app.generateNICEReport().split('4. PROBABILISTIC')[1];
  assert.match(psa, /Quadrant \(mean increments\): NE[^\n]*ratio of the mean increments[^\n]*14,545/);
  assert.match(psa, /Intervention cost-effective/);
});
test('loading another project clears the quadrant captions and the ICER unit', () => {
  const {app, nodes} = displayHarness();
  app.project = project();
  for (const k of ['renderCEPlane', 'renderCEAC', 'displayConvergenceDiagnostics', 'updateAuditSummary', 'navigateToSection']) app[k] = () => {};
  app.psaResults = {primary_wtp: 30000, summary: {...psaSummary, mean_incremental_costs: -800, mean_incremental_qalys: -0.055}};
  app.displayPSAResults();
  app.showIcerQuadrant('result-icer-quadrant', {incremental_costs: -800, incremental_qalys: -0.055}, 30000, 'result-icer-unit');
  assert.notEqual(nodes['psa-icer-quadrant'].textContent, '');
  assert.equal(nodes['result-icer-unit'].textContent, 'saved per QALY lost');
  app.setTestDocument({getElementById: id => nodes[id] ||= {textContent: '', style: {}}, querySelectorAll: () => []});
  app.clearAnalysisResults();
  assert.equal(nodes['psa-icer-quadrant'].textContent, '');
  assert.equal(nodes['result-icer-quadrant'].textContent, '');
  assert.equal(nodes['result-icer-unit'].textContent, 'per QALY gained');
});
