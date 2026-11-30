const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
function load(source) {
  const html = source || fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const nodes = new Map();
  function el(id) {
    if (!nodes.has(id)) nodes.set(id, { value: '', textContent: '', innerHTML: '', style: {}, hidden: false,
      classList: { add() {}, remove() {} }, listeners: {}, addEventListener(t, f) { this.listeners[t] = f; },
      parentNode: { insertBefore() {} }, querySelector(s) { return el(s.replace(/^#/, '')); } });
    return nodes.get(id);
  }
  for (const [id, value] of Object.entries({'f-mu0':'0','f-tau0':'1','f-tau-method':'PM','f-tau2-manual':'0','f-threshold':'0','f-rope':'0.1','f-slider':'0'})) el(id).value = value;
  const listeners = {};
  const c = { console, Blob, Date, Math, Number, JSON, Set, Event: class { constructor(type) { this.type=type; } },
    setTimeout() {}, localStorage: {getItem(){return null;}, setItem(){}},
    document: {readyState:'complete', getElementById:el, querySelector:el, createElement:el, addEventListener(){}, body:{appendChild(){},removeChild(){}}},
    Toast:{show(){}}, addEventListener(t,f){(listeners[t] ||= []).push(f);}, dispatchEvent(e){for(const f of listeners[e.type] || []) f(e);} };
  c.window=c; vm.createContext(c);
  vm.runInContext(fs.readFileSync(path.join(root,'../shared/ma-core.js'),'utf8'), c);
  for (const m of html.matchAll(/<script src="([^\"]+)"/g)) {
    if (!m[1].startsWith('../') && m[1] !== 'r-check.js') vm.runInContext(fs.readFileSync(path.join(root,m[1]),'utf8'),c);
  }
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1];
  vm.runInContext(script.replace('    const loaded = loadSaved();', '    window.testAPI = {parseStudies, posterior, normCDF, niceTicks, buildSvg, render, readState, currentSvg, onDownloadJson, onBusLoad};\n    const loaded = loadSaved();'),c);
  return {c, el, api:c.testAPI, html, rcheck(){vm.runInContext(fs.readFileSync(path.join(root,'r-check.js'),'utf8'),c);}};
}
module.exports={load,root};
