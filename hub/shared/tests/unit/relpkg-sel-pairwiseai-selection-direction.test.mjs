// Pairwise Pro (Pairwiseai/app.js and the built copies, Truthcert1/app.min.js): veveaHedgesSelection() is stored on
// every analysis as selectionModels.moderate / .severe. It MULTIPLIED each study's inverse-variance weight by its
// assumed publication probability. A selection model does the opposite: studies that were less likely to be published
// stand for more unseen studies, so the adjusted estimate moves AWAY from the significant studies. With weights
// 1 / 0.75 / 0.6 the page's "adjusted" estimate moved towards the significant studies (0.469 -> 0.543; severe 0.657).
// Found while checking the related-package fault register, lane "sel" (weightr / selectMeta rows).
// Fixed in the same PR: the function is now the fixed-weight step-function selection likelihood (Vevea & Woods 2005),
// a copy of the hub's engine pubbias-tests/fixed-weights.js (pinned against metafor and weightr) inside each app file.
// threeParameterSelectionModel() and limitMetaAnalysis() have no caller and are NOT changed: their two tests below
// still fail and are marked todo.
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const Fixed = require(fileURLToPath(new URL('pubbias-tests/fixed-weights.js', root)));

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

// ---- every shipped copy against the hub engine ----
const COPIES = ['Pairwiseai/app.js', 'Pairwiseai/app.min.js', 'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', 'Pairwiseai/TruthCert-PairwisePro-v1.0-dist.html',
  'Pairwiseai/TruthCert-PairwisePro-v1.0-min.html', 'Pairwiseai/TruthCert-PairwisePro-v1.0-optimized.html', 'Truthcert1/app.min.js',
  // second review (reviewer B): this older page is kept as a build beside the others (Pairwiseai/tests list it) and still had the old function
  'Pairwiseai/pairwise-pro-v2_2_evalue (5).html'];
// the function with its engine, cut out of the file and run with nothing else: it must be self-contained
function cut(file) {
  const src = readFileSync(new URL(file, root), 'utf8'), a = src.indexOf('const PwFixedWeights = (function () {'), f = src.indexOf('function veveaHedgesSelection(', a);
  assert.ok(a >= 0 && f > a, file + ': engine and function found'); assert.equal(src.split('function veveaHedgesSelection(').length, 2, file + ': one definition');
  let i = src.indexOf('{', f), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) break; }
  const ctx = { Math, Number, Array, Object, Error, isFinite }; vm.createContext(ctx);
  vm.runInContext(src.slice(a, i + 1) + '; this.veveaHedgesSelection = veveaHedgesSelection;', ctx);
  return { fn: ctx.veveaHedgesSelection, text: src.slice(a, i + 1) };
}
// dat.bcg (metafor), log risk ratios: effects below zero, large heterogeneity
const BCG_Y = [-0.8893, -1.5854, -1.3481, -1.4416, -0.2175, -0.7861, -1.6209, 0.0120, -0.4694, -1.3713, -0.3394, 0.4459, -0.0173];
const BCG_V = [0.3256, 0.1946, 0.4154, 0.0200, 0.0512, 0.0069, 0.2230, 0.0040, 0.0564, 0.0730, 0.0124, 0.5325, 0.0714];
const DATA = {
  'eight studies, five significant': [Y, V],
  'BCG log risk ratios (negative effects)': [BCG_Y, BCG_V],
  'homogeneous, tau2 at 0': [[0.30, 0.25, 0.35, 0.28, 0.33, 0.10], [0.01, 0.02, 0.015, 0.012, 0.02, 0.03]],
  'effects of both signs': [[0.5, -0.4, 0.9, -0.1, 0.05, 0.7, -0.6, 0.3, 0.02, 1.1], [0.04, 0.03, 0.09, 0.02, 0.01, 0.06, 0.05, 0.03, 0.008, 0.12]],
};
const SPEC = { moderate: { steps: [0.05, 0.10, 1], delta: [1, 0.75, 0.6] }, severe: { steps: [0.05, 0.10, 1], delta: [1, 0.5, 0.2] } };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);

