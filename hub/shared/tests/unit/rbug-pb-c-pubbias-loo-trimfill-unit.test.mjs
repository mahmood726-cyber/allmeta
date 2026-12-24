// Lane C (allmeta pages against fault classes found in publication-bias R packages, 24 Dec 2026).
// Page: pubbias-tests, "PET-PEESE and leave-one-out" panel (plus-engine.js).
// Class P1, unit invariance. R fault mirrored: a result that changes when every effect and standard error is
// multiplied by the same constant (weightr stops or refits; metafor's REML stops on an absolute change in tau^2).
// Fault on the page: the leave-one-out table's trim-and-fill column, and the "k0 changed" flag built from it, change
// with the unit. The 12 studies below entered x 0.01 give k0 = 0 where the same studies as entered give k0 = 1, in 5
// of the 12 omissions, so other studies are flagged as influential. The trim-and-fill rows come from the main page's
// trimFill(), which estimates tau^2 by REML and stops when tau^2 changes by less than 0.00001 (an absolute number).
// PR #1666 adds a note for the main table's row; it does not reach this panel.
// Reference: exact invariance (mathematics): rescaling every effect and SE cannot change the ranks trim-and-fill uses.
// This file is the test only. Tests 2 and 3 fail on main.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url);
globalThis.__almPubBiasEngine = loadPage('pubbias-tests/index.html', { shared: ['shared/ma-core.js', 'shared/selmodel.js'], pick: (s) => s.includes('window.__almPubBiasEngine = {') }).ctx.__almPubBiasEngine;
const P = require('../../../../pubbias-tests/plus-engine.js');

const TE = [1.1061, 0.3774, 0.2786, 0.0654, 0.0626, -0.1065, 0.6953, 1.1137, 0.2965, 0.4408, -0.1299, 0.0568];
const SE = [0.33082926, 0.1924422, 0.26210876, 0.2756574, 0.097092739, 0.24527943, 0.36732139, 0.44933284, 0.12592061, 0.13276671, 0.2404974, 0.19597704];
const fit = (c) => P.compute(TE.map((t, i) => ({ te: t * c, se: SE[i] * c })), null).loo.values.rows;
const k0 = (rows) => rows.map((r) => (r.trimfill.status === 'ok' ? r.trimfill.values.k0 : 'refused')).join(',');
const flags = (rows) => rows.map((r) => (r.flags && r.flags.trimfill_k0_change ? 1 : 0)).join('');
const base = fit(1);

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

test('the trim-and-fill k0 of every omission is the same when the studies are entered x 0.01 or x 0.0001', () => {
  assert.equal(k0(fit(1000)), k0(base), 'x 1000');
  assert.equal(k0(fit(0.01)), k0(base), 'x 0.01');
  assert.equal(k0(fit(1e-4)), k0(base), 'x 0.0001');
});

test('the same studies are flagged for a change in k0 whatever the unit', () => {
  assert.equal(flags(fit(0.01)), flags(base), 'x 0.01');
  assert.equal(flags(fit(1e-4)), flags(base), 'x 0.0001');
});
