// Runs the real inline script of dose-response-ma/index.html (and the engine it loads) in node:vm with a
// small recording DOM, so a unit test can set the page's controls, press "Run analysis" and read what the
// page rendered and exported. Used by the rbug-drm-* tests (dosresmeta 2.2.0 fault register, 24 Dec 2026).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ROOT = new URL('../../../', import.meta.url);
const read = rel => readFileSync(new URL(rel, ROOT), 'utf8');
export const strip = html => String(html).replace(/<\/?[a-zA-Z][^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

export function dosePage() {
  const inline = [...read('dose-response-ma/index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes('var EXAMPLE'));
  const els = new Map();
  const make = id => ({ id, value: '', checked: false, hidden: false, disabled: false, innerHTML: '', textContent: '', options: [], style: {}, listeners: {},
    addEventListener(type, fn) { this.listeners[type] = fn; }, querySelector() { return null; }, appendChild() {}, setAttribute() {}, closest() { return null; } });
  const get = id => { if (!els.has(id)) els.set(id, make(id)); return els.get(id); };
  get('f-shape').value = 'linear'; get('f-cov').value = 'gl'; get('f-proc').value = '2stage'; get('f-method').value = 'REML';
  get('f-method').options = ['REML', 'ML', 'MM', 'FE', 'PM', 'DL'].map(value => ({ value, disabled: false }));
  const window = { document: { getElementById: get, querySelector: () => null, readyState: 'complete', addEventListener() {}, createElement: () => make('new') },
    alm: { analysisLifecycle: run => run, plotExport() {}, resultsExport() {} }, matchMedia: () => ({ matches: false }) };
  window.window = window;
  const context = vm.createContext(window);
  for (const file of ['shared/ma-core.js', 'shared/dose-response.js']) vm.runInContext(read(file), context);
  vm.runInContext(inline, context);
  const example = get('f-data').value;
  // o: {data, shape, cov, proc, method, mod, exact, xref, modval, pdoses, knots}; omitted controls use defaults.
  function run(o = {}) {
    get('f-data').value = o.data == null ? example : o.data;
    get('f-shape').value = o.shape || 'linear'; get('f-cov').value = o.cov || 'gl'; get('f-proc').value = o.proc || '2stage'; get('f-method').value = o.method || 'REML';
    get('f-mod').checked = !!o.mod; get('f-knots').value = o.knots || '';
    get('f-exactcov').checked = !!o.exact;
    for (const [id, key] of [['f-xref', 'xref'], ['f-modval', 'modval'], ['f-pdoses', 'pdoses']]) get(id).value = o[key] == null ? '' : String(o[key]);
    get('btn-run').listeners.click();
    const last = context._almLastDoseResponse();
    return { last: last ? JSON.parse(JSON.stringify(last)) : null, headline: strip(get('headline').innerHTML), messages: strip(get('msgs').innerHTML), tests: strip(get('tests-body').innerHTML),
      coefficients: strip(get('coef-body').innerHTML), predictions: strip(get('pred-body').innerHTML), studies: strip(get('res-body').innerHTML), covariateNote: get('pred-cov').textContent,
      covariateChecked: get('f-mod').checked, covariateDisabled: get('f-mod').disabled, method: get('f-method').value };
  }
  return { run, example, exampleRows: example.split('\n').filter(l => l.trim() && l.charAt(0) !== '#'), engine: context.AlmDoseResponse };
}
