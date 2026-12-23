// Real parser, estimators and panel event handlers; only the DOM/timer boundary is stubbed.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const root = new URL('../../../../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
export function page(extra = []) {
  const nodes = new Map(), exports = new Map(), pending = new Map();
  let timer = 0;
  function node(id) {
    if (id === 'alm-estpanel') return null;
    if (!nodes.has(id)) {
      const listeners = new Map();
      nodes.set(id, {
        value: id === 'f-method' ? 'REML' : id === 'alm-dep-test' ? 'z' : '',
        innerHTML: '', textContent: '', checked: false, hidden: false,
        addEventListener(type, fn) {
          if (!listeners.has(type)) listeners.set(type, []);
          listeners.get(type).push(fn);
        },
        dispatchEvent(e) { for (const fn of listeners.get(e.type) || []) fn(e); },
        querySelector() { return null; }, querySelectorAll() { return []; }
      });
    }
    return nodes.get(id);
  }
  const ctx = vm.createContext({
    document: { readyState: 'complete', getElementById: node,
      addEventListener: (type, fn) => node('document').addEventListener(type, fn),
      querySelector: () => null, querySelectorAll: () => [] },
    Event, matchMedia: () => ({ matches: false }),
    setTimeout: fn => { pending.set(++timer, fn); return timer; },
    clearTimeout: id => pending.delete(id), MutationObserver: class { observe() {} },
    alm: { resultsExport(opts) { exports.set(opts.basename, opts); } }
  });
  ctx.window = ctx;
  function load(file) { vm.runInContext(read(file), ctx, { filename: file }); }
  load('shared/ma-core.js');
  const scripts = [...read('correlation-ma/index.html').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
  vm.runInContext(scripts.find(s => s[1].includes('var EXAMPLE'))[1], ctx);
  for (const file of ['shared/upper-tail.js', 'shared/multilevel-reml.js', 'meta-regression/estimator-panel.js',
    'correlation-ma/dep-core.js', 'correlation-ma/dep-ui.js',
    'correlation-ma/mod-core.js', 'correlation-ma/mod-ui.js',
    'correlation-ma/conv-core.js', 'correlation-ma/conv-ui.js', ...extra]) load(file);
  function flush() {
    while (pending.size) {
      const fns = [...pending.values()]; pending.clear(); fns.forEach(fn => fn());
    }
  }
  function input(id, value, type = 'input') {
    node(id).value = value; node(id).dispatchEvent({type}); flush();
  }
  flush();
  return { window: ctx, node, exports, input, flush };
}
