// Truthcert1 (TruthCert-PairwisePro-v1.0-production.html, engine app.min.js): the Paule-Mandel, empirical Bayes and
// profile-likelihood tau2 must not depend on the unit the outcome is entered in. They used an absolute stopping rule
// (1e-8) and fixed search ranges (100 and 5), so the same studies entered in hundredths or thousandths gave a tau2
// wrong by any factor. Rescaling the data by c multiplies the true tau2 by c^2; Paule-Mandel is defined by Q(tau2) = k - 1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const root = new URL('../../../../', import.meta.url);
function engine() {
  const stub = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : stub(), apply: () => stub(), construct: () => stub(), set: () => true });
  const quiet = { log() {}, warn() {}, error() {}, info() {}, debug() {} };
  const ctx = { console: quiet, Math, Number, Array, Object, JSON, Error, Map, Set, Date, String, Boolean, RegExp, Symbol, Promise, isFinite, isNaN, parseFloat, parseInt, Float64Array, Uint32Array, Int32Array, Uint8Array,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, document: stub(), navigator: { userAgent: 'node' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, location: { search: '', hash: '', href: '' }, performance: { now: () => 0 }, URL: function () {}, Blob: function () {}, fetch: () => Promise.reject(new Error('no network')) };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx; ctx.addEventListener = () => {}; ctx.removeEventListener = () => {}; ctx.matchMedia = () => ({ matches: false, addEventListener() {} });
  vm.createContext(ctx);
  try { vm.runInContext(readFileSync(new URL('Truthcert1/app.min.js', root), 'utf8'), ctx, { filename: 'Truthcert1/app.min.js' }); } catch (e) { /* page start-up code needs a real DOM; the functions are defined before it */ }
  return ctx;
}
const P = engine();
const Y = [0.12, 0.85, -0.31, 0.44, 1.20, 0.05, 0.63, -0.10], V = [0.040, 0.090, 0.055, 0.020, 0.150, 0.030, 0.075, 0.045];
const scaled = (f, c) => f(Y.map(y => y * c), V.map(v => v * c * c)).tau2 / (c * c);

test('Paule-Mandel equals the root of Q(tau2) = k - 1 at unit scale', () => {
  const t = P.estimateTau2_PM(Y, V).tau2, w = V.map(v => 1 / (v + t)), W = w.reduce((a, b) => a + b, 0), m = Y.reduce((a, y, i) => a + w[i] * y, 0) / W;
  const q = Y.reduce((a, y, i) => a + w[i] * (y - m) ** 2, 0);
  assert.ok(Math.abs(q - (Y.length - 1)) < 1e-9, 'Q at the reported tau2 is ' + q);
});
for (const m of ['PM', 'EB', 'ProfileLikelihood']) {
  test(m + ': the same studies in other units give the same tau2 (after scaling back)', () => {
    const f = P['estimateTau2_' + m], base = f(Y, V).tau2;
    assert.ok(base > 0.01);
    for (const c of [1e-3, 1e-2, 1e2, 1e3]) {
      const t = scaled(f, c);
      assert.ok(Math.abs(t - base) <= 1e-5 * base, m + ' x' + c + ': ' + t + ' against ' + base);
    }
  });
}
