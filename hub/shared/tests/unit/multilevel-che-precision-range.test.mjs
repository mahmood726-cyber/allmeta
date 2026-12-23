import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../../../../multilevel-ma/che-engine.js');

// Adversarial PR #1129 input: synthetic regression data, not study findings.
const rows = [
  [4, 79, 80], [6, 0.83, 0.14832396974191325], [6, 4.8, 15.811388300841896],
  [6, 0.28, 2.0976176963403033], [7, 0.37, 0.02683281572999748],
].map(([cluster, y, se]) => ({ cluster, y, v: se * se }));
const opts = { rho: 0, model: 'CE', method: 'ML' };
// Independent base R 4.6.0: V = diag(SE^2) + tau2 * outer(study, study, `==`),
// profile mu = sum(solve(V) %*% y) / sum(solve(V)); optimise each local peak
// bracketed by a log10(tau2) grid [-9, 8] in steps of .05, also comparing tau2=0.
const expected = { tau2: 0.038733823384962458, mu: 0.55070058069023642,
  logLik: -11.055748395964946, cook: 4.3741579805009751e-6, dfbetas: 0.0020921664754203905 };
const near = (actual, value, label) => assert.ok(Math.abs(actual - value) < 1e-6, `${label}: ${actual} vs ${value}`);

test('CE ML finds the interior maximum despite extremely unequal sampling variances', () => {
  const fit = E.fit(rows, opts);
  near(fit.tau2, expected.tau2, 'tau2');
  near(fit.mu, expected.mu, 'mu');
  near(fit.logLik, expected.logLik, 'logLik');
});

test('an imprecise study is not falsely flagged after full and deleted model refits', () => {
  const d = E.diagnostics(rows, opts), study = d.studies.find((s) => s.study === '4');
  near(study.cook, expected.cook, 'Cook');
  near(study.dfbetas, expected.dfbetas, 'DFBETAS');
  assert.deepEqual(study.flags, []);
});

test('the narrow interior maximum and influence flags survive changes of units', () => {
  for (const scale of [1e-4, 1e3]) {
    const d = E.diagnostics(rows.map((r) => ({ ...r, y: r.y * scale, v: r.v * scale * scale })), opts);
    near(d.fit.tau2 / (scale * scale), expected.tau2, 'rescaled tau2');
    near(d.fit.mu / scale, expected.mu, 'rescaled mu');
    near(d.fit.logLik + rows.length * Math.log(scale), expected.logLik, 'rescaled logLik');
    const study = d.studies.find((s) => s.study === '4');
    near(study.cook, expected.cook, 'rescaled Cook');
    near(study.dfbetas, expected.dfbetas, 'rescaled DFBETAS');
    assert.deepEqual(study.flags, []);
  }
});
