// node mapriors/tests/report_csv_quoting.test.js [page]   (RSCRIPT=/usr/bin/Rscript)
// Requirement: "Export CSV" (quick mode) writes trial names as RFC 4180 fields, so any name reads back unchanged.
// Before this test the name was wrapped in quotes without doubling embedded quotes: a name such as
// 'He said "pilot"' was not RFC 4180, and R read.csv silently read it back as 'He said pilot' (quotes lost), so the export did not match
// the studies analysed. Oracle: base R read.csv on the exported historical-studies table.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os'), assert = require('assert');
const { spawnSync } = require('child_process');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const RSCRIPT = process.env.RSCRIPT || 'Rscript';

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

const NAMES = ['He said "pilot" (2001)', 'Smith, Jones 2004', 'Line one\nline two', 'Plain (2010)', '""', 'Comma, and "quote", both'];
const EV = [[15, 80], [22, 120], [18, 95], [25, 150], [12, 70], [30, 175]];
function exportCsv() {
  const a = load({ endpointType: 'binary', engineMode: 'quick', wSlider: '20', confLevel: '0.95' });
  a.sandbox.__data = EV.map(([events, n], i) => ({ trial: NAMES[i], events, n, rate: events / n }));
  a.run('studies = __data; mapResult = deriveMAPBinary(0.8, 0.95); exportReport();');
  const csv = a.blobs.at(-1);
  assert.ok(csv && csv.includes('trial,yi,vi'), 'no CSV exported');
  return { csv, yi: a.run('mapResult.yi.slice()') };
}

const { csv, yi } = exportCsv();
const table = csv.slice(csv.indexOf('trial,yi,vi'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mapriors_csv_'));
fs.writeFileSync(path.join(dir, 't.csv'), table);
fs.writeFileSync(path.join(dir, 'r.R'), [
  'd <- read.csv(file.path(commandArgs(TRUE)[1], "t.csv"), stringsAsFactors = FALSE, colClasses = c("character", "numeric", "numeric"))',
  'jsonlite::write_json(list(trial = d$trial, yi = d$yi, n = nrow(d), ncol = ncol(d)), file.path(commandArgs(TRUE)[1], "o.json"), digits = NA, auto_unbox = TRUE)'].join('\n'));
const rr = spawnSync(RSCRIPT, ['--vanilla', path.join(dir, 'r.R'), dir], { encoding: 'utf8', timeout: 120000 });
let R = null;
try { R = JSON.parse(fs.readFileSync(path.join(dir, 'o.json'), 'utf8')); } catch (e) { /* R failed to parse: reported below */ }
fs.rmSync(dir, { recursive: true, force: true });
if (rr.error) { console.log('FAIL Rscript not available (set RSCRIPT): ' + rr.error); process.exit(1); }

check('R1 R read.csv reads back one row per study and three columns', () => {
  assert.ok(R, 'R could not read the exported CSV: ' + (rr.stderr || '').trim().split('\n').slice(-2).join(' '));
  assert.strictEqual(R.ncol, 3); assert.strictEqual(R.n, NAMES.length, 'rows ' + R.n);
});
check('R2 every trial name (quotes, commas, newline) reads back exactly', () => {
  assert.ok(R, 'R could not read the CSV');
  assert.deepStrictEqual(R.trial, NAMES);
});
check('R3 yi read back by R matches the analysed values to 1e-6 (each row stays with its study)', () => {
  assert.ok(R, 'R could not read the CSV');
  R.yi.forEach((v, i) => assert.ok(Math.abs(v - yi[i]) < 1e-6, 'row ' + (i + 1) + ': ' + v + ' vs ' + yi[i]));
});
check('R4 control: a plain name is written as before ("Plain (2010)",...)', () => {
  assert.ok(/\n"Plain \(2010\)",-?\d/.test(csv), csv);
});
console.log(pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
