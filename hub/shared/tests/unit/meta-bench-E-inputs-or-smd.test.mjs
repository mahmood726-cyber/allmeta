// Test bench from the audit of the R package meta (register rows 52-55, 78, 116): odds ratio <-> SMD conversion.
//   78      smd2or()/or2smd() stop for objects created with subset= (meta 8.3-0, webR: "replacement has 6 rows,
//           data has 3" on the register's data; fixture key row78).
//   52-55, 116  converting a fitted object silently drops user weights, tau.preset, rho, IVhet, method.I2 (8.3-0:
//           user-weighted pooled log OR x sqrt(3)/pi = 0.0853, or2smd(object) pools to -0.3179; key row52_...).
// Page analogue: effect-size-converter "Convert between scales". It converts one estimate with its SE and holds no
// fitted object, so there are no analysis settings to lose (rows 52-55, 116 not applicable) and no subset to apply
// twice (row 78 not applicable as a crash). What can be pinned is the conversion itself: 30 log odds ratios and
// 30 SMDs with their SEs against meta::or2smd / meta::smd2or called on plain vectors (per-study TE and seTE), and
// that the two directions invert each other. Reference: fixtures/meta-bench-E-inputs-or-smd.json, made by
// meta-bench-E-inputs-or-smd.R. Also row 114 (impossible risks): a risk ratio that implies a risk of 100% or more
// at the baseline risk gets no OR, RD or SMD row, and the table says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import EffectAccuracy from '../../../../shared/effect-size-accuracy.js';

const R = JSON.parse(readFileSync(new URL('../fixtures/meta-bench-E-inputs-or-smd.json', import.meta.url), 'utf8'));
const html = readFileSync(new URL('../../../../effect-size-converter/index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const engine = scripts.find((s) => s.includes('function runConvert()'));
const adapters = scripts.find((s) => s.includes('window.__almLoadCSV = function'));

function page() {   // the DOM stand-in of effect-size-converter-r-validation.test.mjs
  function element() {
    const listeners = {}; let markup = '';
    return { value: '', hidden: false, children: [], get innerHTML() { return markup; }, set innerHTML(v) { markup = v; this.children = []; },
      appendChild(c) { this.children.push(c); }, setAttribute() {}, addEventListener(t, fn) { (listeners[t] ||= []).push(fn); }, click() { for (const fn of listeners.click || []) fn(); } };
  }
  const nodes = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => [m[1], element()]));
  const el = (id) => nodes.get(id);
  const set = (values) => { for (const [id, value] of Object.entries(values)) el(id).value = String(value); };
  set({ 'in-type': 'SMD', 'in-smd-kind': 'd', 'in-est': '0.5', 'in-se': '0.2', 'der-n1': '', 'der-n2': '', 'der-scale': 'raw' });
  const window = { innerWidth: 600, alm: { csvUpload() {}, axisControls() {}, resultsExport() {}, tooltips() {},
    resetUndo: Object.assign(() => {}, { snapshot() {} }), urlState: Object.assign(() => {}, { read: () => null, write() {} }) } };
  const context = vm.createContext({ window, AlmEffectAccuracy: EffectAccuracy, document: { getElementById: el, createElement: element, querySelector: () => null, readyState: 'complete' } });
  vm.runInContext(engine, context); vm.runInContext(adapters, context);
  return { set, window, el, run: () => context.runConvert() };
}
const rows = (p) => Array.from(p.window.__almResultRows || [], (r) => ({ scale: r.scale, point: r.point, se: r.se, note: r.note }));
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b)), `${what}: page ${a} vs meta ${b}`);

test('fixture: meta 8.3-0 shows register rows 78 and 52 on the register data', () => {
  assert.equal(R.meta, '8.3.0');
  assert.match(R.row78, /replacement has 6 rows/);
  assert.ok(Math.abs(R.row52_expected_and_meta[0] - R.row52_expected_and_meta[1]) > 0.3);
  assert.equal(R.lnOR.length, 30); assert.equal(R.smd.length, 30);
});

test('30 odds ratios -> SMD: point and SE equal meta::or2smd', () => {
  const p = page();
  R.lnOR.forEach((y, i) => {
    p.set({ 'in-type': 'OR', 'in-est': Math.exp(y), 'in-se': R.seOR[i], 'ctx-p0': '', 'ctx-sd': '', 'der-scale': 'log' });
    p.run();
    const r = rows(p).find((x) => /^SMD/.test(x.scale));
    assert.ok(r, `case ${i}: no SMD row`);
    near(r.point, R.smd_from_or[i], `case ${i} SMD`); near(r.se, R.se_smd_from_or[i], `case ${i} SE`);
  });
});

test('30 SMDs -> odds ratio: log OR and its SE equal meta::smd2or; the two directions invert each other', () => {
  const p = page();
  R.smd.forEach((d, i) => {
    p.set({ 'in-type': 'SMD', 'in-smd-kind': 'd', 'in-est': d, 'in-se': R.seSMD[i], 'ctx-p0': '', 'ctx-sd': '', 'der-n1': '', 'der-n2': '', 'der-scale': 'raw' });
    p.run();
    const r = rows(p).find((x) => /^OR/.test(x.scale));
    assert.ok(r, `case ${i}: no OR row`);
    near(Math.log(r.point), R.lnor_from_smd[i], `case ${i} log OR`); near(r.se, R.se_lnor_from_smd[i], `case ${i} SE`);
    p.set({ 'in-type': 'OR', 'in-est': r.point, 'in-se': r.se, 'der-scale': 'log' });
    p.run();
    const back = rows(p).find((x) => /^SMD/.test(x.scale));
    near(back.point, d, `case ${i} round trip`); near(back.se, R.seSMD[i], `case ${i} round trip SE`);
  });
});

test('row 114: RR x baseline risk of 100% or more gives no OR, RD or SMD number, with the reason in the table', () => {
  const p = page();
  for (const [rr, p0] of [[3, 0.5], [2, 0.5], [1.25, 0.8], [10, 0.2]]) {
    p.set({ 'in-type': 'RR', 'in-est': rr, 'in-se': 0.2, 'ctx-p0': p0, 'ctx-sd': '', 'der-scale': 'log' });
    p.run();
    const out = rows(p);
    const or = out.find((x) => /^OR/.test(x.scale));
    assert.ok(or && !Number.isFinite(or.point), `RR ${rr}, p0 ${p0}: ${JSON.stringify(out)}`);
    assert.match(or.note, /outside \(0,1\)/);
    assert.equal(out.filter((x) => /^(RD|SMD)/.test(x.scale) && Number.isFinite(x.point)).length, 0);
  }
  // a possible risk still converts: RR 1.5 at 0.5 -> p1 0.75, OR 3
  p.set({ 'in-type': 'RR', 'in-est': 1.5, 'in-se': 0.2, 'ctx-p0': 0.5, 'der-scale': 'log' }); p.run();
  near(rows(p).find((x) => /^OR/.test(x.scale)).point, 3, 'OR');
});
