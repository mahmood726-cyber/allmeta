'use strict';
// node --test km-reconstructor/tests/b5_median_ci.test.cjs
// B5 R gap (allmeta#762): the page reported the median without its 95% confidence interval, which survival::survfit
// (and IPDfromKM's survreport) always give. The page now reports the median 95% CI exactly as print(survfit) /
// summary(survfit)$table do: log transform, Greenwood variance, the same 0.5-crossing rule as the median, "not
// reached" (R NA) where the bound never falls to 0.5. Reference: fixtures/b5-median-ci.R (40 simulated trials
// reconstructed with IPDfromKM 0.1.10, plus two IPDs: an exact 0.5 plateau and a curve that reaches 0).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PAGE = path.join(__dirname, '..', 'index.html');
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'b5-median-ci.json'), 'utf8'));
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
const same = (page, r) => (r == null ? (page == null || !Number.isFinite(page)) : (Number.isFinite(page) && near(page, r)));

for (const c of FIX.cases) {
  test('median 95% CI equals survfit after IPDfromKM: ' + c.id, () => {
    const { ctx, document } = load();
    document.getElementById('curve').value = c.curve_txt;
    document.getElementById('risk').value = c.risk_txt;
    vm.runInContext('run()', ctx);
    const last = vm.runInContext('_lastKM', ctx);
    if (c.refused) { assert.ok(last && last.refused); return; }
    assert.ok(last && !last.refused, 'refused: ' + (last && last.error));
    assert.strictEqual(last.n_reconstructed, c.n); assert.strictEqual(last.n_events, c.events);
    assert.ok(same(last.median_survival, c.median), `median ${last.median_survival} vs R ${c.median}`);
    assert.ok(same(last.median_ci_lower, c.lcl), `0.95LCL ${last.median_ci_lower} vs R ${c.lcl}`);
    assert.ok(same(last.median_ci_upper, c.ucl), `0.95UCL ${last.median_ci_upper} vs R ${c.ucl}`);
    const shown = String(document.getElementById('c-median-ci').textContent);
    assert.ok(shown.includes(last.median_ci_lower.toFixed(1)), 'CI shown: ' + shown);
    if (c.ucl == null) assert.match(shown, /not reached/); else assert.ok(shown.includes(c.ucl.toFixed(1)), 'CI shown: ' + shown);
  });
}

for (const c of FIX.ipds) {
  test('median and 95% CI of an IPD equal survfit: ' + c.id, () => {
    const { ctx } = load();
    ctx.__ipd = c.time.map((t, i) => ({ time: t, event: c.status[i] }));
    const r = vm.runInContext('(function () { const km = kmFromIPD(__ipd); return { m: medianSurvival(km), ci: medianCI(km) }; })()', ctx);
    assert.ok(same(r.m, c.median), `median ${r.m} vs R ${c.median}`);
    assert.ok(same(r.ci[0], c.lcl), `0.95LCL ${r.ci[0]} vs R ${c.lcl}`);
    assert.ok(same(r.ci[1], c.ucl), `0.95UCL ${r.ci[1]} vs R ${c.ucl}`);
  });
}

test('a refused Reconstruct clears the median CI shown for earlier inputs', () => {
  const { ctx, document } = load();
  const c = FIX.cases.find(x => !x.refused);
  document.getElementById('curve').value = c.curve_txt;
  document.getElementById('risk').value = c.risk_txt;
  vm.runInContext('run()', ctx);
  assert.notStrictEqual(String(document.getElementById('c-median-ci').textContent), '—');
  document.getElementById('risk').value = '0, -3';
  vm.runInContext('run()', ctx);
  assert.strictEqual(String(document.getElementById('c-median-ci').textContent), '—');
});
