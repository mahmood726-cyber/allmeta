'use strict';
// Frozen G0 sample: configurations in g0-sample.json.gz (P25 corpus: default + 1,905 legacy configurations), hashed per configuration.
// The baseline g0-baseline.json is produced by the BASE page only:  node make-g0-baseline.cjs <p-curve folder of df30cf53> > g0-baseline.json
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), crypto = require('crypto');
const IDS = ['tests-body', 'pu-body', 'plot', 'input-note'];
function configs() { return JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'g0-sample.json.gz')))); }
function bits(x) {
  if (typeof x === 'number') { const b = new DataView(new ArrayBuffer(8)); b.setFloat64(0, x); return 'n' + b.getUint32(0).toString(16) + '_' + b.getUint32(4).toString(16); }
  return Array.isArray(x) || (x && typeof x === 'object' && typeof x.length === 'number') ? Array.from(x, bits) : x;
}
// keys: the base export keys (later keys are additions and are not part of G0); null = record them
function capture(page, keys, limit) {
  const all = crypto.createHash('sha256'), each = {}, list = configs().slice(0, limit || undefined); let refused = 0, seen = keys;
  for (const c of list) {
    const e = page.run(c.text, c.family, c.df); if (!e) refused++;
    if (e && !seen) seen = Object.keys(e);
    const part = e ? Object.keys(e).slice(0, seen.length) : null;
    const s = JSON.stringify([part, part && part.map(k => bits(e[k])), IDS.map(i => page.$(i).innerHTML)]);
    all.update(s); each[c.id] = crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);
  }
  return { n: list.length, refused, keys: seen, sha256: all.digest('hex'), each };
}
function basePage(dir) {
  const els = {}, el = () => { const L = {}; return { value: '', innerHTML: '', textContent: '', style: {}, children: [], addEventListener(t, f) { (L[t] = L[t] || []).push(f); },
    click() { (L.click || []).forEach(f => f({ type: 'click', target: this })); }, setAttribute() {}, getAttribute() { return null; }, removeAttribute() {}, appendChild() {}, querySelector() { return null; }, querySelectorAll() { return []; } }; };
  const document = { readyState: 'complete', getElementById: id => els[id] || (els[id] = el()), querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() {}, createElement: el, body: el(), head: el() };
  const ctx = vm.createContext({ document, console, location: { hash: '' }, setTimeout: () => 0, clearTimeout() {} }); vm.runInContext('var window = this;', ctx);
  document.getElementById('test').value = 'z'; document.getElementById('df').value = '100';
  for (const m of fs.readFileSync(path.join(dir, 'index.html'), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], ctx);
  const $ = document.getElementById;
  return { $, run(t, f, d) { $('src').value = t; $('test').value = f; $('df').value = String(d == null ? 100 : d); $('btn-run').click(); return ctx._almLastPcurve(); } };
}
module.exports = { configs, capture };
if (require.main === module) { const r = capture(basePage(process.argv[2]), null); console.log(JSON.stringify(Object.assign({ base: 'df30cf53', node: process.version }, r))); }
