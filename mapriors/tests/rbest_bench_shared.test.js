// node mapriors/tests/rbest_bench_shared.test.js [page]
// RBesT bench rows A12 (mixture sd by E[x^2]-mean^2 cancels) and A22 (postmix with non-finite data) that the page SHARED with RBesT 1.12-2.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const h = fs.readFileSync(page, 'utf8');
const s = h.slice(h.indexOf('/* ==== RBesT-model engine (MAPEngine) ==== */'), h.indexOf('/* ==== End RBesT-model engine ==== */'));
const ctx = vm.createContext({ console, Math }); vm.runInContext('var normalCDF,normalQuantile;' + s, ctx); const E = ctx.MAPEngine;
let passed = 0, total = 0;
function test(name, f) { total++; try { f(); passed++; console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + ': ' + e.message); process.exitCode = 1; } }
const N = (w, m, s) => ({ w, m, s });
test('A12 summary sd of N(1e8, 1) is 1, not 0', () => { assert.ok(Math.abs(E.summary({ family: 'normal', sigma: 1, comps: [N(1, 1e8, 1)] }).sd - 1) < 1e-9); });
test('A12 summary sd of a two-component mixture at mean 1e6, sd 0.01 is 0.01', () => {
  const sd = E.summary({ family: 'normal', sigma: 1, comps: [N(.5, 1e6, .01), N(.5, 1e6, .01)] }).sd; assert.ok(Math.abs(sd - .01) < 1e-9, String(sd)); });
test('A12 summary sd unchanged on an ordinary mixture (0.4 N(0,1) + 0.6 N(3,2): exact sd)', () => {
  const m = { family: 'normal', sigma: 1, comps: [N(.4, 0, 1), N(.6, 3, 2)] }, mean = 1.8, v = .4 * (1 + (0 - mean) ** 2) + .6 * (4 + (3 - mean) ** 2);
  assert.ok(Math.abs(E.summary(m).sd - Math.sqrt(v)) < 1e-14); });
test('A22 postmix refuses a non-finite sample mean instead of returning NaN weights', () => { assert.throws(() => E.postmix({ family: 'normal', sigma: 1, comps: [N(1, 0, 1)] }, { m: NaN, n: 3 })); });
test('B10 ESS panel footnote names the draw-order sensitivity of the EM fit', () => { assert.ok(/draws are in a different order/.test(h.slice(h.indexOf('function engineESSHTML')))); });
console.log(passed + '/' + total);
