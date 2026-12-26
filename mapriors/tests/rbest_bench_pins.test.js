// node mapriors/tests/rbest_bench_pins.test.js [page]
// RBesT bug bench (24 Dec 2026): rows of the RBesT 1.12-2 source-reading register (rbest-bench/, result doc
// ALLMETA_VS_RBEST.md) for which the MAPriors engine "does not show these specific faults on the tested inputs".
// Row ids refer to LANE_A/B/C_register.csv. Rows where the page shares or copies the RBesT behaviour are NOT here
// (they are in rbest_bench_shared.test.js, which must fail on main until the fix draft lands).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const h = fs.readFileSync(page, 'utf8');
const s = h.slice(h.indexOf('/* ==== RBesT-model engine (MAPEngine) ==== */'), h.indexOf('/* ==== End RBesT-model engine ==== */'));
const ctx = vm.createContext({ console, Math }); vm.runInContext('var normalCDF,normalQuantile;' + s, ctx); const E = ctx.MAPEngine;
let passed = 0, total = 0;
function test(name, f) { total++; try { f(); passed++; console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + ': ' + e.message); process.exitCode = 1; } }
const N = (w, m, s) => ({ w, m, s });
test('A01 ELIR with a beta shape at the constrain_gt1 floor 1+1e-8 is the exact a+b-type value', () => {
  assert.ok(Math.abs(E.ess({ family: 'beta', comps: [{ w: 1, a: 1 + 1e-8, b: 10 }] }, 'elir') - 11.00000001) < 1e-6);
  assert.ok(Math.abs(E.ess({ family: 'beta', comps: [{ w: 1, a: 10, b: 1 + 1e-8 }] }, 'elir') - 11.00000001) < 1e-6);
});
test('A05 mixture quantile is accurate to 1e-12 of the mixture scale from scale 1 down to 1e-6', () => {
  for (const sc of [1, 1e-2, 1e-3, 1e-4, 1e-6]) {
    const m = { family: 'normal', sigma: 1, comps: [N(.6, 0, sc), N(.4, 3 * sc, 2 * sc)] };
    for (const p of [.025, .1, .5, .9, .975]) { const q = E.qmix(m, p); let lo = -50 * sc, hi = 60 * sc; for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; E.pmix(m, mid) < p ? lo = mid : hi = mid; } assert.ok(Math.abs(q - lo) / sc < 1e-12, `scale ${sc} p ${p}: ${(q - lo) / sc}`); }
  }
});
test('A07 qmix at p = 0 and 1 for multi-component mixtures is the support end, not a finite bracket end', () => {
  const m = { family: 'normal', sigma: 1, comps: [N(.5, 0, 1), N(.5, 3, 1)] };
  assert.strictEqual(E.qmix(m, 0), -Infinity); assert.strictEqual(E.qmix(m, 1), Infinity);
  const b = { family: 'beta', comps: [{ w: .5, a: 2, b: 3 }, { w: .5, a: 5, b: 5 }] };
  assert.strictEqual(E.qmix(b, 0), 0); assert.strictEqual(E.qmix(b, 1), 1);
});
test('A14/A15 robustify and postmix refuse negative weights and Beta(0, b)', () => {
  assert.throws(() => E.robustify({ family: 'normal', sigma: 1, comps: [N(1.5, 0, 1), N(-.5, 1, 1)] }, .2, 0, 1, 1));
  assert.throws(() => E.postmix({ family: 'beta', comps: [{ w: 1, a: 0, b: 3 }] }, { r: 1, n: 5 }));
});
test('A22 control (summary path): postmix with n = 0 returns the prior, no NaN (the non-finite-mean case is fixed in #1848)', () => {
  const p = E.postmix({ family: 'normal', sigma: 1, comps: [N(1, 0, 1)] }, { m: 0, n: 0 });
  assert.strictEqual(p.comps[0].m, 0); assert.strictEqual(p.comps[0].s, 1);
});
test('gMAP refuses a negative reference sigma (row A35 itself, sigma = 0, is copied from RBesT)', () => { assert.throws(() => E.gMAP({ family: 'continuous', sigma: -1, data: [{ y: 1, se: .2 }, { y: 1.2, se: .2 }] })); });
test('B19 expit does not clamp at |eta| = 30 (expit(-40) = 4.248354255291589e-18)', () => {
  assert.ok(Math.abs(E.expit(-40) / 4.248354255291589e-18 - 1) < 1e-14); assert.strictEqual(E.expit(800), 1);
});
test('B04 beta M-step solves digamma(a)-digamma(a+b)=c1, digamma(b)-digamma(a+b)=c2 exactly (Nelder-Mead in RBesT is inexact), and floors at 1+1e-8', () => {
  const ctx2 = vm.createContext({ console, Math }); vm.runInContext('var normalCDF,normalQuantile;' + s.replace('return {normalPDF:pdf', 'return {betaMStep,digamma,normalPDF:pdf'), ctx2); const psi = ctx2.MAPEngine.digamma;
  for (const [a, b] of [[5, 20], [2.5, 3.5], [40, 8], [1.3, 60]]) {
    const c1 = psi(a) - psi(a + b), c2 = psi(b) - psi(a + b), s = ctx2.MAPEngine.betaMStep(c1, c2);
    assert.ok(Math.abs(s.a / a - 1) < 1e-9 && Math.abs(s.b / b - 1) < 1e-9, `Beta(${a},${b}) recovered as (${s.a},${s.b})`);
  }
  const f = ctx2.MAPEngine.betaMStep(psi(.5) - psi(10.5), psi(10) - psi(10.5)); // unconstrained solution has a = 0.5 < 1
  assert.ok(f.a >= 1 + 1e-8 - 1e-12 && f.a < 1.001 && f.b > 1, `floor: (${f.a},${f.b})`);
});
test('A01/A02 ELIR of a single beta with a shape just above 1 equals the closed form; RBesT 1.12-2 on pc2 gave 1.000003 (Beta(10,1+1e-8)), 3.533435 (Beta(10,1.01)), 2.047705 (Beta(1.2,1.1))', () => {
  const el = (a, b) => E.ess({ family: 'beta', comps: [{ w: 1, a, b }] }, 'elir');
  for (const [a, b, ex] of [[10, 1 + 1e-8, 11.00000001], [10, 1.01, 11.01], [1.2, 1.1, 2.3], [2, 3, 5], [30, 70, 100], [300, 700, 1000]]) assert.ok(Math.abs(el(a, b) - ex) < 1e-6 * ex, `Beta(${a},${b}): ${el(a, b)}`);
});
console.log(passed + '/' + total);
