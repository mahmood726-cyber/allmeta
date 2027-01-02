// Truthcert1 and Pairwise Pro, Verdict tab: the influence check, the rho sweep and the risk-of-bias check.
//  influence: fixed-effect fits without one study were compared with the random-effects estimate, so every study could be
//             "influential"; rho sweep: one fit repeated five times, "Spread 0.0000, Robust" for every dataset;
//  risk of bias: "Stable" with a green tick although the page has no risk-of-bias judgements.
// The engine scripts of both pages are run whole. TC_ROOT points the test at another checkout.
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
  const yi = ASYM.map(s => s.yi), vi = ASYM.map(s => s.sei ** 2);
  const theta = g('calculatePooledEstimate')(yi, vi, g('estimateTau2')(yi, vi, 'REML').tau2).theta;

  test(`${name}: influence compares like with like (metafor::leave1out)`, () => {
    // R: r <- rma(yi, vi, method = "REML"); abs(leave1out(r)$estimate - r$beta), r$beta = -0.84826014
    const R = [0.099647040, 0.098394724, 0.065689589, 0.055213167, 0.049183106, 0.013985026, 0.034538912, 0.052839726, 0.068120132, 0.098475520, 0.085549791];
    assert.ok(Math.abs(theta + 0.84826014) < 1e-5);
    assert.equal(g('computeInfluentialStudies')(ASYM, theta, 0.1054, 'REML').nFlagged, 0);
    const all = g('computeInfluentialStudies')(ASYM, theta, 1e-9, 'REML').influential;
    R.forEach((d, i) => assert.ok(Math.abs(all[i].difference - d) < 1e-5, `study ${i}: ${all[i].difference}, R ${d}`));
    assert.equal(g('computeInfluentialStudies')(ASYM, theta, 0.09, 'REML').nFlagged, R.filter(d => d > 0.09).length);
  });

  test(`${name}: no rho sweep for studies with one effect each`, () => {
    const r = g('rhoSweep')(ASYM, undefined, cfg);
    assert.equal(r.ok, false);
    assert.match(r.reason, /^Not applicable/);
  });

  test(`${name}: risk of bias is not "Stable" when nobody judged it`, () => {
    const row = list => g('buildThreatLedger')({ k: 11, I2: 0, robSensitivity: g('robSensitivity')(list, cfg) }, cfg).find(x => x.name === 'RoB Sensitivity');
    assert.deepEqual([row(ASYM).status, row(ASYM).detail], ['na', 'Not assessed: no risk-of-bias judgements were entered']);
    // with judgements the check still runs
    assert.equal(row(ASYM.map((s, i) => ({ ...s, rob_overall: i > 4 ? 'high' : 'low' }))).status, 'amber');
  });
}
