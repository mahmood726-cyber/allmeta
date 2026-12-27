// bayesian-ma, full Bayesian panel (bayes-full.js): the posterior SDs must not depend on where zero is.
//
// Class: a variance formed as E[x^2] - E[x]^2 loses its digits when the mean is large beside the SD
// (the numeric-helper class of the 24 Dec brms audit; brms itself was not run here). Adding a constant c
// to every estimate moves mu, the predictive effect and each study's own effect by c and leaves every SD
// and tau unchanged. On main the quantiles did that, but the SD column did not: at c = 1e6 (SEs about
// 0.1) the SD of mu read 0.0595 for 0.0730 and at c = 1e7 it read 0.468, beside an unchanged 95% CrI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const BF = require(path.join(here, '../../../../bayesian-ma/bayes-full.js'));
const DATA = [[0.25, 0.08], [0.18, 0.10], [0.40, 0.15], [0.30, 0.09], [0.12, 0.07]];
const fit = (c, muPrior) => BF.fit(DATA.map(([y, se]) => ({ est: y + c, se })), { tauPrior: { type: 'halfnormal', scale: 0.5 }, muPrior: muPrior(c) });
const PRIORS = { 'flat effect prior': () => ({ type: 'flat' }), 'normal effect prior centred on the shift': (c) => ({ type: 'normal', mean: c, sd: 4 }) };

for (const [name, muPrior] of Object.entries(PRIORS)) {
  const ref = fit(0, muPrior);
  for (const c of [1e3, 1e5, 1e6, 1e7, 1e8, -1e7]) {
    test(`${name}: estimates shifted by ${c} keep every SD (tolerance ${c >= 1e8 ? '1e-5' : '1e-6'} relative)`, () => {
      const f = fit(c, muPrior), tol = Math.abs(c) >= 1e8 ? 1e-5 : 1e-6;
      const same = (got, want, what) => assert.ok(Math.abs(got - want) <= tol * want, `${what}: ${got} after the shift, ${want} before`);
      same(f.mu.sd, ref.mu.sd, 'SD of mu');
      same(f.pred.sd, ref.pred.sd, 'SD of the predictive effect');
      f.shrink.forEach((s, i) => same(s.sd, ref.shrink[i].sd, `SD of study ${i + 1}'s own effect`));
      same(f.tau.mean, ref.tau.mean, 'mean of tau');
      same(f.tau.sd, ref.tau.sd, 'SD of tau');
      // the means move by exactly the shift (to the rounding of sums of numbers of size c)
      assert.ok(Math.abs((f.mu.mean - c) - ref.mu.mean) <= 64 * Number.EPSILON * Math.abs(c) + 1e-12, `mean of mu: ${f.mu.mean - c} vs ${ref.mu.mean}`);
    });
  }
}

test('a study with a tiny SE: the SD of its own effect is not above its SE', () => {
  const f = BF.fit([{ est: 0.3, se: 0.1 }, { est: 0.31, se: 1e-9 }, { est: 0.5, se: 0.1 }], {});
  assert.ok(f.shrink[1].sd <= 1e-9 * (1 + 1e-6), `SD ${f.shrink[1].sd} for a study with SE 1e-9`);
  assert.ok(f.shrink[1].sd > 0.5e-9, `SD ${f.shrink[1].sd}`);
});
