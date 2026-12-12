'use strict';
// node --test km-reconstructor/tests/b5_decimal_comma.test.cjs
// B5 review of allmeta#762. Lines were split on commas AND spaces, so decimal-comma input was misread without a
// message: "3;0,95" became time 3, survival 95 (so the column went to percent), "3<TAB>0,95" became time 3,
// survival 0, and "6;165" in the at-risk table was dropped. R users read such files with read.csv2; the page must give
// R IPDfromKM's result for the read.csv2 values (fixtures/b5-input-parsing.R), and refuse a line it cannot read
// unambiguously ("3 0,95", a thousands separator "0, 1,234", a third number) instead of guessing.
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

test('semicolon + decimal comma (read.csv2 file, with its header) gives R\'s result for the read.csv2 values', () => {
  const risk2 = RISK.replace(/, /g, ';');
  const r = runWith({ curve: FIX.csv2_text, risk: risk2 });
  sameAsR(r, FIX.csv2, 'csv2');
});

test('tab + decimal comma gives the same result as the decimal-point input', () => {
  const tab = FIX.csv2_text.replace(/;/g, '\t');
  const r = runWith({ curve: tab, risk: RISK.replace(/, /g, '\t') });
  sameAsR(r, FIX.csv2, 'tab');
});

for (const [what, curve, risk, re] of [
  ['space + decimal comma ("3 0,95")', FIX.csv2_text.replace(/;/g, ' '), RISK, /line 3/i],
  ['a thousands separator in the at-risk table ("0, 1,234")', T.map((t, i) => t + ', ' + S[i]).join('\n'), RISK.replace('0, 200', '0, 1,234'), /line 1/i],
  ['a third number on a curve line', T.map((t, i) => t + ', ' + S[i] + (i === 4 ? ', 7' : '')).join('\n'), RISK, /line 5/i],
]) {
  for (const method of ['guyot', 'heuristic']) {
    test(`${method}: ${what} is refused, not guessed`, () => {
      const r = runWith({ curve, risk, method });
      assert.ok(r.last && r.last.refused, 'expected a refusal, got N ' + r.n + ', events ' + r.ev);
      assert.strictEqual(r.ipd.length, 0);
      assert.deepStrictEqual([r.n, r.ev, r.med], ['—', '—', '—']);
      assert.match(r.err, re);
    });
  }
}

// A count of patients is a whole number. With ';' or a tab between the columns a comma is a decimal comma, so a
// thousands separator ("0;1,234") is read as 1.234; the page rounded it to an at-risk count of 1 and reconstructed a
// cohort of 1. Any at-risk number that is not whole is refused (IPDfromKM itself accepts fractional nrisk).
for (const method of ['guyot', 'heuristic']) {
  for (const risk of ['0;1,234', '0\t1,234', lines('0, 200', '6, 164.5')]) {
    test(`${method}: an at-risk number that is not whole (${JSON.stringify(risk)}) is refused`, () => {
      const r = runWith({ curve: T.map((t, i) => t + ', ' + S[i]).join('\n'), risk, method });
      assert.ok(r.last && r.last.refused, 'expected a refusal, got N ' + r.n + ', events ' + r.ev);
      assert.deepStrictEqual([r.n, r.ev, r.med], ['—', '—', '—']);
      assert.match(r.err, /whole/);
    });
  }
}
