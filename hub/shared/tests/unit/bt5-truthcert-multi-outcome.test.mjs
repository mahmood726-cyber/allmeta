// Truthcert1 and Pairwise Pro, multi-outcome panel: the covariate card and the trajectory card.
//  covariate: "Effect decreases with higher age" was printed whatever the p-value (Truthcert1: even when no regression ran);
//  trajectory: "Effect attenuating over time" came from comparing two point estimates, with no test;
//  both: a trial without a confidence interval was given an invented standard error of 0.2.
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
  for (const f of ['upper-tail.js', 'ma-core.js', 'heterogeneity-ci.js', 'stats-qt.js']) vm.runInContext(read('shared/' + f), c, { filename: f });
  vm.runInContext(code, c);
  return n => vm.runInContext(n, c);
}
const PAGES = {
  Truthcert1: () => engine(read('Truthcert1/app.min.js')),
  'Pairwise Pro': () => engine([...read('Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html').matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(m => m[1]).find(s => s.includes('function selectSmallStudyTest('))),
};
const OUT = 'cv_death_or_hfh', MONTHS = [6, 12, 16, 24, 30, 48];
const trials = rows => rows.map(([hr, lo, hi], i) => ({ trial: `T${i}`, outcomes: { [OUT]: { hr, ci: [lo, hi] } },
  follow_up_months: MONTHS[i], baseline: { age: MONTHS[i] } }));
const FALLING = trials([[.70, .58, .845], [.74, .63, .87], [.78, .66, .92], [.81, .70, .94], [.93, .80, 1.08], [.97, .84, 1.12]]);
const FLAT = trials([.82, .74, .90, .76, .88, .80].map(h => [h, h * .85, h / .85]));

for (const [name, load] of Object.entries(PAGES)) {
  const g = load(), traj = t => g('trajectoryAnalysis')(t, OUT), cov = t => g('covariateAdjustedAnalysis')(t, 'age', { outcome: OUT });

  test(`${name}: a trend over follow-up is claimed only from the test (metafor rma, REML, knha)`, () => {
    // R: rma(log(hr), sei, mods = ~ months, method = "REML", test = "knha"): p = 0.0035034 (falling), 0.9321317 (flat)
    const f = traj(FALLING), n = traj(FLAT);
    assert.equal(f.trend, 'attenuating');
    // Pairwise Pro's own meta-regression has a separate, registered difference from metafor (its residual tau2), so only the verdict is pinned there
    if (name === 'Truthcert1') assert.ok(Math.abs(f.trendP - 0.003503393) < 1e-5, String(f.trendP));
    assert.equal(n.trend, 'no_evidence');
    assert.ok(Math.abs(n.trendP - 0.93213167) < 1e-3, String(n.trendP));
    assert.match(n.trendText, /^No evidence/);
    assert.match(traj(FALLING.slice(0, 4)).trendText, /^Not tested: only 4 trials/);
  });

  test(`${name}: the covariate sentence follows the p-value`, () => {
    assert.match(cov(FALLING).interpretation, /^Effect decreases/);
    assert.match(cov(FLAT).interpretation, /^No evidence that the effect changes with age \(p = 0\.932/);
    assert.match(cov(FLAT.slice(0, 4)).interpretation, /not run \(k<5\)/);
  });

  test(`${name}: no invented standard error, no result repeated at each time`, () => {
    const bare = FLAT.map(t => ({ ...t, outcomes: { [OUT]: { hr: t.outcomes[OUT].hr } } }));
    assert.equal(traj(bare).available, false);
    assert.equal(cov(bare).available, false);
    const se = FLAT.map(t => ({ ...t, outcomes: { [OUT]: { hr: t.outcomes[OUT].hr, se: 0.1 } } }));
    assert.ok(Math.abs(traj(se).timePoints[0].vi - 0.01) < 1e-12);
    assert.equal(traj([{ ...FLAT[0], follow_up_months: [6, 12, 24] }]).available, false);
  });
}
