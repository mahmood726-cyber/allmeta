// Codex review of PR #870 (copas orbbound): the automatic side (left) followed the sign of rounding noise.
//
// R 4.5.1, meta 8.3-0, metasens 1.5-3 (webR), the call the panel prints:
//   m <- metagen(c(0.2, 0.2, 0.2), c(0.1, 0.2, 0.3), method.tau = "DL", level.ma = 0.95); orbbound(m)
//   metabias(m, method = "linreg", k.min = 3)$estimate[1] = -2.966e-16 -> left = FALSE
//   k.suspect 1: maxbias 0.05707007835959, TE.common = TE.random = 0.25707007835959478
// orbbound() sets left <- sign(metabias(x, meth = "linreg", k.min = 3)$estimate[1]) == 1. Egger's intercept is exactly
// 0 here (every TE is equal, so TE/seTE is proportional to 1/seTE), so its sign is rounding noise: R itself gives
// 5.38e-16 (left = TRUE, TE 0.14292992164040533) for seTE c(0.3, 0.2, 0.1) and 3.53e-16 (TRUE) for c(0.2, 0.1, 0.3).
// The panel gave 0.14293 for the order Codex used (its normal-equations intercept was +1.57e-15) and 0.25707 reversed.
// Fix: the sign is taken from Egger's intercept written as pairwise sums over a canonical study order,
//   sum_{i<j} (TE_i - TE_j)(seTE_i - seTE_j) / (seTE_i seTE_j)^2  /  sum_{i<j} (seTE_i - seTE_j)^2 / (seTE_i seTE_j)^2,
// which is exactly 0 when all TE are equal: R's rule in exact arithmetic, sign(0) == 1 is FALSE, so left = FALSE in
// every order, equal to R's answer for the order Codex cited (0.25707007835959478).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmCopasCore = require('../../../../shared/copas-core.js');
const O = require('../../../../copas/copas-orbbound.js');

const R_TE_K1 = 0.25707007835959478, R_MAXBIAS_K1 = R_TE_K1 - 0.20000000000000004;   // TE.common 0.20000000000000004 at k.suspect 0
const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));

test('equal TE: automatic left is FALSE in every study order, giving R\'s 0.25707 for the order Codex cited', () => {
  for (const method of ['DL', 'REML']) for (const se of perms([0.1, 0.2, 0.3])) {
    const r = O.fit([0.2, 0.2, 0.2], se, { method_tau: method, level_ma: 0.95, settings: {} });
    assert.ok(!r.refused, r.message);
    assert.equal(r.left, false, `${method} seTE ${se}: left`);
    assert.equal(r.egger, 0, `${method} seTE ${se}: Egger intercept is 0 in exact arithmetic`);
    assert.ok(Math.abs(r.random.TE[1] - R_TE_K1) < 1e-12, `${method} seTE ${se}: random ${r.random.TE[1]} vs R ${R_TE_K1}`);
    assert.ok(Math.abs(r.common.TE[1] - R_TE_K1) < 1e-12, `${method} seTE ${se}: common ${r.common.TE[1]}`);
    assert.ok(Math.abs(r.maxbias[1] - R_MAXBIAS_K1) < 1e-12);
  }
});

test('a clear Egger intercept keeps its sign whatever the order (unchanged behaviour)', () => {
  const te = [0.5, 0.3, 0.1, 0.05], se = [0.4, 0.3, 0.15, 0.1];
  const ref = O.fit(te, se, { method_tau: 'DL', settings: {} });
  assert.equal(ref.left, true);
  for (const p of perms([0, 1, 2, 3])) {
    const r = O.fit(p.map((i) => te[i]), p.map((i) => se[i]), { method_tau: 'DL', settings: {} });
    assert.equal(r.left, true); assert.ok(Math.abs(r.egger - ref.egger) < 1e-12 * Math.abs(ref.egger) + 1e-15);
  }
});
