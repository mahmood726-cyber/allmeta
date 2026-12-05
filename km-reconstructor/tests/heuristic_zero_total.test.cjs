'use strict';
// node --test km-reconstructor/tests/heuristic_zero_total.test.cjs
// KNOWN_BUGS A3 (second part): with the earlier heuristic method, a curve that reaches survival 0 before its
// last point, together with a reported total-events count, showed N 0 (R: 100). The interval after S = 0 is
// 0/0 (NaN); the total-events re-split summed that NaN into `need`, which then turned every interval's counts
// into NaN, so no row was written. Requirement: such an interval holds no subjects and is skipped by the
// re-split (as the R check script does), so the defined intervals keep their 100 subjects, re-split to the
// reported total.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const PAGE = path.join(__dirname, '..', 'index.html');
const HTML = fs.readFileSync(PAGE, 'utf8');
const textareaDefault = (id) => {
  const m = HTML.match(new RegExp('<textarea id="' + id + '"[^>]*>([\\s\\S]*?)</textarea>'));
  return m ? m[1] : '';
};

function load() {
  const ids = new Set([...HTML.matchAll(/\bid\s*=\s*"([^"]+)"/g)].map(m => m[1]));
  const els = new Map();
  const el = (id) => ({ id, value: '', innerHTML: '', textContent: '', style: {}, dataset: {}, nextElementSibling: null,
    classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, closest() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; } });
  const document = { readyState: 'complete', body: el('body'), addEventListener() {}, createElement: el,
    querySelector() { return null; }, querySelectorAll() { return []; },
    getElementById(id) { if (!ids.has(id)) return null; if (!els.has(id)) els.set(id, el(id)); return els.get(id); } };
  const sb = { document, console, Math, JSON, Number, String, Array, Object, Set, Map, isFinite, parseFloat, parseInt,
    setTimeout() { return 0; }, navigator: {}, location: { href: 'http://127.0.0.1/km-reconstructor/index.html' },
    localStorage: { getItem() { return null; }, setItem() {} } };
  sb.window = sb; sb.globalThis = sb;
  const ctx = vm.createContext(sb);
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(HTML))) {
    const src = (m[1].match(/\bsrc\s*=\s*"([^"]+)"/i) || [])[1];
    if (src && src.startsWith('../hub/')) continue;          // UI-only helpers
    vm.runInContext(src ? fs.readFileSync(path.resolve(path.dirname(PAGE), src), 'utf8') : m[2], ctx);
  }
  return { ctx, document };
}


const ZERO_CURVE = ['0, 1.0', '6, 0.4', '12, 0.0', '18, 0.0'].join(String.fromCharCode(10));
const ZERO_RISK = ['0, 100', '6, 40', '12, 5', '18, 0'].join(String.fromCharCode(10));

function runHeuristic(tot) {
  const { ctx, document } = load();
  document.getElementById('km-method').value = 'heuristic';
  document.getElementById('curve').value = ZERO_CURVE;
  document.getElementById('risk').value = ZERO_RISK;
  document.getElementById('tot-events').value = tot;
  vm.runInContext('run()', ctx);
  return vm.runInContext('_lastKM', ctx);
}

test('heuristic: survival reaching 0 plus a reported total keeps the cohort (N 100, 95 events)', () => {
  const last = runHeuristic('95');
  assert.ok(last && !last.refused, 'refused: ' + (last && last.error));
  assert.strictEqual(last.n_reconstructed, 100, 'reconstructed N');
  assert.strictEqual(last.n_events, 95, 'total events re-split to the reported 95');
});

test('heuristic: the same curve without a reported total is unchanged (N 100, 100 events)', () => {
  const last = runHeuristic('');
  assert.strictEqual(last.n_reconstructed, 100);
  assert.strictEqual(last.n_events, 100);
});
