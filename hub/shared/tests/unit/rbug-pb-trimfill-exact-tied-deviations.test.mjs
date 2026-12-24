// Trim and fill: when two studies are exactly the same distance from the pooled estimate, rounding decides k0.
// Class P2 (ties) and P15 of the publication-bias R package review.
// The L0 estimator ranks |y_i - estimate|. With effects on a 0.1 grid and one common SE, many of these distances are
// exactly equal, but in floating point they differ in the last bit, so the ranks (and then k0) are set by rounding.
// With one common SE the pooled estimate of the kept studies is their plain mean under every tau^2, so the
// fixed-effect, DL and REML variants must all give the same k0. The reference is exact integer arithmetic
// (BigInt, ties broken by position as rank(ties.method = "first") does), written in this file.
//   T9,  side right: exact k0 0.  metafor 4.8-0 (webR): FE 0, DL 1, REML 1.  meta 8.3-0: 0.
//   T29, side right: exact k0 1.  metafor 4.8-0 (webR): FE 2, DL 1, REML 1.  meta 8.3-0: 2.
// So R is itself decided by rounding here; no single R answer exists to match. Test only.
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

function exactL0(te, side) {
  const s = side === 'right' ? -1n : 1n;
  const Y = te.map((v) => s * BigInt(Math.round(v * 10)));
  const idx = Y.map((_, i) => i).sort((a, b) => (Y[a] < Y[b] ? -1 : Y[a] > Y[b] ? 1 : a - b));
  const y = idx.map((i) => Y[i]), k = y.length;
  let k0 = 0, sav = -1, it = 0;
  while (k0 !== sav) {
    sav = k0; if (++it > 100) throw new Error('cycle');
    let num = 0n; const den = BigInt(k - k0);
    for (let i = 0; i < k - k0; i++) num += y[i];
    const d = y.map((v) => v * den - num), abs = d.map((v) => (v < 0n ? -v : v));
    const ord = d.map((_, i) => i).sort((a, b) => (abs[a] < abs[b] ? -1 : abs[a] > abs[b] ? 1 : a - b));
    let Sr = 0; ord.forEach((i, r) => { if (d[i] > 0n) Sr += r + 1; });
    k0 = Math.min(k - 1, Math.max(0, Math.round((4 * Sr - k * (k + 1)) / (2 * k - 1))));
  }
  return k0;
}

test('exact arithmetic: T9 right gives k0 0 and T29 right gives k0 1', () => {
  assert.equal(exactL0(T9, 'right'), 0);
  assert.equal(exactL0(T29, 'right'), 1);
});

const L0 = Object.entries(ENGINES).filter(([n]) => !/R0|Q0|type R|meta |inline/.test(n)); // the pubbias main-table row takes no side and refuses equal SEs by name
for (const [name, eng] of L0) {
  test(name + ': k0 equals the exact value when distances from the estimate are tied', () => {
    const got = {}, want = {};
    for (const [id, te] of Object.entries({ T9, T29 })) {
      want[id] = exactL0(te, 'right');
      try { got[id] = eng.run(te, te.map(() => SE * SE), 'right').k0; } catch (e) { got[id] = 'refused: ' + e.message; }
    }
    assert.deepEqual(got, want);
  });
}
