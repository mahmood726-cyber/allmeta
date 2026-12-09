// node mapriors/tests/oc_direction.test.js [page]
// Requirement: the Operating Characteristics simulator states which direction is a treatment success, with a visible
// "lower is better / higher is better" control that applies to binary AND continuous endpoints (RBesT decision2S
// has the same switch, lower.tail, default TRUE = lower is better).
// Before this test the direction was hard-wired and differed by endpoint: binary success meant "treatment event rate
// lower" while continuous success meant "treatment mean higher". The slider default (-0.50) is "treatment lowers the
// outcome" for both, so the continuous default (the UC disease-score example, where lower is better) showed Power 0%.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const html = fs.readFileSync(page, 'utf8');
function makeStub() {
  const fn = function () { return makeStub(); };
  return new Proxy(fn, { get(_t, p) {
    if (p === 'value') return ''; if (p === 'textContent' || p === 'innerHTML') return ''; if (p === 'checked') return false;
    if (p === 'length') return 0; if (p === 'style') return new Proxy({}, { get: () => '', set: () => true });
    if (p === 'classList') return { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    if (p === 'dataset') return {}; if (p === Symbol.toPrimitive) return () => ''; if (p === 'then') return undefined;
    return makeStub(); }, set() { return true; }, apply() { return makeStub(); } });
}
function load(values) {
  const els = new Map();
  const el = id => { if (!els.has(id)) { const o = { value: values[id] ?? '', textContent: '', innerHTML: '', style: {}, disabled: false };
    els.set(id, new Proxy(o, { get(t, p) { return p in t ? t[p] : makeStub()[p]; }, set(t, p, v) { t[p] = v; return true; } })); } return els.get(id); };
  const sandbox = { document: { getElementById: el, querySelector: () => makeStub(), querySelectorAll: () => [], createElement: () => makeStub(),
      createElementNS: () => makeStub(), addEventListener() {}, removeEventListener() {}, body: makeStub(), documentElement: makeStub(), head: makeStub(), scripts: [] },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
    alert() {}, console, Math, JSON, Date, parseInt, parseFloat, isFinite, isNaN, Array, Object, Number, String, Boolean,
    Infinity, NaN, undefined, Proxy, Symbol, Promise, Error, Map, Set, TextEncoder, crypto: require('crypto').webcrypto,
    Blob: function () {}, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} } };
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.navigator = { userAgent: 'node' }; sandbox.location = { href: '' };
  vm.createContext(sandbox);

  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\(\);[ \t]*\r?$/gm, '//$&'), sandbox);
  }
  return { sandbox, el, run: s => vm.runInContext(s, sandbox) };
}

let pass = 0, fail = 0;
const check = (name, fn) => { try { fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); } };

const UC = [[5.2, 2.1, 121], [4.8, 2.3, 123], [5.5, 1.9, 149], [5.1, 2.0, 112], [4.9, 2.2, 189], [5.3, 1.8, 158]];
const CROHNS = [[15, 80], [22, 120], [18, 95], [25, 150], [12, 70], [30, 175], [20, 110], [28, 160]];
function app(type, values) {
  const a = load(Object.assign({ endpointType: type, engineMode: 'quick', wSlider: '20', confLevel: '0.95' }, values));
  if (type === 'binary') { a.sandbox.__data = CROHNS.map(([events, n], i) => ({ trial: 'S' + i, events, n, rate: events / n }));
    a.run('studies = __data; mapResult = deriveMAPBinary(0.8, 0.95);'); }
  else { a.sandbox.__data = UC.map(([mean, sd, n], i) => ({ trial: 'S' + i, mean, sd, n }));
    a.run('studies = __data; mapResult = deriveMAPContinuous(0.8, 0.95);'); }
  return a;
}
// Run the page's own simulation path (runOCSimulation -> finishOC) with timers executed synchronously.
function power(type, values) {
  const a = app(type, Object.assign({ ocNCtrl: '300', ocNTrt: '300', ocNSim: '300', ocThreshold: '0.975' }, values));
  a.sandbox.setTimeout = f => { f(); return 0; };
  a.run('configureOCSliders()');
  for (const [k, v] of Object.entries(values)) a.el(k).value = v; // user's slider/direction after configure
  a.run('runOCSimulation()');
  const t = a.el('ocMetricsTable').innerHTML;
  const m = /<td>(Power|Type I Error)([^<]*)<\/td>\s*<td>([^<]+)%<\/td><td>([^<]+)%<\/td>/.exec(t);
  assert.ok(m, 'no Power row in ' + t);
  return { label: m[1] + m[2], map: parseFloat(m[3]), vague: parseFloat(m[4]) };
}

