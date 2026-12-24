// R-package bug bench, lane mf-escalc: effect-size-converter against the classes of fault recorded for metafor
// 5.2-1 in audit rows M05 (variance of a transformed measure not matching its own transformation), M09/M10
// (adjusted vs unadjusted counts; continuity correction on the wrong arm), M32-M34 (conv.wald: p = 0 gives a zero
// variance; one CI bound; swapped bounds) and M64 (negative ratio accepted).
// Reference: exact identities, not R. (1) delta method: for a measure z = g(r) scored from the same data as r,
// vi_z = vi_r * g'(r)^2 with g' taken by central differences; (2) antisymmetry: swapping the two groups must negate
// the estimate and leave the variance alone, zero cells included; (3) refusals.
// Result on main fcd0b4e: the page does not show these specific faults on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import EffectAccuracy from '../../../../shared/effect-size-accuracy.js';

const require = createRequire(import.meta.url);
const ROOT = new URL('../../../../', import.meta.url);
const read = f => readFileSync(new URL(f, ROOT), 'utf8');
const C = require('../../../../effect-size-converter/correlation-escalc.js');
const esp = (() => {
  const ctx = { document: { readyState: 'loading', addEventListener() {} }, console };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(read('shared/effect-size-accuracy.js'), ctx);
  vm.runInContext(read('effect-size-converter/es-plus.js'), ctx);
  return ctx.AlmEsPlus;
})();
globalThis.window = globalThis.window || { AlmEffectAccuracy: EffectAccuracy };   // correlation-escalc.js reads qnorm from window
const stats = { deltaZ: 0, deltaPairs: 0, swap: 0 };
const bump = (k, v) => { if (v > stats[k]) stats[k] = v; };
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const dnum = (g, x) => { const h = 1e-6 * Math.max(1, Math.abs(x)); return (g(x + h) - g(x - h)) / (2 * h); };

// ---- M05 class: r-to-z versions against their raw siblings -------------------------------------------------------
const TABS = [[30, 20, 12, 38], [5, 95, 2, 98], [50, 50, 50, 50], [3, 7, 6, 4], [200, 10, 15, 180], [1, 9, 9, 1]];
const GRPS = [[10, 8, 4, 5, 30, 45], [0.1, 0.1, 1, 1, 12, 12], [100, 60, 20, 25, 5, 7], [3, 9, 2, 2, 150, 20]];
const zPairs = [];
for (const [ai, bi, ci, di] of TABS) {
  for (const vt of ['ST', 'LS', 'CS']) zPairs.push(['ZPHI', 'PHI', { ai, bi, ci, di }, vt]);
  zPairs.push(['ZTET', 'RTET', { ai, bi, ci, di }, 'LS']);
}
for (const [m1i, m2i, sd1i, sd2i, n1i, n2i] of GRPS) {
  for (const vt of ['LS', 'ST', 'CS']) zPairs.push(['ZPB', 'RPB', { m1i, m2i, sd1i, sd2i, n1i, n2i }, vt]);
  zPairs.push(['ZBIS', 'RBIS', { m1i, m2i, sd1i, sd2i, n1i, n2i }, 'LS']);
}
for (const [ti, ni, mi, r2i] of [[2.5, 80, 3, 0.3], [-0.4, 25, 2, 0.05], [9, 400, 6, 0.6], [0.01, 12, 1, 0.5]])
  zPairs.push(['ZSPCOR', 'SPCOR', { ti, ni, mi, r2i }, 'LS']);

test('M05 class: every r-to-z measure equals atanh of its raw sibling, with the delta-method variance', () => {
  let n = 0;
  for (const [z, r, v, vtype] of zPairs) {
    let a, b;
    try { a = C.compute(z, v, { vtype }); } catch (e) { a = null; }
    try { b = C.compute(r, v, { vtype }); } catch (e) { b = null; }
    if (!a) continue;   // refused (e.g. a biserial correlation beyond 1): nothing shown, nothing to compare
    assert.ok(b, `${z} is scored, so ${r} must be too`);
    assert.ok(rel(a.yi, Math.atanh(b.yi)) < 1e-12 || Math.abs(a.yi - Math.atanh(b.yi)) < 1e-14, `${z} yi`);
    const want = b.vi * dnum(Math.atanh, b.yi) ** 2, d = rel(a.vi, want); bump('deltaZ', d); n++;
    assert.ok(d < 1e-8, `${z} (${vtype}) ${JSON.stringify(v)}: vi ${a.vi}, delta method from ${r} ${want}`);
  }
  assert.ok(n >= 40);
});

