// copas (shared/copas-core.js, an exact port of metasens::copas including R's optimiser): multiplying every
// effect and SE by a constant should multiply the adjusted estimate, its SE and tau by that constant and
// leave every p-value alone. It does not: with a 12-study example the residual-selection-bias p is 0.4217 at
// scale 1, 0.7230 with the effects in units of 1e-3 and 1.0000 in units of 1e-6; the adjusted SE moves by
// 2.4%; the sensitivity curve (TE_slope) changes from units of 100 upward and collapses at 1e6.
// The cause is in the ported R code path (optim's finite-difference steps and tolerances are absolute), so
// metasens is expected to show the same; that has to be confirmed in R (pc2) before any wording is chosen.
// DECISION NEEDED (standing rule of 24 Dec: keep the R value, add a visible note when the unit moves it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const C = require(path.join(ROOT, 'shared/copas-core.js'));
function lcg(s) { return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; }
function rn(u) { return Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u()); }
function fit(scale) {
  const u = lcg(11), TE = [], seTE = [];
  for (let i = 0; i < 12; i++) { const s = 0.1 + 0.3 * u(); TE.push((0.3 + 0.15 * rn(u) + s * rn(u)) * scale); seTE.push(s * scale); }
  return C.copas({ TE, seTE });
}
const at1 = fit(1);
test('scale 1 values (pin)', () => {
  assert.ok(Math.abs(at1.TE_adjust - 0.168443) < 5e-6 && Math.abs(at1.seTE_adjust - 0.073941) < 5e-6 && Math.abs(at1.pval_rsb_adj - 0.4217) < 5e-4);
});
for (const scale of [1e-3, 0.01, 0.1, 10, 100, 1e3]) {
  test(`effects in units of ${scale}: same p-values, estimates scaled`, () => {
    const r = fit(scale);
    assert.ok(Math.abs(r.TE_adjust / scale - at1.TE_adjust) <= 1e-4 * Math.abs(at1.TE_adjust), `adjusted estimate ${r.TE_adjust / scale} vs ${at1.TE_adjust}`);
    assert.ok(Math.abs(r.seTE_adjust / scale - at1.seTE_adjust) <= 1e-3 * at1.seTE_adjust, `adjusted SE ${r.seTE_adjust / scale} vs ${at1.seTE_adjust}`);
    assert.ok(Math.abs(r.pval_rsb_adj - at1.pval_rsb_adj) <= 2e-3, `residual-bias p ${r.pval_rsb_adj} vs ${at1.pval_rsb_adj}`);
    for (let i = 0; i < at1.TE_slope.length; i++)
      assert.ok(Math.abs(r.TE_slope[i] / scale - at1.TE_slope[i]) <= 2e-3 * Math.abs(at1.TE_slope[i]), `sensitivity curve point ${i}: ${r.TE_slope[i] / scale} vs ${at1.TE_slope[i]}`);
  });
}
