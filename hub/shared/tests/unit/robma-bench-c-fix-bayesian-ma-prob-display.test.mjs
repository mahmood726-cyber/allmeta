// RoBMA 5.0.0 register, class F5 (last line: "posterior probabilities printed as exactly 1.000 or 0.000").
// bayesian-ma, conjugate normal posterior: the cards "P(theta < c)" and "P(|theta| < delta)" use toFixed(3), so a
// posterior probability of 9.9e-79 reads "0.000" and one of 1 - 9.9e-79 reads "1.000". Under a normal posterior with a
// finite threshold neither is exactly 0 or 1 (P(|theta| < 0) with delta = 0 is the one exact zero).
// Reference (closed form, python: math.erfc): three studies 0.5/0.05, 0.52/0.05, 0.48/0.04, prior N(0, 1), tau^2 = 0 (PM):
//   precision 1 + 400 + 400 + 625 = 1426, posterior mean 708 / 1426 = 0.4964936886, sd 0.0264813646
//   P(theta < 0) = 0.5 erfc(18.7488 / sqrt 2) = 9.9003e-79;  P(|theta| < 0.1) = 5.5484e-51
// Run: node --test hub/shared/tests/unit/robma-bench-c-fix-bayesian-ma-prob-display.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const { load } = createRequire(import.meta.url)(path.join(ROOT, 'bayesian-ma/tests/worker-harness.cjs'));
function cards(data, threshold, rope) {
  const h = load(); h.el('f-data').value = data; h.el('f-threshold').value = String(threshold); h.el('f-rope').value = String(rope); h.api.render();
  const out = {};
  for (const m of h.el('stats-wrap').innerHTML.matchAll(/<span class="k">([^<]*)<\/span><span class="v">([^<]*)<\/span>/g)) out[m[1].replace(/&lt;/g, '<')] = m[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  return { out, page: h.c.__almRCheckInputs().page };
}
const POS = 'A, 0.5, 0.05\nB, 0.52, 0.05\nC, 0.48, 0.04', NEG = 'A, -0.5, 0.05\nB, -0.52, 0.05\nC, -0.48, 0.04';

test('P(theta < c) of 9.9e-79 is not printed as 0.000', () => {
  const { out, page } = cards(POS, 0, 0.1);
  assert.ok(Math.abs(page.pLess / 9.9003e-79 - 1) < 1e-4, String(page.pLess));
  assert.ok(Math.abs(page.pInside / 5.5484e-51 - 1) < 1e-4, String(page.pInside));
  assert.equal(out['P(θ < 0.00)'], '< 0.001');
  assert.equal(out['P(|θ| < 0.10)'], '< 0.001');
});
test('P(theta < c) of 1 - 9.9e-79 is not printed as 1.000', () => {
  const { out } = cards(NEG, 0, 0.1);
  assert.equal(out['P(θ < 0.00)'], '> 0.999');
});
test('P(|theta| < delta) of 1 - 2.1e-12 is not printed as 1.000', () => {
  // two studies 0.05/0.01, 0.052/0.01: posterior mean 0.0509974501, sd 0.0070708911; P(|theta| < 0.1) = 1 - 2.1e-12
  const { out } = cards('A, 0.05, 0.01\nB, 0.052, 0.01', 0, 0.1);
  assert.equal(out['P(|θ| < 0.10)'], '> 0.999');
  assert.equal(out['P(θ < 0.00)'], '< 0.001');                          // 2.75e-13
});
test('ordinary probabilities keep 3 decimals, and the exact zero P(|theta| < 0) stays 0.000', () => {
  // two studies 0.2/0.1, 0.3/0.12: P(theta < 0) = 0.000881 (page 0.0008809358), P(|theta| < 0.1) = 0.0342
  const a = cards('A, 0.2, 0.1\nB, 0.3, 0.12', 0, 0.1).out;
  assert.equal(a['P(θ < 0.00)'], '0.001'); assert.equal(a['P(|θ| < 0.10)'], '0.034');
  const b = cards('A, 0.2, 0.1\nB, 0.3, 0.12', 0, 0).out;
  assert.equal(b['P(|θ| < 0.00)'], '0.000');
});