test('M05 class: ZPCOR is the one deliberate exception (escalc uses 1/(n - m - 2), not the delta method)', () => {
  const v = { ti: 2.5, ni: 80, mi: 3 };
  assert.ok(rel(C.compute('ZPCOR', v).vi, 1 / (80 - 3 - 2)) < 1e-12);
  assert.ok(rel(esp.compute('ZCOR', { ri: 0.5, ni: 40 }).vi, 1 / 37) < 1e-12);
});

// "From study data": transformed one-group measures against the raw one scored from the same counts.
const PROPS = [[3, 40], [20, 40], [39, 40], [1, 1000], [250, 1000], [7, 9]];
const RATES = [[3, 40], [20, 12.5], [1, 1000], [250, 3.2]];
const norm = { q: p => EffectAccuracy.qnorm(p) };
test('M05 class: log, logit, probit and square-root measures carry the delta-method variance of the raw measure', () => {
  for (const [xi, ni] of PROPS) {
    const pr = esp.compute('PR', { xi, ni });
    for (const [m, g] of [['PLN', Math.log], ['PLO', p => Math.log(p / (1 - p))], ['PRZ', norm.q]]) {
      const t = esp.compute(m, { xi, ni });
      assert.ok(Math.abs(t.yi - g(pr.yi)) < 1e-9, `${m} yi`);
      // PRZ: escalc's variance is 2 pi p (1 - p) exp(z^2) / n, the same delta method in closed form.
      const d = rel(t.vi, pr.vi * dnum(g, pr.yi) ** 2); bump('deltaPairs', d);
      assert.ok(d < 1e-6, `${m} ${xi}/${ni}: vi ${t.vi} vs delta ${pr.vi * dnum(g, pr.yi) ** 2}`);
    }
    // PAS: variance-stabilised, 1/(4n) = delta method exactly.
    const pas = esp.compute('PAS', { xi, ni }), g = p => Math.asin(Math.sqrt(p));
    const d = rel(pas.vi, pr.vi * dnum(g, pr.yi) ** 2); bump('deltaPairs', d);
    assert.ok(d < 1e-6, `PAS ${xi}/${ni}`);
  }
  for (const [xi, ti] of RATES) {
    const ir = esp.compute('IR', { xi, ti });
    for (const [m, g] of [['IRLN', Math.log], ['IRS', Math.sqrt]]) {
      const t = esp.compute(m, { xi, ti }), d = rel(t.vi, ir.vi * dnum(g, ir.yi) ** 2); bump('deltaPairs', d);
      assert.ok(Math.abs(t.yi - g(ir.yi)) < 1e-9 && d < 1e-6, `${m} ${xi}/${ti}: vi ${t.vi}`);
    }
  }
  for (const [mi, sdi, ni] of [[10, 2, 30], [0.5, 0.4, 8], [1e4, 3e3, 500]]) {
    const t = esp.compute('MNLN', { mi, sdi, ni }), d = rel(t.vi, (sdi * sdi / ni) * dnum(Math.log, mi) ** 2); bump('deltaPairs', d);
    assert.ok(d < 1e-6, `MNLN vi ${t.vi}`);
  }
  // 2x2: ZPHI vs PHI and the two OR-to-d conversions vs OR.
  for (const [ai, bi, ci, di] of TABS) {
    const or = esp.compute('OR', { ai, bi, ci, di });
    for (const [m, k] of [['OR2DL', Math.sqrt(3) / Math.PI], ['OR2DN', 1 / 1.65]]) {
      const t = esp.compute(m, { ai, bi, ci, di });
      assert.ok(rel(t.yi, or.yi * k) < 1e-12 || Math.abs(t.yi) < 1e-15, `${m} yi`);
      const d = rel(t.vi, or.vi * k * k); bump('deltaPairs', d); assert.ok(d < 1e-12, `${m} vi`);
    }
    const z = esp.compute('ZPHI', { ai, bi, ci, di }), p = esp.compute('PHI', { ai, bi, ci, di });
    const d = rel(z.vi, p.vi / (1 - p.yi * p.yi) ** 2); bump('deltaPairs', d); assert.ok(d < 1e-10, 'ZPHI vi');
  }
});

