'use strict';
// node --test km-reconstructor/tests/rbug_surv_cautions.test.cjs
// R IPDfromKM 0.1.10 faults that the default (Guyot) method reproduces because it is a line-by-line port
// (register ipdfromkm_survival_flexsurv_register.md, rows K1, K2, K3 and the extra row M1; reproduced in native R,
// see r-package-bug-registers/ALLMETA_VS_SURVIVAL_PACKAGES.md). The page keeps IPDfromKM's numbers and now says so
// next to the result; before, each of these passed without a word. Fixture: fixtures/rbug-surv-arm.json, one
// simulated arm with known truth (200 patients, 106 events) written by repro_ipdfromkm.R.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PAGE = path.join(__dirname, '..', 'index.html');
const FX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'rbug-surv-arm.json'), 'utf8'));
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
const CURVE = FX.curve_time.map((t, i) => t + ', ' + FX.curve_surv[i]).join('\n');
const nar = (tt) => tt.map(t => t + ', ' + FX.truth_time.filter(v => v >= t).length).join('\n');
function runWith(o) {
  const { ctx, document } = load();
  document.getElementById('curve').value = o.curve || CURVE;
  document.getElementById('risk').value = o.risk;
  document.getElementById('tot-events').value = o.te == null ? '' : String(o.te);
  document.getElementById('surv-scale').value = '1';
  if (o.method) document.getElementById('km-method').value = o.method;
  if (o.match) document.getElementById('km-calibrate').checked = true;
  vm.runInContext('run()', ctx);
  const ipd = vm.runInContext('IPD', ctx), box = document.getElementById('km-cautions');
  return { n: ipd.length, events: ipd.filter(r => r.event === 1).length, shown: box.style.display !== 'none', text: String(box.textContent),
    cautions: (vm.runInContext('_lastKM', ctx) || {}).cautions || [], err: String(document.getElementById('km-error').textContent) };
}
const EVEN = nar([0, 6, 12, 18, 24, 30, 36]);

test('no caution on a complete, evenly spaced table (and the numbers are the truth: 200 patients, 106 events)', () => {
  const r = runWith({ risk: EVEN });
  assert.deepStrictEqual([r.n, r.events], [FX.N, FX.events]);
  assert.strictEqual(r.shown, false, r.text);
  assert.strictEqual(r.cautions.length, 0);
});

test('K1: a reported total that the reconstruction does not reach is stated (R: 105, 106 and 135 all give 106)', () => {
  for (const te of [105, 135]) {
    const r = runWith({ risk: EVEN, te });
    assert.strictEqual(r.events, 106);                           // IPDfromKM's number, unchanged
    assert.ok(r.shown && new RegExp('reported total is ' + te + ' events; the reconstruction has 106').test(r.text), r.text);
  }
  const ok = runWith({ risk: EVEN, te: 106 });
  assert.strictEqual(ok.shown, false, ok.text);
  // without an at-risk table IPDfromKM only partly honours the total (R: 105 -> 100, 135 -> 113)
  const one = runWith({ risk: '0, 200', te: 135 });
  assert.strictEqual(one.events, 113);
  assert.match(one.text, /reported total is 135 events; the reconstruction has 113/);
});

test('K3: an at-risk table that does not start at time 0 is flagged (R: 156 patients, 99 events from 200 and 106)', () => {
  const r = runWith({ risk: nar([6, 12, 18, 24, 30, 36]) });
  assert.deepStrictEqual([r.n, r.events], [156, 99]);            // as IPDfromKM, unchanged
  assert.ok(r.shown && /starts at time 6, not 0/.test(r.text) && /N 156/.test(r.text), r.text);
  const h = runWith({ risk: nar([6, 12, 18, 24, 30, 36]), method: 'heuristic' });
  assert.match(h.text, /starts at time 6, not 0/);
});

