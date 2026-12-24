// Pairwise Pro (Pairwiseai/app.js, the same code in TruthCert-PairwisePro-v1.0-bundle.html and Truthcert1/app.min.js):
// veveaHedgesSelection() and threeParameterSelectionModel() are labelled as selection-model sensitivity analyses
// (Vevea & Hedges 1995). They MULTIPLY each study's inverse-variance weight by its assumed publication probability.
// A selection model does the opposite: studies that were less likely to be published stand for more unseen studies,
// so the adjusted estimate moves AWAY from the significant studies. With weights 1 / 0.75 / 0.6 the page's "adjusted"
// estimate moves towards the significant studies, i.e. it makes the bias larger.
// Found while checking the related-package fault register, lane "sel" (weightr / selectMeta rows). TEST ONLY, red on main:
// the fix changes numbers that Pairwiseai documents cite, so the owner decides.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const Fixed = require(new URL('pubbias-tests/fixed-weights.js', root).pathname);

function pairwise() {
  const stub = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : stub(), apply: () => stub(), construct: () => stub(), set: () => true });
  const quiet = { log() {}, warn() {}, error() {}, info() {}, debug() {} };
  const ctx = { console: quiet, Math, Number, Array, Object, JSON, Error, Map, Set, Date, String, Boolean, RegExp, Symbol, Promise, isFinite, isNaN, parseFloat, parseInt, Float64Array, Uint32Array, Int32Array, Uint8Array, Infinity, NaN, TypeError, RangeError,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, document: stub(), navigator: { userAgent: 'node' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, location: { search: '', hash: '', href: '' }, performance: { now: () => 0 }, URL: function () {}, Blob: function () {}, fetch: () => Promise.reject(new Error('no')) };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx; ctx.addEventListener = () => {}; ctx.removeEventListener = () => {}; ctx.matchMedia = () => ({ matches: false, addEventListener() {} });
  vm.createContext(ctx);
  for (const f of ['shared/upper-tail.js', 'Pairwiseai/app.js']) { try { vm.runInContext(readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f }); } catch (e) { /* page start-up code needs a real DOM; the functions are defined before it */ } }
  return ctx;
}
const P = pairwise();

// Eight studies: the five large effects are significant (two-sided p < .05), the three small ones are not.
const Y = [0.8, 0.7, 0.9, 0.6, 0.1, 0.05, 0.2, 0.75], V = [0.09, 0.08, 0.1, 0.06, 0.04, 0.05, 0.06, 0.07];
const p2 = Y.map((y, i) => 2 * P.AlmTail.pnormUpper(Math.abs(y) / Math.sqrt(V[i])));

test('the example is what it is meant to be: 5 significant studies with large effects, 3 non-significant with small ones', () => {
  assert.deepEqual(p2.map((p) => p < 0.05), [true, true, true, true, false, false, false, true]);
  assert.ok(Math.max(0.1, 0.05, 0.2) < Math.min(0.8, 0.7, 0.9, 0.6, 0.75));
});

test('Vevea-Hedges sensitivity analysis: favouring significant studies must not raise the estimate', () => {
  for (const [sev, delta] of [['moderate', [1, 0.75, 0.6]], ['severe', [1, 0.5, 0.2]]]) {
    const r = P.veveaHedgesSelection(Y, V, sev);
    // reference: maximum likelihood with these fixed weights (pubbias-tests/fixed-weights.js, checked against metafor and weightr)
    const ref = Fixed.fit(Y, V, { steps: [0.05, 0.10, 1], delta, alternative: 'two.sided' });
    assert.ok(ref.mu < r.unadjusted.theta, 'reference adjusted estimate lies below the unadjusted one');
    assert.ok(r.adjusted.theta <= r.unadjusted.theta + 1e-12,
      `${sev}: adjusted ${r.adjusted.theta.toFixed(4)} is above unadjusted ${r.unadjusted.theta.toFixed(4)}; fixed-weight maximum likelihood gives ${ref.mu.toFixed(4)}`);
  }
});

test('"3-Parameter Selection Model": same direction rule', () => {
  const r = P.threeParameterSelectionModel(Y, V, 'moderate');
  assert.ok(r.adjusted.theta <= r.unadjusted.theta + 1e-12,
    `adjusted ${r.adjusted.theta.toFixed(4)} is above unadjusted ${r.unadjusted.theta.toFixed(4)}`);
  // "bias" is reported as unadjusted minus adjusted; for selection in favour of large effects it cannot be negative
  assert.ok(r.bias >= -1e-12, 'reported bias ' + r.bias);
});

test('limit meta-analysis: with smaller effects in the more precise studies, the limit estimate lies below the pooled one', () => {
  // Limit meta-analysis extrapolates to a study of infinite precision. Here the less precise a study, the larger its effect,
  // so the extrapolation must go down. Check of the direction by hand: weighted regression of y on SE (weights 1/v).
  const w = V.map((v) => 1 / v), x = V.map(Math.sqrt), sw = w.reduce((a, b) => a + b, 0);
  const xb = x.reduce((a, v, i) => a + w[i] * v, 0) / sw, yb = Y.reduce((a, v, i) => a + w[i] * v, 0) / sw;
  const slope = x.reduce((a, v, i) => a + w[i] * (v - xb) * (Y[i] - yb), 0) / x.reduce((a, v, i) => a + w[i] * (v - xb) ** 2, 0);
  assert.ok(slope > 0 && yb - slope * xb < yb, 'effects rise with SE; the intercept at SE = 0 is below the pooled mean');
  const r = P.limitMetaAnalysis(Y, V), est = r.limitEstimate;
  assert.ok(Number.isFinite(est));
  assert.ok(est <= yb, `limit estimate ${est.toFixed(3)} is above the pooled mean ${yb.toFixed(3)} (and above every observed effect, largest ${Math.max(...Y)}); the regression intercept at SE = 0 is ${(yb - slope * xb).toFixed(3)}`);
});
