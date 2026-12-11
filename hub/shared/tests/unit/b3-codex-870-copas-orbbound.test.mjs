// Codex review of PR #870 (copas orbbound): the automatic side (left) followed the sign of rounding noise.
//
// orbbound() sets left <- sign(metabias(x, meth = "linreg", k.min = 3)$estimate[1]) == 1. R 4.5.1, meta 8.3-0,
// metasens 1.5-3 (webR), for every order p of the three studies and method.tau "DL" and "REML":
//   m <- metagen(te[p], se[p], method.tau = <DL|REML>, level.ma = 0.95)
//   metabias(m, method = "linreg", k.min = 3)$estimate[1]; orbbound(m); orbbound(m, left = TRUE); orbbound(m, left = FALSE)
// (1) te c(0.30, 0.21, 0.38), se c(0.1, 0.2, 0.3) (second Codex finding): the intercept is exactly 0 in decimal
//     arithmetic (pairwise form: -22.5 + 160/9 + 85/18 = 0). R's estimate by order 123..321: -0, -1.52e-16, +7.62e-17,
//     -0, +1.58e-15, +1.52e-16, so R's automatic left is FALSE (random TE at k.suspect 1 = 0.34707007835959469) for
//     orders 123, 132, 231 and TRUE (0.23292992164040527) for 213, 312, 321. The panel picked TRUE, 0.233.
//     left = TRUE: random = common = 0.23292992164040527; left = FALSE: 0.34707007835959469.
// (2) te c(0.2, 0.2, 0.2), se c(0.1, 0.2, 0.3) (first finding): estimate -2.97e-16, -2.97e-16, +3.53e-16, +3.53e-16,
//     0, +5.38e-16; left = TRUE: 0.14292992164040533; left = FALSE: 0.25707007835959478.
// (3) clearly nonzero neighbours, every order: te c(0.30, 0.21, 0.39): +3.461538e-02, left TRUE, 0.23374624817101758;
//     te c(0.30, 0.21, 0.37): -3.461538e-02, left FALSE, 0.34625375182898244.
// Required: when the intercept is 0 within rounding the panel says "direction undetermined" and shows both sides
// instead of picking one; when it is clearly nonzero it agrees with R's sign. The rounding tolerance is
// 16 k eps sum_i |c_i| (|y_i| + |b1| |x_i|) (see eggerTolerance in copas-orbbound.js); over the 1014 corpus fits the
// smallest |intercept| / tolerance is about 5e9, so no corpus result is affected.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmCopasCore = require('../../../../shared/copas-core.js');
const O = require('../../../../copas/copas-orbbound.js');

const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));

const R = {
  codex2: { te: [0.30, 0.21, 0.38], T: 0.23292992164040527, F: 0.34707007835959469 },
  equal: { te: [0.2, 0.2, 0.2], T: 0.14292992164040533, F: 0.25707007835959478 },
};
for (const [name, c] of Object.entries(R)) {
  test(`${name}: Egger's intercept is 0 within rounding, so the side is undetermined and both sides are shown (R's values)`, () => {
    for (const method of ['DL', 'REML']) for (const p of perms([0, 1, 2])) {
      const te = p.map((i) => c.te[i]), se = p.map((i) => [0.1, 0.2, 0.3][i]);
      const r = O.fit(te, se, { method_tau: method, level_ma: 0.95, settings: {} });
      const tag = `${name} ${method} order ${p}`;
      assert.equal(r.refused, 'left-undetermined', `${tag}: ${r.refused} left ${r.left}`);
      assert.match(r.message, /^direction undetermined: Egger.s intercept is 0 within rounding; choose the side/);
      assert.ok(Math.abs(r.egger) <= r.egger_tol && r.egger_tol < 1e-12, tag);
      for (const m of ['random', 'common']) {
        assert.ok(Math.abs(r.both.left_true[m].TE[1] - c.T) < 1e-12, `${tag} TRUE ${m} ${r.both.left_true[m].TE[1]} vs R ${c.T}`);
        assert.ok(Math.abs(r.both.left_false[m].TE[1] - c.F) < 1e-12, `${tag} FALSE ${m} ${r.both.left_false[m].TE[1]} vs R ${c.F}`);
      }
      assert.ok(r.message.includes(c.T.toFixed(4)) && r.message.includes(c.F.toFixed(4)), `${tag}: message shows both sides`);
      // An explicit choice is honoured and gives R's numbers.
      for (const left of [true, false]) {
        const e = O.fit(te, se, { method_tau: method, level_ma: 0.95, settings: { left } });
        assert.ok(!e.refused && e.left === left && Math.abs(e.random.TE[1] - (left ? c.T : c.F)) < 1e-12, `${tag} left=${left}`);
      }
    }
  });
}

test('clearly nonzero neighbours: the automatic side is R\'s sign in every order', () => {
  for (const [te3, left, TE] of [[0.39, true, 0.23374624817101758], [0.37, false, 0.34625375182898244]])
    for (const method of ['DL', 'REML']) for (const p of perms([0, 1, 2])) {
      const r = O.fit(p.map((i) => [0.30, 0.21, te3][i]), p.map((i) => [0.1, 0.2, 0.3][i]), { method_tau: method, level_ma: 0.95, settings: {} });
      assert.ok(!r.refused, r.message);
      assert.equal(r.left, left);
      assert.ok(Math.abs(Math.abs(r.egger) - 3.461538e-02) < 1e-7);
      assert.ok(Math.abs(r.random.TE[1] - TE) < 1e-12, `${te3} ${method} ${p}: ${r.random.TE[1]} vs R ${TE}`);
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