test('K2: unevenly spaced at-risk times with the curve running past the last one are flagged', () => {
  // same last interval (month 6 to 36) and same number at risk there; only the spacing before it differs.
  // R IPDfromKM: 92, 92 and 78 events (truth 106); the original Guyot rule gives 91 for all three.
  const a = runWith({ risk: nar([0, 3, 6]) }), b = runWith({ risk: nar([0, 2, 4, 6]) }), c = runWith({ risk: nar([0, 5, 6]) });
  assert.deepStrictEqual([a.events, b.events, c.events], [92, 92, 78]);
  assert.strictEqual(a.shown, false, a.text);                    // evenly spaced: the rule is the average rate
  assert.strictEqual(b.shown, false, b.text);
  assert.ok(c.shown && /unevenly spaced/.test(c.text) && /5 to 6/.test(c.text), c.text);
  // uneven spacing but the curve ends at the last at-risk time: the rule has nothing to act on
  const d = runWith({ risk: nar([0, 3, 6, 36]) });
  assert.ok(!/unevenly spaced/.test(d.text), d.text);
});

test('M1: a large final fall discarded by the clean-up of digitised points is flagged (R: 18 events where the curve implies 60)', () => {
  const S = [1, .98, .95, .94, .91, .90, .87, .86, .83, .82, .40];
  const r = runWith({ curve: S.map((s, i) => (2 * i) + ', ' + s).join('\n'), risk: '0, 100' });
  assert.deepStrictEqual([r.n, r.events], [100, 18]);
  assert.ok(r.shown && /discarded the end of the curve/.test(r.text) && /time 20, survival 0\.400/.test(r.text) && /stops at time 18/.test(r.text), r.text);
  // the same curve with the fall followed by one more point is reconstructed in full and not flagged
  const full = runWith({ curve: S.concat([.40]).map((s, i) => (2 * i) + ', ' + s).join('\n'), risk: '0, 100' });
  assert.ok(!/discarded the end/.test(full.text), full.text);
  assert.strictEqual(full.events, 60);
});

test('a refused input shows no caution', () => {
  const r = runWith({ risk: '0, 0\n6, 0' });
  assert.ok(r.err.length > 0);
  assert.strictEqual(r.shown, false);
});

test('K1 hint: with only the starting N the caution points to "Match the reported total events"; with a table it does not', () => {
  const one = runWith({ risk: '0, 200', te: 135 });
  assert.match(one.text, /Match the reported total events/);
  assert.strictEqual(one.events, 113);                           // numbers unchanged: it is a hint only
  const tab = runWith({ risk: EVEN, te: 135 });
  assert.doesNotMatch(tab.text, /Match the reported total events/);
});

test('K1 hint: with the option already on, the caution never tells the reader to tick it', () => {
  const met = runWith({ risk: '0, 200', te: 135, match: true });
  assert.deepStrictEqual([met.events, met.shown], [135, false]);
  const short = runWith({ risk: '0, 200', te: 150, match: true });   // this curve gives at most 141 events
  assert.strictEqual(short.events, 141);
  assert.doesNotMatch(short.text, /tick "Match/);
  assert.match(short.text, /is on, but no censored number gives that total/);
});

test('M2: the flat end of a curve dropped by the clean-up is stated (recovered times stop short of the last curve point)', () => {
  // points with steady falls, then a last point at the same survival: the clean-up reads that zero change as a stray point
  const S = [1, .95, .9, .85, .8, .76, .72, .68, .64, .6];
  const base = S.map((s, i) => (2 * i) + ', ' + s), flat = base.concat(['20, 0.6']).join('\n');
  const r = runWith({ curve: flat, risk: '0, 100' });
  assert.ok(r.shown && /reconstruction stops at time 18 although your last curve point is at time 20/.test(r.text), r.text);
  assert.ok(!/discarded the end of the curve/.test(r.text), r.text);       // M1 (a fall discarded) is a different case
  const ok = runWith({ curve: base.join('\n'), risk: '0, 100' });
  assert.ok(!/reconstruction stops at time/.test(ok.text), ok.text);
});
