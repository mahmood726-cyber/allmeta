// Lane C (Ahmadmeta pages against fault classes found in publication-bias R packages, 24 Dec 2026).
// Page: pubbias-tests, "PET-PEESE and leave-one-out" panel (plus-engine.js).
// Class P1, unit invariance. R fault mirrored: a result that changes when every effect and standard error is
// multiplied by the same constant (weightr stops or refits; metafor's REML stops on an absolute change in tau^2).
// Fault on the page: the leave-one-out table's trim-and-fill column, and the "k0 changed" flag built from it, change
// with the unit. The 12 studies below entered x 0.01 give k0 = 0 where the same studies as entered give k0 = 1, in 4
// of the 12 omissions, so other studies are flagged as influential. The trim-and-fill rows come from the main page's
// trimFill(), which estimates tau^2 by REML and stops when tau^2 changes by less than 0.00001 (an absolute number).
// PR #1666 adds a note for the main table's row; it does not reach this panel.
// Reference: exact invariance (mathematics): rescaling every effect and SE cannot change the ranks trim-and-fill uses.
// Decision applied: the table keeps its numbers (no silent rescaling). compute() repeats the trim-and-fill fits on
// standardised effects (divided by the median SE) and, when a k0 differs, returns `trimfillUnit`, which the panel
// prints as a note under the table.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { loadPage } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url);
globalThis.__almPubBiasEngine = loadPage('pubbias-tests/index.html', { shared: ['shared/ma-core.js', 'shared/selmodel.js'], pick: (s) => s.includes('window.__almPubBiasEngine = {') }).ctx.__almPubBiasEngine;
const P = require('../../../../pubbias-tests/plus-engine.js');

const TE = [1.1061, 0.3774, 0.2786, 0.0654, 0.0626, -0.1065, 0.6953, 1.1137, 0.2965, 0.4408, -0.1299, 0.0568];
const SE = [0.33082926, 0.1924422, 0.26210876, 0.2756574, 0.097092739, 0.24527943, 0.36732139, 0.44933284, 0.12592061, 0.13276671, 0.2404974, 0.19597704];
const full = (c) => P.compute(TE.map((t, i) => ({ te: t * c, se: SE[i] * c })), null);
const fit = (c) => full(c).loo.values.rows;
const k0 = (rows) => rows.map((r) => (r.trimfill.status === 'ok' ? r.trimfill.values.k0 : 'refused')).join(',');
const flags = (rows) => rows.map((r) => (r.flags && r.flags.trimfill_k0_change ? 1 : 0)).join('');
const base = fit(1);
const AS_ENTERED = '1,0,1,1,1,0,1,0,0,1,1,1,1', SMALL_UNIT = '1,0,1,0,0,0,1,0,0,0,1,1,0';

test('control: the Egger, Begg, PET and PEESE columns of the leave-one-out table do not change with the unit', () => {
  for (const c of [0.01, 1e-4, 1000]) {
    const rows = fit(c);
    rows.forEach((r, i) => {
      for (const [m, q, pow] of [['egger', 'statistic', 0], ['egger', 'p', 0], ['begg', 'tau', 0], ['begg', 'p', 0], ['pet', 'est', 1], ['pet', 'p', 0], ['peese', 'est', 1], ['peese', 'p', 0]]) {
        const a = base[i][m].values[q], b = r[m].values[q] / c ** pow;
        assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)), `x${c} row ${i} ${m}.${q}: ${b} vs ${a}`);
      }
    });
  }
});

test('numbers kept: the table gives the k0 and flags main gave, as entered and with effects x 0.01', () => {
  assert.equal(k0(base), AS_ENTERED); assert.equal(flags(base), '0100010110000');
  assert.equal(k0(fit(0.01)), SMALL_UNIT); assert.equal(flags(fit(0.01)), '0101110111001');
});

test('effects x 0.01 and x 0.0001: the standardised refit is returned, names the 4 omissions whose k0 differs, and equals the as-entered k0', () => {
  for (const c of [0.01, 1e-4]) {
    const u = full(c).trimfillUnit;
    assert.ok(u, 'trimfillUnit present at x ' + c);
    assert.equal(u.shown.join(','), SMALL_UNIT); assert.equal(u.standardised.join(','), AS_ENTERED);
    assert.equal(u.differs.map((d) => d.omit + ':' + d.shown + '>' + d.standardised).join(' '), '3:0>1 4:0>1 9:0>1 12:0>1');
    assert.equal(u.flaggedShown.join(','), '1,3,4,5,7,8,9,12'); assert.equal(u.flaggedStandardised.join(','), '1,5,7,8');
  }
});

test('as entered, x 10 and x 1000: k0 agrees with the standardised refit, so nothing is added to the result', () => {
  for (const c of [1, 10, 1000]) {
    const r = full(c);
    assert.equal('trimfillUnit' in r, false, 'x ' + c);
    const u = P.unitCheck(TE.map((t, i) => ({ te: t * c, se: SE[i] * c })), r.loo);
    assert.equal(u.differs.length, 0); assert.equal(u.standardised.join(','), AS_ENTERED);
  }
});

test('the panel prints the note from trimfillUnit under the leave-one-out table', () => {
  const js = readFileSync(new URL('../../../../pubbias-tests/plus-ui.js', import.meta.url), 'utf8');
  assert.match(js, /renderLOO\(result\.loo, !!binary\); renderUnit\(result\.trimfillUnit\);/);
  assert.match(js, /the trim-and-fill k0 in this table depends on the unit the effects are entered in/);
  assert.match(js, /p\.dataset\.plusUnit = 'trimfill'/);
});

// Second check, 26 Dec 2026: effects typed to one decimal put studies at tied distances from the centre. Dividing by the
// median SE rounds, and that alone moved k0 (0 -> 1 or 2 here), so the note blamed the REML stop rule for "effects in
// small units" on data in ordinary units. Dividing by a power of 2 is exact and moves only the stop rule.
test('a k0 that moves only through rounding of tied distances is not put down to the unit', () => {
  const sets = [
    [[0.5, 0.3], [0.6, 0.2], [0.5, 0.1], [0.3, 0.2], [0.3, 0.1], [0.3, 0.2]],
    [[0.3, 0.4], [0.9, 0.4], [0.5, 0.1], [0.4, 0.2], [0.7, 0.4], [0.5, 0.3]],
    [[0.4, 0.2], [0.3, 0.2], [0.3, 0.2], [0.2, 0.2], [0.2, 0.1], [0.5, 0.2], [0.4, 0.2]],
  ];
  for (const d of sets) {
    const rows = d.map(([te, se]) => ({ te, se })), r = P.compute(rows, null);
    // control: a change of unit that is exact in floating point leaves the table's k0 alone
    assert.equal(k0(P.compute(rows.map((q) => ({ te: q.te * 4, se: q.se * 4 })), null).loo.values.rows), k0(r.loo.values.rows));
    assert.equal('trimfillUnit' in r, false, JSON.stringify(r.trimfillUnit));
  }
});
