// Pairwise Pro and TruthCert1 said "Bayes Factors use Savage-Dickey approximation. Results validated against
// brms/metaBMA." Neither is true: the only Bayes factor shown (ModelAvg card, "BF10") is computed from the BIC weights
// of the averaged models, no code forms a Savage-Dickey ratio, and no comparison with brms or metaBMA is stored.
// Found while testing metaBMA 0.6.9 (R package fault bench, 26 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../../../../' + p, import.meta.url), 'utf8');
const PAGES = [
  ...['bundle', 'dist', 'min', 'fast'].map((v) => `Pairwiseai/TruthCert-PairwisePro-v1.0-${v}.html`),
  'Truthcert1/TruthCert-PairwisePro-v1.0-production.html',
];
for (const p of PAGES) {
  test(`${p}: says how its Bayes factor is computed`, () => {
    const s = read(p);
    assert.ok(!/Bayes Factors use Savage-Dickey/.test(s), 'claims a Savage-Dickey Bayes factor');
    assert.ok(!/validated against brms\/metaBMA/.test(s), 'claims a validation against brms/metaBMA');
    assert.match(s, /computed from the BIC weights of the averaged models/);
  });
}
test('Pairwise documentation: same statement', () => {
  const s = read('Pairwiseai/DOCUMENTATION.md');
  assert.ok(!/Savage-Dickey density ratio with importance sampling/.test(s));
  assert.ok(!/\| Bayes Factor \| Importance sampling \|/.test(s));
});
test('the Bayes factor of the live Pairwise bundle does come from the BIC weights', () => {
  const s = read('Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html');
  const f = s.slice(s.indexOf('function robustBayesianMA(e, t, n = {})'), s.indexOf('function fitSelectionModelRoBMA('));
  assert.match(f, /method: "RoBMA \(BIC approximation\)"/);
  assert.match(f, /bf10: E/);
  assert.ok(!/dickey/i.test(f));
});
