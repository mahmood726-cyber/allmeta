// Pairwise Pro (served bundle), generated report: Methods and Results text.
//  - Methods said "Hartung-Knapp", the Results gave the plain interval and its p-value;
//  - "Visual inspection of the funnel plot did not reveal obvious asymmetry", "Results were robust to the removal of any
//    single study" and "results validated against the metafor package" were fixed sentences, printed for every dataset;
//  - Peters, Begg, trim-and-fill, PET-PEESE and Cook distance were listed as done whether they had run or not;
//  - a standardised mean difference was exponentiated as if it were a log ratio.
// The engine script is run whole. TC_ROOT points the test at another checkout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.TC_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const any = () => new Proxy(function () {}, {
  get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : k === 'then' ? undefined
    : k === Symbol.iterator ? function* () {} : any(),
  apply: () => any(), construct: () => any(), set: () => true,
});
function engine(code) {
  const c = vm.createContext({
    console: { log() {}, warn() {}, info() {}, error() {}, debug() {} }, Math, JSON, isFinite, isNaN, parseFloat, parseInt, Number,
    String, Array, Object, Date, Map, Set, Float64Array, Symbol, Promise, Error, RegExp, setTimeout() {}, clearTimeout() {},
    setInterval() {}, requestAnimationFrame() {}, document: any(), localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: { userAgent: 'node' }, location: { href: '', search: '', hash: '' }, performance: { now: () => 0 }, Plotly: any(),
    alert() {}, confirm: () => true, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {},
  });
  c.window = c; c.self = c; c.globalThis = c;
  for (const f of ['upper-tail.js', 'ma-core.js', 'heterogeneity-ci.js', 'stats-qt.js']) vm.runInContext(read('shared/' + f), c, { filename: f });
  vm.runInContext(code, c);
  return n => vm.runInContext(n, c);
}
const PAGES = {
  'Pairwise Pro': () => engine([...read('Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html').matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(m => m[1]).find(s => s.includes('function selectSmallStudyTest('))),
};
const g = PAGES['Pairwise Pro']();
Object.assign(g('AppState').settings, { hksj: true, tau2Method: 'DL' });
const S = [[4, 123, 11, 139], [6, 306, 29, 303], [3, 231, 11, 220], [62, 13598, 248, 12867], [33, 5069, 47, 5808], [180, 1541, 372, 1451]];
const studies = S.map(([a, n1, c, n2]) => ({ events_t: a, n_t: n1, events_c: c, n_c: n2, yi: Math.log(a * (n2 - c) / ((n1 - a) * c)),
  sei: Math.sqrt(1 / a + 1 / (n1 - a) + 1 / c + 1 / (n2 - c)) }));
const yi = studies.map(s => s.yi), vi = studies.map(s => s.sei ** 2), tau2 = g('estimateTau2_DL')(yi, vi).tau2;
const pooled = g('calculatePooledEstimate')(yi, vi, tau2);
const run = { measure: 'OR', k: 6, studies, pooled, tau2, het: g('calculateHeterogeneity')(yi, vi, tau2), hksj: g('calculateHKSJ')(yi, vi, pooled.theta, tau2),
  egger: { intercept: -0.934, se: 1.917, p_value: 0.65 }, loo: g('leaveOneOut')(yi, vi, yi.map(String), 'DL') };
const text = h => h.replace(/<\/?[a-z][^>]*>/g, '');
const results = r => text(g('generateResultsSection')(r, { length: 'detailed' })), methods = (r, length = 'detailed') => text(g('generateMethodsSection')(r, { length }));

test('the Results give the interval the Methods name', () => {
  // R: rma(yi, vi, method = "DL", test = "knha")
  assert.match(methods(run), /Hartung-Knapp/);
  assert.match(results(run), /OR = 0\.35 \(95% CI \(Hartung-Knapp\): 0\.20 to 0\.62; p=0\.0052\)/);
  assert.match(results({ ...run, hksj: null }), /\(95% CI: 0\.23 to 0\.54; p=<0\.001\)/);
});

test('changing the Hartung-Knapp box after the run does not make the Methods name another interval than the Results', () => {
  const s = g('AppState').settings;
  s.hksj = false;
  assert.match(methods(run), /Hartung-Knapp/);
  s.hksj = true;
  assert.doesNotMatch(methods({ ...run, hksj: null }), /Hartung-Knapp/);
  s.tau2Method = 'PM';
  assert.match(methods({ ...run, tau2Result: g('estimateTau2')(yi, vi, 'DL') }), /DerSimonian-Laird estimator/);
  s.tau2Method = 'DL';
});

test('no sentence about something nobody looked at or that did not run', () => {
  const t = results(run), m = methods(run);
  assert.doesNotMatch(t, /Visual inspection|robust to the removal/);
  assert.doesNotMatch(m, /validated against|funnel plot|Peters|Begg|PET-PEESE|Cook/);
  // R: range(exp(leave1out(r)$estimate))
  assert.match(t, /ran from 0\.29 to 0\.40/);
  assert.match(results({ ...run, loo: null }), /Leave-one-out analysis was not run/);
  assert.match(methods({ ...run, trimfill: { k0_imputed: 1 }, petPeese: {} }), /We also ran trim-and-fill, the PET-PEESE/);
});

test('a standardised mean difference is not exponentiated', () => {
  const p = { theta: -0.4, ci_lower: -0.6, ci_upper: -0.2, p_value: 0.0001 };
  const t = results({ measure: 'SMD', k: 4, pooled: p, het: { I2: 0, Q: 1, df: 3, p_Q: 0.8 }, tau2: 0 });
  assert.match(t, /SMD = -0\.40 \(95% CI: -0\.60 to -0\.20/);
  assert.doesNotMatch(t, /relative reduction/);
  assert.doesNotMatch(methods({ measure: 'SMD', k: 4 }), /logarithm/);
  assert.doesNotMatch(methods({ measure: 'SMD', k: 1, studies: [{ yi: -0.4, sei: 0.1, n_t: 50, n_c: 50 }] }), /number of events/);
  assert.match(methods(run), /number of events/);
});
