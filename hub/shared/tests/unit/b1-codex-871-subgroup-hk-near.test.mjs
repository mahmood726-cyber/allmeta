// Codex #871, third round.
// (1) Effects equal only up to arithmetic rounding (0.1 / 0.10000000000000002, 0.3 / 0.30000000000000004) missed the
//     exact-equality rule: knha F 4.57e31, p 2.2e-32 on the page. metafor sets s2 to 0 when RSS.knha <= .Machine$double.eps:
//     R 4.6.0, metafor 5.2-1, ctl <- list(threshold = 1e-12, tol = 1e-12, maxiter = 10000):
//       rma(c(.1, .10000000000000002, .3, .30000000000000004), c(.1, .1, .2, .3)^2, mods = ~ factor(c("a","a","b","b")),
//           method = "REML", test = "knha", control = ctl): QM NA, QMp NA.
//     (meta 8.5-0 metagen(..., method.random.ci = "HK") keeps its 1e-17 SEs: Q.b.random 3.83e31, p 0, rounding.)
//     The page now treats effects within rounding of each other as identical (SE 0, NA), as it does for exact ties.
// (2) The exported R printed meta's Q.b.random only (8.11e31, p 0 for yi -.7, -.7, 2.3, 2.3, 2.3, sei .3, .25, .1, .2,
//     .4), not the panel's NA. The export now also computes Q with the panel's rule; run in R 4.6.0 / meta 8.5-0 it prints
//     Q NA, p NA for that input and for (1) (see the PR body).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const S = require('../../../../cumulative-subgroup/subgroup-tests.js');
const mk = (yi, se, g) => yi.map((y, i) => ({ yi: y, vi: se[i] * se[i], group: g[i] }));
const near = mk([0.1, 0.10000000000000002, 0.3, 0.30000000000000004], [0.1, 0.1, 0.2, 0.3], ['a', 'a', 'b', 'b']);
const h = mk([-0.7, -0.7, 2.3, 2.3, 2.3], [0.3, 0.25, 0.1, 0.2, 0.4], ['a', 'a', 'b', 'b', 'b']);

test('(1) effects equal up to rounding: Hartung-Knapp F and p are NA (metafor), subgroup SEs 0, Q NA', () => {
  for (const method of S.METHODS) {
    const r = S.analyze(near, { method, tau: 'common', ci: 'HK' });
    assert.ok(Number.isNaN(r.moderator.F) && Number.isNaN(r.moderator.p), `${method}: F ${r.moderator.F} p ${r.moderator.p}`);
    assert.deepEqual(r.groups.map((g) => g.se), [0, 0], method);
    assert.ok(Number.isNaN(r.between.Q), method + ' Q ' + r.between.Q);
    const s = S.analyze(near, { method, tau: 'separate', ci: 'HK' });
    assert.ok(Number.isNaN(s.between.Q), method + ' separate Q ' + s.between.Q);
  }
});

test('(1) genuinely different effects are untouched (0.1 vs 0.1000001 is not a tie)', () => {
  const d = mk([0.1, 0.1000001, 0.3, 0.31], [0.1, 0.1, 0.2, 0.3], ['a', 'a', 'b', 'b']);
  const r = S.analyze(d, { method: 'REML', tau: 'common', ci: 'HK' });
  assert.ok(r.groups[0].se > 0 && Number.isFinite(r.moderator.F));
});

test('(2) the R export applies the panel\'s zero-spread rule to Q', () => {
  for (const [tau, method] of [['common', 'REML'], ['separate', 'REML'], ['common', 'DL'], ['separate', 'DL'], ['common', 'EE'], ['separate', 'EE'], ['separate', 'HSk']]) {
    const code = S.rCode(h, { method, tau, ci: 'HK' });
    assert.match(code, /same <- tapply\(yi, g, function\(x\) length\(x\) > 1 && diff\(range\(x\)\) <= 64 \* \.Machine\$double\.eps \* max\(abs\(x\)\)\)/, method + ' ' + tau);
    assert.match(code, /the panel's Q|the panel's rule/, method + ' ' + tau);
  }
  assert.doesNotMatch(S.rCode(h, { method: 'REML', tau: 'common', ci: 'classic' }), /same <- tapply/);
});