// ---- M09 / M10 class: zero-cell corrections must treat the two arms alike ---------------------------------------
const ZERO = [[0, 20, 5, 15], [5, 15, 0, 20], [20, 0, 15, 5], [0, 20, 0, 20], [3, 17, 8, 12], [1, 999, 0, 1000], [10, 0, 10, 0]];
test('M09/M10 class: swapping the groups negates the estimate and keeps the variance, zero cells included', () => {
  let n = 0;
  for (const [ai, bi, ci, di] of ZERO) for (const m of ['OR', 'RR', 'RD', 'PETO', 'AS', 'PBIT', 'YUQ', 'YUY', 'OR2DN', 'OR2DL', 'PHI', 'ZPHI']) {
    let a, b, ea = null, eb = null;
    try { a = esp.compute(m, { ai, bi, ci, di }); } catch (e) { ea = e; }
    try { b = esp.compute(m, { ai: ci, bi: di, ci: ai, di: bi }); } catch (e) { eb = e; }
    assert.equal(!!ea, !!eb, `${m} ${[ai, bi, ci, di]}: refused one way round only (${ea && ea.message} / ${eb && eb.message})`);
    if (ea) { assert.ok(ea.espRefusal && eb.espRefusal, `${m}: a refusal, not a crash`); continue; }
    const d = Math.max(Math.abs(a.yi + b.yi) / Math.max(1, Math.abs(a.yi)), rel(a.vi, b.vi)); bump('swap', d); n++;
    assert.ok(d < 1e-12, `${m} ${[ai, bi, ci, di]}: ${a.yi} (${a.vi}) vs swapped ${b.yi} (${b.vi})`);
  }
  for (const [x1i, t1i, x2i, t2i] of [[0, 100, 4, 120], [4, 120, 0, 100], [0, 50, 0, 70], [3, 10.5, 9, 20]]) for (const m of ['IRR', 'IRD', 'IRSD']) {
    let a, b, ea = null, eb = null;
    try { a = esp.compute(m, { x1i, t1i, x2i, t2i }); } catch (e) { ea = e; }
    try { b = esp.compute(m, { x1i: x2i, t1i: t2i, x2i: x1i, t2i: t1i }); } catch (e) { eb = e; }
    assert.equal(!!ea, !!eb, `${m}: refused one way round only`);
    if (ea) continue;
    const d = Math.max(Math.abs(a.yi + b.yi) / Math.max(1, Math.abs(a.yi)), rel(a.vi, b.vi)); bump('swap', d); n++;
    assert.ok(d < 1e-12, `${m} ${[x1i, t1i, x2i, t2i]}`);
  }
  assert.ok(n > 60, 'scored ' + n);
});

test('M09/M10 class: with a zero cell the variance is built from the same (corrected) counts as the estimate', () => {
  // escalc defaults (addvi = TRUE): 1/2 added to all four cells of a table with a zero, in yi and in vi alike.
  const t = esp.compute('OR', { ai: 0, bi: 20, ci: 5, di: 15 });
  assert.ok(rel(t.yi, Math.log((0.5 * 15.5) / (20.5 * 5.5))) < 1e-12);
  assert.ok(rel(t.vi, 1 / 0.5 + 1 / 20.5 + 1 / 5.5 + 1 / 15.5) < 1e-12);
  const r = esp.compute('RR', { ai: 0, bi: 20, ci: 5, di: 15 });
  assert.ok(rel(r.vi, 1 / 0.5 - 1 / 21 + 1 / 5.5 - 1 / 21) < 1e-12);
  // Yule's Q with to = "all": every term from the corrected table.
  const q = C.compute('YUQ', { ai: 3, bi: 17, ci: 8, di: 12 }, { add: 0.5, to: 'all' });
  const [a, b, c, d] = [3.5, 17.5, 8.5, 12.5], Q = (a * d - b * c) / (a * d + b * c);
  assert.ok(rel(q.yi, Q) < 1e-12 && rel(q.vi, 0.25 * (1 - Q * Q) ** 2 * (1 / a + 1 / b + 1 / c + 1 / d)) < 1e-12);
});

