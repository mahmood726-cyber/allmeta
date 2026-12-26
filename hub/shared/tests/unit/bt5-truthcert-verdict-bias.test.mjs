// Truthcert1 and Pairwise Pro, Verdict tab: Egger's test ran but its answer never reached the verdict (the verdict read
// `p`, `method` and `biasDetected`, the test returns `p_value`), so the publication-bias check was a green tick for every
// dataset. The engine scripts of both pages are run whole. TC_ROOT points the test at another checkout.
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
  for (const f of ['upper-tail.js', 'ma-core.js', 'heterogeneity-ci.js']) vm.runInContext(read('shared/' + f), c, { filename: f });
  vm.runInContext(code, c);
  return n => vm.runInContext(n, c);
}
const PAGES = {
  Truthcert1: () => engine(read('Truthcert1/app.min.js')),
  'Pairwise Pro': () => engine([...read('Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html').matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(m => m[1]).find(s => s.includes('function selectSmallStudyTest('))),
};
const studies = rows => rows.map(([a, n1, c, n2], i) => {
  const b = n1 - a, d = n2 - c;
  return { name: `S${i}`, events_t: a, n_t: n1, events_c: c, n_c: n2, yi: Math.log(a * d / (b * c)), sei: Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d) };
});
// small studies show large effects
const ASYM = studies([[300, 1500, 310, 1500], [210, 1000, 220, 1000], [40, 200, 55, 200], [35, 180, 52, 180], [30, 150, 46, 150],
  [12, 60, 26, 60], [10, 50, 24, 50], [8, 45, 22, 45], [7, 40, 21, 40], [6, 40, 22, 40], [6, 35, 20, 35]]);

for (const [name, load] of Object.entries(PAGES)) {
  const g = load();
  const cfg = { ...g('TruthCertConfig'), delta: 0.1054 };
  const verdictBias = list => { const r = g('selectSmallStudyTest')(list, cfg); return { method: r?.method, detected: r?.biasDetected, p: r?.p }; };
  const line = (pb, k) => g('buildThreatLedger')({ k, I2: 0, publicationBias: pb }, cfg).find(x => x.name === 'Publication Bias');
  const grade = pb => g('assessGRADE')({ k: 11, I2: 0, publicationBias: pb, studies: [], ci_lower: -1, ci_upper: -0.9, theta: -0.95 }, cfg).domains.publicationBias;

  test(`${name}: strong asymmetry is flagged in the threat ledger and in GRADE`, () => {
    // R: metafor::regtest(yi, vi, model = "lm"): t = -21.9036, df = 9, p < .0001
    const pb = verdictBias(ASYM);
    assert.equal(pb.detected, true);
    assert.ok(pb.p < 1e-4);
    const l = line(pb, 11);
    assert.equal(l.status, 'red');
    assert.equal(l.detail, 'Egger: p <0.001');
    assert.equal(l.weight, 1);
    assert.equal(grade(pb).downgrade, 1);
  });

  test(`${name}: a test that found nothing says which test and its p-value`, () => {
    // R: metafor::regtest(yi, vi, model = "lm") on these nine trials: p = 0.3610
    const pb = verdictBias(studies([[12, 150, 25, 148], [8, 95, 15, 97], [30, 320, 41, 310], [5, 60, 4, 62], [22, 210, 40, 205],
      [3, 45, 9, 44], [51, 600, 70, 590], [14, 130, 19, 133], [9, 88, 22, 90]]));
    assert.ok(Math.abs(pb.p - 0.3610) < 5e-5, String(pb.p));
    assert.deepEqual([line(pb, 9).status, line(pb, 9).detail], ['green', 'Egger: p = 0.361 (low power with fewer than 10 studies)']);
  });

  test(`${name}: when no test can be run nothing is ticked`, () => {
    const pb = verdictBias([{ yi: 0.1, sei: 0.2 }, { yi: 0.3, sei: 0.2 }, { yi: -0.2, sei: 0.2 }, { yi: 0.5, sei: 0.2 }]);
    assert.equal(line(pb, 4).status, 'na');
    assert.equal(grade(pb).rating, 'Not assessed');
  });
}
