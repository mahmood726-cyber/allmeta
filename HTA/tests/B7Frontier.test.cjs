// B7: with 3 or more strategies HTA must report the cost-effectiveness frontier as dampack::calculate_icers does
// (sort by cost, drop strongly dominated "D", then extendedly dominated "ED", ICERs between adjacent
// non-dominated "ND" strategies), not only each strategy against one comparator.
// Oracle: tests/fixtures/b7_frontier.json, written by b7_frontier.R (base-R reimplementation of dampack's
// calculate_icers; the check against real dampack, b7_frontier_dampack_pc2.R, is owed on pc2).
const {test} = require('node:test'); const assert = require('node:assert/strict');
const {harness, project} = require('./lane-harness.cjs');
const {displayHarness} = require('./held-display-harness.cjs');
const ref = require('./fixtures/b7_frontier.json');
const close = (a, b, tol = 1e-9) => (a === null && b === null) || (a !== null && b !== null && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)));

function sameFrontier(got, exp, label) {
  assert.ok(got && typeof got.map === 'function', label + ': no frontier'); got = JSON.parse(JSON.stringify(got));
  assert.deepEqual(got.map(r => r.strategy), exp.map(r => r.Strategy), label + ': order');
  assert.deepEqual(got.map(r => r.status), exp.map(r => r.Status), label + ': status');
  got.forEach((r, i) => {
    for (const [k, rk] of [['cost', 'Cost'], ['effect', 'Effect'], ['inc_cost', 'Inc_Cost'], ['inc_effect', 'Inc_Effect'], ['icer', 'ICER']]) {
      assert.ok(close(r[k], exp[i][rk]), `${label} ${r.strategy} ${k}: page ${r[k]}, R ${exp[i][rk]}`);
    }
  });
}

test('frontier equals the R oracle (dampack calculate_icers algorithm) on every case', () => {
  const {MarkovEngine} = harness();
  assert.equal(typeof MarkovEngine.calculateIcers, 'function');
  for (const [name, c] of Object.entries(ref.cases)) {
    const got = MarkovEngine.calculateIcers(c.input.map(r => ({strategy: r.Strategy, cost: r.Cost, effect: r.Effect})));
    sameFrontier(got, c.output, name);
  }
});

// Markov project whose totals are 2 x (cost, utility) for both costs and QALYs, so the frontier of the totals
// has the oracle's statuses and ICERs.
function multiProject(caseName) {
  const p = project(); p.parameters.u = {value: 1}; p.states.alive.utility = 'u';
  p.strategies = {};
  ref.cases[caseName].input.forEach((r, i) => {
    p.strategies[r.Strategy] = {label: 'Strategy ' + r.Strategy, is_comparator: i === 0, parameter_overrides: {c: r.Cost, u: r.Effect}};
  });
  return p;
}

test('a Markov run with 5 strategies reports the frontier (ND, ED, D) as R does', () => {
  const {MarkovEngine} = harness();
  const r = new MarkovEngine().runAllStrategies(multiProject('vignette5'));
  const exp = ref.cases.vignette5.output.map(x => ({...x, Cost: 2 * x.Cost, Effect: 2 * x.Effect,
    Inc_Cost: x.Inc_Cost === null ? null : 2 * x.Inc_Cost, Inc_Effect: x.Inc_Effect === null ? null : 2 * x.Inc_Effect}));
  sameFrontier(r.frontier, exp, 'vignette5 via Markov');
  assert.equal(r.frontier.find(x => x.strategy === 'C').label, 'Strategy C');
  // pairwise comparisons against the comparator are still there for the existing outputs
  assert.equal(r.incremental.comparisons.length, 4);
});

test('2 strategies: no frontier, pairwise output unchanged', () => {
  const {MarkovEngine} = harness();
  const p = multiProject('vignette5'); delete p.strategies.C; delete p.strategies.D; delete p.strategies.E;
  const r = new MarkovEngine().runAllStrategies(p);
  assert.equal(r.frontier, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(r.incremental.comparisons)), [{strategy: 'B', label: 'Strategy B', incremental_costs: 4000, incremental_qalys: 1,
    icer: 4000, dominance: 'none', nmb_30k: 3800, nmb_primary: 3800, wtp_used: 7800}]);
  const {app, nodes} = displayHarness();
  app.project = p; app.results = r; app.renderTraceChart = () => {}; app.navigateToSection = () => {};
  app.displayResults();
  assert.equal(nodes['result-icer'].textContent, 'OMR 4,000');
  assert.equal(nodes['result-frontier']?.innerHTML || '', '');
});

