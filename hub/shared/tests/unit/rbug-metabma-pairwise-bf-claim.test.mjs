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
test('the Bayes factor of the bundle, dist and min pages does come from the BIC weights', () => {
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
  const v = [.04, .03, .05, .04, .06, .03, .05, .04], c = [];
  for (const y of [[.3, .1, -.1, .2, .35, .05, -.05, .25], [.5, .3, .4, .2, .6, .1, .3, .4], [.1, -.1, .05, -.05, .1, 0, -.1, .02]]) {
    const r = sb.__robma(y, v), nul = r.models.find((m) => !m.hasEffect), eff = r.models.filter((m) => m.hasEffect);
    // closed form: BIC(null) - BIC(fixed effect) = z^2 - log k
    const w = v.map((x) => 1 / x), sw = w.reduce((a, b) => a + b, 0), z = y.reduce((a, q, j) => a + q * w[j], 0) / Math.sqrt(sw);
    const fe = eff.find((m) => /^FE/.test(m.name));
    assert.ok(Math.abs(nul.bic - fe.bic - (z * z - Math.log(8))) < 1e-9);
    c.push(r.bf10 / eff.reduce((a, m) => a + Math.exp((nul.bic - m.bic) / 2), 0) * (r.models.length - 1));
  }
  // Proportional to the summed BIC weights with one constant for every data set (the prior odds, whatever is chosen for them).
  for (const x of c) assert.ok(Number.isFinite(x) && Math.abs(x / c[0] - 1) < 1e-9, c.join(' '));
});
