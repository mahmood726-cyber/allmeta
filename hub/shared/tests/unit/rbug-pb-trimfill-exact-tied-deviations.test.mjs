// Trim and fill: when two studies are exactly the same distance from the trimmed mean, rounding decides k0.
// Numbers kept; a visible note gives the k0 that ranking those distances as equal would give.
// Class P2 (ties) and P15 of the publication-bias R package review.
// The rank-based estimators rank |y_i - mean|. With effects on a 0.1 grid many of these distances are exactly equal,
// but in floating point they differ in the last bit, so the ranks (and then k0) are set by rounding. Example: with one
// common SE of 0.2 the fixed-effect engines give k0 2 when the variance is computed as 0.2 * 0.2 and k0 0 when it is
// written 0.04. The reference is exact integer arithmetic (BigInt), written in this file.
//   T9,  side right: exact k0 0.  metafor 4.8-0 (webR): FE 0, DL 1, REML 1.  meta 8.3-0: 0.
//   T29, side right: exact k0 1.  metafor 4.8-0 (webR): FE 2, DL 1, REML 1.  meta 8.3-0: 2.
// So R is itself decided by rounding here; no single R answer exists to match.
// Decision taken: the numbers stay. The engines gain an option that is off by default (tieTol: distances within
// 1e-9 relative are ranked as equal); shared/trimfill-notes.js reruns the engine with it, and when k0 differs
// funnel-plot, the limit-ma comparisons panel and pubbias-tests (main row; metafor column of the options panel) show
// a note. This branch contains the row-order note (rbug-pb-trimfill-tied-effects-row-order) as its base.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const require = createRequire(import.meta.url);

