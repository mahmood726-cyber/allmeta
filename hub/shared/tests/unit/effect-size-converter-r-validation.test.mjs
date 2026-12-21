// effect-size-converter: the "Convert between scales" table against R (archived reference:
// effect-size-converter-r-validation.R -> .json; metafor 4.8.0 transf.lnortorr / transf.lnortod.logis /
// transf.dtolnor.logis / escalc, SEs by the delta method with numDeriv::grad on the same metafor
// transformation; R 4.5.1). 140 inputs: OR, RR, RD, SMD (as d and as g), MD, HR, IRR, with and without
// a baseline risk, pooled SD and group sizes. The real page engine runs (index.html scripts in a DOM
// stand-in, as p20-r7-conversion-status.test.mjs does) and every row of its table is compared:
// point, SE and 95% limits. Result: no fault.
// The "From study data" panel (es-plus.js, escalc measures) has its own archived R corpus
// (effect-size-converter/tests/parity-existing.test.cjs, esplus-b8-*.test.cjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import EffectAccuracy from '../../../../shared/effect-size-accuracy.js';

const REF = JSON.parse(readFileSync(new URL('./effect-size-converter-r-validation.json', import.meta.url), 'utf8'));
const html = readFileSync(new URL('../../../../effect-size-converter/index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const engine = scripts.find(s => s.includes('function runConvert()'));
const adapters = scripts.find(s => s.includes('window.__almLoadCSV = function'));
assert.ok(engine && adapters);

function page() {
  function element() {
    const listeners = {};
    let markup = '';
    return {
      value: '', hidden: false, children: [],
      get innerHTML() { return markup; },
      set innerHTML(value) { markup = value; this.children = []; },
      appendChild(child) { this.children.push(child); },
      setAttribute() {},
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      click() { for (const fn of listeners.click || []) fn(); },
    };
  }
  const nodes = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m => [m[1], element()]));
  const el = id => nodes.get(id);
  const set = values => { for (const [id, value] of Object.entries(values)) el(id).value = String(value); };
  set({ 'in-type': 'SMD', 'in-smd-kind': 'd', 'in-est': '0.5', 'in-se': '0.2', 'der-n1': '30', 'der-n2': '30', 'der-scale': 'raw' });
  const window = {
    innerWidth: 600,
    alm: { csvUpload() {}, axisControls() {}, resultsExport() {}, tooltips() {},
      resetUndo: Object.assign(() => {}, { snapshot() {} }), urlState: Object.assign(() => {}, { read: () => null, write() {} }) },
  };
  const context = vm.createContext({ window, AlmEffectAccuracy: EffectAccuracy,
    document: { getElementById: el, createElement: element, querySelector: () => null, readyState: 'complete' } });
  vm.runInContext(engine, context);
  vm.runInContext(adapters, context);
  return { set, window, run: () => context.runConvert() };
}
const blank = v => (v === null ? '' : String(v));
const close = (got, want, what) => {
  if (want === null) { assert.ok(got === undefined || got === null || !Number.isFinite(got), `${what}: page ${got}, R has none`); return 0; }
  const d = Math.abs(got - want) / Math.max(Math.abs(want), 1e-12);
  assert.ok(d <= 1e-7, `${what}: page ${got} vs R ${want}`);
  return d;
};

test('effect-size-converter: reference has 140 inputs', () => assert.equal(REF.cases.length, 140));

test('effect-size-converter: every row of the conversion table matches metafor (point, SE, 95% limits)', () => {
  const p = page();
  let rows = 0, worstPoint = 0, worstSe = 0;
  REF.cases.forEach((c, i) => {
    p.set({ 'in-type': c.type, 'in-smd-kind': c.kind, 'in-est': c.est, 'in-se': c.se, 'ctx-p0': blank(c.p0), 'ctx-sd': blank(c.sd),
      'der-n1': blank(c.n1), 'der-n2': blank(c.n2), 'der-scale': ['OR', 'RR', 'HR', 'IRR'].includes(c.type) ? 'log' : 'raw' });
    p.run();
    const got = p.window.__almResultRows;
    const id = `case ${i + 1} (${c.type} ${c.est})`;
    assert.equal(Array.from(got, r => r.scale).join(" | "), c.rows.map(r => r.scale).join(" | "), `${id} rows`);
    c.rows.forEach((r, j) => {
      worstPoint = Math.max(worstPoint, close(got[j].point, r.point, `${id} ${r.scale} point`));
      worstSe = Math.max(worstSe, close(got[j].se, r.se, `${id} ${r.scale} SE`));
      close(got[j].lo, r.lo, `${id} ${r.scale} lower limit`);
      close(got[j].hi, r.hi, `${id} ${r.scale} upper limit`);
      rows++;
    });
  });
  assert.ok(rows > 400, `rows compared: ${rows}`);
  if (process.env.SHOW_MAX) console.log({ rows, worstPoint, worstSe });
});
