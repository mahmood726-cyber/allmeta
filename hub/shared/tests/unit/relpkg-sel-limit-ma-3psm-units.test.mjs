// limit-ma "Bias sensitivity comparisons": the 3PSM row (step-function selection model, one cut at p = .025) is
// fitted with a port of R's optim() as metafor::selmodel() calls it. Its finite-difference step (0.001) and its
// start (log(tau^2 + 0.001)) are absolute numbers, so the same studies entered in another unit (every effect and
// SE multiplied by a constant) can stop at another point: the adjusted estimate does not scale with the unit.
// Found with the related-package fault register (lane "sel", class "search limits / tolerances in outcome units",
// selectMeta row 202). The pinned metafor values are kept; the page must say when the fit moves with the unit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const NOTE = 'limit-ma/plus-unit-note.js';
function engine() {
  const ctx = vm.createContext({ console, Math, Number, Array, Object, JSON, Error, structuredClone });
  ctx.globalThis = ctx;
  const files = ['shared/ma-core.js', 'shared/trimfill.js', 'limit-ma/plus-opt.js', 'limit-ma/plus-selmodel.js', 'limit-ma/plus.js'];
  if (existsSync(new URL(NOTE, root))) files.push(NOTE);
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  return ctx;
}
const g = engine();
const plain = (v) => JSON.parse(JSON.stringify(v));
// BCG log risk ratios (metadat dat.bcg, 4 decimals), sign reversed so that benefit is positive
const Y = [0.8893, 1.5854, 1.3481, 1.4416, 0.2175, 0.7861, 1.6209, -0.0120, 0.4694, 1.3713, 0.3394, -0.4459, 0.0173];
const SE = [0.3256, 0.1946, 0.4154, 0.0200, 0.0512, 0.0069, 0.2230, 0.0040, 0.0564, 0.0730, 0.0124, 0.5325, 0.0714].map(Math.sqrt);
const fit = (c, alt = 'greater', sign = 1) => {
  const data = { te: Y.map((y) => sign * y * c), se: SE.map((s) => s * c) };
  const sel = plain(g.AlmLimitPlus.compute(data, null, 0.1, undefined, alt).selection);
  const note = g.AlmLimitPlusUnitNote ? g.AlmLimitPlusUnitNote.check(g.AlmLimitPlus, data, alt, sel) : null;
  return { data, sel, note, text: note ? g.AlmLimitPlusUnitNote.message(note) : '' };
};

test('3PSM: the same studies in units 1000 times larger or 10000 times smaller either scale exactly or carry a visible note', () => {
  const base = fit(1);
  assert.equal(base.sel.status, 'ok');
  for (const c of [1e3, 1e-4]) {
    const f = fit(c);
    assert.equal(f.sel.status, 'ok');
    const scales = Math.abs(f.sel.values.mu / c - base.sel.values.mu) <= 1e-6 * Math.abs(base.sel.values.mu)
      && Math.abs(f.sel.values.delta - base.sel.values.delta) <= 1e-6;
    assert.ok(scales || f.text.length > 0,
      `3PSM x${c}: estimate / c = ${f.sel.values.mu / c} against ${base.sel.values.mu} in the original unit, delta ${f.sel.values.delta} against ${base.sel.values.delta}, and the page says nothing`);
  }
});

test('the note names both values and where the shown one comes from; the standardised refit is the better maximum here', () => {
  const k = Y.length;
  for (const c of [1e3, 1e-4]) {
    const f = fit(c);
    assert.ok(f.note && f.note.checked && f.note.differs, 'note raised x' + c);
    assert.match(f.text, /depends on the unit/); assert.match(f.text, /metafor/); assert.match(f.text, /median standard error/);
    // the refit in standardised units, put back on the entered unit, agrees with the fit of the data as first entered
    const base = fit(1);
    assert.ok(Math.abs(f.note.standardised.mu / c - base.note.standardised.mu) <= 1e-6 * Math.abs(base.note.standardised.mu), 'standardised refit does not depend on the unit');
    // log-likelihoods are compared on the entered unit: logLik(entered) = logLik(standardised) - k log(scale)
    assert.ok(Math.abs(f.note.standardised.logLik - (f.note.standardisedRaw.logLik - k * Math.log(f.note.scale))) < 1e-9);
    assert.ok(f.note.standardised.logLik > f.note.entered.logLik, 'x' + c + ': the fit shown stopped below the maximum');
    assert.ok(f.text.includes(String(Number(f.note.standardised.mu.toPrecision(4)))), 'the note quotes the standardised estimate');
  }
  // the mirrored direction behaves the same way
  const less = fit(1e3, 'less', -1);
  assert.ok(less.note.differs); assert.ok(less.note.standardised.mu < 0);
});

test('no note when the fit does not move, and the numbers shown are never changed by the check', () => {
  const base = fit(1);
  // BCG as entered: the standardised refit agrees with the fit shown
  assert.equal(base.note.checked, true); assert.equal(base.note.differs, false); assert.equal(base.text, '');
  // the check only reads: compute() gives the same object before and after
  const again = plain(g.AlmLimitPlus.compute(base.data, null, 0.1, undefined, 'greater').selection);
  assert.deepEqual(again, base.sel);
  // a refused 3PSM (every study on one side of the cut) is not checked
  const refused = { te: [0.9, 0.8, 0.7], se: [0.1, 0.1, 0.1] }, r = plain(g.AlmLimitPlus.compute(refused, null).selection);
  assert.equal(r.status, 'refused');
  const n = g.AlmLimitPlusUnitNote.check(g.AlmLimitPlus, refused, 'greater', r);
  assert.equal(n.checked, false); assert.equal(g.AlmLimitPlusUnitNote.message(n), '');
});

test('the page loads the check after the engine and shows its text beside the comparison table', () => {
  const html = read('limit-ma/index.html'), ui = read('limit-ma/plus-ui.js');
  assert.ok(html.indexOf('<script src="plus-unit-note.js"></script>') > html.indexOf('<script src="plus.js"></script>'));
  assert.ok(html.indexOf('<script src="plus-unit-note.js"></script>') < html.indexOf('<script src="plus-ui.js"></script>'));
  assert.match(html, /<p id="plus-unit-note" role="status" hidden><\/p>/);
  assert.match(ui, /AlmLimitPlusUnitNote\.check\(/); assert.match(ui, /el\('plus-unit-note'\)/);
  assert.match(ui, /textContent/);
});
