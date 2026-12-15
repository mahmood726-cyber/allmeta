'use strict';
// node --test km-reconstructor/tests/b5_cohort_zero.test.cjs
// B5 follow-up to allmeta#762. An at-risk table whose cohort at time 0 is 0 (e.g. "0, 0" or "0, 0 / 4, 0")
// reconstructed an EMPTY result with the Guyot method (N 0, no message), which reads as a result. A cohort of 0
// cannot be reconstructed, so the page must refuse it, the same way it refuses negative or rising at-risk counts.
// R IPDfromKM 0.1.10 on the same input (R 4.6.0, 5 Dec 2026): see the note in index.html next to the refusal.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PAGE = path.join(__dirname, '..', 'index.html');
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
const CURVE = lines('0, 1', '1, 0.99', '2, 0.98', '3, 0.5', '4, 0.1', '5, 0.09', '6, 0.08', '7, 0.07', '8, 0.06');
function runWith(opts) {
  const { ctx, document } = load();
  document.getElementById('curve-source').value = 'digitized';
  document.getElementById('curve').value = opts.curve || CURVE;
  document.getElementById('risk').value = opts.risk;
  document.getElementById('km-method').value = opts.method;
  vm.runInContext('run()', ctx);
  return { ctx, document, last: vm.runInContext('_lastKM', ctx), ipd: vm.runInContext('IPD', ctx),
    err: document.getElementById('km-error').textContent, n: document.getElementById('c-n').textContent };
}

// The heuristic method is left as it is: test_r_userpath.py::test_nobody_at_risk_is_not_checked requires that a
// heuristic run with nobody at risk gives an R check script that reports NOT CHECKED (neither an error nor MATCH).
for (const method of ['guyot']) {
  for (const risk of ['0, 0', lines('0, 0', '4, 0'), '0, 0.4', lines('2, 0', '6, 0')]) {
    test(`${method}: a cohort of 0 at the first at-risk time is refused, not shown as N 0 (risk ${JSON.stringify(risk)})`, () => {
      const r = runWith({ risk, method });
      assert.ok(r.last && r.last.refused, 'expected a refusal, got ' + JSON.stringify(r.last && { refused: r.last.refused, n: r.last.n_reconstructed }));
      assert.strictEqual(r.ipd.length, 0);
      assert.match(r.err, /^Not reconstructed: /);
      assert.match(r.err, /at-risk/i);
      assert.match(r.err, /\b0\b/);
      assert.strictEqual(String(r.n), '—', 'the N box must read a dash, not 0 (got ' + JSON.stringify(r.n) + ')');
      assert.strictEqual(vm.runInContext('window.__almKmLast', r.ctx), null, 'no snapshot for the R check');
    });
  }
}

test('guyot: a cohort of 1 is still reconstructed (control: the refusal is for 0 only)', () => {
  const r = runWith({ risk: '0, 1', method: 'guyot' });
  assert.ok(r.last && !r.last.refused, 'should reconstruct: ' + r.err);
  assert.ok(r.ipd.length >= 1 && r.ipd.length <= 1, 'one subject, got ' + r.ipd.length);
});

test('guyot: an at-risk table that reaches 0 later (100, then 0) is still reconstructed (control)', () => {
  const r = runWith({ risk: lines('0, 100', '8, 0'), method: 'guyot' });
  assert.ok(r.last && !r.last.refused, 'should reconstruct: ' + r.err);
  assert.ok(r.ipd.length > 0);
});

test('a refusal for a cohort of 0 clears the previous result (no stale N, no R-check snapshot)', () => {
  const { ctx, document } = load();
  document.getElementById('curve-source').value = 'digitized';
  document.getElementById('curve').value = CURVE;
  document.getElementById('km-method').value = 'guyot';
  document.getElementById('risk').value = '0, 100';
  vm.runInContext('run()', ctx);
  assert.strictEqual(vm.runInContext('IPD', ctx).length, 100, 'first run reconstructs 100');
  document.getElementById('risk').value = '0, 0';
  vm.runInContext('run()', ctx);
  assert.ok(vm.runInContext('_lastKM', ctx).refused, 'second run should refuse');
  assert.strictEqual(document.getElementById('c-n').textContent, '—');
  assert.throws(() => vm.runInContext('AlmKmRVerify.buildScript()', ctx), /No current result/);
});