test('Base Case page shows the frontier table with statuses and ICERs vs the previous ND strategy', () => {
  const {app, nodes, MarkovEngine} = displayHarness();
  app.project = multiProject('vignette5'); app.results = new MarkovEngine().runAllStrategies(app.project);
  app.renderTraceChart = () => {}; app.navigateToSection = () => {};
  app.displayResults();
  const html = nodes['result-frontier'].innerHTML;
  assert.match(html, /<table/);
  // one row per strategy, in dampack order, with its status
  const rows = [...html.matchAll(/<tr><td>([^<]*)<\/td>.*?<td[^>]*>(ND|ED|D)<\/td><\/tr>/g)].map(m => [m[1], m[2]]);
  assert.deepEqual(rows, [['Strategy A', 'ND'], ['Strategy B', 'ND'], ['Strategy D', 'ND'], ['Strategy C', 'ED'], ['Strategy E', 'D']]);
  assert.match(html, /8,000/);   // D vs B on the frontier: 8000 (R)
  assert.match(html, /extendedly dominated/i);
});

test('text report and CSV carry the frontier for 3+ strategies', () => {
  const {HTAApp, MarkovEngine} = harness();
  const app = Object.create(HTAApp.prototype);
  const p = multiProject('vignette5');
  Object.assign(app, {project: p, engines: {markov_cohort: new MarkovEngine()}});
  app.results = app.engines.markov_cohort.runAllStrategies(p);
  const text = app.generateNICEReport();
  assert.match(text, /Cost-effectiveness frontier/);
  assert.match(text, /Strategy C.*ED/);
  assert.match(text, /Strategy E.*\bD\b/);
  assert.match(text, /Strategy D.*8000\.00/);
  let csv = null; app.downloadFile = (c) => { csv = c; }; app.showToast = () => {};
  app.exportCSV();
  const lines = csv.trim().split('\n');
  assert.match(lines[0], /Status/);
  assert.ok(lines.some(l => /^Strategy C,.*,ED$/.test(l)), csv);
  assert.ok(lines.some(l => /^Strategy D,.*,8000\.00,ND$/.test(l)), csv);
});

// Codex review of #887: the project's currency was inserted into the frontier table unescaped, so a crafted
// project file could inject markup; and loading another project left the old frontier table on screen.
test('the frontier table escapes the project currency', () => {
  const {app, nodes, MarkovEngine} = displayHarness();
  app.project = multiProject('vignette5'); app.project.settings = {currency: '<img src=x onerror=alert(1)>'};
  app.results = new MarkovEngine().runAllStrategies(app.project);
  app.renderTraceChart = () => {}; app.navigateToSection = () => {};
  app.displayResults();
  const html = nodes['result-frontier'].innerHTML;
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img src=x/);
});
test('loading another project clears the old frontier table', () => {
  const {app, nodes, MarkovEngine} = displayHarness();
  app.project = multiProject('vignette5'); app.results = new MarkovEngine().runAllStrategies(app.project);
  app.renderTraceChart = () => {}; app.navigateToSection = () => {};
  app.displayResults();
  assert.match(nodes['result-frontier'].innerHTML, /<table/);
  // As in a browser, assigning textContent replaces the node's markup.
  for (const node of Object.values(nodes)) {
    let html = node.innerHTML ?? '';
    Object.defineProperty(node, 'innerHTML', {get: () => html, set: v => { html = String(v); }, configurable: true});
    Object.defineProperty(node, 'textContent', {get: () => html, set: v => { html = String(v); }, configurable: true});
  }
  app.setTestDocument({getElementById: id => nodes[id] ||= {textContent: '', style: {}}, querySelectorAll: () => []});
  app.clearAnalysisResults();
  assert.equal(nodes['result-frontier'].innerHTML, '');
});
