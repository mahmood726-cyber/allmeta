// limit-ma: the leave-one-out rows and the Limit rows of "Bias sensitivity comparisons" are refused when a REML refit
// of the shrunken effects does not converge. metasens::limitmeta makes that refit (metagen(TE.limit, seTE), default
// method.tau = "REML") and stops there, and the page copies the refusal on purpose. The refit is not used by the
// limit estimate (beta0 with a DerSimonian-Laird tau^2), and rma.uni's stopping rule is an absolute change of 1e-5
// in tau^2, so the refusal depends on the unit of the effects.
// Class P1 (unit invariance) of the publication-bias R package review; project rule for a fault copied from R:
// keep the R-matching result and add a visible note.
// Reference (metasens 1.5-3, meta 8.3-0, metafor 4.8-0, R 4.5.1 in webR; rbug-pb-limit-reml-refit-unit-note.R):
//   limitmeta(metagen(te * c, se * c, method.tau = "DL")) for the 12 studies below
//     c = 1, 10, 1e3, 1e6: "Fisher scoring algorithm did not converge."      c = 1e-2, 1e-4: TE.adjust / c = 0.1936193826
//   without study 1:  c = 1: stops;  c = 0.01: 0.2004241634 (SE 0.07193023162)
//   without study 10: c = 1 and c = 0.01: 0.06844560944 (SE 0.07838429319)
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

const TE = [0.514, 0.087, 0.006, 0.289, 0.117, 0.41, 0.296, 0.075, 0.137, 0.322, 0.361, 0.034];
const SE = [0.255, 0.265, 0.242, 0.114, 0.283, 0.388, 0.151, 0.109, 0.388, 0.06, 0.158, 0.068];
const text = (c) => TE.map((t, i) => t * c + ', ' + SE[i] * c).join('\n');
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), what + ': page ' + a + ' vs R ' + b);

async function page(c) {
  const p = limitPage(), main = p.run(text(c));
  p.el('plus-alpha').value = '0.10'; p.el('plus-direction').value = 'greater'; p.el('plus-binary-measure').value = '';
  await p.el('plus-run').fire('click');
  const plus = JSON.parse(JSON.stringify(p.ctx.AlmLimitPlusUI.snapshot().results));
  await p.el('loo-run').fire('click');
  const loo = JSON.parse(JSON.stringify(p.ctx._almLastLimit().leave_one_out));
  return { p, main, plus, loo, plusNote: p.el('plus-limit-note'), looNote: p.el('loo-unit-note') };
}

test('the R-matching results are kept: refused as entered, calculated in a unit 100 times smaller', async () => {
  const a = await page(1), b = await page(0.01);
  near(a.main.limit_est, 0.1936193826, 'main table limit estimate (not refused by the page)');
  near(b.main.limit_est / 0.01, 0.1936193826, 'main table limit estimate, c = 0.01');
  assert.equal(a.plus.limit.status, 'refused');
  assert.match(a.plus.limit.reason, /^Fisher scoring algorithm did not converge/);
  assert.equal(b.plus.limit.status, 'ok');
  near(b.plus.limit.values.mu / 0.01, 0.1936193826, 'comparison limit row, c = 0.01');
  assert.equal(a.loo.rows[0].status, 'refused');
  assert.equal(b.loo.rows[0].status, 'ok');
  near(b.loo.rows[0].limit_est / 0.01, 0.2004241634, 'without study 1, c = 0.01');
  near(b.loo.rows[0].limit_se / 0.01, 0.07193023162, 'SE without study 1, c = 0.01');
  for (const r of [a, b]) assert.equal(r.loo.rows[9].status, 'ok');
  near(a.loo.rows[9].limit_est, 0.06844560944, 'without study 10');
  near(a.loo.rows[9].limit_se, 0.07838429319, 'SE without study 10');
  assert.equal(a.loo.rows.filter((r) => r.status === 'refused').length, 10);
  assert.equal(b.loo.rows.filter((r) => r.status === 'refused').length, 0);
});

test('comparisons panel: a refit refusal carries a visible note naming the cause, the unit and the main-table estimate', async () => {
  const a = await page(1);
  assert.equal(a.plusNote.hidden, false, 'note shown');
  const note = a.plusNote.textContent;
  assert.match(note, /REML/); assert.match(note, /metasens/); assert.match(note, /unit/);
  assert.match(note, /0\.1936/, 'gives the main-table limit estimate');
  assert.match(note, /divided by 10\b/, 'names the smaller unit in which the refit is not refused: ' + note);
});

test('leave-one-out: refit refusals carry a visible note with their count', async () => {
  const a = await page(1);
  assert.equal(a.looNote.hidden, false, 'note shown');
  const note = a.looNote.textContent;
  assert.match(note, /^10 of 12 deletions/); assert.match(note, /REML/); assert.match(note, /unit/);
});

test('no note when nothing is refused for that reason, and a stale note is cleared', async () => {
  const b = await page(0.01);
  assert.equal(b.plusNote.hidden, true); assert.equal(b.plusNote.textContent, '');
  assert.equal(b.looNote.hidden, true); assert.equal(b.looNote.textContent, '');
  const a = await page(1);
  a.p.run(text(0.01));                       // a new main run invalidates leave-one-out
  assert.equal(a.looNote.hidden, true, 'leave-one-out note cleared by a new run');
  await a.p.el('plus-run').fire('click');
  assert.equal(a.plusNote.hidden, true, 'comparison note cleared when the limit rows are calculated');
});
