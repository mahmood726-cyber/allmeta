'use strict';
// node --test km-reconstructor/tests/b5_total_events_range.test.cjs
// B5 review of allmeta#762. A reported total of events below 0 or above the cohort at time 0 is impossible. R IPDfromKM
// 0.1.10 accepts it (one-row table, totalpts 200: tot.events -50 gives 45 events, 500 gives 130, R 4.3.3) and so did
// the page, silently. The Guyot method refuses it; 0 and the whole cohort stay accepted.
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
const T = [0, 3, 6, 9, 12, 15, 18, 21, 24, 30, 36];
const S = [1, 0.95, 0.88, 0.82, 0.75, 0.68, 0.62, 0.56, 0.5, 0.42, 0.35];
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
for (const te of [-5, 201, 500]) {
  test(`Guyot: a reported total of ${te} events from a cohort of 200 is refused`, () => {
    const r = runWith({ curve: T.map((t, i) => t + ', ' + S[i]).join('\n'), risk: '0, 200', te });
    assert.ok(r.last && r.last.refused, 'expected a refusal, got N ' + r.n + ', events ' + r.ev);
    assert.match(r.err, /events/i);
  });
}
test('Guyot: a reported total of 0 or of the whole cohort is accepted (control)', () => {
  for (const te of [0, 200]) {
    const r = runWith({ curve: T.map((t, i) => t + ', ' + S[i]).join('\n'), risk: '0, 200', te });
    assert.ok(r.last && !r.last.refused, te + ': ' + (r.last && r.last.error));
  }
});

test('the reported total is read whole: -0.5 and 200.9 are refused, 1e2 is 100 (Codex #762, #826, #830)', () => {
  const run = te => runWith({ curve: '0, 1\n1, 0.9\n2, 0.8\n3, 0.7\n4, 0.6\n5, 0.5', risk: '0, 200', te });
  for (const te of ['-0.5', '200.9', '100.5']) { const r = run(te); assert.ok(r.last && r.last.refused, te + ': events ' + r.ev); assert.match(r.err, /whole number/); }
  assert.equal(run('1e2').ev, run('100').ev);
});