for (const file of COPIES) {
  let cached; const C = { get fn() { return (cached ||= cut(file)).fn; }, get text() { return (cached ||= cut(file)).text; } };   // cut inside the tests, so a copy without the engine fails its own tests only
  test(file + ': moderate / severe = hub fixed-weights.js on four data sets, both directions, and under unit scaling', () => {
    for (const [name, [y0, v0]] of Object.entries(DATA)) for (const sev of ['moderate', 'severe']) for (const sign of [1, -1]) for (const c of [1, 1e-4, 1e3]) {
      const y = y0.map((x) => sign * c * x), v = v0.map((x) => c * c * x), what = `${name}, ${sev}, sign ${sign}, scale ${c}`;
      const ref = Fixed.fit(y, v, { ...SPEC[sev], alternative: 'two.sided' }), un = Fixed.unadjusted(y, v, {});
      const r = C.fn(y, v, sev);
      assert.equal(r.available, true, what);
      near(r.adjusted.theta / c, ref.mu / c, 1e-8, what + ' adjusted'); near(r.adjusted.se / c, ref.se / c, 1e-8, what + ' se');
      near(r.adjusted.tau2 / (c * c), ref.tau2 / (c * c), 1e-8, what + ' tau2'); near(r.unadjusted.theta / c, un.mu / c, 1e-8, what + ' unadjusted');
      near(r.adjusted.ci_lower / c, (ref.mu - 1.959963984540054 * ref.se) / c, 1e-8, what + ' ci');
      // against the unscaled, unsigned fit of the same copy: exact scaling and sign symmetry (to 1e-6, the optimiser's precision)
      const b = C.fn(y0, v0, sev);
      near(sign * r.adjusted.theta / c, b.adjusted.theta, 1e-6, what + ' scales'); near(r.adjusted.se / c, b.adjusted.se, 1e-6, what + ' se scales');
      near(sign * r.change / c, b.change, 1e-6, what + ' change scales'); near(r.change_in_se, b.change_in_se, 1e-5, what + ' change in SE is unit-free');
      assert.deepEqual(Array.from(r.selection_weights), Array.from(b.selection_weights), what + ' same intervals');
    }
  });
  test(file + ': the worked example: 0.398 (moderate) and 0.280 (severe), below the unadjusted estimate, not 0.543 / 0.657', () => {
    const m = C.fn(Y, V, 'moderate'), s = C.fn(Y, V, 'severe');
    near(m.adjusted.theta, 0.39836, 1e-4, 'moderate'); near(s.adjusted.theta, 0.28014, 1e-4, 'severe'); near(m.unadjusted.theta, 0.46285, 1e-4, 'unadjusted (ML)');
    assert.ok(s.adjusted.theta < m.adjusted.theta && m.adjusted.theta < m.unadjusted.theta);
    assert.deepEqual(Array.from(m.selection_weights), [1, 1, 1, 1, 0.6, 0.6, 0.6, 1]); assert.deepEqual(Array.from(s.selection_weights), [1, 1, 1, 1, 0.2, 0.2, 0.2, 1]);
    assert.equal(m.weights_used.p_05_10, 0.75); assert.equal(s.weights_used.p_gt_10, 0.2);
    assert.match(m.interpretation, /does not test whether selection took place/);
  });
  test(file + ': every study significant: each has weight 1, and the estimate still moves towards the null', () => {
    // all five have two-sided p < .05, so every study is in the first interval (weight 1). The model still lowers the
    // estimate: the intervals with weight below 1 are empty in the data but not in the likelihood.
    const y = [0.8, 0.7, 0.9, 0.6, 0.75], v = [0.09, 0.08, 0.1, 0.06, 0.07];
    y.forEach((e, i) => assert.ok(Math.abs(e) / Math.sqrt(v[i]) > 1.96));
    for (const sev of ['moderate', 'severe']) {
      const r = C.fn(y, v, sev), ref = Fixed.fit(y, v, { ...SPEC[sev], alternative: 'two.sided' });
      assert.equal(r.available, true); assert.deepEqual(Array.from(r.selection_weights), [1, 1, 1, 1, 1]);
      near(r.adjusted.theta, ref.mu, 1e-8, sev); assert.ok(r.adjusted.theta < r.unadjusted.theta);
    }
  });
  test(file + ': too few studies, or arrays of unequal length, are refused, not guessed', () => {
    const one = C.fn([0.5], [0.01], 'moderate'); assert.equal(one.available, false); assert.match(one.reason, /at least 2 studies/);
    assert.equal(C.fn([0.5, 0.4], [0.01, 0.02, 0.03], 'moderate').available, false);
  });
  // second review (reviewer B): the unadjusted fit stood outside the try, so these inputs THREW instead of returning
  // { available: false, reason } like every other refusal; in the Bias-tab caller the throw skipped PET-PEESE and the panel.
  test(file + ': a study with variance 0, a negative variance or a missing effect is refused with a reason, not thrown', () => {
    for (const [y, v] of [[[0.5, 0.4, 0.3], [0.01, 0, 0.02]], [[0.5, 0.4, 0.3], [0.01, -1, 0.02]], [[0.5, NaN, 0.2], [0.01, 0.02, 0.03]]]) for (const sev of ['moderate', 'severe', 'one_tailed']) {
      let r; assert.doesNotThrow(() => { r = C.fn(y, v, sev); }, `${sev}, variances ${v}, effects ${y}`);
      assert.equal(r.available, false); assert.equal(r.severity, sev); assert.equal(r.k, 3);
      assert.match(r.reason, /Study 2 needs a finite effect and a positive standard error/);
    }
  });
  test(file + ': the engine inside the file is an unchanged copy of the hub code', () => {
    const lines = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean);
    const sp = readFileSync(new URL('pubbias-tests/selmodel-panel.js', root), 'utf8').split('\n'), fw = readFileSync(new URL('pubbias-tests/fixed-weights.js', root), 'utf8').split('\n');
    const a = sp.findIndex((l) => l.includes('normal distribution (ports of')), q = sp.findIndex((l) => l.startsWith('  function qnorm(')), e = sp.findIndex((l, i) => i > q && l === '  }');
    const c0 = fw.findIndex((l) => l.startsWith('  const LOG_SQRT_2PI')), f0 = fw.findIndex((l) => l.startsWith('  function fail(')), f1 = fw.findIndex((l) => l.startsWith('  function unadjusted('));
    const want = lines([...sp.slice(a, e + 1), ...fw.slice(c0, c0 + 2), ...fw.slice(f0, f1 + 1)].join('\n'));
    const t = C.text, x = t.indexOf('// >>> copied from'), z = t.indexOf('// <<< end of copied code');
    assert.deepEqual(lines(t.slice(t.indexOf('\n', x) + 1, z)), want);
  });
}

