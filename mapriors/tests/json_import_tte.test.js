// node mapriors/tests/json_import_tte.test.js [page]
// Requirement: Import JSON refuses time-to-event data (rows with "median"), which this page cannot analyse (the
// "Time-to-Event" endpoint option is disabled, "coming soon"), with a visible message, and leaves the current table
// and endpoint type untouched. Before this test the import set the disabled "tte" endpoint type, erased the table,
// added no analysable rows and announced "Loaded 0 studies from JSON" (checked in Chromium on main).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));

function makeStub() {
  const fn = function () { return makeStub(); };
  return new Proxy(fn, { get(_t, p) {
    if (p === 'value') return ''; if (p === 'textContent' || p === 'innerHTML') return ''; if (p === 'checked') return false;
    if (p === 'length') return 0; if (p === 'style') return new Proxy({}, { get: () => '', set: () => true });
    if (p === 'classList') return { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    if (p === 'dataset') return {}; if (p === Symbol.toPrimitive) return () => ''; if (p === 'then') return undefined;
    return makeStub(); }, set() { return true; }, apply() { return makeStub(); } });
}
function load(values) {
  const els = new Map();
  const el = id => { if (!els.has(id)) { const o = { value: values[id] ?? '', textContent: '', innerHTML: '', style: {}, disabled: false };
    els.set(id, new Proxy(o, { get(t, p) { return p in t ? t[p] : makeStub()[p]; }, set(t, p, v) { t[p] = v; return true; } })); } return els.get(id); };
  const alerts = [], blobs = [];
  const sandbox = { document: { getElementById: el, querySelector: () => makeStub(), querySelectorAll: () => [], createElement: () => makeStub(),
      createElementNS: () => makeStub(), addEventListener() {}, removeEventListener() {}, body: makeStub(), documentElement: makeStub(), head: makeStub(), scripts: [] },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
    alert: m => alerts.push(m), console, Math, JSON, Date, parseInt, parseFloat, isFinite, isNaN, Array, Object, Number, String, Boolean,
    Infinity, NaN, undefined, Proxy, Symbol, Promise, Error, Map, Set, TextEncoder, crypto: require('crypto').webcrypto,
    Blob: function (parts) { blobs.push(parts.join('')); }, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} } };
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.navigator = { userAgent: 'node' }; sandbox.location = { href: '' };
  vm.createContext(sandbox);
  const html = fs.readFileSync(page, 'utf8');
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\(\);[ \t]*\r?$/gm, '//$&'), sandbox);
  }
  return { sandbox, el, alerts, blobs, run: s => vm.runInContext(s, sandbox) };
}

let pass = 0, fail = 0;
const check = (name, fn) => { try { fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); } };

// The page with two binary studies in its table; importJSON reads the file through a synchronous FileReader stub.
function withTable() {
  const a = load({ endpointType: 'binary', engineMode: 'quick' });
  a.sandbox.setTimeout = () => 0;
  a.sandbox.FileReader = function () { this.readAsText = f => this.onload({ target: { result: f.text } }); };
  a.run(`studies = [{ trial: 'Keep A', events: 10, n: 50, rate: 0.2 }, { trial: 'Keep B', events: 12, n: 60, rate: 0.2 }];
         clearAll = function () { studies = []; };
         addRow = function (d) { studies.push(Object.assign({}, d)); };`);
  return a;
}
function importJson(a, obj) { a.sandbox.__f = { text: JSON.stringify(obj) }; a.run('importJSON({ target: { files: [__f], value: "x" } })'); }
const TTE = [{ study: 'T1', median: 12.3, events: 40, n: 100 }, { study: 'T2', median: 10.1, events: 35, n: 90 }];

check('T1 time-to-event JSON does not set the disabled "tte" endpoint type', () => {
  const a = withTable(); importJson(a, TTE);
  assert.strictEqual(a.el('endpointType').value, 'binary');
});
check('T2 time-to-event JSON leaves the current table untouched', () => {
  const a = withTable(); importJson(a, TTE);
  assert.deepStrictEqual(JSON.parse(a.run('JSON.stringify(studies.map(s => s.trial))')), ['Keep A', 'Keep B']);
});
check('T3 time-to-event JSON is refused with a visible message naming time-to-event', () => {
  const a = withTable(); importJson(a, { studies: TTE });
  assert.ok(a.alerts.some(m => /time-to-event/i.test(m) && /not/i.test(m)), 'alerts: ' + JSON.stringify(a.alerts));
});
check('T4 a later row with "median" is refused too (not only the first row)', () => {
  const a = withTable(); importJson(a, [{ study: 'B1', events: 5, n: 40 }, { study: 'T', median: 9, events: 30, n: 80 }]);
  assert.strictEqual(a.el('endpointType').value, 'binary');
  assert.deepStrictEqual(JSON.parse(a.run('JSON.stringify(studies.map(s => s.trial))')), ['Keep A', 'Keep B']);
  assert.ok(a.alerts.some(m => /time-to-event/i.test(m)), 'alerts: ' + JSON.stringify(a.alerts));
});
check('C1 control: binary JSON still imports', () => {
  const a = withTable(); importJson(a, [{ study: 'N1', events: 5, n: 40 }, { study: 'N2', events: 7, n: 45 }]);
  assert.strictEqual(a.el('endpointType').value, 'binary');
  assert.deepStrictEqual(JSON.parse(a.run('JSON.stringify(studies.map(s => s.trial))')), ['N1', 'N2']);
  assert.strictEqual(a.alerts.length, 0);
});
check('C2 control: continuous JSON still imports', () => {
  const a = withTable(); importJson(a, [{ study: 'M1', mean: 5, sd: 2, n: 40 }, { study: 'M2', mean: 4.8, sd: 2.1, n: 45 }]);
  assert.strictEqual(a.el('endpointType').value, 'continuous');
  assert.deepStrictEqual(JSON.parse(a.run('JSON.stringify(studies.map(s => s.trial))')), ['M1', 'M2']);
});
console.log(pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