// ---- engines, from the files the pages load ----
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const S = require('../../../../shared/trimfill.js');
const T = require('../../../../pubbias-tests/trimfill-options.js');
function pubbiasInline() {            // the page's own trimFill(), with the inline helpers it calls
  const sink = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : typeof k === 'symbol' ? undefined : sink), apply: () => sink, construct: () => sink });
  const el = () => new Proxy({ value: '', innerHTML: '', textContent: '', style: {}, dataset: {}, addEventListener() {}, querySelectorAll: () => [], querySelector: () => null },
    { get: (t, k) => (k in t ? t[k] : typeof k === 'symbol' ? undefined : sink), set: (t, k, v) => { t[k] = v; return true; } });
  const els = new Map(), byId = (id) => { if (!els.has(id)) els.set(id, el()); return els.get(id); };
  const ctx = vm.createContext({ console: { log() {}, warn() {}, error() {} }, Math, Number, JSON, URL, URLSearchParams, setTimeout: () => 0, clearTimeout() {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, location: { href: 'http://localhost/', search: '', hash: '' }, history: { replaceState() {} }, navigator: { userAgent: 'node' } });
  ctx.window = ctx; ctx.globalThis = ctx; ctx.alm = sink; ctx.addEventListener = () => {};
  ctx.document = { getElementById: byId, querySelector: () => el(), querySelectorAll: () => [], createElement: () => el(), body: el(), readyState: 'complete', addEventListener() {} };
  vm.runInContext(read('shared/ma-core.js'), ctx);
  const html = read('pubbias-tests/index.html');
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('function trimFill('));
  vm.runInContext(inline, ctx, { filename: 'pubbias-tests/index.html' });
  return ctx.__almPubBiasEngine;
}
const E = pubbiasInline();
const { MetaAnalysisMethods } = require('../../../../HTA/src/engine/metaMethods.js');
const hm = new MetaAnalysisMethods();
function htaEditorial() {
  const ctx = vm.createContext({ console: { log() {}, warn() {}, error() {} }, Math, performance, document: { addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; } } });
  ctx.window = ctx; ctx.globalThis = ctx; ctx.EVPPICalculator = function () {}; ctx.NetworkMetaAnalysis = function () {};
  for (const f of ['shared/upper-tail.js', 'shared/ma-core.js', 'HTA/src/engine/editorialRevisions.js']) vm.runInContext(read(f), ctx, { filename: f });
  return new ctx.PublicationBiasTests();
}
const he = htaEditorial();
function truthcert1() {               // trimAndFill of Truthcert1/app.min.js with the top-level functions and constants it needs
  const src = read('Truthcert1/app.min.js');
  const fn = (name) => { const m = new RegExp('(^|\\n)function ' + name + '\\(').exec(src); if (!m) return null;
    let i = m.index + m[0].length, depth = 1; while (depth) { const ch = src[i++]; if (ch === '(') depth++; else if (ch === ')') depth--; }
    i = src.indexOf('{', i); let d = 0, j = i; do { const ch = src[j++]; if (ch === '{') d++; else if (ch === '}') d--; } while (d); return src.slice(m.index, j); };
  const decl = (name) => { const m = new RegExp('\\n(const|let|var) ' + name + '\\s*=\\s*').exec(src); if (!m) throw Error('Truthcert1/app.min.js: cannot find ' + name);
    const i = m.index + m[0].length; if (src[i] === '{' || src[i] === '[') { let d = 0, j = i; do { const ch = src[j++]; if (ch === '{' || ch === '[') d++; else if (ch === '}' || ch === ']') d--; } while (d); return src.slice(m.index, j) + ';'; }
    return src.slice(m.index, src.indexOf('\n', i)); };
  const make = () => { const c = vm.createContext({ Math, Number, isFinite, console: { log() {}, warn() {}, error() {} } }); c.window = c; c.globalThis = c;
    for (const f of ['shared/upper-tail.js', 'shared/ma-core.js']) vm.runInContext(read(f), c); return c; };
  const parts = [fn('trimAndFill')]; let ctx = null;
  return (y, v, side) => {
    for (let tries = 0; tries < 120; tries++) {
      if (!ctx) { ctx = make(); vm.runInContext(parts.join('\n'), ctx); }
      try { ctx.__a = [y, v, side]; return vm.runInContext('trimAndFill(__a[0], __a[1], __a[2])', ctx); }
      catch (e) { const m = /(\w+) is not defined/.exec(e.message); if (!m) throw e; const f = fn(m[1]); if (f) parts.push(f); else parts.unshift(decl(m[1])); ctx = null; }
    }
    throw Error('Truthcert1: could not resolve the engine dependencies');
  };
}
const tc = truthcert1();
const ipdApp = fileURLToPath(new URL('IPD-Meta-Pro/', root));
process.env.IPD_TEST_PAGE = path.join(ipdApp, 'ipd-meta-pro.html');
const ipdPage = require(path.join(ipdApp, 'tests', 'lane-harness.cjs')).page();
const ipd = (y, v, side) => { ipdPage.sandbox.__d = { y, v, side }; return JSON.parse(ipdPage.run('JSON.stringify(PublicationBias.trimAndFill(__d.y, __d.v, __d.side))')); };

// name -> { run(y, v, side) -> { k0, side, est, se } (throws when the engine refuses), R key builder, sides it takes }
const sh = (method, extra = {}) => (y, v, side) => { const r = S.trimAndFill(y, v, Object.assign({ method }, extra, side === 'auto' ? {} : { side })); return { k0: r.k0, side: r.side, est: r.mu, se: r.se }; };
const opt = (method, estimator) => (y, v, side) => { const r = T.trimfill(y, v, { method, estimator, side }); return { k0: r.k0, side: r.side, est: r.fit.est, se: r.fit.se, seK0: r.seK0, pK0: r.pK0 }; };
const metaVar = (methodTau, type, maCommon) => (y, v, side) => { const r = T.metaTrimfill(y, v, { methodTau, type, maCommon, left: side === 'auto' ? null : side === 'left', trimThreshold: 1e-5 });
  return { k0: r.k0, side: r.left ? 'left' : 'right', est: r.random.est, se: r.random.se }; };