// The Bias-tab caller of Pairwiseai/app.js (onTabActivate): with a zero variance among the studies it must still
// run PET-PEESE and render the panel. Trim-and-fill, PET-PEESE and the renderer are replaced by recorders here.
test('Pairwiseai/app.js, opening the Bias tab with a zero-variance study: PET-PEESE still runs and the panel is rendered', () => {
  const out = vm.runInContext(`(() => {
    const calls = [];
    trimAndFill = () => ({ ok: true }); petPeese = () => { calls.push('petPeese'); return {}; };
    safeRender = (fn, id) => { calls.push('render ' + id); };
    AppState.results = { yi: [0.5, 0.4, 0.3], vi: [0.01, 0, 0.02] };
    onTabActivate('bias');
    return { calls, sel: AppState.results.selectionModels };
  })()`, P);
  assert.deepEqual(Array.from(out.calls), ['petPeese', 'render panel-bias']);
  assert.equal(out.sel.moderate.available, false); assert.equal(out.sel.severe.available, false);
  assert.match(out.sel.moderate.reason, /positive standard error/);
});

test('"3-Parameter Selection Model": same direction rule', { todo: 'threeParameterSelectionModel() has no caller and was left unchanged; it still multiplies the weights' }, () => {
  const r = P.threeParameterSelectionModel(Y, V, 'moderate');
  assert.ok(r.adjusted.theta <= r.unadjusted.theta + 1e-12,
    `adjusted ${r.adjusted.theta.toFixed(4)} is above unadjusted ${r.unadjusted.theta.toFixed(4)}`);
  // "bias" is reported as unadjusted minus adjusted; for selection in favour of large effects it cannot be negative
  assert.ok(r.bias >= -1e-12, 'reported bias ' + r.bias);
});

test('limit meta-analysis: with smaller effects in the more precise studies, the limit estimate lies below the pooled one', { todo: 'limitMetaAnalysis() has no caller and was left unchanged' }, () => {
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