check('C1 page has a visible OC direction control with "lower is better" (default) and "higher is better"', () => {
  const m = /<select id="ocDirection"[^>]*>([\s\S]*?)<\/select>/.exec(html);
  assert.ok(m, 'no <select id="ocDirection">');
  assert.ok(/<label for="ocDirection"/.test(html), 'direction control has no label');
  assert.ok(/value="lower"[^>]*selected|selected[^>]*value="lower"/.test(m[1]) || /^\s*<option value="lower"/.test(m[1]), 'lower is not the default');
  assert.ok(/value="higher"/.test(m[1]), 'no higher-is-better option');
});
check('C2 continuous (UC example), default effect -0.50, default direction: power is high, not 0%', () => {
  const p = power('continuous', { ocTrueEff: '-50' });
  assert.ok(p.map > 50 && p.vague > 50, p.label + ': MAP ' + p.map + '%, vague ' + p.vague + '%');
});
check('C3 continuous, higher is better: +0.50 gives high power, -0.50 near 0%', () => {
  const up = power('continuous', { ocTrueEff: '50', ocDirection: 'higher' }), dn = power('continuous', { ocTrueEff: '-50', ocDirection: 'higher' });
  assert.ok(up.vague > 50 && dn.vague < 5 && dn.map < 5, 'up ' + up.vague + '%, down ' + dn.map + '/' + dn.vague + '%');
});
check('B1 binary (Crohn\'s example), default log-OR -0.50, default direction: power high (unchanged)', () => {
  const p = power('binary', { ocTrueEff: '-50' });
  assert.ok(p.map > 50 && p.vague > 50, p.label + ': ' + p.map + '/' + p.vague);
});
check('B2 binary, higher is better (e.g. response rate): log-OR +0.50 gives high power, -0.50 near 0%', () => {
  const up = power('binary', { ocTrueEff: '50', ocDirection: 'higher' }), dn = power('binary', { ocTrueEff: '-50', ocDirection: 'higher' });
  assert.ok(up.vague > 50 && dn.vague < 5 && dn.map < 5, 'up ' + up.vague + '%, down ' + dn.map + '/' + dn.vague + '%');
});
check('D1 the results table states the direction used', () => {
  assert.match(power('continuous', { ocTrueEff: '-50' }).label, /lower/i);
  assert.match(power('binary', { ocTrueEff: '50', ocDirection: 'higher' }).label, /higher/i);
});
check('D2 the decision threshold label no longer says P(delta>0) regardless of direction', () => {
  assert.ok(!/Decision threshold P\(&delta;&gt;0\)/.test(html), 'threshold label still hard-wires P(delta>0)');
});
// Codex review of #892: the direction (and the effect shown in the table) were read again during the run and when
// the table was drawn, so changing the menu mid-run blended both rules (power 15.3% where a full run gives 87.3% or 0%).
// A run must use the settings it started with.
function midRun(type, start, change, fnName) {
  const a = app(type, Object.assign({ ocNCtrl: '300', ocNTrt: '300', ocNSim: '300', ocThreshold: '0.975' }, start));
  const queue = []; a.sandbox.setTimeout = f => { queue.push(f); return 0; };
  a.run('configureOCSliders()');
  for (const [k, v] of Object.entries(start)) a.el(k).value = v;
  a.run('finishPowerCurve = function (e, m, v) { __curve = m && m.join(","); }');
  a.run(fnName + '()');
  let steps = 0;
  while (queue.length) { queue.shift()(); if (++steps === 2) for (const [k, v] of Object.entries(change)) a.el(k).value = v; }
  return a;
}
const rowOf = a => /<td>(Power|Type I Error)([^<]*)<\/td>\s*<td>([^<]+)%<\/td><td>([^<]+)%<\/td>/.exec(a.el('ocMetricsTable').innerHTML);
check('M1 changing the direction and effect mid-run does not change the OC run or its table', () => {
  for (const type of ['continuous', 'binary']) {
    const start = { ocTrueEff: '-50', ocDirection: 'lower' };
    const full = rowOf(midRun(type, start, {}, 'runOCSimulation'));
    const mixed = rowOf(midRun(type, start, { ocTrueEff: '50', ocDirection: 'higher' }, 'runOCSimulation'));
    assert.ok(full && mixed, type + ': no Power row');
    assert.deepStrictEqual(mixed.slice(1), full.slice(1), type + ': ' + mixed[0] + ' vs ' + full[0]);
  }
});
check('M2 changing the direction mid-run does not change the power curve', () => {
  const full = midRun('continuous', { ocDirection: 'lower' }, {}, 'runPowerCurve').sandbox.__curve;
  const mixed = midRun('continuous', { ocDirection: 'lower' }, { ocDirection: 'higher' }, 'runPowerCurve').sandbox.__curve;
  assert.ok(full, 'power curve did not finish');
  assert.strictEqual(mixed, full);
});
check('M3 the power curve follows the direction it started with, both ways', () => {
  const curve = (start, change) => midRun('continuous', { ocDirection: start }, change, 'runPowerCurve').sandbox.__curve;
  const lower = curve('lower', {}), higher = curve('higher', {});
  assert.ok(lower && higher, 'power curve did not finish');
  assert.notStrictEqual(higher, lower, 'higher-is-better curve equals the lower-is-better curve');
  const hi = higher.split(',').map(Number);
  assert.ok(hi[0] < 5 && hi[hi.length - 1] > 95, 'higher is better: power should rise with the effect: ' + higher);
  assert.strictEqual(curve('higher', { ocDirection: 'lower' }), higher);
  assert.strictEqual(curve('lower', { ocDirection: 'higher' }), lower);
});
console.log(pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
