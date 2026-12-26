// AIC compares maximised likelihoods. The page took the additive model's likelihood at the Paule-Mandel tau2, below its
// maximum, against the multiplicative model at its own maximum, so the verdict leaned to "multiplicative".
// Oracle: metafor rma(method = "ML") and lm(), validation/multiplicative-nma-choice/reference.R.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
require('../../../../shared/ma-core.js');
const E = require('../../../../shared/multiplicative-nma.js');
const ref = JSON.parse(readFileSync(new URL('../../../../validation/multiplicative-nma-choice/reference.json', import.meta.url), 'utf8'));
const T = ['A', 'B', 'C', 'D'];

test('both AICs and their difference equal the maximum-likelihood fits in R', () => {
  const f = E.fit(ref.rows, T);
  assert.ok(Math.abs(f.additive.aic - ref.aicAdditive) < 1e-6, `additive ${f.additive.aic} vs R ${ref.aicAdditive}`);
  assert.ok(Math.abs(f.multiplicative.aic - ref.aicMultiplicative) < 1e-6);
  assert.ok(Math.abs(f.aicDiff - ref.aicDiff) < 1e-6);
  assert.equal(f.prefer, 'comparable');       // was "multiplicative", delta AIC 4.13
});

test('no tau2 gives the additive model a higher likelihood than the one its AIC uses', () => {
  let s = 11; const U = () => (s = (s * 48271) % 2147483647) / 2147483647; let nets = 0;
  for (let r = 0; r < 60; r++) {
    const rows = []; for (let i = 0; i < 9; i++) { const a = i % 4, b = (a + 1 + Math.floor(U() * 3)) % 4; rows.push({ trtA: T[a], trtB: T[b], yi: 2 * U() - 1, sei: 0.1 + 0.6 * U() }); }
    const f = E.fit(rows, T); if (!f.ok || f.additive.logLik === null) continue; nets++;
    const d = E._buildDesign(rows, T);
    for (let u = -16; u <= 4; u += 0.1) {
      const t2 = Math.exp(u), g = E._fitWLS(d.X, d.y, d.v, t2); let ll = 0;
      d.y.forEach((y, i) => { const v = d.v[i] + t2, e = y - d.X[i].reduce((q, x, k) => q + x * g.beta[k], 0); ll -= 0.5 * (Math.log(2 * Math.PI * v) + e * e / v); });
      assert.ok(f.additive.logLik >= ll - 1e-9, `network ${r}: ${ll} at tau2 ${t2} > ${f.additive.logLik}`);
    }
  }
  assert.ok(nets >= 50, `${nets} networks`);
});

test('the reported tau2 stays Paule-Mandel: Q(tau2) = n - p, or 0', () => {
  const f = E.fit(ref.rows, T), d = E._buildDesign(ref.rows, T);
  assert.ok(Math.abs(E._fitWLS(d.X, d.y, d.v, f.additive.tau2).Q - f.df) < 1e-8);
});
