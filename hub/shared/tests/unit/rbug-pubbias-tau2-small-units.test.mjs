// pubbias-tests, "Trim and fill, every option" and "Regression and rank tests, every variant" panels: the REML, ML and
// EB estimates of tau^2 must not depend on the unit the effects are entered in. Multiplying every effect and standard
// error by c multiplies tau^2 by c^2 and leaves z, p and k0 unchanged. Both panels stopped their Fisher scoring on an
// absolute change of 1e-12, so with effects in very small units (tau^2 itself near 1e-12) the iteration ended early:
// BCG log risk ratios x 1e-6 gave a REML tau^2 1.3% off in the regression test (p 0.4218 -> 0.4252).
// Same class as the absolute tolerances of metafor's rma.uni (which bite far earlier, at tau^2 near 1e-5).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const TF = require('../../../../pubbias-tests/trimfill-options.js');
const RT = require('../../../../pubbias-tests/regtest-variants.js');
const yi = [-0.8893113339202054, -1.5853886572014306, -1.3480731482996928, -1.4415511900213054, -0.2175473222112957, -0.786115585818864, -1.6208982235983924, 0.011952333523841173, -0.4694176487381487, -1.3713448034727846, -0.33935882833839015, 0.4459134005713783, -0.017313948216879493];
const vi = [0.3255847650039614, 0.19458112139814387, 0.41536796536796533, 0.020010031902247573, 0.05121017216963086, 0.0069056184559087574, 0.22301724757231517, 0.003961579297817733, 0.056434210463248966, 0.07302479361302891, 0.012412214303764718, 0.5325058452001528, 0.07140466407212978];
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const SCALES = [1e-3, 1e-5, 1e-6, 1e-8, 1e-12, 1e3, 1e6];

test('trim-and-fill panel: REML, ML and EB tau^2 of the filled model scale with the unit of the effects', () => {
  for (const method of ['REML', 'ML', 'EB']) {
    const b = TF.trimfill(yi, vi, { method });
    for (const c of SCALES) {
      const s = TF.trimfill(yi.map(y => y * c), vi.map(v => v * c * c), { method });
      assert.equal(s.k0, b.k0, `${method} x${c} k0`);
      assert.ok(rel(s.fit.tau2 / c / c, b.fit.tau2) < 1e-8, `${method} x${c}: tau2 ${s.fit.tau2 / c / c} vs ${b.fit.tau2}`);
      assert.ok(rel(s.fit.est / c, b.fit.est) < 1e-8 && rel(s.fit.se / c, b.fit.se) < 1e-8, `${method} x${c}: estimate`);
    }
  }
});

test('regression-test panel: REML, ML and EB tau^2, z and p do not change with the unit of the effects', () => {
  for (const method of ['REML', 'ML', 'EB']) for (const test_ of ['z', 'knha']) {
    const b = RT.regtest(yi, vi, { method, test: test_ });
    for (const c of SCALES) {
      const s = RT.regtest(yi.map(y => y * c), vi.map(v => v * c * c), { method, test: test_ });
      assert.ok(rel(s.tau2 / c / c, b.tau2) < 1e-8, `${method} ${test_} x${c}: tau2 ${s.tau2 / c / c} vs ${b.tau2}`);
      assert.ok(rel(s.zval, b.zval) < 1e-8 && rel(s.pval, b.pval) < 1e-8, `${method} ${test_} x${c}: z ${s.zval} vs ${b.zval}`);
    }
  }
});

test('ordinary units are untouched: the values metafor 4.8-0 gives for the BCG data', () => {
  // rma(yi, vi, method = "REML", control = list(threshold = 1e-12))$tau2 and regtest(...)$zval
  assert.ok(Math.abs(TF.rma(yi, vi, 'REML').tau2 - 0.3132433) < 5e-7);
  assert.ok(Math.abs(RT.regtest(yi, vi, { method: 'REML' }).zval - (-0.8033)) < 5e-4);
});

test('effects near 1 with very small standard errors: trim and fill converges, as it does about zero', () => {
  // Second check of #1563: with the relative stopping rule the rounding noise of uncentred effects never settled
  // ("Fisher scoring algorithm did not converge (REML)"). trimfill(rma(yi, vi, method = "REML")) in metafor 4.8-0: k0 = 0.
  let seed = 7; const u = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 300; i++) {
    const k = 4 + i % 8, d = [], v = [];
    for (let j = 0; j < k; j++) { d.push((u() - 0.5) * 5); v.push((0.78 + 2.2 * u()) ** 2); }
    for (const method of ['REML', 'ML', 'EB']) {
      let b; try { b = TF.trimfill(d, v, { method }); } catch (e) { continue; } // Fisher scoring itself can cycle, in any unit
      const s = TF.trimfill(d.map(x => 1 + x * 1e-5), v.map(x => x * 1e-10), { method });
      assert.equal(s.k0, b.k0, `set ${i} ${method} k0`);
      assert.ok(Math.abs(s.fit.tau2 * 1e10 - b.fit.tau2) < 1e-8 * (1 + b.fit.tau2), `set ${i} ${method}: ${s.fit.tau2 * 1e10} vs ${b.fit.tau2}`);
    }
  }
});

test('EB where the scoring jumps between two values: the root of its equation, not an error', () => {
  const y = [0.9999997227093671, 0.9999664159890497, 0.999997779766377, 0.9999892355757533, 0.999970337499259];
  const v = [1.2157973080538718e-9, 8.820137256346003e-11, 1.23823059592481e-10, 1.1490060714974842e-9, 7.733908444712409e-10];
  const t2 = TF.rma(y, v, 'EB').tau2, m = y.reduce((s, a) => s + a) / 5;
  const w = v.map(a => 1 / (a + t2)), W = w.reduce((s, a) => s + a), mu = w.reduce((s, a, i) => s + a * (y[i] - m), 0) / W;
  assert.ok(Math.abs(w.reduce((s, a, i) => s + a * (y[i] - m - mu) ** 2, 0) - 4) < 1e-8, 'Q(tau2) = k - 1');
  // metafor 4.8-0 on (y - 1) * 1e5 and v * 1e10, method = "EB". The five studies: tau2 3.408150335e-11. With one study filled,
  // trimfill() stops with "Fisher scoring algorithm did not converge"; rma() of those six with control = list(stepadj = 0.5)
  // does converge, to the Paule-Mandel fit below.
  const r = TF.trimfill(y, v, { method: 'EB' }), near = (x, want, tol) => assert.ok(Math.abs(x - want) < tol, `${x}, metafor ${want}`);
  near(t2, 3.408150335e-11, 1e-20);
  assert.deepEqual([r.k0, r.side], [1, 'left']);
  near(r.fit.tau2, 1.151438538e-11, 1e-20);
  near(r.fit.est, 0.999979576039, 1e-11);
  near(r.fit.se, 6.870825272e-6, 1e-14);
});
