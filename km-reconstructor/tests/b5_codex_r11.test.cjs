'use strict';
// node --test km-reconstructor/tests/b5_codex_r11.test.cjs
// Codex re-review of allmeta #762 (db433cb5), #826 (c059dc17) and #830 (86c4ddbd); km-compare.js, the curve parser,
// the at-risk checks and kmFromIPD are the same in all three PRs.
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
    if (src && src.startsWith('../hub/')) continue;
    vm.runInContext(src ? fs.readFileSync(path.resolve(path.dirname(PAGE), src), 'utf8') : m[2], ctx);
  }
  return { ctx, document };
}
const lines = (...rows) => rows.join('\n');
function runIn(ctx, document, opts) {
  document.getElementById('curve-source').value = 'digitized';
  document.getElementById('curve').value = opts.curve;
  document.getElementById('risk').value = opts.risk;
  document.getElementById('km-method').value = opts.method || 'guyot';
  vm.runInContext('run()', ctx);
  return { last: vm.runInContext('_lastKM', ctx), ipd: vm.runInContext('IPD', ctx), err: document.getElementById('km-error').textContent };
}
function runWith(opts) { const { ctx, document } = load(); return runIn(ctx, document, opts); }
const STEPS = lines('0, 1', '1, .9', '2, .8', '3, .7', '4, .6', '5, .5');

for (const method of ['guyot', 'heuristic']) {
  test(`Codex #762 ${method}: at-risk rows "0, 100" and "0, 50" are refused, not read as a cohort of 50`, () => {
    const r = runWith({ curve: STEPS, risk: lines('0, 100', '0, 50'), method });
    assert.ok(r.last && r.last.refused, 'expected a refusal, got N=' + (r.last && r.last.n_reconstructed));
    assert.match(r.err, /two different numbers at time 0 \(100 and 50\)/);
  });
  test(`Codex #762 ${method}: "0,<TAB>1" (comma then tab) reads as 0 and 1, as the base page read it`, () => {
    const tabbed = runWith({ curve: lines('0,\t1', '1,\t.9', '2,\t.8', '3,\t.7', '4,\t.6', '5,\t.5'), risk: '0,\t100', method });
    const plain = runWith({ curve: STEPS, risk: '0, 100', method });
    assert.ok(tabbed.last && !tabbed.last.refused, 'refused: ' + tabbed.err);
    assert.ok(tabbed.ipd.length > 0);
    assert.strictEqual(JSON.stringify(tabbed.ipd), JSON.stringify(plain.ipd));
  });
}
test('Codex #762: a decimal comma after a tab still reads as a decimal ("3<TAB>0,95" is 3 and 0.95)', () => {
  const { ctx } = load();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(vm.runInContext('parseNumLines("3\\t0,95", "Curve")', ctx))), [[3, 0.95]]);
  assert.throws(() => vm.runInContext('parseNumLines("3\\t0,95,1", "Curve")', ctx), /line 1/);
});

// Codex #826: arm 1 (4000 at risk, 1 death at time 3) against arm 2 (2 at risk, 1 death at time 1). The first Newton
// step overflowed exp(beta); the page showed "HR NaN (95% CI NaN to NaN)" with estimable true. Exact value: at time 1
// the risk set is 4000 + 2 with the arm-2 death, at time 3 it is 4000 + 1 with the arm-1 death, so
// L(b) = e^b / (4000 + 2 e^b) * 1 / (4000 + e^b), maximised at e^b = 4000 / sqrt(2) = 2828.427...
test('Codex #826: a Cox fit whose first Newton step overflows exp(beta) converges to HR 4000 / sqrt(2)', () => {
  const { ctx, document } = load();
  const a1 = runIn(ctx, document, { curve: lines('0, 1', '3, 0.99975', '4, 0.99975'), risk: '0, 4000', method: 'heuristic' });
  assert.ok(!a1.last.refused, a1.err); vm.runInContext('setArm(0)', ctx);
  const a2 = runIn(ctx, document, { curve: lines('0, 1', '1, 0.5', '4, 0.5'), risk: '0, 2', method: 'heuristic' });
  assert.ok(!a2.last.refused, a2.err); vm.runInContext('setArm(1)', ctx);
  const r = vm.runInContext('window.__almKmCompare', ctx);
  assert.ok(r && r.estimable, 'not estimable: ' + document.getElementById('cmp-out').textContent);
  assert.ok(Math.abs(r.hr - 4000 / Math.SQRT2) <= 1e-6 * 4000 / Math.SQRT2, 'HR ' + r.hr);
  assert.ok(Number.isFinite(r.se_log_hr) && Number.isFinite(r.hr_ci_lower) && Number.isFinite(r.hr_ci_upper));
  assert.doesNotMatch(document.getElementById('cmp-out').textContent, /NaN/);
});
test('Codex #826: km-compare never reports a non-finite fit as estimable', () => {
  const { ctx } = load();
  ctx.__rows = [{ time: 1, event: 1, x: 1 }, { time: 1, event: 0, x: 1 }, { time: 3, event: 1, x: 0 }]
    .concat(Array.from({ length: 1e5 }, () => ({ time: 3, event: 0, x: 0 })));
  const c = vm.runInContext('AlmKmCompare.cox(__rows)', ctx);
  assert.ok(!c.estimable || (Number.isFinite(c.beta) && Number.isFinite(c.se)), JSON.stringify(c));
  if (c.estimable) assert.ok(Math.abs(Math.exp(c.beta) - 100001 / Math.SQRT2) <= 1e-6 * 100001 / Math.SQRT2, 'HR ' + Math.exp(c.beta));
});

// Codex #830: reconstructed times 2e-10 apart are one time to survfit (timefix = TRUE); the 98 censorings at
// 1.9999999998 and the event at 2.0000000002 share a risk set of 100, so both median limits are not reached.
test('Codex #830: the median CI merges near-tied times as survfit does', () => {
  const r = runWith({ curve: lines('0,1', '1.9999999998,1', '2,1', '2.0000000002,0.5', '4,0.5'),
    risk: lines('0,100', '1.9999999998,100', '2,2', '4,1'), method: 'heuristic' });
  assert.ok(r.last && !r.last.refused, r.err);
  const { ctx } = load();
  ctx.__ipd = r.ipd;
  const ci = vm.runInContext('medianCI(kmFromIPD(__ipd))', ctx);
  assert.ok(!Number.isFinite(ci[0]) && !Number.isFinite(ci[1]), 'median CI ' + JSON.stringify(ci));
});
