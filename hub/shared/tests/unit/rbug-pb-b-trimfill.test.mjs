// Every trim-and-fill engine in the repository against the fault classes found in publication-bias R packages
// (lane B). Pins what the engines avoid; the faults that are shared are on their own fix branches (PR numbers in
// the lane report) and the inputs that show them are left out here by name.
// Classes: P1 unit invariance (k0 must not change), P2 row order and ties (tie-rich data: effects rounded to 0.1 or
// 0.2, repeated SEs), P6 direction (mirror test; side automatic and given), P15 (L0/R0/Q0, se.k0, p.k0, k0 with
// ties, fill with the model's own method).
// Engines: shared/trimfill.js (funnel-plot: FE; spec-collapse: DL; limit-ma comparisons: DL with maCommon, as
// meta), pubbias-tests inline trimFill (frozen main-table row, REML L0), pubbias-tests/trimfill-options.js (metafor
// and meta variants), Truthcert1/app.min.js, HTA metaMethods.js and editorialRevisions.js, IPD-Meta-Pro.
// Reference: rbug-pb-b-trimfill.R -> rbug-pb-b-trimfill.json (webR, R 4.5.1, metafor 4.8-0, meta 8.3-0), 53 data
// sets. Left out of the R comparison, and why:
//   - the 12 sets with one SE for every study: with no side given R stops and some engines pick a side from rounding
//     error (PR #1538 for shared/trimfill.js; the HTA and Truthcert1 engines have a red test on their own branch);
//   - "sym" (an exactly symmetric funnel) and "alleq" (every effect equal): every distance from the mean is tied, and
//     metafor's k0 is then decided by rounding error in the mean (sym: metafor k0 1, exact arithmetic 0).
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
const ref = JSON.parse(read('hub/shared/tests/unit/rbug-pb-b-trimfill.json'));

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

