// Trim and fill: with tied effects, the result depends on the order of the rows.
// Class P2 (row order and ties) of the publication-bias R package review.
// The engines sort the studies by effect with a stable sort, as metafor (sort(yi, index.return = TRUE)) and meta do.
// Studies with the same effect therefore keep their input order, and that order decides which of them are trimmed
// and whose mirror images (with whose variances) are filled in. With tied effects that have different SEs, k0 and the
// adjusted estimate change when the same studies are entered in another order.
// R does the same (webR, metafor 4.8-0, meta 8.3-0; rbug-pb-trimfill-tied-effects-row-order.R), 23 studies "T6" below:
//   trimfill(rma(te, sei = se, method = "FE")):   as entered k0 9, 0.213553;  rows reversed k0 10, 0.154852
//   trimfill(rma(te, sei = se, method = "REML")): as entered k0 8, 0.272812;  rows reversed k0 9,  0.240597
//   trimfill(metagen(te, se, method.tau = "DL")): as entered k0 9, 0.237131;  rows reversed k0 10, 0.188405
// and 14 studies "T3": FE k0 4 (0.523577) as entered, k0 5 (0.460713) reversed.
// This test asks for one result per data set, whatever the order of the rows. It does not say which.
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


const T6 = { te: [0.6, 0.9, 0.5, 0.2, 0.7, 0.6, 0.7, 0.2, 0.6, 0.7, 0.4, 0.5, -0.4, 0.1, 0.3, 0.4, 1, 0.6, 0.1, 0.4, 0.7, 0.2, 0.4],
  se: [0.1, 0.2, 0.3, 0.1, 0.2, 0.3, 0.1, 0.2, 0.3, 0.1, 0.2, 0.3, 0.1, 0.2, 0.3, 0.1, 0.2, 0.3, 0.1, 0.2, 0.3, 0.1, 0.2] };
const T3 = { te: [0.6, 1, 1.2, 0.2, 1, 1.6, 1, 0.4, 1, 0.6, 0.6, 0.2, 0.8, 0.2], se: [0.4, 0.39, 0.29, 0.12, 0.19, 0.25, 0.43, 0.31, 0.43, 0.18, 0.18, 0.27, 0.16, 0.28] };
const attempt = (fn) => { try { return fn(); } catch (e) { return { refused: e.message }; } };

test('the ports reproduce R on both orders (so the order dependence is R\'s, copied)', () => {
  const v = T6.se.map((s) => s * s), rv = v.slice().reverse(), rte = T6.te.slice().reverse();
  const fe = ENGINES['shared/trimfill.js FE (funnel-plot)'].run, reml = ENGINES['pubbias-tests options: metafor REML L0'].run, meta = ENGINES['pubbias-tests options: meta DL type L common'].run;
  const near = (a, b) => assert.ok(Math.abs(a - b) < 5e-5, a + ' vs R ' + b);
  let r = fe(T6.te, v, 'auto'); assert.equal(r.k0, 9); near(r.est, 0.213553);
  r = fe(rte, rv, 'auto'); assert.equal(r.k0, 10); near(r.est, 0.154852);
  r = reml(T6.te, v, 'auto'); assert.equal(r.k0, 8); near(r.est, 0.272812);
  r = reml(rte, rv, 'auto'); assert.equal(r.k0, 9); near(r.est, 0.240597);
  r = meta(T6.te, v, 'auto'); assert.equal(r.k0, 9); near(r.est, 0.237131);
  r = meta(rte, rv, 'auto'); assert.equal(r.k0, 10); near(r.est, 0.188405);
});

for (const [name, eng] of Object.entries(ENGINES)) {
  test(name + ': the same studies in another order give the same k0 and estimate', () => {
    const differences = [];
    for (const [id, d] of Object.entries({ T6, T3 })) {
      const v = d.se.map((s) => s * s), k = d.te.length, a = attempt(() => eng.run(d.te, v, 'auto'));
      for (const [label, order] of [['reversed', d.te.map((_, i) => k - 1 - i)], ['rotated', d.te.map((_, i) => (i + 5) % k)]]) {
        const b = attempt(() => eng.run(order.map((i) => d.te[i]), order.map((i) => v[i]), 'auto'));
        if (a.refused || b.refused) { if (!!a.refused !== !!b.refused) differences.push(`${id} ${label}: refused in one order only`); continue; }
        if (a.k0 !== b.k0 || Math.abs(a.est - b.est) > 1e-9) differences.push(`${id} ${label}: k0 ${a.k0}, ${a.est.toFixed(6)} as entered; k0 ${b.k0}, ${b.est.toFixed(6)}`);
      }
    }
    assert.deepEqual(differences, []);
  });
}
