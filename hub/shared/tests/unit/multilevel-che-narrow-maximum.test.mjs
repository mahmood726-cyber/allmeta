// CHE panel (multilevel-ma/che-engine.js): a narrow interior maximum when one study is far less precise than the
// others. The coarse grid of starts is scaled by the largest spread, so with one very imprecise row every start lay
// far above the maximum and the fit stopped on the boundary tau2 = 0 with a lower log-likelihood.
// Same case and reference as the test on #1129, where the engine fix was made; #1128 did not have it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../../../../multilevel-ma/che-engine.js');

// Synthetic regression data, not study findings: study, effect, standard error.
const rows = [
  [4, 79, 80], [6, 0.83, 0.14832396974191325], [6, 4.8, 15.811388300841896],
  [6, 0.28, 2.0976176963403033], [7, 0.37, 0.02683281572999748],
].map(([cluster, y, se]) => ({ cluster, y, v: se * se }));
const opts = { rho: 0, model: 'CE', method: 'ML' };
// Independent base R 4.6.0 (values as recorded on #1129): V = diag(SE^2) + tau2 * outer(study, study, `==`),
// profile mu = sum(solve(V) %*% y) / sum(solve(V)); each local peak bracketed on a log10(tau2) grid, tau2 = 0 compared.
const expected = { tau2: 0.038733823384962458, mu: 0.55070058069023642, logLik: -11.055748395964946 };
const near = (actual, value, label) => assert.ok(Math.abs(actual - value) < 1e-6, `${label}: ${actual} vs ${value}`);

test('CE ML finds the interior maximum despite extremely unequal sampling variances', () => {
  const fit = E.fit(rows, opts);
  near(fit.tau2, expected.tau2, 'tau2');
  near(fit.mu, expected.mu, 'mu');
  near(fit.logLik, expected.logLik, 'logLik');
});

test('the reported fit is never below the log-likelihood at the reference maximum', () => {
  const fit = E.fit(rows, opts), at = E._evaluate(rows, opts.rho, expected.tau2, 0, opts.method);
  assert.ok(fit.logLik >= at.ll - 1e-9, `fit ${fit.logLik} < ${at.ll} at tau2 = ${expected.tau2}`);
});
