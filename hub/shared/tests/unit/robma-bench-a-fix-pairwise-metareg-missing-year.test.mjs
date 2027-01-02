// Ahmadmeta vs RoBMA 5.0.0 fault register, lane A. SHARED (neighbouring) fault in Pairwiseai/app.js runMetaRegression(),
// the "Run Meta-Regression" button of TruthCert-PairwisePro (regression of the effects on publication year).
// RoBMA 5.0.0 (F1): the moderator is centred silently and the centred value is then used for something it does not
// mean. Here: the year is centred at the mean of the studies that HAVE a year, and a study WITHOUT a year is given the
// centred value 0, i.e. it enters the regression as if it had been published in the mean year. Nothing on screen says
// so; the table has one "Year (centered)" row and k is not shown. The slope, its SE, R2 and the test of moderators
// are then those of a data set with invented years.
// Requirement: a study without a year takes no part in the regression on year, and the result says how many were left
// out. Reference (numpy, written for this audit): generalised least squares on [1, year - mean(year)] for the studies
// WITH a year, weights 1/(v + tau2) at the tau2 the app passes in (results.tau2), SE = sqrt(diag((X'WX)^-1)).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
function pairwise() {
  const sink = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : (typeof k === 'symbol' ? undefined : sink)), apply: () => sink, construct: () => sink });
  const c = { console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0,
    addEventListener() {}, removeEventListener() {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
    navigator: { userAgent: 'node', hardwareConcurrency: 1 }, location: { href: 'http://localhost/', search: '', hash: '' }, document: sink, Plotly: sink, performance: { now: () => 0 }, URL,
    Blob: function () {}, Worker: function () {}, alert() {}, matchMedia: () => ({ matches: false }) };
  c.window = c; c.self = c; c.globalThis = c;
  vm.createContext(c);
  for (const f of ['shared/upper-tail.js', 'shared/ma-core.js', 'Pairwiseai/app.js']) vm.runInContext(read(f), c, { filename: f });
  return c;
}
const P = pairwise();
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: page ${a}, reference ${b}`);

// 8 studies, the last three without a year. tau2 as the app would pass it (results.tau2).
const ST = [[-0.31, 0.020, 2001], [-0.12, 0.030, 2004], [-0.42, 0.015, 2008], [0.05, 0.040, 2012], [-0.55, 0.025, 2016],
  [0.60, 0.010, null], [0.70, 0.012, null], [0.65, 0.011, null]].map(([yi, vi, year], i) => ({ name: 'S' + (i + 1), yi, vi, year }));
const TAU2 = 0.05;
// numpy: X = [1, year - 2008.2] for S1..S5, W = diag(1/(v + 0.05))
const REF = { k: 5, intercept: -0.28955781808747727, slope: -0.00990358049367737, se_slope: 0.022756132437883384 };
// main (all 8 studies, the three without a year at centred year 0): intercept 0.1096, slope -0.0074, SE 0.0228 on k = 8:
// the "effect at the mean year" changes sign because three large effects were given the mean year

function run(studies) {
  const calls = [], html = {};
  P.__calls = calls;
  vm.runInContext('if (!globalThis.__mmr) { globalThis.__mmr = multipleMetaRegression; multipleMetaRegression = function () { __calls.push(Array.prototype.slice.call(arguments)); return __mmr.apply(null, arguments); }; }', P);
  P.document = { getElementById: (id) => (html[id] = html[id] || { innerHTML: '', style: {}, classList: { add() {}, remove() {} }, appendChild() {}, setAttribute() {} }), createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, appendChild() {}, remove() {} }),
    body: { appendChild() {} }, querySelector: () => null, querySelectorAll: () => [] };
  P.__st = JSON.stringify({ studies, tau2: TAU2 });
  vm.runInContext('AppState.results = JSON.parse(__st); runMetaRegression();', P);
  return { calls, out: (html.metaregResults || { innerHTML: '' }).innerHTML };
}

test('Pairwiseai runMetaRegression: studies without a year are not regressed at the mean year', () => {
  const { calls, out } = run(ST);
  assert.equal(calls.length, 1, 'the regression ran once');
  const [yi, vi, mods] = calls[0];
  assert.equal(yi.length, REF.k, 'only the studies that have a year are regressed');
  assert.equal(vi.length, REF.k);
  assert.equal(mods[0].values.length, REF.k);
  assert.ok(!mods[0].values.includes(0), 'no study is placed at centred year 0 unless its year is the mean');
  const cell = (row, n) => Number(out.split('<tr').find((t) => t.includes('>' + row + '</td>')).split('</td>')[n].replace(/<[^>]*>/g, '').replace(/^.*>/, ''));
  close(cell('Intercept', 1), REF.intercept, 6e-5, 'intercept shown (4 decimals)');
  close(cell('Year (centered)', 1), REF.slope, 6e-5, 'slope shown');
  close(cell('Year (centered)', 2), REF.se_slope, 6e-5, 'SE shown');
  assert.match(out.replace(/<[^>]*>/g, ' '), /3 (of 8 )?studies? .*(without|no) (a )?year/i, 'the result says that 3 studies without a year were left out');
});

test('control: with a year for every study nothing changes (all studies regressed, no note)', () => {
  const all = ST.map((s, i) => Object.assign({}, s, { year: s.year === null ? 2019 + i : s.year }));
  const { calls, out } = run(all);
  assert.equal(calls[0][0].length, 8);
  assert.doesNotMatch(out.replace(/<[^>]*>/g, ' '), /without a year/i);
});
