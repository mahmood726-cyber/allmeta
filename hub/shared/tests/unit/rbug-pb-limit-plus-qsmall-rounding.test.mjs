// limit-ma "Bias sensitivity comparisons": a Q.small of rounding size below zero must not refuse the whole panel.
// Class P9 (extreme inputs: every effect equal) of the publication-bias R package review. Q.small = Q - Q.resid is
// never negative in exact arithmetic (Q is the residual sum of squares of the radial regression without an
// intercept, Q.resid with one). When every study has the same effect both are 0 and the subtraction leaves a number
// such as -3e-31. metasens 1.5-3 prints p = 1 there (pchisq(-3e-31, 1, lower.tail = FALSE) is 1).
// Reference: exact mathematics (Q.small = 0, p = 1), and the main table of the same page for the estimates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

// The real limit-ma page: its inline engine script and the scripts it loads, in page order, on a recording DOM stub.
function limitPage() {
  const sink = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : typeof k === 'symbol' ? undefined : sink), apply: () => sink, construct: () => sink });
  const els = new Map();
  const make = (id) => {
    const listeners = {}, store = { id, value: '', innerHTML: '', textContent: '', checked: true, disabled: false, hidden: false, style: {}, dataset: {},
      addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
      fire(type) { return Promise.all((listeners[type] || []).map((fn) => fn({ type, target: store }))); },
      click() { store.fire('click'); }, querySelectorAll: () => [], querySelector: () => null };
    return new Proxy(store, { get: (t, k) => (k in t ? t[k] : typeof k === 'symbol' ? undefined : sink), set: (t, k, v) => { t[k] = v; return true; } });
  };
  const el = (id) => { if (!els.has(id)) els.set(id, make(id)); return els.get(id); };
  const ctx = vm.createContext({ console, Math, Number, Array, Object, JSON, Error, Promise, structuredClone, URL, Blob: function () {},
    setTimeout: (fn) => { fn(); return 0; }, clearTimeout() {} });
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  ctx.document = { getElementById: el, querySelector: () => null, querySelectorAll: () => [], createElement: (tag) => make('new:' + tag),
    createElementNS: (ns, tag) => make('new:' + tag), createTextNode: () => make('text'), body: make('body'), readyState: 'complete', addEventListener() {} };
  ctx.alm = new Proxy(function () {}, { get: (t, k) => (k === 'analysisLifecycle' ? (fn) => fn : sink) });
  for (const f of ['shared/ma-core.js', 'shared/trimfill.js']) vm.runInContext(read(f), ctx, { filename: f });
  const html = read('limit-ma/index.html');
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('function limitMA'));
  vm.runInContext(inline, ctx, { filename: 'limit-ma/index.html' });
  for (const f of ['limit-ma/plus-opt.js', 'limit-ma/plus.js', 'limit-ma/plus-selmodel.js', 'limit-ma/plus-ui.js', 'limit-ma/limit-adjust.js', 'limit-ma/loo-limit.js'])
    vm.runInContext(read(f), ctx, { filename: f });
  const run = (text) => { el('src').value = text; el('btn-run').fire('click'); return ctx._almLastLimit(); };
  return { ctx, el, run };
}

async function comparisons(text) {
  const p = limitPage(), main = p.run(text);
  p.el('plus-alpha').value = '0.10'; p.el('plus-direction').value = 'greater'; p.el('plus-binary-measure').value = '';
  await p.el('plus-run').fire('click');
  const state = p.ctx.AlmLimitPlusUI.snapshot();
  return { main, status: p.el('plus-status').textContent, results: state && JSON.parse(JSON.stringify(state.results)) };
}

// Equal effects with different SEs: 60 inputs (effect 1/37 ... 60/37, k = 3 ... 7).
const SES = [0.1, 0.2, 0.3, 0.15, 0.33, 0.27, 0.12];
const inputs = Array.from({ length: 60 }, (_, a) => SES.slice(0, 3 + (a % 5)).map((s) => (a + 1) / 37 + ', ' + s).join('\n'));

test('equal effects: the comparisons are calculated, Q.small is 0 (never negative) with p = 1, and the rows agree with the main table', async () => {
  let negative = 0;
  for (const text of inputs) {
    const r = await comparisons(text), effect = Number(text.split(',')[0]);
    assert.ok(r.main, 'main table calculated');
    if (r.main.Q_small < 0) negative++;
    assert.ok(Math.abs(r.main.Q_small) < 1e-20, 'Q.small is zero up to rounding: ' + r.main.Q_small);
    assert.equal(r.status.startsWith('Refused'), false, 'panel refused: ' + r.status + ' (Q.small ' + r.main.Q_small + ')');
    assert.equal(r.results.Qsmall.status, 'ok');
    const q = r.results.Qsmall.values;
    assert.ok(q.statistic >= 0 && q.statistic < 1e-20, 'Q.small statistic is 0 up to rounding and not negative: ' + q.statistic);
    assert.ok(q.p > 1 - 1e-9 && q.p <= 1, 'p = 1: ' + q.p);
    assert.equal(r.results.Qsmall.values.df, 1);
    for (const key of ['RE', 'limit', 'trimfill']) {
      assert.equal(r.results[key].status, 'ok', key);
      assert.ok(Math.abs(r.results[key].values.mu - effect) < 1e-12, key + ' estimate is the common effect');
    }
  }
  assert.ok(negative > 10, 'the inputs do produce a negative rounding-size Q.small (' + negative + ' of 60)');
});

test('a Q.small that is negative beyond rounding is refused by name, not as a crash of the whole panel', () => {
  const p = limitPage(), main = p.run('0.5,0.1\n0.2,0.3\n0.9,0.2\n0.1,0.25');
  const bad = Object.assign({}, main, { Q_small: -0.5 });
  const r = p.ctx.AlmLimitPlus.compute({ te: [0.5, 0.2, 0.9, 0.1], se: [0.1, 0.3, 0.2, 0.25] }, bad, 0.1, 'x', 'greater');
  assert.equal(r.Qsmall.status, 'refused');
  assert.equal(r.Qsmall.reason, 'undefined-Qsmall');
  assert.equal(r.RE.status, 'ok');
});

test('ordinary data: Q.small and its p-value are unchanged', async () => {
  const r = await comparisons('0.5,0.1\n0.2,0.3\n0.9,0.2\n0.1,0.25');
  assert.equal(r.results.Qsmall.values.statistic, r.main.Q_small);
  assert.ok(Math.abs(r.results.Qsmall.values.p - 0.45160) < 5e-5, 'p ' + r.results.Qsmall.values.p); // pchisq(0.566624704060013, 1, lower.tail = FALSE)
});