const ENGINES = {
  'shared/trimfill.js FE (funnel-plot)': { run: sh('FE'), key: (id, sd) => ['metafor', `${id}|FE|L0|${sd}`] },
  'shared/trimfill.js DL (spec-collapse)': { run: sh('DL'), key: (id, sd) => ['metafor', `${id}|DL|L0|${sd}`] },
  'shared/trimfill.js REML': { run: sh('REML'), key: (id, sd) => ['metafor', `${id}|REML|L0|${sd}`], reml: true },
  'shared/trimfill.js DL maCommon (limit-ma comparisons)': { run: sh('DL', { maCommon: true }), key: (id, sd) => ['meta', `${id}|DL|Lc|${sd}`] },
  'pubbias-tests inline trimFill (main table)': { run: (y, v) => { const r = E.trimFill(y.map((t, i) => ({ te: t, se: Math.sqrt(v[i]) }))); return { k0: r.k0, side: null, est: r.est, se: r.se }; },
    key: (id, sd) => ['metafor', `${id}|REML|L0|${sd}`], sides: ['auto'], reml: true },
  'Truthcert1/app.min.js (REML)': { run: (y, v, side) => { const r = tc(y, v, side); return { k0: r.k0_imputed, side: r.side, est: r.adjusted.effect, se: r.adjusted.se }; }, key: (id, sd) => ['metafor', `${id}|REML|L0|${sd}`], reml: true },
  'HTA metaMethods.js (FE)': { run: (y, v, side) => { const r = hm.trimAndFill(y.map((e, i) => ({ effect: e, se: Math.sqrt(v[i]) })), side); if (r.error) throw Error(r.error); return { k0: r.nMissing, side: r.side, est: r.adjusted.effect, se: r.adjusted.se }; },
    key: (id, sd) => ['metafor', `${id}|FE|L0|${sd}`] },
  'HTA editorialRevisions.js (DL)': { run: (y, v, side) => { const r = he.trimAndFill(y, v, side); if (r.error) throw Error(r.error); return { k0: r.nMissing, side: r.side, est: r.adjustedEstimate.effect, se: r.adjustedEstimate.se }; },
    key: (id, sd) => ['metafor', `${id}|DL|L0|${sd}`] },
  'IPD-Meta-Pro (DL)': { run: (y, v, side) => { const r = ipd(y, v, side); if (r.error) throw Error(r.error); return { k0: r.k0, side: r.side, est: r.adjusted.pooled, se: r.adjusted.se }; }, key: (id, sd) => ['metafor', `${id}|DL|L0|${sd}`] },
};
for (const m of ['FE', 'DL', 'REML']) for (const e of ['L0', 'R0', 'Q0'])
  ENGINES[`pubbias-tests options: metafor ${m} ${e}`] = { run: opt(m, e), key: (id, sd) => ['metafor', `${id}|${m}|${e}|${sd}`], reml: m === 'REML', sides: e === 'L0' ? undefined : ['auto'], k0stats: true };
for (const m of ['REML', 'DL']) for (const ty of ['L', 'R']) for (const mc of [true, false])
  ENGINES[`pubbias-tests options: meta ${m} type ${ty} ${mc ? 'common' : 'random'}`] = { run: metaVar(m, ty, mc), key: (id, sd) => ['meta', `${id}|${m}|${ty}${mc ? 'c' : 'r'}|${sd}`], reml: m === 'REML', sides: m === 'DL' && ty === 'L' && mc ? undefined : ['auto'] };