const equalSE = (d) => d.se.every((s) => s === d.se[0]);
const SETS = ref.sets.filter((d) => !equalSE(d) && d.id !== 'sym' && d.id !== 'alleq');
const variances = (d, c = 1) => d.se.map((s) => s * s * c * c);
// 20 fresh sets with no two effects equal (seeded mulberry32), k = 6 ... 26.
function rng(seed) { let x = seed >>> 0; return () => { x = (x + 0x6D2B79F5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const UNTIED = [];
{ const r = rng(31337);
  for (let i = 0; UNTIED.length < 20; i++) {
    const k = 6 + (i % 5) * 5, te = [], se = [];
    for (let j = 0; j < k; j++) { const s = +(0.05 + 0.4 * r()).toFixed(3); se.push(s); te.push(+(0.3 + [1, -1, 2, 0][i % 4] * 0.8 * s + (0.15 + s) * (r() + r() + r() - 1.5)).toFixed(4)); }
    if (new Set(te).size === k && new Set(se).size > 1) UNTIED.push({ id: 'U' + i, te, se });
  } }
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const attempt = (fn) => { try { return fn(); } catch (e) { return { refused: e.message }; } };

test('reference covers what it should', () => {
  assert.equal(ref.sets.length, 53); assert.equal(SETS.length, 39);
  assert.ok(SETS.filter((d) => new Set(d.te).size < d.te.length).length >= 30, 'most sets have tied effects');
  const k0 = Object.values(ref.metafor).filter((r) => !r.error).map((r) => r.k0);
  assert.ok(k0.some((v) => v === 0) && k0.some((v) => v >= 5));
  assert.ok(Object.values(ref.metafor).some((r) => r.side === 'right') && Object.values(ref.metafor).some((r) => r.side === 'left'));
});

for (const [name, eng] of Object.entries(ENGINES)) {
  test(name + ': k0, side, estimate and SE equal R on the tie-rich sets (P2, P15)', () => {
    let n = 0, stops = 0;
    for (const d of SETS) for (const sd of eng.sides || ['auto', 'left', 'right']) {
      const [pkg, key] = eng.key(d.id, sd), R = ref[pkg][key];
      assert.ok(R, 'reference has ' + key);
      const p = attempt(() => eng.run(d.te, variances(d), sd));
      if (R.error || p.refused) { assert.ok(R.error && p.refused, `${key}: R ${R.error ? 'stops (' + R.error + ')' : 'k0 ' + R.k0}; engine ${p.refused ? 'refuses (' + p.refused + ')' : 'k0 ' + p.k0}`); stops++; continue; }
      assert.equal(p.k0, R.k0, `${key}: k0`);
      if (p.side !== null) assert.equal(p.side, R.side, `${key}: side`);
      // REML: R at rma's default threshold (1e-5) is itself only converged to about 1e-5.
      const tol = eng.reml ? 5e-5 : 1e-8;
      assert.ok(Math.abs(p.est - R.est) <= tol * Math.max(1, Math.abs(R.est)), `${key}: estimate ${p.est} vs R ${R.est}`);
      assert.ok(Math.abs(p.se - R.se) <= tol * Math.max(1, R.se), `${key}: SE ${p.se} vs R ${R.se}`);
      if (eng.k0stats) {
        if (R.se_k0 === null) assert.ok(Number.isNaN(p.seK0), `${key}: se.k0 is NaN in R (negative variance of Sr) and here`); else assert.ok(Math.abs(p.seK0 - R.se_k0) < 1e-8, `${key}: se.k0 ${p.seK0} vs R ${R.se_k0}`);
        if (R.p_k0 !== null) assert.ok(Math.abs(p.pK0 - R.p_k0) < 1e-12, `${key}: p.k0 ${p.pK0} vs R ${R.p_k0}`); else assert.ok(Number.isNaN(p.pK0), `${key}: no p.k0 outside R0`);
      }
      n++;
    }
    assert.ok(n >= 25, 'compared ' + n + ' fits (' + stops + ' where R and the engine both stop)');
  });

  test(name + ': mirror test, side automatic and given (P6)', () => {
    for (const d of SETS) {
      const y = d.te, v = variances(d), neg = y.map((t) => -t);
      for (const sd of eng.sides || ['auto', 'left', 'right']) {
        const a = attempt(() => eng.run(y, v, sd)), b = attempt(() => eng.run(neg, v, sd === 'left' ? 'right' : sd === 'right' ? 'left' : 'auto'));
        assert.equal(!!a.refused, !!b.refused, `${d.id} ${sd}: refused on one side of the mirror only`);
        if (a.refused) continue;
        assert.equal(b.k0, a.k0, `${d.id} ${sd}: k0 ${a.k0} vs mirrored ${b.k0}`);
        if (a.side !== null) assert.notEqual(b.side, a.side, `${d.id} ${sd}: side flips`);
        assert.ok(Math.abs(a.est + b.est) <= 1e-9 * Math.max(1, Math.abs(a.est)), `${d.id} ${sd}: estimate ${a.est} vs mirrored ${b.est}`);
        assert.ok(rel(b.se, a.se) < 1e-9, `${d.id} ${sd}: SE`);
      }
    }
  });

  // Row order. With tied effects that have different SEs, which of the tied studies is trimmed and mirrored follows the
  // input order, in metafor and meta as in these ports (T6 reversed: metafor FE k0 10 instead of 9); that fault has
  // its own red test. Here: without tied effects the order of the rows changes nothing.
  test(name + ': row order does not matter when no two effects are equal (P2)', () => {
    for (const d of UNTIED) {
      const v = variances(d), a = attempt(() => eng.run(d.te, v, 'auto')), k = d.te.length;
      for (const order of [d.te.map((_, i) => k - 1 - i), d.te.map((_, i) => (i * 7 + 3) % k)]) {
        if (new Set(order).size !== k) continue;
        const r = attempt(() => eng.run(order.map((i) => d.te[i]), order.map((i) => v[i]), 'auto'));
        assert.equal(!!r.refused, !!a.refused, d.id);
        if (a.refused) continue;
        assert.equal(r.k0, a.k0, `${d.id}: k0`); assert.equal(r.side, a.side, `${d.id}: side`);
        assert.ok(Math.abs(r.est - a.est) <= 1e-9 * Math.max(1, Math.abs(a.est)), `${d.id}: estimate ${r.est} vs ${a.est}`);
        assert.ok(rel(r.se, a.se) < 1e-8, `${d.id}: SE`);
      }
    }
  });

  // REML engines stop Fisher scoring on an absolute change in tau^2, so their result can depend on the unit: small
  // units in PRs #1666 and #1563; large units (the options panel refuses one of these sets at c = 1000) on a red-test
  // branch of this lane. They are pinned at c = 10 only.
  test(name + ': unit invariance, k0 and side unchanged' + (eng.reml ? ' (REML: c = 10 only)' : ', estimate scales (c = 1e-4 ... 1e6)'), () => {
    const scales = eng.reml ? [10] : [1e-4, 1e-2, 10, 1e3, 1e6];
    for (const d of SETS) {
      const a = attempt(() => eng.run(d.te, variances(d), 'auto'));
      for (const c of scales) {
        const b = attempt(() => eng.run(d.te.map((t) => t * c), variances(d, c), 'auto'));
        assert.equal(!!b.refused, !!a.refused, `${d.id} c=${c}`);
        if (a.refused) continue;
        assert.equal(b.k0, a.k0, `${d.id} c=${c}: k0`); assert.equal(b.side, a.side, `${d.id} c=${c}: side`);
        const tol = eng.reml ? 1e-5 : 1e-9;
        assert.ok(Math.abs(b.est / c - a.est) <= tol * Math.max(1, Math.abs(a.est)), `${d.id} c=${c}: estimate ${b.est / c} vs ${a.est}`);
        assert.ok(Math.abs(b.se / c - a.se) <= tol * Math.max(1, a.se), `${d.id} c=${c}: SE`);
      }
    }
  });
}

test('P9/P15: k below 3 and unusable input are refused or reported, k0 never exceeds k - 1', () => {
  const y2 = [0.1, 0.5], v2 = [0.01, 0.04];
  assert.throws(() => T.trimfill(y2, v2), /at least 3/); assert.throws(() => T.metaTrimfill(y2, v2), /at least 3/);
  assert.equal(S.trimAndFill(y2, v2, { method: 'FE' }).k0, 0);
  assert.match(String(hm.trimAndFill(y2.map((e, i) => ({ effect: e, se: Math.sqrt(v2[i]) }))).error), /at least 3/);
  assert.throws(() => tc(y2, v2, 'auto'), /at least 3/);
  for (const bad of [[[0.5, NaN, 0.9, 0.1], [0.01, 0.09, 0.04, 0.06]], [[0.5, 0.2, 0.9, 0.1], [0.01, 0, 0.04, 0.06]], [[0.5, 0.2, 0.9, 0.1], [0.01, -1, 0.04, 0.06]]]) {
    assert.throws(() => T.trimfill(bad[0], bad[1]), /finite|positive/); assert.throws(() => T.metaTrimfill(bad[0], bad[1]), /finite|positive/);
    assert.throws(() => tc(bad[0], bad[1], 'auto'), /positive sampling variances/);
    assert.ok(hm.trimAndFill(bad[0].map((e, i) => ({ effect: e, se: Math.sqrt(bad[1][i]) }))).error);
  }
  // A strongly one-sided funnel: more than half the studies "missing", never k or more.
  const y = [0, 0.01, 0.02, 1, 2, 3, 4, 5, 6, 7], v = [0.01, 0.01, 0.01, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1].map((s) => s * s);
  for (const [name, eng] of Object.entries(ENGINES)) { const r = attempt(() => eng.run(y, v, 'auto')); if (!r.refused) assert.ok(r.k0 >= 0 && r.k0 <= y.length - 1, name + ': k0 ' + r.k0); }
  assert.ok(S.trimAndFill(y, v, { method: 'FE' }).k0 > y.length / 2 - 1);
  // Q0 where its square root is negative: refused by name (metafor stops with "missing value where TRUE/FALSE needed").
  assert.throws(() => T.trimfill([0.1, 0.5, 0.9], [0.01, 0.04, 0.09], { method: 'FE', estimator: 'Q0' }), /Q0 is undefined/);
});
