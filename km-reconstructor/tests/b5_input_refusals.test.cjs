'use strict';
// node --test km-reconstructor/tests/b5_input_refusals.test.cjs
// B5 / KNOWN_BUGS A3, independent Codex review of allmeta#762. Two inputs that R IPDfromKM 0.1.10 accepts and turns
// into a wrong-looking result without any message; the page must refuse them instead (R 4.6.0, checked 4 Dec 2026):
//  1. an at-risk count below 0 or rising over time. preprocess(data.frame(t=0:8, s=c(1,.99,.98,.5,.1,.09,.08,.07,.06)),
//     trisk=c(0,4), nrisk=c(100,-5), maxy=1) then getIPD() gives 103 subjects and 0 events from a cohort of 100.
//  2. an exact registry anchor discarded by preprocess's digitisation clean-up (the interquartile-range outlier
//     rule): with nrisk 100 the same data lose the (3, 0.5) point, so a registry curve stated as exact is not the
//     curve reconstructed. For a digitised curve this clean-up is IPDfromKM's documented behaviour and is kept.
// Valid inputs are unchanged (guyot_parity.test.cjs).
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
  document.getElementById('curve-source').value = opts.source || 'digitized';
  document.getElementById('curve').value = opts.curve || '';
  document.getElementById('anchors').value = opts.anchors || '';
  document.getElementById('risk').value = opts.risk;
  const m = document.getElementById('km-method'); if (m && opts.method) m.value = opts.method;
  vm.runInContext('run()', ctx);
  return { last: vm.runInContext('_lastKM', ctx), ipd: vm.runInContext('IPD', ctx), err: document.getElementById('km-error').textContent };
}

for (const method of ['guyot', 'heuristic']) {
  test(`${method}: an at-risk count below 0 is refused (R gives 103 subjects from 100)`, () => {
    const r = runWith({ curve: CURVE, risk: lines('0, 100', '4, -5'), method });
    assert.ok(r.last && r.last.refused, 'expected a refusal, got ' + JSON.stringify(r.last && { n: r.last.n_reconstructed, ev: r.last.n_events }));
    assert.strictEqual(r.ipd.length, 0);
    assert.match(r.err, /at-risk/i);
  });
  test(`${method}: a small negative at-risk count is refused before rounding (-0.1 must not become 0)`, () => {
    const r = runWith({ curve: CURVE, risk: lines('0, 100', '4, -0.1'), method });
    assert.ok(r.last && r.last.refused, 'expected a refusal, got ' + JSON.stringify(r.last && { n: r.last.n_reconstructed }));
    assert.match(r.err, /at-risk/i);
  });
  test(`${method}: an at-risk count that rises over time is refused`, () => {
    const r = runWith({ curve: CURVE, risk: lines('0, 100', '4, 120'), method });
    assert.ok(r.last && r.last.refused, 'expected a refusal, got ' + JSON.stringify(r.last && { n: r.last.n_reconstructed }));
    assert.match(r.err, /at-risk/i);
  });
}

test('guyot: a registry anchor that IPDfromKM preprocessing would discard is refused, naming its time', () => {
  const r = runWith({ source: 'registry', anchors: CURVE, risk: '0, 100', method: 'guyot' });
  assert.ok(r.last && r.last.refused, 'expected a refusal, got ' + JSON.stringify(r.last && { n: r.last.n_reconstructed, ev: r.last.n_events }));
  assert.match(r.err, /anchor/i);
  assert.match(r.err, /\b3\b/);
});

test('guyot: the same curve DIGITISED is reconstructed as IPDfromKM does (clean-up kept, 100 subjects)', () => {
  const r = runWith({ source: 'digitized', curve: CURVE, risk: '0, 100', method: 'guyot' });
  assert.ok(r.last && !r.last.refused, 'digitised curve should reconstruct: ' + r.err);
  assert.strictEqual(r.ipd.length, 100);
});

test('guyot: registry anchors that preprocessing keeps are reconstructed (control)', () => {
  const r = runWith({ source: 'registry', anchors: lines('0, 1', '3, 0.9', '6, 0.8', '9, 0.7', '12, 0.6', '15, 0.5'), risk: '0, 100', method: 'guyot' });
  assert.ok(r.last && !r.last.refused, 'should reconstruct: ' + r.err);
  assert.strictEqual(r.ipd.length, 100);
});

test('valid at-risk tables with equal consecutive counts are accepted', () => {
  const r = runWith({ curve: CURVE, risk: lines('0, 100', '4, 100', '8, 90'), method: 'guyot' });
  assert.ok(r.last && !r.last.refused, 'should reconstruct: ' + r.err);
});

// Codex review round 4: R IPDfromKM 0.1.10 itself returns 32 subjects (4 events) from a cohort of 29 for this
// digitised curve (times 0-7, S 1, .95, .73, .44, .41, .38, .38, .38; at risk 29, 7, 0 at 0, 3, 6; R 4.6.0,
// 5 Dec 2026). A reconstruction larger than the cohort at time 0 is impossible, so the page refuses it.
test('guyot: a reconstruction with more subjects than the cohort at time 0 is refused (R gives 32 from 29)', () => {
  const r = runWith({ curve: lines('0, 1', '1, 0.95', '2, 0.73', '3, 0.44', '4, 0.41', '5, 0.38', '6, 0.38', '7, 0.38'),
    risk: lines('0, 29', '3, 7', '6, 0'), method: 'guyot' });
  assert.ok(r.last && r.last.refused, 'expected a refusal, got ' + JSON.stringify(r.last && { n: r.last.n_reconstructed, ev: r.last.n_events }));
  assert.strictEqual(r.ipd.length, 0);
  assert.match(r.err, /29/);
});

// Codex review round 5 claimed a refusal leaves the previous snapshot for the R check. Requirement: after a refused
// rerun there is no current result and the R script cannot be built from the previous inputs.
test('after a refused rerun the R check has no snapshot and refuses to build a script', () => {
  const { ctx, document } = load();
  document.getElementById('curve').value = CURVE;
  document.getElementById('risk').value = '0, 100';
  vm.runInContext('run()', ctx);
  assert.ok(vm.runInContext('window.__almKmLast', ctx), 'first run should leave a snapshot');
  document.getElementById('risk').value = lines('0, 100', '4, -5');
  vm.runInContext('run()', ctx);
  assert.ok(vm.runInContext('_lastKM', ctx).refused, 'second run should refuse');
  assert.strictEqual(vm.runInContext('window.__almKmLast', ctx), null);
  assert.throws(() => vm.runInContext('AlmKmRVerify.buildScript()', ctx), /No current result/);
});

for (const method of ['guyot', 'heuristic']) {
  test(`Codex #826 ${method}: two different at-risk counts at one time are refused, naming the time`, () => {
    for (const risk of [lines('0, 100', '0, 80', '4, 50'), lines('0, 80', '0, 100', '4, 50'), lines('0, 100', '4, 60', '4, 50')]) {
      const r = runWith({ curve: CURVE, risk, method });
      assert.ok(r.last && r.last.refused, 'expected a refusal for ' + JSON.stringify(risk));
      assert.match(r.err, /two different numbers at time (0|4)/);
    }
    const same = runWith({ curve: CURVE, risk: lines('0, 100', '0, 100', '4, 100', '8, 90'), method });
    assert.ok(same.last && !same.last.refused, 'a repeated identical row is harmless: ' + same.err);
  });
}
