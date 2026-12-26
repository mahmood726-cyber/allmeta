// Helpers for the relpkg-conv-* tests: run the real page code of effect-size-converter (index.html engine and
// adapters, es-plus.js, correlation-escalc.js, prepost-escalc.js, parity-b3.js) under node:vm with a DOM stand-in,
// as effect-size-converter-r-validation.test.mjs does. No expected value comes from here.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
export const rd = p => readFileSync(new URL('../../../../' + p, import.meta.url), 'utf8');
export const EA = require('../../../../shared/effect-size-accuracy.js');

export function page() {
  const html = rd('effect-size-converter/index.html');
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const engine = scripts.find(s => s.includes('function runConvert()'));
  const adapters = scripts.find(s => s.includes('window.__almLoadCSV = function'));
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
  const context = vm.createContext({ window, AlmEffectAccuracy: EA,
    document: { getElementById: el, createElement: element, querySelector: () => null, readyState: 'complete' } });
  vm.runInContext(engine, context);
  vm.runInContext(adapters, context);
  const FIELDS = ['in-est', 'in-se', 'ctx-p0', 'ctx-sd', 'der-t', 'der-n1', 'der-f', 'der-f-sign', 'der-n2', 'der-p', 'der-lo', 'der-hi'];
  const fresh = values => { set(Object.fromEntries(FIELDS.map(f => [f, '']))); set({ 'der-level': '95', 'der-scale': 'raw', 'in-smd-kind': 'd' }); set(values); };
  const warn = () => el('warn-slot').innerHTML.replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&gt;/g, '>').replace(/&lt;/g, '<');
  return { el, window, warn,
    convert(values) { fresh(values); context.runConvert(); return Array.from(window.__almResultRows); },
    derive(values) { fresh(values); el('btn-derive').click(); return Array.from(window.__almResultRows); },
    row(rows, scale) { return rows.find(r => r.scale === scale); } };
}
function mod(file, name) {
  const w = { AlmEffectAccuracy: EA }; w.window = w;
  vm.runInContext(rd(file), vm.createContext({ window: w, document: { getElementById: () => null, addEventListener() {}, readyState: 'loading' } }));
  return w[name];
}
export const esPlus = () => mod('effect-size-converter/es-plus.js', 'AlmEsPlus');
export const corr = () => mod('effect-size-converter/correlation-escalc.js', 'AlmCorrEscalc');
export const prepost = () => mod('effect-size-converter/prepost-escalc.js', 'AlmPrePost');
export const single = () => mod('effect-size-converter/parity-b3.js', 'ParityB3');
// message of a refusal (RangeError), or null when the call returned
export const refused = fn => { try { fn(); return null; } catch (e) { if (!(e instanceof RangeError) && e.name !== 'RangeError') throw e; return e.message; } };
export const near = (a, b, tol = 1e-12) => { if (!(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)))) throw new Error(`${a} is not ${b} (tolerance ${tol})`); };
// exact Hedges factor J(m) = Gamma(m/2) / (sqrt(m/2) Gamma((m-1)/2)) by the recurrence Gamma(x+1) = x Gamma(x)
// from Gamma(1/2) = sqrt(pi) and Gamma(1) = 1: independent of the page's Lanczos / Stirling routines.
export function exactJ(m) {
  const lg = x => { let s = 0; while (x > 1.25) { x -= 1; s += Math.log(x); } return s + (Math.abs(x - 1) < 1e-9 ? 0 : 0.5 * Math.log(Math.PI)); };
  return Math.exp(lg(m / 2) - lg((m - 1) / 2) - 0.5 * Math.log(m / 2));
}
// seeded generator (mulberry32) and a normal deviate (Box-Muller) for small simulations
export function rng(seed) {
  let a = seed >>> 0;
  const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { u, n: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) };
}
