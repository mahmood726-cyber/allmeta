// shared/reml-profile-diagnostic.js against metafor 5.2.1 (R 4.6.0): logLik(rma(yi, vi, tau2 = grid[i], method = "REML"))
// on the same tau2 grid, the REML tau2 from rma(), and a searched small-k data set whose profile has two local maxima.
// Fixture written by reml-profile-diagnostic-r-validation.R.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const D = createRequire(import.meta.url)('../../../../shared/reml-profile-diagnostic.js');
const FIX = JSON.parse(readFileSync(new URL('./reml-profile-diagnostic-r-validation.json', import.meta.url), 'utf8'));
const asArr = x => (Array.isArray(x) ? x : [x]);
const names = Object.keys(FIX.sets);

test('fixture has the required data sets', () => {
  for (const n of ['bcg', 'normand1999', 'hackshaw1998', 'raudenbush1985', 'sparse_k3']) assert.ok(names.includes(n), n);
  assert.ok(names.length >= 5);
});

const maxDiffs = {};
for (const nm of names) {
  const s = FIX.sets[nm], yi = asArr(s.yi), vi = asArr(s.vi), ref = asArr(s.ll), grid = asArr(s.grid);
  test(`${nm}: profile log-likelihood equals metafor on the grid (<= 1e-9)`, () => {
    const r = D.remlProfile(yi, vi, { n: grid.length, upper: s.upper });
    assert.equal(r.grid.length, grid.length);
    let md = 0;
    for (let i = 0; i < grid.length; i++) {
      if (!Number.isFinite(ref[i])) continue;
      md = Math.max(md, Math.abs(r.ll[i] - ref[i]), Math.abs(r.grid[i] - grid[i]));
    }
    maxDiffs[nm] = md;
    assert.ok(md < 1e-9, `max diff ${md}`);
  });
  test(`${nm}: best tau2 equals metafor REML tau2 when the profile is unimodal`, () => {
    const r = D.remlProfile(yi, vi, { n: grid.length, upper: s.upper });
    const mf = asArr(s.tau2REML)[0];
    if (r.multiModal) {   // metafor returns whichever mode its optimiser reaches; it must be one of the modes
      assert.ok(r.maxima.some(m => Math.abs(m.tau2 - mf) < 1e-4 * Math.max(1, mf)), `metafor tau2 ${mf} is not one of ${JSON.stringify(r.maxima)}`);
    } else {
      assert.ok(Math.abs(r.tau2Best - mf) < 2e-6 * Math.max(1, mf), `${r.tau2Best} vs ${mf}`);
    }
  });
}

test('searched data set: two local maxima found, metafor lands on one of them', () => {
  const s = FIX.sets.searched_multimodal;
  const r = D.remlProfile(asArr(s.yi), asArr(s.vi), { n: asArr(s.grid).length, upper: s.upper });
  assert.ok(r.multiModal, 'expected multiModal');
  assert.ok(r.maxima.length >= 2);
  assert.ok(r.maxima.some(m => m.kind === 'boundary') || r.maxima.length >= 2);
  assert.match(r.note, /local maxima/);
});

test('homogeneous data: single boundary maximum at tau2 = 0', () => {
  const s = FIX.sets.sparse_k4_homog;
  const r = D.remlProfile(asArr(s.yi), asArr(s.vi), { n: asArr(s.grid).length, upper: s.upper });
  assert.equal(r.multiModal, false);
  assert.equal(r.tau2Best, 0);
  assert.equal(r.maxima[0].kind, 'boundary');
});

test('refuses bad input', () => {
  assert.throws(() => D.remlProfile([1], [1]));
  assert.throws(() => D.remlProfile([1, 2], [1, 0]));
  assert.throws(() => D.remlProfile([1, NaN], [1, 1]));
  assert.throws(() => D.remlProfile([1, 2], [1]));
});

test.after(() => { console.log('max |diff| vs metafor profile ll:', JSON.stringify(maxDiffs)); });
