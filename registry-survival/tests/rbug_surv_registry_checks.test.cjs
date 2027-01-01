'use strict';
// node --test registry-survival/tests/rbug_surv_registry_checks.test.cjs
// Input-check faults of the kind listed for R IPDfromKM::preprocess (register row K13) and the "total of events not
// honoured" fault (row K1), tested on the registry-native survival page. Before this change every case below was
// accepted without a message. Fixture: one simulated arm with known truth (200 patients, 106 events).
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
  sb.window = sb; sb.globalThis = sb; sb.self = sb;
  const ctx = vm.createContext(sb);
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(html))) {
    const src = (m[1].match(/\bsrc\s*=\s*"([^"]+)"/i) || [])[1];
    if (src && (src.startsWith('../hub/') || /toast\.js$/.test(src))) continue;          // UI-only helpers
    vm.runInContext(src ? fs.readFileSync(path.resolve(path.dirname(PAGE), src), 'utf8') : m[2], ctx);
  }
  return { ctx, document };
}
const KM = FX.curve_time.map((t, i) => ({ t, S: FX.curve_surv[i] }));
const nar = (tt) => tt.map(t => ({ t, n: FX.truth_time.filter(v => v >= t).length }));
const EVEN = [0, 6, 12, 18, 24, 30, 36];
const arm = (o) => Object.assign({ arm_id: 'a', label: 'A', role: 'experimental', N: 200, km_points: KM, nar_points: nar(EVEN) }, o);
function runTrial(a) {
  const { ctx, document } = load();
  document.getElementById('f-trial').value = JSON.stringify({ nct_id: 'NCT00000000', time_unit: 'months', arms: [a] });
  document.getElementById('btn-run') && 0;
  vm.runInContext('(' + clickRun.toString() + ')()', ctx);
  const html = String(document.getElementById('verdict-box').innerHTML);
  return { html, refused: /Not reconstructed/.test(html), reconstructed: /Pseudo-IPD reconstructed/.test(html), ctx };
}
// the page keeps run() private; press its Reconstruct button through the listener it registered
function clickRun() { if (typeof window.__almRegistryRun === 'function') window.__almRegistryRun(); }
const events = (r) => { const m = r.html.match(/the reconstruction has (\d+)/); return m ? Number(m[1]) : null; };

test('a consistent arm is reconstructed without a caution', () => {
  const r = runTrial(arm({}));
  assert.ok(r.reconstructed && !r.refused, r.html);
  assert.ok(!/Check before use/.test(r.html), r.html);
});

test('K13: an at-risk table of zeros is refused (it gave 200 patients, 0 events and a silver badge)', () => {
  const r = runTrial(arm({ nar_points: EVEN.map(t => ({ t, n: 0 })) }));
  assert.ok(r.refused && /first number at risk \(time 0\) is 0/.test(r.html), r.html);
});

test('K13: N that contradicts the number at risk at time 0 is refused (N 500 gave 500 patients)', () => {
  const r = runTrial(arm({ N: 500 }));
  assert.ok(r.refused && /N is 500 but the number at risk at time 0 is 200/.test(r.html), r.html);
});

test('K13: negative or rising at-risk numbers and an impossible total of events are refused', () => {
  assert.ok(runTrial(arm({ nar_points: [{ t: 0, n: 200 }, { t: 12, n: -5 }] })).refused);
  const up = runTrial(arm({ nar_points: [{ t: 0, n: 200 }, { t: 6, n: 150 }, { t: 12, n: 160 }] }));
  assert.ok(up.refused && /rises from 150 \(time 6\) to 160 \(time 12\)/.test(up.html), up.html);
  assert.ok(runTrial(arm({ total_events: 500 })).refused);
  assert.ok(runTrial(arm({ total_events: -1 })).refused);
});

test('K13: an at-risk table entered as number_at_risk (the name the page itself gave) is used, not ignored', () => {
  const a = arm({}); const b = arm({}); b.number_at_risk = b.nar_points; delete b.nar_points;
  const none = arm({}); delete none.nar_points;
  const { ctx } = load();
  const E = vm.runInContext('RIPD', ctx);
  const ev = (x) => E.reconstruct({ arms: [x] }, { method: 'guyot' }).arms[0].ipd.filter(r => r.status === 1).length;
  assert.notStrictEqual(ev(JSON.parse(JSON.stringify(a))), ev(JSON.parse(JSON.stringify(none))));   // the table matters
  const ra = runTrial(a), rb = runTrial(b);
  assert.strictEqual(vm.runInContext('JSON.stringify(window.__almRegistryLast().arms[0].ipd)', rb.ctx),
    vm.runInContext('JSON.stringify(window.__almRegistryLast().arms[0].ipd)', ra.ctx));
});

test('K1: a registry total of events that the reconstruction does not reproduce is stated with both numbers', () => {
  const r = runTrial(arm({ total_events: 200 }));           // final survivors cannot be events on the censor-only tail
  assert.ok(r.reconstructed && /Check before use/.test(r.html) && /registry total is 200 events; the reconstruction has \d+/.test(r.html), r.html);
  assert.notStrictEqual(events(r), 200);
  const ok = runTrial(arm({ total_events: 105 }));
  assert.ok(!/Check before use/.test(ok.html), ok.html);    // 105 is reproduced exactly
});
