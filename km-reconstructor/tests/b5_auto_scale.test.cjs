'use strict';
// node --test km-reconstructor/tests/b5_auto_scale.test.cjs
// B5 review of allmeta#762 (IPDfromKM port as default). Survival scale "Auto" chose percent (IPDfromKM maxy = 100)
// whenever ANY value was above 1, so a proportion curve with digitiser overshoot (first point 1.002) was divided by
// 100: the page showed 199 events and median 3.0 for the built-in example. R IPDfromKM on the scale the curve is on
// (maxy = 1) gives 200 / 81 / 30 (fixtures/b5-input-parsing.R, R 4.3.3, IPDfromKM 0.1.10).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PAGE = path.join(__dirname, '..', 'index.html');
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'b5-input-parsing.json'), 'utf8'));
function load() {
  const html = fs.readFileSync(PAGE, 'utf8');
  const ids = new Set([...html.matchAll(/\bid\s*=\s*"([^"]+)"/g)].map(m => m[1]));
  const els = new Map();
  const el = (id) => ({ id, value: '', innerHTML: '', textContent: '', style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, closest() { return null; }, nextElementSibling: null, querySelector() { return null; }, querySelectorAll() { return []; } });
  const document = { readyState: 'complete', body: el('body'), addEventListener() {}, createElement: el,
    querySelector() { return null; }, querySelectorAll() { return []; },
    getElementById(id) { if (!ids.has(id)) return null; if (!els.has(id)) els.set(id, el(id)); return els.get(id); } };
  const sb = { document, console, Math, JSON, Number, String, Array, Object, Set, Map, isFinite, parseFloat, parseInt,
    setTimeout() { return 0; }, navigator: {}, localStorage: { getItem() { return null; }, setItem() {} } };
  sb.window = sb; sb.globalThis = sb;
  const ctx = vm.createContext(sb);
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(html))) {
    const src = (m[1].match(/\bsrc\s*=\s*"([^"]+)"/i) || [])[1];
    if (src && src.startsWith('../hub/')) continue;          // UI-only helpers
    vm.runInContext(src ? fs.readFileSync(path.resolve(path.dirname(PAGE), src), 'utf8') : m[2], ctx);
  }
  return { ctx, document };
}

const lines = (...rows) => rows.join('\n');
const T = [0, 3, 6, 9, 12, 15, 18, 21, 24, 30, 36];
const S = [1.002, 0.95, 0.88, 0.82, 0.75, 0.68, 0.62, 0.56, 0.5, 0.42, 0.35];
const RISK = lines('0, 200', '6, 165', '12, 125', '18, 92', '24, 60', '36, 28');
function runWith(opts) {
  const { ctx, document } = load();
  document.getElementById('curve').value = opts.curve;
  document.getElementById('risk').value = opts.risk;
  document.getElementById('tot-events').value = opts.te == null ? '' : String(opts.te);
  if (opts.scale) document.getElementById('surv-scale').value = opts.scale;
  if (opts.method) document.getElementById('km-method').value = opts.method;
  vm.runInContext('run()', ctx);
  return { last: vm.runInContext('_lastKM', ctx), ipd: vm.runInContext('IPD', ctx), err: document.getElementById('km-error').textContent,
    n: String(document.getElementById('c-n').textContent), ev: String(document.getElementById('c-ev').textContent), med: String(document.getElementById('c-median').textContent) };
}
const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
function sameAsR(r, ref, what) {
  assert.ok(r.last && !r.last.refused, what + ': refused: ' + (r.last && r.last.error));
  assert.strictEqual(r.ipd.length, ref.n, what + ': N');
  r.ipd.forEach((x, i) => { assert.ok(near(x.time, ref.time[i]) && x.event === ref.status[i], `${what}: row ${i + 1} differs from R`); });
  assert.ok(near(r.last.median_survival, ref.median), `${what}: median ${r.last.median_survival} vs R ${ref.median}`);
}

test('fixture: R IPDfromKM on the overshooting curve depends on the scale (maxy 1: 81 events, maxy 100: 199)', () => {
  assert.strictEqual(FIX.overshoot_maxy1.events, 81);
  assert.strictEqual(FIX.overshoot_maxy100.events, 199);
});

test('Auto scale: a 0..1 curve with digitiser overshoot (1.002) is read on the 0..1 scale, as R with maxy = 1', () => {
  const r = runWith({ curve: T.map((t, i) => t + ', ' + S[i]).join('\n'), risk: RISK });
  sameAsR(r, FIX.overshoot_maxy1, 'auto');
  assert.deepStrictEqual([r.n, r.ev, r.med], ['200', '81', '30.0']);
});

test('Auto scale still reads a percent curve as percent (control)', () => {
  const r = runWith({ curve: T.map((t, i) => t + ', ' + +(S[i] * 100).toFixed(1)).join('\n'), risk: RISK });
  sameAsR(r, FIX.overshoot_maxy1, 'percent');
});

test('explicit scale choices are unchanged (control): "Percent" on the overshooting curve is R maxy = 100', () => {
  const r = runWith({ curve: T.map((t, i) => t + ', ' + S[i]).join('\n'), risk: RISK, scale: '100' });
  sameAsR(r, FIX.overshoot_maxy100, 'percent chosen');
});
