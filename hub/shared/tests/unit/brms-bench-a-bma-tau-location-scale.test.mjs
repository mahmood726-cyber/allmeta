// brms bench, lane A: shared/bma-tau.js (bma-tau-priors page) and shared/location-scale.js (meta-regression
// page's location-scale model) against fault classes of the 24 Dec audit of brms (brms was not run here).
// Pins for classes these engines do not show ON THESE INPUTS.
//   C002  model weights from marginal likelihoods far below double range (weights are formed after the
//         largest log marginal likelihood is subtracted)
//   C012  (mean sigma)^2 used for mean(sigma^2): the location-scale fit returns one tau^2 per study and no
//         average of SDs; pinned by the reduction to a single tau^2 and by exact unit scaling
//   C023  unit of the outcome
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const B = require(path.join(root, 'shared/bma-tau.js')), LS = require(path.join(root, 'shared/location-scale.js'));
const close = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= rel * Math.max(Math.abs(want), 1e-300), `${what}: ${got} vs ${want}`);

test('bma-tau C002: studies 600 standard errors apart: every log marginal likelihood is far below exp range, the weights are still finite and sum to 1', () => {
  const f = B.fit([0, 600, 1], [1, 1, 1], B.defaultModels());
  assert.ok(f.ok, f.error);
  const w = f.perModel.map((m) => m.weight);
  assert.ok(w.every((x) => Number.isFinite(x) && x >= 0), w.join(' '));
  close(w.reduce((a, x) => a + x, 0), 1, 1e-12, 'sum of weights');
  assert.ok(Number.isFinite(f.muHat) && f.ci_lo < f.muHat && f.muHat < f.ci_hi);
});

test('bma-tau: the averaged mean is the weighted mean of the per-prior means and lies inside its own interval', () => {
  const yi = [0.25, 0.18, 0.40, 0.30, 0.12], vi = [0.08, 0.10, 0.15, 0.09, 0.07].map((s) => s * s);
  const f = B.fit(yi, vi, B.defaultModels());
  close(f.muHat, f.perModel.reduce((a, m) => a + m.weight * m.muHat, 0), 1e-12, 'averaged mean');
  assert.ok(f.ci_lo < f.muHat && f.muHat < f.ci_hi);
});

const yi = [0.1, 0.3, 0.5, 0.2, 0.9, -0.2, 0.4, 0.6], vi = [0.01, 0.02, 0.015, 0.03, 0.05, 0.02, 0.01, 0.04], x = [1, 2, 3, 4, 5, 6, 7, 8];
test('location-scale C023: effects, scale coefficients and log-likelihood scale exactly with the unit (1e-6 to 1e6)', () => {
  const X = x.map((v) => [1, v]), ref = LS.fit(yi, vi, X, X);
  for (const s of [1e-6, 1e-3, 1e3, 1e6]) {
    const r = LS.fit(yi.map((v) => v * s), vi.map((v) => v * s * s), X, X);
    r.beta.forEach((b, j) => close(b / s, ref.beta[j], 1e-7, `beta[${j}] at unit ${s}`));
    close(r.alpha[0] - 2 * Math.log(s), ref.alpha[0], 1e-7, `alpha[0] - 2 log(unit) at unit ${s}`);
    close(r.alpha[1], ref.alpha[1], 1e-7, `alpha[1] at unit ${s}`);
    r.alphaSE.forEach((a, j) => close(a, ref.alphaSE[j], 1e-5, `SE(alpha[${j}]) at unit ${s}`));
    close(r.logLik + yi.length * Math.log(s), ref.logLik, 1e-8, `logLik at unit ${s}`);
    r.tau2.forEach((t, i) => close(t / (s * s), ref.tau2[i], 1e-6, `tau2[${i}] at unit ${s}`));
  }
});

test('location-scale C012: per-study tau^2 is exp(z alpha) for each study; with an intercept-only scale model all are one value', () => {
  const X = x.map((v) => [1, v]), r = LS.fit(yi, vi, X, X);
  r.tau2.forEach((t, i) => close(t, Math.exp(r.alpha[0] + r.alpha[1] * x[i]), 1e-10, `tau2[${i}]`));
  const r0 = LS.fit(yi, vi, X, x.map(() => [1]));
  r0.tau2.forEach((t) => close(t, Math.exp(r0.alpha[0]), 1e-12, 'single tau2'));
  assert.ok(r.logLik >= r0.logLik - 1e-9, 'the larger model cannot have a lower maximised likelihood');
});
