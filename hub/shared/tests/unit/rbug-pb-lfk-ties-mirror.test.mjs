// LFK index (shared/doi-lfk.js, used by funnel-plot): two properties the index should have and
// currently does not. Both are copied from metasens::lfkindex 1.5-3, which the engine matches by design.
//   1. Row-order invariance when effects are tied: studies with equal effects but different SEs are
//      ranked in input order, so the same six rows give 2.85, 4.84 or 2.69 (metasens: same class of
//      result, e.g. 3.45 / 2.64 / 1.93 on its own six-row example, R 4.6.0, metasens 1.5-3).
//   2. Mirror symmetry: lfk(-TE) should equal -lfk(TE), and exactly symmetric data should give 0.
//      The fixed -0.5 offset on mid-ranks that carry an arbitrary x100 scale breaks this
//      (5.1368 vs -5.1444; symmetric data -0.0037; metasens: 1.973 vs -1.976 and -0.005).
// TEST ONLY, red on purpose: whether to keep the R-matching value with a note or to change the rule
// is an open decision. Found while checking the page against fault classes seen in publication-bias
// R packages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { lfk } = require('../../../../shared/doi-lfk.js');

test('LFK does not depend on the row order of studies with tied effects', () => {
  const t = [0.1, 0.1, 0.1, 0.3, 0.5, 0.5], s = [0.05, 0.2, 0.4, 0.1, 0.3, 0.08];
  const at = (o) => lfk(o.map((i) => t[i]), o.map((i) => s[i])).lfk;
  const a = at([0, 1, 2, 3, 4, 5]), b = at([2, 1, 0, 3, 5, 4]), c = at([1, 2, 0, 3, 4, 5]);
  assert.ok(Math.abs(a - b) < 1e-9 && Math.abs(a - c) < 1e-9, `row orders give ${a}, ${b}, ${c}`);
});

test('LFK of mirrored effects is the negative of the original', () => {
  const te = [0.05, 0.1, 0.02, 0.15, 0.2, 0.12, 0.3, 0.25, 0.4, 0.38, 0.55, 0.6];
  const se = te.map((_, i) => 0.08 + (0.45 - 0.08) * i / 11);
  const a = lfk(te, se).lfk, b = lfk(te.map((x) => -x), se).lfk;
  assert.ok(Math.abs(a + b) < 1e-9, `lfk(TE) = ${a}, lfk(-TE) = ${b}`);
});

test('LFK of exactly symmetric data is 0', () => {
  const v = lfk([-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3], [0.3, 0.2, 0.1, 0.05, 0.1, 0.2, 0.3]).lfk;
  assert.ok(Math.abs(v) < 1e-9, `got ${v}`);
});

test('LFK is unchanged when effects and SEs are multiplied by a constant (holds today)', () => {
  const te = [0.05, 0.1, 0.02, 0.15, 0.2, 0.12, 0.3, 0.25, 0.4, 0.38, 0.55, 0.6];
  const se = te.map((_, i) => 0.08 + (0.45 - 0.08) * i / 11);
  const base = lfk(te, se).lfk;
  for (const c of [1e-4, 1e-2, 100, 1e4]) assert.ok(Math.abs(lfk(te.map((x) => x * c), se.map((x) => x * c)).lfk - base) < 1e-9);
});
