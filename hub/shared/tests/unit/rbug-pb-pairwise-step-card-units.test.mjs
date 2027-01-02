// Fault class P1 (unit invariance), found while checking the page against fault classes
// seen in publication-bias R packages (weightr / PublicationBias register: results that
// move when the outcome is expressed in another unit).
//
// Page: Pairwise Pro (Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html). Its live
// selectionModel() and robustBayesianMA() are the ones installed by
// Pairwiseai/expert_upgrade_additions.js. Both floor variances at an absolute 1e-12, so
// data whose standard errors are below about 1e-6 (rates per person-year, concentrations
// in mol/L) lose the adjustment: the "Vevea-Hedges Step Model" card reports 0% change and
// the RoBMA card reports P(bias) = 1.000.
//
// Reference: exact mathematics. Multiplying every effect by c and every variance by c^2
// leaves all z-values, p-values, relative weights and likelihood ratios unchanged, so the
// adjusted estimate must scale by c and the percentage change and posterior probabilities
// must not move. The c = 1 values are the page's own (also read from Chromium).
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

// The step card is the fixed-weight maximum-likelihood fit since January 2027. Reference: metafor 4.8-0 selmodel, two-sided,
// steps .05/.10/1, delta 1/.75/.6: 0.172418603101027 from 0.194740680343012 (see rbug-pb-e-pairwise-live-selection.test.mjs).
test('step card at c = 1 is the selmodel fit (14 studies: 0.194741 -> 0.172419, 11.4625%)', () => {
  const s = P.selectionModel(Y, V, 'step');
  close(s.unadjusted.theta, 0.194741, 5e-6, 'unadjusted');
  close(s.adjusted.theta, 0.172418603101027, 5e-6, 'adjusted');
  close(Number(s.changePct), 100 * (0.194740680343012 - 0.172418603101027) / 0.194740680343012, 1e-4, 'change %');
});

test('step card: adjusted estimate scales with the unit and the % change does not move', () => {
  const ref = P.selectionModel(Y, V, 'step');
  for (const c of UNITS) {
    const s = P.selectionModel(Y.map((y) => y * c), V.map((v) => v * c * c), 'step');
    close(s.adjusted.theta / c, ref.adjusted.theta, 1e-9, `adjusted/c at c=${c}`);
    close(s.adjusted.se / c, ref.adjusted.se, 1e-9, `adjusted se/c at c=${c}`);
    close(Number(s.changePct), Number(ref.changePct), 1e-7, `change % at c=${c}`);
  }
});

test('beta card: same answer in any unit', () => {
  const ref = P.selectionModel(Y, V, 'beta');
  for (const c of UNITS) {
    const s = P.selectionModel(Y.map((y) => y * c), V.map((v) => v * c * c), 'beta');
    close(s.adjusted.theta / c, ref.adjusted.theta, 1e-9, `adjusted/c at c=${c}`);
  }
});

test('RoBMA card: P(bias), P(effect) and the averaged estimate do not depend on the unit', () => {
  const ref = P.robustBayesianMA(Y, V, {});
  // 0.3424 until #2710: the selection entry was not a likelihood; it is now the fixed-weight maximum-likelihood fit.
  close(Number(ref.pBias), 0.423835, 1e-5, 'P(bias) at c=1');
  for (const c of UNITS) {
    const r = P.robustBayesianMA(Y.map((y) => y * c), V.map((v) => v * c * c), {});
    close(Number(r.pBias), Number(ref.pBias), 1e-7, `P(bias) at c=${c}`);
    close(Number(r.pEffect), Number(ref.pEffect), 1e-7, `P(effect) at c=${c}`);
    close(r.theta / c, ref.theta, 1e-7, `theta/c at c=${c}`);
    assert.equal((r.models || []).length, (ref.models || []).length, `models fitted at c=${c}`);
  }
});