const T9 = [0.4, 0.6, 0.6, 0.4, 0.6, 0.1, 0.8, 0.6, 0.7, 0.8, 1];
const T29 = [0.1, 0.4, 0.4, 0.5, 0.2, 0.3, 0.2, 0.8];
const SE = 0.2;
// Unequal SEs, automatic side: fixed-effect k0 2 as computed, 4 with the tied distances ranked as equal. No distance is 0 here,
// so the shared engine's rule for distances of rounding size does not settle it.
const D9 = { te: [0.8, 0.4, 0.4, 0, 1, 0.9, 1, 0.8, -0.1, 0.6], se: [0.2, 0.2, 0.1, 0.1, 0.1, 0.1, 0.2, 0.2, 0.1, 0.1] };
// REML with tau^2 = 0 at the trimmed fit: k0 1 as computed, 2 with the tied distances ranked as equal.
const D6 = { te: [0.7, 0.6, 0.4, 0.4, -0.1, 0.2], se: [0.4, 0.2, 0.2, 0.2, 0.2, 0.2] };

const N = require('../../../../shared/trimfill-notes.js');

// Exact L0 for effects on a 0.1 grid and SEs on a 0.1 grid: fixed-effect mean as a fraction, distances compared as
// integers. ties 'first' = rank(ties.method = "first") on the exact values (metafor); 'average' = rank() (meta).
function exactL0(te, se, side, ties = 'first') {
  const s = side === 'right' ? -1n : 1n, gcd = (p, q) => { while (q) [p, q] = [q, p % q]; return p; };
  const Y0 = te.map((v) => s * BigInt(Math.round(v * 10))), S2 = se.map((v) => BigInt(Math.round(v * 10)) ** 2n);
  const L = S2.reduce((p, q) => p * q / gcd(p, q), 1n), W0 = S2.map((v) => L / v);
  const idx = Y0.map((_, i) => i).sort((p, q) => (Y0[p] < Y0[q] ? -1 : Y0[p] > Y0[q] ? 1 : p - q));
  const y = idx.map((i) => Y0[i]), w = idx.map((i) => W0[i]), k = y.length;
  let k0 = 0, sav = -1, it = 0;
  while (k0 !== sav && k0 < k) {
    sav = k0; if (++it > 100) return null;
    let num = 0n, den = 0n;
    for (let i = 0; i < k - k0; i++) { num += w[i] * y[i]; den += w[i]; }
    const d = y.map((v) => v * den - num), abs = d.map((v) => (v < 0n ? -v : v));
    const ord = d.map((_, i) => i).sort((p, q) => (abs[p] < abs[q] ? -1 : abs[p] > abs[q] ? 1 : p - q));
    const rank = new Array(k);
    if (ties === 'first') ord.forEach((i, r) => { rank[i] = r + 1; });
    else for (let p = 0; p < k;) { let q = p; while (q + 1 < k && abs[ord[q + 1]] === abs[ord[p]]) q++; for (let j = p; j <= q; j++) rank[ord[j]] = (p + q) / 2 + 1; p = q + 1; }
    let Sr = 0; for (let i = 0; i < k; i++) if (d[i] > 0n) Sr += rank[i];
    k0 = Math.max(0, Math.round((4 * Sr - k * (k + 1)) / (2 * k - 1)));
  }
  return Math.min(k0, k - 1);
}

test('exact arithmetic: T9 right gives k0 0 and T29 right gives k0 1', () => {
  assert.equal(exactL0(T9, T9.map(() => SE), 'right'), 0);
  assert.equal(exactL0(T29, T29.map(() => SE), 'right'), 1);
});

test('numbers kept: without the option the engines give their own k0, rounding included', () => {
  const v = (te) => te.map(() => SE * SE);
  const got = (name) => [T9, T29].map((te) => ENGINES[name].run(te, v(te), 'right').k0);
  // The shared engine reads a distance of rounding size as 0 (fix for sets of identical effects), so on these two sets it
  // gives the exact k0 (0 and 1); before that fix it gave 2 and 2.
  assert.deepEqual(got('shared/trimfill.js FE (funnel-plot)'), [0, 1]);
  assert.deepEqual(got('shared/trimfill.js DL maCommon (limit-ma comparisons)'), [0, 1]);
  assert.deepEqual(got('pubbias-tests options: metafor FE L0'), [2, 2]);
  assert.deepEqual(got('pubbias-tests options: metafor DL L0'), [0, 1]);
  assert.deepEqual(got('Truthcert1/app.min.js (REML)'), [0, 1]);
  // the same data with the variance written 0.04: the last bit of the weights no longer moves k0
  assert.deepEqual([T9, T29].map((te) => S.trimAndFill(te, te.map(() => 0.04), { method: 'FE', side: 'right' }).k0), [0, 1]);
});

