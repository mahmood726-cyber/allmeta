// node mapriors/tests/strict_cells.test.js [page]
// [B6] Requirement: a number in the data table (typed, or loaded from a CSV file) is used only if the WHOLE cell is a
// decimal number, and events and n only if they are whole numbers; a row that is not used is named, not dropped or
// truncated in silence. Defect on main (KNOWN_BUGS_FOR_ALLMETA_LANE "Added 3 Dec", mapriors/index.html:808-848):
// parseInt/parseFloat read the numeric PREFIX, so events "23.7" was used as 23, n "1e2" as 1, "5abc" as 5.
// The expected reading of each cell is R's: as.numeric() of the whole cell, then a whole-number check for counts
// (strict_cells.R prints the same accept/refuse decisions for the cells below).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));

// ---- a minimal DOM: enough for addRow / sync / parseCSVAndLoad --------------------------------------------------
function el(tag) {
  const o = { tagName: tag.toUpperCase(), value: '', textContent: '', className: '', style: {}, attrs: {}, children: [], _inputs: [], _rate: null,
    setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; }, getAttribute(k) { return this.attrs[k] ?? null; },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, appendChild(c) { this.children.push(c); return c; },
    querySelector(sel) { const m = /\[data-f="([^"]+)"\]/.exec(sel); if (!m) return null;
      return this._inputs.find(i => i.attrs['data-f'] === m[1]) || (m[1] === 'rate' ? this._rate : null); },
    querySelectorAll(sel) { if (sel === 'tr') return this.children; if (/input/.test(sel)) return this._inputs; return []; },
    closest() { return null; }, focus() {}, click() {} };
  Object.defineProperty(o, 'innerHTML', { get() { return this._h || ''; }, set(v) {
    this._h = String(v); if (v === '') { this.children = []; }
    this._inputs = []; this._rate = null;
    for (const m of this._h.matchAll(/<input\b([^>]*)>/g)) { const i = el('input');
      const val = /\bvalue="([^"]*)"/.exec(m[1]), f = /\bdata-f="([^"]+)"/.exec(m[1]);
      i.value = val ? val[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&') : ''; if (f) i.attrs['data-f'] = f[1]; this._inputs.push(i); }
    if (/data-f="rate"/.test(this._h)) { this._rate = el('td'); this._rate.attrs['data-f'] = 'rate'; } } });
  return o;
}
const byId = new Map();
const getById = id => { if (!byId.has(id)) byId.set(id, el('div')); return byId.get(id); };
function makeStub() { const fn = function () { return makeStub(); }; return new Proxy(fn, { get(_t, p) {
  if (p === 'value' || p === 'textContent' || p === 'innerHTML') return ''; if (p === 'length') return 0;
  if (p === 'style') return new Proxy({}, { get: () => '', set: () => true }); if (p === 'classList') return { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  if (p === Symbol.toPrimitive) return () => ''; if (p === 'then') return undefined; return makeStub(); }, set() { return true; }, apply() { return makeStub(); } }); }
const sandbox = { document: { getElementById: getById, querySelector: () => makeStub(), querySelectorAll: () => [], createElement: el,
    createElementNS: () => makeStub(), addEventListener() {}, removeEventListener() {}, body: makeStub(), documentElement: makeStub(), head: makeStub(), scripts: [] },
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
  alert(m) { sandbox.__alerts.push(m); }, __alerts: [], console, Math, JSON, Date, parseInt, parseFloat, isFinite, isNaN, Array, Object, Number, String, Boolean,
  Infinity, NaN, undefined, Proxy, Symbol, Promise, Error, Map, Set, URL, TextEncoder, crypto: require('crypto').webcrypto, Blob: function () {},
  Event: function (type) { this.type = type; } };
sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.navigator = { userAgent: 'node' }; sandbox.location = { href: '' };
vm.createContext(sandbox);
for (const m of fs.readFileSync(page, 'utf8').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
  if (/\bsrc\s*=/i.test(m[1])) continue;
  vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\(\);[ \t]*\r?$/gm, '//$&'), sandbox);
}
const run = s => vm.runInContext(s, sandbox);
const studies = () => JSON.parse(run('JSON.stringify(studies.map(s => ({ trial: s.trial, events: s.events, n: s.n, mean: s.mean, sd: s.sd })))'));
function typed(type, rows) {
  getById('endpointType').value = type;
  run('clearAll();');
  for (const r of rows) run('addRow(' + JSON.stringify(r) + ');');
  run('sync();');
  return { studies: studies(), notice: getById('tableNotice').textContent };
}
function csv(type, text) { getById('endpointType').value = type; getById('liveStatus').textContent = '';
  run('parseCSVAndLoad(' + JSON.stringify(text) + ', "t.csv");'); run('sync();');
  return { studies: studies(), status: getById('liveStatus').textContent }; }

// ---- the requirement ---------------------------------------------------------------------------------------------
const checks = [];
const ok = (name, cond, info) => { checks.push(cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + JSON.stringify(info))); };
let r = typed('binary', [{ trial: 'A', events: '23.7', n: '100' }, { trial: 'B', events: '12', n: '100' }]);
ok('S1 typed events "23.7" is not used (R: not a whole number); B is used', r.studies.length === 1 && r.studies[0].trial === 'B', r);
ok('S2 the unused row is named, with the reason', /row 1 \(A\)/.test(r.notice) && /23\.7/.test(r.notice) && /whole number/.test(r.notice), r);
r = typed('binary', [{ trial: 'C', events: '1', n: '1e2' }]);
ok('S3 typed n "1e2" is 100, as R reads it (main: 1)', r.studies.length === 1 && r.studies[0].n === 100, r);
r = typed('binary', [{ trial: 'D', events: '5abc', n: '50' }]);
ok('S4 typed events "5abc" is not used (main: 5)', r.studies.length === 0 && /5abc/.test(r.notice), r);
r = typed('continuous', [{ trial: 'E', mean: '-1.25', sd: '.5', n: '40' }, { trial: 'F', mean: '0.5x', sd: '1', n: '40' }, { trial: 'G', mean: '2', sd: '1', n: '50.5' }]);
ok('S5 continuous: E used with mean -1.25 and sd 0.5; F (mean "0.5x") and G (n "50.5") are not', r.studies.length === 1 && r.studies[0].trial === 'E' && r.studies[0].mean === -1.25 && r.studies[0].sd === 0.5, r);
r = typed('binary', [{ trial: '', events: '', n: '' }, { trial: 'H', events: '3', n: '30' }]);
ok('S6 control: a blank row is ignored without a notice; a valid row is used', r.studies.length === 1 && r.notice === '', r);
r = csv('binary', 'trial;events;n\nA;23.7;100\nB;12;100\nC;1;1e2\nD;5;2,5\n');
ok('S7 CSV: B and C (n = 100) load; A (23.7) and D (n "2,5") do not', JSON.stringify(r.studies.map(s => [s.trial, s.n])) === JSON.stringify([['B', 100], ['C', 100]]), r);
ok('S8 CSV: the status names the two rows not loaded', /2 rows were not loaded/.test(r.status) && /\(A\)/.test(r.status) && /\(D\)/.test(r.status), r);
const passed = checks.filter(Boolean).length;
console.log(passed + '/' + checks.length + ' passed');
process.exit(passed === checks.length ? 0 : 1);
