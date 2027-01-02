// Pairwise Pro (served bundle), Verdict tab: checks that were corrected in Truthcert1 but not here.
//  Peters test: tested the intercept of z on 1/N, unweighted, instead of the slope of the log OR on 1/N (meta::metabias);
//  permutation interval: gave the null distribution around zero, not an interval for the effect;
//  fragility: a missing value counted as "Low fragility" (one severity point) and read "N/A (non-binary)" for binary data;
//  GRADE: risk of bias and indirectness "None" although nobody judged them.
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
PAGES.Truthcert1 = () => engine(read('Truthcert1/app.min.js'));
const g = PAGES['Pairwise Pro']();
const studies = rows => rows.map(([a, n1, c, n2], i) => {
  const b = n1 - a, d = n2 - c;
  return { name: `S${i}`, events_t: a, n_t: n1, events_c: c, n_c: n2, yi: Math.log(a * d / (b * c)), sei: Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d) };
});
const BCG = studies([[4, 123, 11, 139], [6, 306, 29, 303], [3, 231, 11, 220], [62, 13598, 248, 12867], [33, 5069, 47, 5808], [180, 1541, 372, 1451],
  [8, 2545, 10, 629], [505, 88391, 499, 88391], [29, 7499, 45, 7277], [17, 1716, 65, 1665], [186, 50634, 141, 27338], [5, 2498, 3, 2341], [27, 16913, 29, 17854]]);
const ASYM = studies([[300, 1500, 310, 1500], [210, 1000, 220, 1000], [40, 200, 55, 200], [35, 180, 52, 180], [30, 150, 46, 150],
  [12, 60, 26, 60], [10, 50, 24, 50], [8, 45, 22, 45], [7, 40, 21, 40], [6, 40, 22, 40], [6, 35, 20, 35]]);
const cfg = { ...g('TruthCertConfig'), delta: 0.1054, permReps: 9000 };

test('Peters test equals meta::metabias(method.bias = "Peters")', () => {
  // R: metabias(metabin(..., sm = "OR"), method.bias = "Peters"): BCG t = -1.3624762, p = 0.2002918; second set t = -25.14727, p = 1.194936e-09
  const a = g('petersTest')(BCG), b = g('petersTest')(ASYM);
  assert.ok(Math.abs(a.t + 1.3624762) < 1e-6 && Math.abs(a.p - 0.2002918) < 1e-6, `${a.t} ${a.p}`);
  assert.equal(a.biasDetected, false);
  assert.ok(Math.abs(b.t + 25.14727) < 1e-4, String(b.t));
});

test('the permutation interval is an interval for the effect', () => {
  const r = g('permutationCI')(BCG, cfg), yi = BCG.map(s => s.yi), vi = BCG.map(s => s.sei ** 2);
  const est = g('calculatePooledEstimate')(yi, vi, g('estimateTau2_DL')(yi, vi).tau2).theta;
  assert.ok(r.ci_lo < est && est < r.ci_hi && r.ci_hi < 0, `${r.ci_lo} ${est} ${r.ci_hi}`);
});

test('a fragility index that was not computed costs no severity point', () => {
  const s = { k: 13, I2: 0, breakdownPoint: { fractionNull: 0.5 }, fragilityIndex: {}, ois: { metOIS: true } };
  assert.equal(g('determineSeverity')(s, cfg).triggers.map(t => t.trigger).join(), '');
  const row = g('buildThreatLedger')(s, cfg).find(x => x.name === 'Fragility Index');
  assert.deepEqual([row.status, row.detail], ['na', 'Not assessed']);
});

test('GRADE domains nobody judged are "Not assessed", and the certainty is an upper bound', () => {
  const r = g('assessGRADE')({ k: 13, I2: 0, studies: BCG, theta: -0.7, ci_lower: -0.8, ci_upper: -0.6, ois: { metOIS: true } }, cfg);
  assert.deepEqual([r.domains.riskOfBias.rating, r.domains.indirectness.rating], ['Not assessed', 'Not assessed']);
  assert.equal(r.certainty, 'At most High');
});

test('a permutation interval that needs more studies is not assessed, not passed (both pages)', () => {
  for (const load of Object.values(PAGES)) {
    const p = load(), permutationCI = p('permutationCI')(BCG.slice(0, 5), cfg);
    assert.equal(permutationCI.ok, false);
    const row = p('buildThreatLedger')({ k: 5, I2: 0, breakdownPoint: { fractionNull: 0.5 }, fragilityIndex: {}, ois: { metOIS: true }, permutationCI }, cfg)
      .find(x => x.name === 'Permutation CI');
    assert.equal(row.status, 'na');
    assert.match(row.detail, /at least 6 studies/);
  }
});
