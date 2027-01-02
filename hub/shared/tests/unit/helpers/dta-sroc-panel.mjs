// dta-sroc-panel.mjs - run one of the dta-sroc add-on panels (phm-panel.js, uni-panel.js) with a small DOM stand-in,
// press its button and return the HTML it rendered. The panel code, its engine and its render function are the real ones.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { visibleText } from './dta-sroc-app.mjs';

const ROOT = new URL('../../../../../', import.meta.url);

// file: 'dta-sroc/phm-panel.js' | 'dta-sroc/uni-panel.js'; mount: its section id; rows: [{study, TP, FP, FN, TN}];
// controls: { elementId: value } set before the run button (runId) is pressed.
export function runPanel(file, mount, runId, rows, controls = {}) {
  const els = new Map();
  const element = (id) => {
    const L = new Map(), C = new Set();
    const e = { id, value: '', innerHTML: '', textContent: '', checked: false, disabled: false, dataset: {}, style: {},
      classList: { add: (c) => C.add(c), remove: (c) => C.delete(c), contains: (c) => C.has(c) },
      addEventListener(t, f) { if (!L.has(t)) L.set(t, []); L.get(t).push(f); }, fire(t) { for (const f of L.get(t) || []) f({ target: e }); },
      setAttribute() {}, appendChild(c) { return c; }, remove() {}, closest() { return null; } };
    return e;
  };
  const get = (id) => { if (!els.has(id)) els.set(id, element(id)); return els.get(id); };
  const document = { readyState: 'complete', getElementById: get, addEventListener() {}, querySelector: () => null,
    createElementNS: () => element(''), createElement: () => element(''), body: element('body') };
  const ctx = vm.createContext({ document, console, setTimeout() {}, Blob, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    __almResults: () => ({ rows }) });
  ctx.window = ctx;
  // defaults of the panel's own controls (the markup is written into the mount as a string, so the stub sets them)
  const defaults = { 'dtaphm-hetero': 'true', 'dtaphm-control': 'all', 'dtaphm-corr': '0.5', 'dtaphm-level': '0.95', 'dtaphm-method': 'wilson', 'dtaphm-forest': 'paired',
    'dtauni-method': 'DSL', 'dtauni-control': 'all', 'dtauni-corr': '0.5', 'dtauni-level': '0.95' };
  for (const [id, v] of Object.entries({ ...defaults, ...controls })) get(id).value = v;
  get('dtaphm-log').checked = true;
  vm.runInContext(readFileSync(new URL(file, ROOT), 'utf8'), ctx, { filename: file });
  if (!get(mount).dataset.ready) throw Error('the panel did not initialise');
  get(runId).fire('click');
  const out = get(mount === 'alm-phmpanel' ? 'dtaphm-out' : 'dtauni-out').innerHTML, status = get(mount === 'alm-phmpanel' ? 'dtaphm-status' : 'dtauni-status').textContent;
  const api = ctx[mount === 'alm-phmpanel' ? 'AlmDtaPhm' : 'AlmDtaUni'];
  return { html: out, text: visibleText(out), status, current: api.last(), api };
}
