// Lane E pins: the live Pairwise Pro selection card (selectionModel installed by
// Pairwiseai/expert_upgrade_additions.js over the inline engine).
// Class P6 (direction): PublicationBias row 4 / weightr one-sided weight functions give a
// different answer when every effect changes sign. The page's card is two-sided, so the
// mirrored data must give the mirrored result. Class P1 (units) on ordinary scales
// (c = 1e-3 .. 1e6); smaller units are the subject of draft PR #1773.
// Reference: exact mathematics (sign and scale symmetry). Round 3 (2027-01-01): the step
// card was a heuristic (0.169407 here); it is now the fixed-weight maximum likelihood fit,
// so the c = 1 value is pinned to R: metafor 4.8-0 selmodel(rma(Y, V, method="ML"),
// type="stepfun", alternative="two.sided", steps=c(.05,.10,1), delta=c(1,.75,.6))
// gives mu 0.172418603101027, se 0.0397644748012473 (unadjusted ML 0.194740680343012).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

function loadPage() {
  const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : stub()), apply: () => stub(), construct: () => stub(), set: () => true });
  const quiet = { log() {}, warn() {}, error() {}, info() {}, debug() {} };
  const store = { getItem: () => null, setItem() {}, removeItem() {} };
  const ctx = { console: quiet, Math, Number, Array, Object, JSON, Error, Map, Set, WeakMap, Date, String, Boolean, RegExp, Symbol, Promise, isFinite, isNaN, parseFloat, parseInt, Float64Array, Uint32Array, Int32Array, Uint8Array, Infinity, NaN, TypeError, RangeError, URLSearchParams, Intl, TextEncoder, TextDecoder,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, document: stub(), navigator: { userAgent: 'node' },
    MutationObserver: function () { return { observe() {}, disconnect() {} }; }, getComputedStyle: () => ({ getPropertyValue: () => '' }),
    localStorage: store, sessionStorage: store, history: { pushState() {}, replaceState() {} }, location: { search: '', hash: '', href: '' }, performance: { now: () => 0 }, URL: { createObjectURL: () => '' }, Blob: function () {}, fetch: () => Promise.reject(new Error('no network')) };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx; ctx.addEventListener = () => {}; ctx.removeEventListener = () => {}; ctx.matchMedia = () => ({ matches: false, addEventListener() {} });
  vm.createContext(ctx);
  const html = fs.readFileSync(path.join(ROOT, 'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html'), 'utf8');
  const shared = ['upper-tail.js', 'ma-core.js', 'heterogeneity-ci.js'];
  for (const m of html.matchAll(/<script src="\.\.\/shared\/([a-z0-9-]+\.js)"><\/script>/g)) if (!shared.includes(m[1])) shared.push(m[1]);
  for (const f of shared) vm.runInContext(fs.readFileSync(path.join(ROOT, 'shared', f), 'utf8'), ctx, { filename: f });
  const engine = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((s) => s.includes('function estimateTau2_REML('));
  assert.equal(engine.length, 1, 'one inline engine script');
  try { vm.runInContext(engine[0], ctx, { filename: 'bundle-inline.js' }); } catch (e) { /* DOM wiring at the end of the script */ }
  assert.ok(html.includes('expert_upgrade_additions.js'), 'the page loads the additions script');
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'Pairwiseai/expert_upgrade_additions.js'), 'utf8'), ctx, { filename: 'expert_upgrade_additions.js' });
  return ctx;
}

const Y = [0.0749, 0.1478, 0.1494, 0.4629, 0.2121, 0.2442, 0.0205, 0.1392, 0.3467, -0.047, 0.2725, 0.6536, -0.1309, 0.3981];
const V = [0.043414, 0.053428, 0.006924, 0.036326, 0.033049, 0.011371, 0.030561, 0.009403, 0.032885, 0.080063, 0.017686, 0.118009, 0.075972, 0.051636];
const UNITS = [1e-9, 1e-7, 1e-6, 1e-5, 1e-3, 1e3, 1e6, 1e9];
const P = loadPage();
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);

test('P6: mirrored effects give the mirrored step and beta results', () => {
  for (const type of ['step', 'beta']) {
    const a = P.selectionModel(Y, V, type), b = P.selectionModel(Y.map((y) => -y), V, type);
    close(b.adjusted.theta, -a.adjusted.theta, 1e-12, `${type} adjusted`);
    close(b.unadjusted.theta, -a.unadjusted.theta, 1e-12, `${type} unadjusted`);
    // "Change" is (unadjusted - adjusted) / abs(unadjusted): a signed difference, so it mirrors too.
    close(Number(b.changePct), -Number(a.changePct), 1e-9, `${type} change %`);
  }
});

test('P1: step card is the same for units 1e-3 to 1e6', () => {
  const ref = P.selectionModel(Y, V, 'step');
  close(ref.adjusted.theta, 0.172418603101027, 5e-6, 'metafor selmodel value');
  close(ref.adjusted.se, 0.0397644748012473, 5e-5, 'metafor selmodel se');
  close(ref.unadjusted.theta, 0.194740680343012, 1e-9, 'metafor ML value');
  for (const c of [1e-3, 0.1, 10, 1e3, 1e6]) {
    const s = P.selectionModel(Y.map((y) => y * c), V.map((v) => v * c * c), 'step');
    close(s.adjusted.theta / c, ref.adjusted.theta, 1e-9, `adjusted/c at c=${c}`);
    close(Number(s.changePct), Number(ref.changePct), 1e-7, `change % at c=${c}`);
  }
});

test('P2: study order does not change the step card', () => {
  const ref = P.selectionModel(Y, V, 'step');
  const idx = Y.map((_, i) => i).reverse();
  const s = P.selectionModel(idx.map((i) => Y[i]), idx.map((i) => V[i]), 'step');
  close(s.adjusted.theta, ref.adjusted.theta, 1e-12, 'adjusted');
});

test('P9: an effect of exactly 0 is continuous with an effect of 1e-12', () => {
  const y0 = Y.slice(); y0[6] = 0; const y1 = Y.slice(); y1[6] = 1e-12;
  close(P.selectionModel(y0, V, 'step').adjusted.theta, P.selectionModel(y1, V, 'step').adjusted.theta, 1e-9, 'adjusted');
});
