// Meta-regression on a covariate with the same value in every study (e.g. "Sample Size" when all trials are equally
// large): there is no slope to estimate. The Pairwise Pro bundle and Truthcert1 returned slope and p = NaN as an
// available result and said "No significant association with covariate"; Pairwiseai/app.js already refused it.
// Also: the I2 the BCG example's teaching text states. R (metafor 4.8-0) for the six published trials: OR 89.7 (DL),
// 87.1 (REML), 85.0 (PM); RR 89.5, 86.6, 84.2.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = f => fs.readFileSync(new URL(f, root), 'utf8');
const any = () => new Proxy(function () {}, {
  get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : k === 'then' ? undefined
    : k === Symbol.iterator ? function* () {} : any(),
  apply: () => any(), construct: () => any(), set: () => true,
});
function engine(code) {
  const c = vm.createContext({
    console: { log() {}, warn() {}, info() {}, error() {}, debug() {} }, setTimeout() {}, clearTimeout() {}, setInterval() {},
    requestAnimationFrame() {}, document: any(), localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: { userAgent: 'node' }, location: { href: '', search: '', hash: '' }, performance: { now: () => 0 }, Plotly: any(),
    alert() {}, confirm: () => true, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {},
  });
  c.window = c; c.self = c; c.globalThis = c;
  for (const f of ['upper-tail.js', 'ma-core.js', 'heterogeneity-ci.js', 'stats-qt.js']) vm.runInContext(read('shared/' + f), c, { filename: f });
  vm.runInContext(code, c);
  return n => vm.runInContext(n, c);
}
const BUNDLE = read('Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html');
const PAGES = {
  'Pairwise Pro bundle': [...BUNDLE.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes('function metaRegression(')),
  'Pairwiseai/app.js': read('Pairwiseai/app.js'),
  Truthcert1: read('Truthcert1/app.min.js'),
};
const y = [.1, .5, .2, .9, .3, .7, .4, .6, .2, .35], v = [.02, .03, .05, .02, .04, .01, .03, .02, .06, .02];
for (const [name, code] of Object.entries(PAGES)) {
  const g = engine(code);
  test(`${name}: a covariate that does not vary is refused, one that varies is fitted`, () => {
    for (const x0 of [200, .1, 1 / 3, 2003.7]) for (let k = 5; k <= 10; k++) {
      const r = g('metaRegression')(y.slice(0, k), v.slice(0, k), Array(k).fill(x0), 'Sample Size', 'REML');
      assert.equal(r.available, false, `${x0}, k ${k}: slope ${r.slope}, "${r.interpretation}"`);
      assert.match(r.warning, /same value in every study/);
    }
    const r = g('metaRegression')(y, v, y.map((_, i) => i ? 200 : 300), 'Sample Size', 'REML');
    assert.ok(r.available && Number.isFinite(r.slope) && r.p_value > 0);
  });
}
test('the BCG example states the I2 of its six trials', () => {
  for (const f of ['Pairwiseai/app.js', 'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html'])
    assert.match(read(f), /Six of the 13 BCG trials; high heterogeneity \(I² about 85 to 90%\)/, f);
});
