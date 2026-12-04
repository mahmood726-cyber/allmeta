'use strict';
// node --test km-reconstructor/tests/guyot_refusals.test.cjs
// Refusals must match R IPDfromKM 0.1.10, and a refusal must not leave the previous result on screen.
// R reference (IPDfromKM 0.1.10, R 4.6.0): preprocess(data.frame(t=0:4, s=rep(2,5)), trisk=0, nrisk=10, maxy=1)
// stops with "missing value where TRUE/FALSE needed": after filter(surv >= 0 & surv <= 1 & time >= 0) no row is left
// and `if (subdat[1,1] != 0 | subdat[1,2] != 1)` is evaluated on NA.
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

test('engine refuses when no curve point lies inside the 0-1 scale (as IPDfromKM preprocess does)', () => {
  const { ctx } = load();
  ctx.__pts = [0, 1, 2, 3, 4].map(t => ({ t, s: 2 }));
  assert.throws(() => vm.runInContext('AlmKmGuyot.reconstruct(__pts, [{ t: 0, n: 10 }], NaN, 1)', ctx),
    /missing value where TRUE\/FALSE needed/);
});

test('page refuses that input with the 0-1 scale selected', () => {
  const { ctx, document } = load();
  const sel = document.getElementById('surv-scale');
  assert.ok(sel, 'surv-scale selector present');
  sel.value = '1';
  document.getElementById('curve').value = lines('0, 2', '1, 2', '2, 2', '3, 2', '4, 2');
  document.getElementById('risk').value = '0, 10';
  vm.runInContext('run()', ctx);
  const last = vm.runInContext('_lastKM', ctx);
  assert.ok(last && last.refused, 'expected a refusal, got ' + JSON.stringify(last && { n: last.n_reconstructed, ev: last.n_events }));
  assert.strictEqual(vm.runInContext('IPD', ctx).length, 0);
});

test('a refusal after a successful run clears the displayed N, events, median and plot', () => {
  const { ctx, document } = load();
  document.getElementById('curve').value = lines('0, 1', '2, 0.9', '4, 0.8', '6, 0.7', '8, 0.6', '10, 0.5', '12, 0.4');
  document.getElementById('risk').value = lines('0, 100', '6, 60');
  vm.runInContext('run()', ctx);
  assert.ok(!vm.runInContext('_lastKM', ctx).refused, 'first run should reconstruct');
  assert.notStrictEqual(document.getElementById('c-n').textContent, '0');
  document.getElementById('curve').value = lines('0, 1', '2, 0.9');   // fewer than 5 points: IPDfromKM refuses
  vm.runInContext('run()', ctx);
  assert.ok(vm.runInContext('_lastKM', ctx).refused);
  for (const id of ['c-n', 'c-ev', 'c-median']) {
    assert.strictEqual(document.getElementById(id).textContent, '—', id + ' still shows the previous result');
  }
  assert.strictEqual(document.getElementById('km-plot').innerHTML, '', 'plot still shows the previous result');
});
