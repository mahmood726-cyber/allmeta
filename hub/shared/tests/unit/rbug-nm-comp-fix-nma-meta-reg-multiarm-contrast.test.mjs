// nma-meta-reg (shared/nma-meta-regression.js): a multi-arm study entered as contrasts must give the same fit as the
// same study entered as arms.
// With arm-level input the two baseline contrasts of a three-arm study share the baseline arm's sampling variance
// (covariance = that variance). With contrast-level input the engine sets that covariance to 0, as
// netmeta::netmetareg does, although the three contrast SEs determine it: cov(AB, AC) = (v_AB + v_AC - v_BC) / 2.
// The multi-arm study is then counted as independent comparisons: other estimates, too-small SEs, and results that
// depend on the reference treatment. netmeta() itself gives identical results for both forms of input.
//
// Marked todo: the fix changes the numbers for contrast-level multi-arm input and makes them differ from
// netmetareg (which the page's "Verify in R" script runs), so it needs a decision. See the pull request.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/nma-meta-regression.js');

let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const DESIGNS = [['A', 'B'], ['A', 'C'], ['B', 'C'], ['A', 'B', 'C'], ['A', 'B'], ['A', 'C'], ['A', 'B', 'C'], ['B', 'C'], ['A', 'B'], ['A', 'B', 'C'], ['A', 'C'], ['A', 'B']];
const arms = [];
DESIGNS.forEach((d, i) => {
  const cov = 40 + Math.round(rnd() * 30);
  d.forEach((t) => arms.push({ studyId: 'S' + (20 - i), treatment: t, mean: { A: 0, B: -0.3, C: -0.5 }[t] + (cov - 55) * { A: 0, B: 0.01, C: -0.01 }[t] + (rnd() - 0.5) * 0.4, sd: 1 + rnd() * 0.3, n: 40 + Math.round(rnd() * 60), covariate: cov }));
});
const armRows = E.armsToContrasts(arms, { type: 'continuous', sm: 'MD' }).rows;
const contrastRows = armRows.map(({ armVar, ...r }) => r);   // what a user types as studyId, trtA, trtB, yi, sei, covariate
const numbers = (f, T) => T.slice(1).flatMap((t) => [f.beta_at_mean[t].estimate, f.beta_at_mean[t].se, f.gamma[t].estimate, f.gamma[t].se]);

test('arm-level input: the fit does not depend on the reference treatment (C vs B is the same either way)', () => {
  for (const method of ['FE', 'REML', 'ML']) {
    const a = E.fit(armRows, ['A', 'B', 'C'], { method }), b = E.fit(armRows, ['B', 'A', 'C'], { method });
    assert.ok(Math.abs(b.beta_at_mean.C.estimate - (a.beta_at_mean.C.estimate - a.beta_at_mean.B.estimate)) < 1e-9, method);
  }
});

test('contrast-level input of the same multi-arm studies gives the same fit as arm-level input', { todo: 'decision needed: fix departs from netmetareg, which has the same fault' }, () => {
  for (const method of ['FE', 'REML', 'ML']) {
    const a = numbers(E.fit(armRows, ['A', 'B', 'C'], { method }), ['A', 'B', 'C']);
    const c = numbers(E.fit(contrastRows, ['A', 'B', 'C'], { method }), ['A', 'B', 'C']);
    const worst = Math.max(...a.map((x, i) => Math.abs(x - c[i])));
    assert.ok(worst < 1e-8, `${method}: largest difference between contrast-level and arm-level input ${worst}`);
  }
});

test('contrast-level input: the fit does not depend on the reference treatment', { todo: 'decision needed: same cause' }, () => {
  const a = E.fit(contrastRows, ['A', 'B', 'C'], { method: 'FE' }), b = E.fit(contrastRows, ['B', 'A', 'C'], { method: 'FE' });
  const d = Math.abs(b.beta_at_mean.C.estimate - (a.beta_at_mean.C.estimate - a.beta_at_mean.B.estimate));
  assert.ok(d < 1e-8, `C vs B: ${b.beta_at_mean.C.estimate} with reference B, ${a.beta_at_mean.C.estimate - a.beta_at_mean.B.estimate} derived with reference A`);
});
