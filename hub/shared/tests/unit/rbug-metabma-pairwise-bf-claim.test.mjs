// Pairwise Pro and TruthCert1 said "Bayes Factors use Savage-Dickey approximation. Results validated against
// brms/metaBMA." Neither is true: the only Bayes factor shown (ModelAvg card, "BF10"; bundle, dist and min) is computed from the BIC weights
// of the averaged models, no code forms a Savage-Dickey ratio, and no comparison with brms or metaBMA is stored.
// Found while testing metaBMA 0.6.9 (R package fault bench, 26 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL('../../../../' + p, import.meta.url), 'utf8');
const WITH_BF = ['bundle', 'dist', 'min'].map((v) => `Pairwiseai/TruthCert-PairwisePro-v1.0-${v}.html`);
// The ModelAvg card of these two pages prints no Bayes factor (seen in Chromium), so the text must not say that it does.
const WITHOUT_BF = ['Pairwiseai/TruthCert-PairwisePro-v1.0-fast.html', 'Truthcert1/TruthCert-PairwisePro-v1.0-production.html'];
for (const p of WITH_BF) {
  test(`${p}: says how its Bayes factor is computed`, () => {
    const s = read(p);
    assert.match(s, /<script src="expert_upgrade_additions\.js"><\/script>/, 'the served model averaging is in this file');
    assert.ok(!/Bayes Factors use Savage-Dickey/.test(s), 'claims a Savage-Dickey Bayes factor');
    assert.ok(!/validated against brms\/metaBMA/.test(s), 'claims a validation against brms/metaBMA');
    assert.match(s, /computed from the BIC weights of the averaged models/);
  });
}
for (const p of WITHOUT_BF) {
  test(`${p}: does not claim a Bayes factor; its ModelAvg card shows none and invents no weights`, () => {
    const s = read(p);
    assert.ok(!/Bayes Factors use Savage-Dickey|validated against brms\/metaBMA|The one Bayes factor shown|The ModelAvg Bayes factor/.test(s));
    assert.match(s, /No Bayes factor is shown on this page/);
    // The last definition is the one the button runs. In the fast build it averaged with the fixed weights 0.7 and 0.3.
    const f = s.slice(s.lastIndexOf('function runSimplifiedMA()')).split('\n}')[0], el = { innerHTML: '' };
    const studies = [0.3, 0.1, -0.1].map((yi) => ({ yi, vi: 0.04 }));
    vm.runInNewContext(f + '\n}\nrunSimplifiedMA();', { document: { getElementById: () => el }, AppState: { results: { studies } }, showToast() {},
      estimateTau2_DL: () => ({ tau2: 0 }), calculatePooledEstimate: () => ({ theta: 0.1, se: 0.1 }), pnorm: () => 0.2 });
    assert.match(el.innerHTML, /Not available: the model weights here were fixed numbers/);
  });
}
test('Pairwise documentation: same statement', () => {
  const s = read('Pairwiseai/DOCUMENTATION.md');
  assert.ok(!/Savage-Dickey density ratio with importance sampling/.test(s));
  assert.ok(!/\| Bayes Factor \| Importance sampling \|/.test(s));
});
// Served code: expert_upgrade_additions.js replaces the page's own runSimplifiedMA, so that file is run, not the page's copy.
function served() {
  let s = read('Pairwiseai/expert_upgrade_additions.js');
  assert.match(s, /window\.runSimplifiedMA = tcRunRoBMAEnhanced;/);
  const i = s.lastIndexOf('})();');
  s = s.slice(0, i) + ';globalThis.__robma = tcEnhancedRobustBayesianMA;\n' + s.slice(i);
  const noop = () => {}, nil = () => null, el = () => ({ style: {}, appendChild: noop, setAttribute: noop });
  const document = { getElementById: nil, querySelector: nil, querySelectorAll: () => [], addEventListener: noop, readyState: 'loading', createElement: el, body: { appendChild: noop } };
  const sb = { console, document, setTimeout: noop, setInterval: noop, clearInterval: noop, addEventListener: noop, navigator: { userAgent: 'node' }, location: { href: 'http://localhost/' },
    AlmTail: createRequire(import.meta.url)('../../../../shared/upper-tail.js') };
  sb.window = sb; sb.globalThis = sb;
  vm.runInNewContext(s, sb);
  return sb.__robma;
}
// BF10 = posterior odds / prior odds. Every model has the same prior weight, so the prior odds of "effect" are the number
// of effect models to the number of no-effect models. With b_m = exp((BIC_null - BIC_m) / 2), BF10 is the mean b of the
// effect models over the mean b of the two no-effect models (tau2 = 0: b = 1; heterogeneous). It used to be the ratio of the sums.
const V8 = [.04, .03, .05, .04, .06, .03, .05, .04];
const feBF = (y, v) => { // closed form for the fixed-effect model: exp(z^2 / 2) / sqrt(k)
  const w = v.map((x) => 1 / x), z = y.reduce((a, q, j) => a + q * w[j], 0) / Math.sqrt(w.reduce((a, b) => a + b, 0));
  return Math.exp(z * z / 2) / Math.sqrt(y.length);
};
test('bundle, dist and min: BF10 is the mean Bayes factor of the effect models over that of the no-effect models (BIC)', () => {
  const robma = served();
  const mean = (a) => a.reduce((q, x) => q + x, 0) / a.length;
  for (const y of [[.3, .1, -.1, .2, .35, .05, -.05, .25], [.5, .3, .4, .2, .6, .1, .3, .4], [.1, -.1, .05, -.05, .1, 0, -.1, .02]]) {
    const r = robma(y, V8), nul = r.models.find((m) => m.name === 'Null (no effect)'), eff = r.models.filter((m) => m.hasEffect), none = r.models.filter((m) => !m.hasEffect);
    const bf = (m) => Math.exp((nul.bic - m.bic) / 2), b = eff.map(bf), fe = feBF(y, V8), want = mean(b) / mean(none.map(bf));
    assert.equal(eff.length, 4); assert.equal(none.length, 2); // without the selection engine (not loaded here) there is no selection entry (#2710)
    assert.equal(new Set(r.models.map((m) => (m.weight / bf(m)).toPrecision(9))).size, 1, 'equal prior weights');
    assert.ok(Math.abs(b[eff.findIndex((m) => /^FE/.test(m.name))] / fe - 1) < 1e-9, 'closed form of the FE model');
    assert.ok(Math.abs(r.bf10 / want - 1) < 1e-9, `${r.bf10}, expected ${want}`);
    // Closed-form limit: a mean cannot exceed its largest term, here the FE model, and the heterogeneous null has b >= 1 / sqrt(k).
    const top = 2 * fe / (1 + 1 / Math.sqrt(8));
    assert.ok(Math.max(...b) <= fe * (1 + 1e-9) && r.bf10 <= top, `${r.bf10} above ${top}`);
    assert.equal(robma(y, V8, { priorH0: 0.2 }).bf10, r.bf10, 'a Bayes factor does not depend on the prior of H0');
  }
});
// R: metaBMA 0.6.9 inclusion(logml, include = effect models), logml = -BIC / 2 of the models of this page (webR, R 4.5.1), gave
// 10.5028, 12.8939 and 1.14919 with the two selection entries that #2710 took out (they were not likelihoods). The values below are
// the same inclusion factor from the six fits that stay; those fits are unchanged.
// Before the prior odds were counted the page gave 31.5083, 38.6816 and 3.44756.
test('BF10 equals the inclusion Bayes factor of metaBMA on the demo data sets', () => {
  const robma = served();
  const sets = [
    ['SGLT2_ACM', [-0.20223491722553177, -0.07413054815017084, -0.06739831125951579, -0.11114279788131043, -0.1304143234987949], [0.007629289769856017, 0.00901965105875003, 0.004676593694537318, 0.0053134145950846645, 0.04044311573512411], 14.5117293],
    ['BCG', [-0.9386941408703926, -1.6661907290265492, -1.3862943611198908, -1.4564435493129837, -0.21914108567543256, -0.6821480407370766], [0.3571249522536287, 0.208132393657186, 0.43341307814992025, 0.020314412973197363, 0.05195177731712027, 0.008360691438392735], 17.5370869],
    ['eight studies', [.3, .1, -.1, .2, .35, .05, -.05, .25], V8, 1.6110069]
  ];
  for (const [name, y, v, want] of sets) assert.ok(Math.abs(robma(y, v).bf10 / want - 1) < 1e-5, `${name}: ${robma(y, v).bf10}, expected ${want}`);
});
// The pages' own copies run when expert_upgrade_additions.js does not load.
const COPIES = ['app.js', 'app.min.js', ...['bundle', 'dist', 'min'].map((v) => `TruthCert-PairwisePro-v1.0-${v}.html`)];
for (const p of COPIES) test(`${p}: the fallback model averaging divides by the prior odds as well`, () => {
  const s = read('Pairwiseai/' + p);
  // (1) robustBayesianMA with the fits replaced by given BICs. Bayes factors 1, 2, 3, 4, 5 (mean 3) against 1 and 2 (mean 1.5).
  const i = s.indexOf('function robustBayesianMA(e,'), j = s.indexOf('function fitREModel(', i);
  assert.ok(i > 0 && j > i);
  const fit = (b) => () => ({ theta: 0, se: 1, bic: -2 * Math.log(b) }), ctx = { updateRoBMAProgress() {}, nullLikelihood: () => 0,
    nullHetModelRoBMA: () => ({ name: 'Null, heterogeneous', ...fit(2)(), hasBias: false, hasEffect: false }),
    fitREModel: fit(1), fitFEModel: fit(2), fitPETModel: fit(3), fitPEESEModel: fit(4), fitSelectionModelRoBMA: fit(5) };
  vm.runInNewContext(s.slice(i, j) + ';this.r = robustBayesianMA([0, 0], [1, 1])', ctx);
  assert.ok(Math.abs(ctx.r.bf10 - 2) < 1e-9, `${ctx.r.bf10}, expected 2`);
  // (2) the worker: its source is one string literal inside the page
  const a = s.indexOf('function robustBayesianMAWorker('), z = s.lastIndexOf('new Blob(["', a), src = s.slice(z).match(/^new Blob\(\[("(?:[^"\\]|\\.)*")\]/);
  assert.ok(z > 0 && src);
  const w = { self: { postMessage() {} } }, y = [.3, .1, -.1, .2, .35, .05, -.05, .25];
  vm.runInNewContext(JSON.parse(src[1]) + ';this.f = robustBayesianMAWorker', w);
  const r = w.f(y, V8), nul = r.models.find((m) => m.name === 'Null'), bf = (m) => Math.exp((nul.bic - m.bic) / 2), mean = (q) => q.reduce((c, x) => c + x, 0) / q.length;
  const eff = r.models.filter((m) => m.hasEffect), none = r.models.filter((m) => !m.hasEffect), want = mean(eff.map(bf)) / mean(none.map(bf));
  assert.equal(eff.length, 5); assert.equal(none.length, 2);
  assert.ok(Math.abs(bf(eff.find((m) => /^FE/.test(m.name))) / feBF(y, V8) - 1) < 1e-9);
  assert.ok(Math.abs(r.bf10 / want - 1) < 1e-9, `${r.bf10}, expected ${want}`);
});
