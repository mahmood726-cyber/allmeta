// agy review of PR #870 at 2bee3fa3 (copas orbbound panel), two findings.
// (1) A refusal message stayed on screen after the studies were replaced without an input event (CSV upload, examples,
//     the bus): invalidateIfChanged() only cleared a calculated result, and a refusal leaves none. The "direction
//     undetermined" refusal carries numbers (both sides' estimates), so the panel showed the old studies' numbers.
// (2) With k.suspect = 0 and an undetermined direction, the message listed no k.suspect and no estimates
//     ("At k.suspect : left = TRUE gives random effects ; ...").
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmCopasCore = require('../../../../shared/copas-core.js');
const O = require('../../../../copas/copas-orbbound.js');

function panel(rows) {
  const els = new Map();
  const el = (id) => {
    if (!els.has(id)) {
      const on = {};
      els.set(id, { id, value: '', textContent: '', disabled: false, children: [],
        addEventListener(t, f) { (on[t] = on[t] || []).push(f); }, fire(t) { (on[t] || []).forEach((f) => f({ type: t })); },
        appendChild(c) { this.children.push(c); return c; }, remove() {}, click() {} });
    }
    return els.get(id);
  };
  globalThis.document = { getElementById: el, createElement: (t) => el('new:' + t + ':' + els.size), body: el('body') };
  const state = { rows };
  O.mount({ rows: () => state.rows, opts: () => ({ method_tau: 'DL', level_ma: 0.95 }) });
  return { el, state, status: () => el('orb-status').textContent };
}
const rowsOf = (te, se) => te.map((t, i) => ({ te: t, se: se[i] }));
const OTHER = rowsOf([0.4, 0.1, 0.3, 0.6], [0.1, 0.2, 0.15, 0.3]);

test('a refusal is cleared when the studies are replaced without an input event', () => {
  for (const [name, rows, shown] of [
    ['direction undetermined', rowsOf([0.30, 0.21, 0.38], [0.1, 0.2, 0.3]), /0\.2329[\s\S]*0\.3471/],
    ['fewer than 3 studies', rowsOf([0.3, 0.2], [0.1, 0.2]), /fewer than 3 studies/],
    ['equal SEs', rowsOf([0.3, 0.2, 0.5], [0.1, 0.1, 0.1]), /standard errors are equal/],
  ]) {
    const p = panel(rows);
    p.el('orb-run').fire('click');
    assert.match(p.status(), /^Not calculated: /, name);
    assert.match(p.status(), shown, name);
    O.invalidateIfChanged();                       // a refit of the same studies leaves the message
    assert.match(p.status(), shown, name + ': kept while the input is unchanged');
    p.state.rows = OTHER;                          // CSV upload / example / bus: no input event on #src
    O.invalidateIfChanged();
    assert.equal(p.status(), 'Not calculated for the current input.', name);
  }
});

test('a settings refusal is cleared too when the studies are replaced', () => {
  const p = panel(OTHER);
  p.el('orb-ks').value = '-1';
  p.el('orb-run').fire('click');
  assert.match(p.status(), /^Not calculated: /);
  assert.notEqual(p.status(), 'Not calculated for the current input.');
  p.state.rows = rowsOf([0.1, 0.5, 0.2, 0.7], [0.1, 0.2, 0.15, 0.3]);
  O.invalidateIfChanged();
  assert.equal(p.status(), 'Not calculated for the current input.');
});

test('a calculated result is still cleared when the studies are replaced, and kept when they are not', () => {
  const p = panel(OTHER);
  p.el('orb-run').fire('click');
  assert.match(p.status(), /^Calculated: 2 rows/);
  O.invalidateIfChanged();
  assert.match(p.status(), /^Calculated: 2 rows/);
  assert.ok(O.last());
  p.state.rows = rowsOf([0.1, 0.5, 0.2, 0.7], [0.1, 0.2, 0.15, 0.3]);
  O.invalidateIfChanged();
  assert.equal(p.status(), 'Not calculated for the current input.');
  assert.equal(O.last(), null);
});

test('undetermined direction with k.suspect = 0 names the k.suspect and both estimates', () => {
  for (const te of [[0.30, 0.21, 0.38], [0.2, 0.2, 0.2]]) {
    const r = O.fit(te, [0.1, 0.2, 0.3], { method_tau: 'DL', level_ma: 0.95, settings: { k_suspect: [0] } });
    assert.equal(r.refused, 'left-undetermined');
    assert.doesNotMatch(r.message, /k\.suspect :|effects ;|effect ;|effect \./, r.message);
    const m = r.both.left_true.random.TE[0].toFixed(4);
    assert.match(r.message, new RegExp('At k\\.suspect 0: left = TRUE gives random effects ' + m.replace('.', '\\.') + '; common effect [-0-9.]+; left = FALSE gives random effects ' + m.replace('.', '\\.')), r.message);
  }
  // With other values the leading 0 (no bias) is still left out, as before.
  const r = O.fit([0.30, 0.21, 0.38], [0.1, 0.2, 0.3], { method_tau: 'DL', level_ma: 0.95, settings: { k_suspect: [1, 2] } });
  assert.match(r.message, /At k\.suspect 1, 2: left = TRUE gives random effects 0\.2329, /);
});