test('with tieTol the fixed-effect engines give the exact k0 (600 runs: grid effects, unequal SEs, both sides)', () => {
  let x = 20261224; const r = () => (x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
  let runs = 0, plainDiffers = 0;
  for (let it = 0; it < 300; it++) {
    const k = 6 + Math.floor(r() * 8), te = [], se = [];
    for (let j = 0; j < k; j++) { te.push(Math.round((r() * 1.2 - 0.1) * 10) / 10); se.push([0.1, 0.2, 0.2, 0.4][Math.floor(r() * 4)]); }
    const v = se.map((q) => q * q);
    for (const side of ['left', 'right']) {
      const first = exactL0(te, se, side, 'first'), avg = exactL0(te, se, side, 'average');
      if (first === null || avg === null) continue;
      runs++;
      assert.equal(S.trimAndFill(te, v, { method: 'FE', side, tieTol: N.TIE_TOL }).k0, first, 'shared FE ' + JSON.stringify({ te, se, side }));
      assert.equal(S.trimAndFill(te, v, { method: 'DL', maCommon: true, side, tieTol: N.TIE_TOL }).k0, avg, 'shared maCommon ' + JSON.stringify({ te, se, side }));
      assert.equal(T.trimfill(te, v, { method: 'FE', side, tieTol: N.TIE_TOL }).k0, first, 'options FE ' + JSON.stringify({ te, se, side }));
      if (S.trimAndFill(te, v, { method: 'FE', side }).k0 !== first) plainDiffers++;
    }
  }
  assert.ok(runs > 500, String(runs));
  assert.ok(plainDiffers > 0, 'without tieTol some of these runs are decided by rounding: ' + plainDiffers);
});

test('the check and its text', () => {
  const v = D9.se.map((q) => q * q), shown = S.trimAndFill(D9.te, v, { method: 'FE' });
  assert.equal(shown.k0, 2);
  const c = N.tieCheck({ k0: shown.k0, est: shown.mu }, () => { const q = S.trimAndFill(D9.te, v, { method: 'FE', tieTol: N.TIE_TOL }); return { k0: q.k0, est: q.mu }; });
  assert.equal(c.k0, 2); assert.equal(c.k0Alt, 4); assert.equal(c.k0Alt, exactL0(D9.te, D9.se, shown.side, 'first'));
  assert.match(N.tieText(c), /^Tied distances: some studies are the same distance from the trimmed mean to within rounding error, and k0 turns on how they are ranked\. Ranked as exactly equal, k0 would be 4 \(filled estimate [-0-9.]+\); k0 = 2 is shown, as computed\. metafor and meta are decided by rounding on such data too\.$/);
  assert.equal(N.tieCheck({ k0: 2, est: 1 }, () => ({ k0: 2, est: 1 })), null);
  assert.equal(N.tieCheck({ k0: 2, est: 1 }, () => { throw Error('refused'); }), null);
});

// 20 seeded sets off the grid: no distance is tied, so no note.
function rng(seed) { let x = seed >>> 0; return () => { x = (x + 0x6D2B79F5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rr = rng(1814), FRESH = [];
for (let i = 0; i < 20; i++) { const k = 6 + (i % 5) * 4, te = [], se = [];
  for (let j = 0; j < k; j++) { const q = +(0.05 + 0.4 * rr()).toFixed(3); se.push(q); te.push(+(0.3 + 0.9 * q + (0.2 + q) * (rr() + rr() + rr() - 1.5)).toFixed(3) + j * 1e-6); }
  FRESH.push({ te, se }); }

test('tieTol changes nothing on data without tied distances (20 sets, every engine that has the option)', () => {
  for (const d of FRESH) {
    const v = d.se.map((q) => q * q), rows = d.te.map((te, i) => ({ te, se: d.se[i] }));
    for (const o of [{ method: 'FE' }, { method: 'DL' }, { method: 'REML' }, { method: 'DL', maCommon: true }]) {
      const p = S.trimAndFill(d.te, v, o), q = S.trimAndFill(d.te, v, { ...o, tieTol: N.TIE_TOL });
      assert.deepEqual([q.k0, q.side, q.mu], [p.k0, p.side, p.mu]);
    }
    for (const e of ['L0', 'R0', 'Q0']) { let p, q; try { p = T.trimfill(d.te, v, { method: 'REML', estimator: e }); } catch (err) { continue; }
      q = T.trimfill(d.te, v, { method: 'REML', estimator: e, tieTol: N.TIE_TOL }); assert.deepEqual([q.k0, q.fit.est], [p.k0, p.fit.est]); }
    const inline = (fn) => { try { return fn(); } catch (err) { return 'refused: ' + err.message; } };
    assert.deepEqual(inline(() => E.trimFillTied(rows, N.TIE_TOL)), inline(() => E.trimFill(rows)));
  }
});

// ---- the pages, run on a recording DOM stub ----
function stubPage(inlineOf, pick, before, after) {
  const sink = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : typeof k === 'symbol' ? undefined : sink), apply: () => sink, construct: () => sink });
  const els = new Map();
  const make = (id) => {
    const listeners = {}, store = { id, value: '', innerHTML: '', textContent: '', checked: true, disabled: false, hidden: false, style: {}, dataset: {},
      addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
      fire(type) { return Promise.all((listeners[type] || []).map((fn) => fn({ type, target: store }))); },
      click() { store.fire('click'); }, querySelectorAll: () => [], querySelector: () => null, closest: () => make('closest'), setAttribute() {}, append() {}, appendChild() {},
      replaceChildren() {}, insertAdjacentElement() {} };
    return new Proxy(store, { get: (t, k) => (k in t ? t[k] : typeof k === 'symbol' ? undefined : sink), set: (t, k, v) => { t[k] = v; return true; } });
  };
  const el = (id) => { if (id === 'alm-trimfill') return null;   // the options panel builds itself only when it is not there yet
    if (!els.has(id)) els.set(id, make(id)); return els.get(id); };
  const ctx = vm.createContext({ console: { log() {}, warn() {}, error() {} }, Math, Number, Array, Object, JSON, Error, Promise, Map, Set, structuredClone, URL, Blob: function () {},
    setTimeout: (fn) => { fn(); return 0; }, clearTimeout() {} });
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  ctx.document = { getElementById: el, querySelector: () => null, querySelectorAll: () => [], createElement: (tag) => make('new:' + tag),
    createElementNS: (ns, tag) => make('new:' + tag), createTextNode: () => make('text'), body: make('body'), readyState: 'complete', addEventListener() {} };
  ctx.alm = new Proxy(function () {}, { get: (t, k) => (k === 'analysisLifecycle' ? (fn) => fn : sink) });
  for (const f of before) vm.runInContext(read(f), ctx, { filename: f });
  const inline = [...read(inlineOf).matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find(pick);
  vm.runInContext(inline, ctx, { filename: inlineOf });
  for (const f of after) vm.runInContext(read(f), ctx, { filename: f });
  return { ctx, el };
}
const text = (d) => d.te.map((t, i) => t + ', ' + d.se[i]).join('\n');


test('limit-ma comparisons panel: note when rounding decides k0, numbers unchanged, cleared otherwise', async () => {
  const p = stubPage('limit-ma/index.html', (s) => s.includes('function limitMA'), ['shared/ma-core.js', 'shared/trimfill.js', 'shared/trimfill-notes.js'],
    ['limit-ma/plus-opt.js', 'limit-ma/plus.js', 'limit-ma/plus-selmodel.js', 'limit-ma/plus-ui.js']);
  const go = async (d) => { p.el('src').value = text(d); await p.el('btn-run').fire('click');
    p.el('plus-alpha').value = '0.10'; p.el('plus-direction').value = 'greater'; p.el('plus-binary-measure').value = '';
    await p.el('plus-run').fire('click'); return p.ctx.AlmLimitPlusUI.snapshot().results.trimfill; };
  const tf = await go(D9), note = p.el('plus-trimfill-note');
  const main = S.trimAndFill(D9.te, D9.se.map((q) => q * q), { method: 'DL', maCommon: true });
  assert.equal(tf.status, 'ok'); assert.equal(tf.values.k0, main.k0); assert.equal(tf.values.mu, main.mu);
  assert.equal(main.k0, 2);
  assert.deepEqual(Object.keys(tf), ['status', 'values'], 'the result object keeps its keys');
  assert.equal(note.hidden, false);
  assert.match(note.textContent, /^Trim-and-fill\. Tied distances: [^]*k0 would be 4 [^]*k0 = 2 is shown, as computed\./);
  await go(FRESH[3]);
  assert.equal(note.hidden, true); assert.equal(note.textContent, '');
});

test('pubbias-tests: note under the main table and in the metafor column of the options panel; trimFill() object unchanged', async () => {
  const p = stubPage('pubbias-tests/index.html', (s) => s.includes('function trimFill('), ['shared/ma-core.js', 'shared/selmodel.js', 'shared/trimfill-notes.js'],
    ['pubbias-tests/trimfill-options.js', 'pubbias-tests/trimfill-options-ui.js']);
  const go = async (d) => { p.el('format').value = 'generic'; p.el('src').value = text(d); await p.el('btn-run').fire('click');
    p.el('tfo-est').value = 'L0'; p.el('tfo-side').value = 'auto'; p.el('tfo-method').value = 'REML'; p.el('tfo-macommon').checked = true;
    await p.el('tfo-run').fire('click'); };
  await go(D6);
  const rows = D6.te.map((te, i) => ({ te, se: D6.se[i] })), tf = p.ctx.__almPubBiasEngine.trimFill(rows);
  assert.deepEqual(Object.keys(tf), ['k0', 'est', 'se', 'tau2', 'k'], 'the frozen return object keeps its keys');
  assert.equal(JSON.stringify(tf), JSON.stringify(E.trimFill(rows))); assert.equal(tf.k0, 1);
  const note = p.el('tf-ties-note');
  assert.equal(note.hidden, false);
  assert.match(note.textContent, /^Trim-and-fill row\. Tied distances: [^]*k0 would be 2 [^]*k0 = 1 is shown, as computed\./);
  assert.match(p.el('tfo-note').textContent, /metafor column\. Tied distances: [^]*k0 would be 2 [^]*k0 = 1 is shown/);
  await go(FRESH[3]);
  assert.equal(note.hidden, true); assert.equal(note.textContent, '');
  assert.doesNotMatch(p.el('tfo-note').textContent, /Tied distances/);
  assert.match(read('pubbias-tests/index.html'), /<p id="tf-ties-note" class="hint" role="note" hidden><\/p>/);
});

test('funnel-plot: the page runs the check and writes the note under the statistics', () => {
  const html = read('funnel-plot/index.html');
  assert.match(html, /N\.tieCheck\(\{ k0: tf\.k0, est: tf\.mu \}, \(\) => \{\s*const r = window\.AlmTrimFill\.trimAndFill\(studies\.map\(s => s\.est\), studies\.map\(s => s\.v\), \{ method: "FE", tieTol: N\.TIE_TOL \}\); return \{ k0: r\.k0, est: r\.mu \}; \}\)/);
  assert.match(html, /note\.id = "tf-ties-note";[^]*note\.textContent = "Trim-and-fill\. " \+ N\.tieText\(tc\);\s*statsWrap\.appendChild\(note\);/);
});
