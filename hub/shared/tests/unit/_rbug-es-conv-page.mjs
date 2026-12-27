// Shared DOM stand-in for the rbug-es-conv-* tests: runs the real effect-size-converter page scripts
// (index.html engine + adapters, es-plus.js) under node:vm, as effect-size-converter-r-validation.test.mjs does.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import EffectAccuracy from '../../../../shared/effect-size-accuracy.js';

const rd = p => readFileSync(new URL('../../../../' + p, import.meta.url), 'utf8');
const html = rd('effect-size-converter/index.html');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const engine = scripts.find(s => s.includes('function runConvert()'));
const adapters = scripts.find(s => s.includes('window.__almLoadCSV = function'));

export function page() {
  function element() {
    const listeners = {}; let markup = '';
    return { value: '', hidden: false, children: [], textContent: '', checked: false,
      get innerHTML() { return markup; }, set innerHTML(v) { markup = v; this.children = []; },
      appendChild(c) { this.children.push(c); }, setAttribute() {},
      addEventListener(t, fn) { (listeners[t] ||= []).push(fn); },
      click() { for (const fn of listeners.click || []) fn(); } };
  }
  const nodes = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m => [m[1], element()]));
  const el = id => nodes.get(id);
  const set = values => { for (const [id, value] of Object.entries(values)) el(id).value = String(value); };
  const window = { innerWidth: 600,
    alm: { csvUpload() {}, axisControls() {}, resultsExport() {}, tooltips() {},
      resetUndo: Object.assign(() => {}, { snapshot() {} }), urlState: Object.assign(() => {}, { read: () => null, write() {} }) } };
  const context = vm.createContext({ window, AlmEffectAccuracy: EffectAccuracy,
    document: { getElementById: el, createElement: element, querySelector: () => null, readyState: 'complete' } });
  vm.runInContext(engine, context);
  vm.runInContext(adapters, context);
  const FIELDS = ['in-est', 'in-se', 'ctx-p0', 'ctx-sd', 'der-t', 'der-n1', 'der-f', 'der-f-sign', 'der-n2', 'der-p', 'der-lo', 'der-hi'];
  const fresh = values => { set(Object.fromEntries(FIELDS.map(f => [f, '']))); set({ 'der-level': '95', 'der-scale': 'raw', 'in-smd-kind': 'd' }); set(values); };
  const warn = () => el('warn-slot').innerHTML.replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&gt;/g, '>').replace(/&lt;/g, '<');
  return {
    el, window, warn,
    convert(values) { fresh(values); context.runConvert(); return Array.from(window.__almResultRows); },
    derive(values) { fresh(values); el('btn-derive').click(); return Array.from(window.__almResultRows); },
    row(rows, scale) { return rows.find(r => r.scale === scale); },
  };
}

export function esPlus() {
  const w = { AlmEffectAccuracy: EffectAccuracy };
  vm.runInContext(rd('effect-size-converter/es-plus.js'),
    vm.createContext({ window: w, document: { getElementById: () => null, addEventListener() {}, readyState: 'loading' } }));
  return w.AlmEsPlus;
}
export const refused = (fn) => { try { fn(); return null; } catch (e) { if (!(e instanceof RangeError) && e.name !== 'RangeError') throw e; return e.message; } };
