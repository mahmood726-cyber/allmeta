'use strict';
// node --test km-reconstructor/tests/guyot_parity.test.cjs
// Runs the page's own scripts (vm, minimal document) and requires the Reconstruct output to equal R IPDfromKM 0.1.10
// (preprocess + getIPD) on the fixture cases, and the median to follow survival::survfit's convention.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PAGE = path.join(__dirname, '..', 'index.html');
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'guyot-ipdfromkm.json'), 'utf8'));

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

const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

for (const c of FIX.cases) {
  test('Reconstruct equals IPDfromKM: ' + c.id, () => {
    const { ctx, document } = load();
    document.getElementById('curve').value = c.curve_txt;
    document.getElementById('risk').value = c.risk_txt;
    document.getElementById('tot-events').value = c.tot_events;
    vm.runInContext('run()', ctx);
    const last = vm.runInContext('_lastKM', ctx);
    if (c.refused) { assert.ok(last && last.refused, 'IPDfromKM refuses this input; the page must refuse too'); return; }
    assert.ok(last && !last.refused, 'page refused: ' + (last && last.error));
    const ipd = vm.runInContext('IPD', ctx);
    assert.strictEqual(ipd.length, c.time.length, 'reconstructed N');
    ipd.forEach((r, i) => {
      assert.ok(near(r.time, c.time[i]), `row ${i + 1} time ${r.time} vs ${c.time[i]}`);
      assert.strictEqual(r.event, c.status[i], `row ${i + 1} status`);
    });
    if (c.median == null) assert.ok(!Number.isFinite(last.median_survival));
    else assert.ok(near(last.median_survival, c.median), `median ${last.median_survival} vs ${c.median}`);
  });
}

test('median follows survival::survfit when S is exactly 0.5 on a plateau', () => {
  const { ctx } = load();
  ctx.__ipd = FIX.km.time.map((t, i) => ({ time: t, event: FIX.km.status[i] }));
  const med = vm.runInContext('medianSurvival(kmFromIPD(__ipd))', ctx);
  assert.ok(near(med, FIX.km.median), `median ${med} vs survfit ${FIX.km.median}`);
});
