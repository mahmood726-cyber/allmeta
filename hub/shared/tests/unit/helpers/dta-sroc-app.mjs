// dta-sroc-app.mjs - run the real dta-sroc page script (dta-sroc/index.html) with the real bivariate engine,
// results-export and analysis-lifecycle modules in a node:vm context. Only the DOM, storage and URL services are
// stand-ins. Used by the dtapkg-mada-* tests (DTA package audit register, mada rows M1-M30).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ROOT = new URL('../../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

export const visibleText = (h) => String(h).replace(/<[a-zA-Z/][^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export function loadDtaSroc(state = {}) {
  const html = read('dta-sroc/index.html');
  const app = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('const LS_KEY = "dta-sroc-v1"'));
  if (!app) throw Error('the dta-sroc application script was not found');
  const els = new Map();
  const element = (id = '', tagName = 'DIV') => {
    const L = new Map(), C = new Set();
    return { id, tagName, value: '', innerHTML: '', textContent: '', hidden: false, style: {}, dataset: {},
      classList: { add: (c) => C.add(c), remove: (c) => C.delete(c), contains: (c) => C.has(c) },
      appendChild() {}, removeChild() {}, setAttribute() {}, removeAttribute() {},
      addEventListener(t, f) { if (!L.has(t)) L.set(t, []); L.get(t).push(f); },
      click() { for (const f of L.get('click') || []) f({ target: this }); },
      querySelector(s) { return get(id + ' ' + s); }, querySelectorAll() { return []; } };
  };
  const get = (id) => { if (!els.has(id)) els.set(id, element(id, ['f-method', 'f-cc', 'f-cov', 'f-example'].includes(id) ? 'SELECT' : 'DIV')); return els.get(id); };
  get('f-method').value = state.method || 'reml'; get('f-cc').value = state.cc || 'all'; get('f-cov').value = state.cov || ''; get('f-data').value = state.data || '';
  const document = { title: 'DTA SROC Explorer', head: element(), body: element(), getElementById: get, createElement: (t) => element('', t.toUpperCase()), addEventListener() {},
    querySelector(s) { return s.startsWith('#') ? get(s.slice(1)) : null; },
    querySelectorAll(s) { return s === '[id^="f-"]' ? ['f-data', 'f-title', 'f-method', 'f-cc', 'f-cov'].map(get) : []; } };
  const urlState = Object.assign(() => {}, { read: () => null, write() {}, isSuspended: () => false, clear() {} });
  const ctx = vm.createContext({ location: { hash: '' }, history: { replaceState() {}, state: null }, addEventListener() {}, document, Blob, console, setTimeout() {},
    matchMedia: () => ({ matches: false }), localStorage: { getItem: () => null, setItem() {} }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    alm: { csvUpload() {}, axisControls() {}, plotExport() {}, resetUndo() {}, tooltips() {}, urlState } });
  ctx.window = ctx;
  for (const [src, f] of [[read('shared/upper-tail.js'), 'upper-tail.js'], [read('shared/threshold-screen.js'), 'threshold-screen.js'], [read('shared/dta-bivariate.js'), 'dta-bivariate.js'], [read('hub/shared/results-export.js'), 'results-export.js'],
    [read('hub/shared/analysis-lifecycle.js'), 'analysis-lifecycle.js'], [app, 'dta-sroc/index.html']]) vm.runInContext(src, ctx, { filename: f });
  // the page loads its built-in example on start; a state passed in replaces it through the page's own restore path
  if (Object.keys(state).length) ctx.__almRestore({ title: '', method: 'reml', cc: 'all', cov: '', ...state });
  return { ctx, get, html,
    run(st) { ctx.__almRestore({ ...ctx.__almSnapshot(), ...st }); return this; },
    fit: () => ctx.__almBivariate(), metareg: () => ctx.__almMetaRegression(),
    results: () => JSON.parse(JSON.stringify(ctx.__almResults())),
    notes: () => visibleText(get('warn-banner').innerHTML), stats: () => visibleText(get('stats-wrap').innerHTML), svg: () => get('svg-host').innerHTML };
}

// the six example datasets shipped with the page (dta-sroc/example-datasets.js), as [{label, TP, FP, FN, TN, cov}]
export function examples() {
  const c = { window: {} }; vm.createContext(c); vm.runInContext(read('dta-sroc/example-datasets.js'), c);
  const out = {};
  for (const [name, d] of Object.entries(c.window.DTA_EXAMPLES)) out[name] = { text: d.data, covariate: d.covariate, rows: d.data.split('\n').map((l) => {
    const a = l.split(/\s*,\s*/), o = d.covariate ? 1 : 0, n = a.length;
    return { label: a.slice(0, n - 4 - o).join(', '), TP: +a[n - 4 - o], FP: +a[n - 3 - o], FN: +a[n - 2 - o], TN: +a[n - 1 - o], cov: o ? a[n - 1] : null };
  }) };
  return out;
}
