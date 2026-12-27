// LFK index (shared/doi-lfk.js, used by funnel-plot): two properties the index should have and
// currently does not. Both are copied from metasens::lfkindex 1.5-3, which the engine matches by design.
//   1. Row-order invariance when effects are tied: studies with equal effects but different SEs are
//      ranked in input order, so the same six rows give 2.85, 4.84 or 2.69 (metasens: same class of
//      result, e.g. 3.45 / 2.64 / 1.93 on its own six-row example, R 4.6.0, metasens 1.5-3).
//   2. Mirror symmetry: lfk(-TE) should equal -lfk(TE), and exactly symmetric data should give 0.
//      The fixed -0.5 offset on mid-ranks that carry an arbitrary x100 scale breaks this
//      (5.1368 vs -5.1444; symmetric data -0.0037; metasens: 1.973 vs -1.976 and -0.005).
// Decision (24 Dec 2026): keep the R-matching value; the engine reports the order dependence
// (tieRange) and funnel-plot shows it as a note. The mirror difference is pinned as it is. Found while checking the page against fault classes seen in publication-bias
// R packages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { lfk } = require('../../../../shared/doi-lfk.js');

test('tied effects: value kept as entered (metasens parity) and tieRange reports the order dependence', () => {
  const t = [0.1, 0.1, 0.1, 0.3, 0.5, 0.5], s = [0.05, 0.2, 0.4, 0.1, 0.3, 0.08];
  const at = (o) => lfk(o.map((i) => t[i]), o.map((i) => s[i]));
  const a = at([0, 1, 2, 3, 4, 5]), b = at([2, 1, 0, 3, 5, 4]);
  assert.ok(Math.abs(a.lfk - 2.85245517394739) < 1e-9, 'value as entered unchanged');
  assert.ok(Math.abs(b.lfk - 4.84169158493735) < 1e-9, 'value as entered unchanged (other order)');
  assert.ok(a.tieRange && b.tieRange, 'tieRange present');
  assert.equal(a.tieRange.min.toFixed(9), b.tieRange.min.toFixed(9));
  assert.equal(a.tieRange.max.toFixed(9), b.tieRange.max.toFixed(9));
  assert.ok(a.tieRange.min <= a.lfk + 1e-12 && a.tieRange.max >= b.lfk - 1e-12);
});

test('no tieRange without tied effects, or when tied rows also share an SE', () => {
  const te = [0.05, 0.1, 0.02, 0.15, 0.2, 0.12, 0.3, 0.25, 0.4, 0.38, 0.55, 0.6];
  const se = te.map((_, i) => 0.08 + (0.45 - 0.08) * i / 11);
  assert.equal(lfk(te, se).tieRange, undefined);
  assert.equal(lfk([0.1, 0.1, 0.3, 0.5], [0.2, 0.2, 0.1, 0.3]).tieRange, undefined);
});

test('mirror: pinned as it is today (matches metasens 1.5-3: not exactly sign-symmetric)', () => {
  const te = [0.05, 0.1, 0.02, 0.15, 0.2, 0.12, 0.3, 0.25, 0.4, 0.38, 0.55, 0.6];
  const se = te.map((_, i) => 0.08 + (0.45 - 0.08) * i / 11);
  // metasens::lfkindex, cloud R 4.5.1 and pc2 R 4.6.0: 5.13677 and -5.144439; symmetric set -0.003734965
  assert.ok(Math.abs(lfk(te, se).lfk - 5.13677) < 5e-6);
  assert.ok(Math.abs(lfk(te.map((x) => -x), se).lfk + 5.144439) < 5e-6);
  assert.ok(Math.abs(lfk([-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3], [0.3, 0.2, 0.1, 0.05, 0.1, 0.2, 0.3]).lfk + 0.003734965) < 5e-9);
});

test('LFK is unchanged when effects and SEs are multiplied by a constant (holds today)', () => {
  const te = [0.05, 0.1, 0.02, 0.15, 0.2, 0.12, 0.3, 0.25, 0.4, 0.38, 0.55, 0.6];
  const se = te.map((_, i) => 0.08 + (0.45 - 0.08) * i / 11);
  const base = lfk(te, se).lfk;
  for (const c of [1e-4, 1e-2, 100, 1e4]) assert.ok(Math.abs(lfk(te.map((x) => x * c), se.map((x) => x * c)).lfk - base) < 1e-9);
});

test('tieRange covers every order of the tied rows, not only the SE-sorted ones', () => {
  const t = [0.1, 0.1, 0.1, 0.3, 0.5, 0.5], s = [0.05, 0.2, 0.4, 0.1, 0.3, 0.08];
  const at = (o) => lfk(o.map((i) => t[i]), o.map((i) => s[i]));
  const low = at([1, 2, 0, 3, 4, 5]), high = at([2, 0, 1, 3, 5, 4]);
  for (const r of [at([0, 1, 2, 3, 4, 5]), low, high]) {
    assert.equal(r.tieRange.complete, true);
    assert.ok(Math.abs(r.tieRange.min - 2.687) < 5e-4 && Math.abs(r.tieRange.max - 5.709) < 5e-4, `${r.tieRange.min} ${r.tieRange.max}`);
  }
});

test('many tied rows: the range is flagged as incomplete', () => {
  const t = [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.3], s = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.1];
  assert.equal(lfk(t, s).tieRange.complete, false);
});

test('tied rows that share an SE do not use up the order cap', async () => {
  const { createRequire } = await import('node:module');
  const { lfk } = createRequire(import.meta.url)('../../../../shared/doi-lfk.js');
  const r = lfk([.1,.1,.1,.1,.1,.1,.1,.1,.5,.5], [.2,.2,.2,.2,.2,.2,.2,.2,.1,.4]);
  assert.ok(r.tieRange && r.tieRange.complete, 'every distinct order was tried');
  assert.equal(r.tieRange.min.toFixed(2), '0.61'); assert.equal(r.tieRange.max.toFixed(2), '1.73');
});