// ---- M32-M34, M64 class: SE from a reported CI or p-value ---------------------------------------------------------
const html = read('effect-size-converter/index.html');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const engine = scripts.find(s => s.includes('function runConvert()'));
function page() {
  const element = () => { const L = {}; let markup = '';
    return { value: '', hidden: false, children: [], get innerHTML() { return markup; }, set innerHTML(v) { markup = v; this.children = []; },
      appendChild(c) { this.children.push(c); }, setAttribute() {}, addEventListener(t, fn) { (L[t] ||= []).push(fn); }, click() { for (const fn of L.click || []) fn(); } }; };
  const nodes = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m => [m[1], element()]));
  const el = id => nodes.get(id);
  const set = values => { for (const [id, value] of Object.entries(values)) el(id).value = String(value); };
  const window = { innerWidth: 600, alm: { csvUpload() {}, axisControls() {}, resultsExport() {}, tooltips() {},
    resetUndo: Object.assign(() => {}, { snapshot() {} }), urlState: Object.assign(() => {}, { read: () => null, write() {} }) } };
  const context = vm.createContext({ window, AlmEffectAccuracy: EffectAccuracy,
    document: { getElementById: el, createElement: element, querySelector: () => null, readyState: 'complete' } });
  vm.runInContext(engine, context);
  return { set, el, derive: () => el('btn-derive').click(), text: id => el(id).innerHTML.replace(/<[^>]+>/g, ' ') };
}
function derive(values) {
  const p = page();
  p.set({ 'in-type': 'MD', 'in-smd-kind': 'd', 'in-est': '', 'in-se': '', 'der-lo': '', 'der-hi': '', 'der-p': '', 'der-t': '', 'der-f': '',
    'der-level': '95', 'der-scale': 'raw', 'der-n1': '', 'der-n2': '', 'ctx-p0': '', 'ctx-sd': '', ...values });
  p.derive();
  return { se: p.el('in-se').value, warn: p.text('warn-slot'), table: p.el('out-body') ? p.el('out-body').innerHTML : '' };
}

test('M32 class: a p-value of 0 (or 1, or below 0) is refused, never turned into a zero or infinite SE', () => {
  for (const pv of ['0', '1', '-0.01', '1.2']) {
    const r = derive({ 'in-est': '0.5', 'der-p': pv });
    assert.equal(r.se, '', `p = ${pv}: no SE written (got ${r.se})`);
    assert.match(r.warn, /Error/, `p = ${pv}: says why`);
  }
  const ok = derive({ 'in-est': '0.5', 'der-p': '0.05' });
  assert.ok(Math.abs(Number(ok.se) - 0.5 / 1.959963984540054) < 1e-12, 'p = 0.05 gives est / 1.96');
  const tiny = derive({ 'in-est': '0.5', 'der-p': '1e-300' });
  assert.ok(Number(tiny.se) > 0 && Number(tiny.se) < 0.5 / 37, `p = 1e-300 gives a small positive SE (${tiny.se})`);
});

test('M33 class: one CI bound alone is refused whichever bound it is (no lower/upper asymmetry)', () => {
  const lo = derive({ 'in-est': '0.5', 'der-lo': '0.1' }), hi = derive({ 'in-est': '0.5', 'der-hi': '0.9' });
  for (const r of [lo, hi]) { assert.equal(r.se, ''); assert.match(r.warn, /both CI bounds/); }
});

test('M34 class: swapped or equal CI bounds are refused; the estimate must lie inside the interval', () => {
  for (const v of [{ 'in-est': '5', 'der-lo': '0.9', 'der-hi': '0.1' }, { 'in-est': '0.5', 'der-lo': '0.5', 'der-hi': '0.5' },
    { 'in-est': '5', 'der-lo': '0.1', 'der-hi': '0.9' }, { 'in-est': '-5', 'der-lo': '0.1', 'der-hi': '0.9' }]) {
    const r = derive(v); assert.equal(r.se, '', JSON.stringify(v)); assert.match(r.warn, /Error/);
  }
  const ok = derive({ 'in-est': '0.5', 'der-lo': '0.1', 'der-hi': '0.9' });
  assert.ok(Math.abs(Number(ok.se) - 0.8 / (2 * 1.959963984540054)) < 1e-12);
});

test('M64 class: a negative or zero ratio (or ratio CI bound) is refused', () => {
  for (const v of [{ 'in-type': 'OR', 'der-scale': 'log', 'in-est': '-2', 'der-lo': '0.5', 'der-hi': '3' },
    { 'in-type': 'OR', 'der-scale': 'log', 'in-est': '2', 'der-lo': '-0.5', 'der-hi': '3' },
    { 'in-type': 'OR', 'der-scale': 'log', 'in-est': '2', 'der-lo': '0', 'der-hi': '3' },
    { 'in-type': 'RR', 'der-scale': 'log', 'in-est': '0', 'der-p': '0.04' }]) {
    const r = derive(v); assert.equal(r.se, '', JSON.stringify(v)); assert.match(r.warn, /Error/);
  }
  for (const m of ['OR', 'RR', 'PETO']) assert.throws(() => esp.compute(m, { ai: -1, bi: 10, ci: 3, di: 9 }), e => e.espRefusal === true, m);
});

test('largest differences (printed for the record)', () => {
  console.log('rbug mf-escalc effect-size-converter max relative differences:', JSON.stringify(stats));
});
