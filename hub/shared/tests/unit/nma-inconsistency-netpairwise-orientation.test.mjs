// netpairwise labels and signs every comparison by netmeta's own internal order ("B:A" for rows entered A,B or B,A;
// netmeta 3.4: ABC network gives B:A, C:A, B:C), not by entry order. The page shows first minus second with the names in
// code-unit order ("A vs B"), so the R download must convert netpairwise's table to that orientation, and the note must
// not say "as entered" (rows entered B,A with TE = 2 appear as A vs B = -2; R prints B:A = 2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { harness } from '../../../../nma-inconsistency/tests/numerics-harness.mjs';

const require = createRequire(import.meta.url);
const N = require('../../../../nma-inconsistency/net-impact.js');
const { c: page } = harness();
const src = readFileSync(new URL('../../../../nma-inconsistency/net-impact.js', import.meta.url), 'utf8');
const rows = [
  { study: 's1', A: 'B', B: 'A', te: 2, se: 0.3 }, { study: 's2', A: 'B', B: 'A', te: 1.5, se: 0.4 },
  { study: 's3', A: 'A', B: 'B', te: -1, se: 0.3 }, { study: 's4', A: 'A', B: 'C', te: 0.5, se: 0.5 },
  { study: 's5', A: 'C', B: 'B', te: 0.3, se: 0.4 },
];
const state = () => ({ rows, model: 'FE', tau2: 0, impact: { studies: [], comparisons: [], matrix: [] }, pairwise: N.pairwise(rows, { method: 'DL', chiSqSF: page.chiSqSF }) });

test('page orientation: first minus second in code-unit order (netmeta 3.4 common-effect B:A 1.5, C:A -0.5, B:C -0.3 become A vs B -1.5, A vs C 0.5, B vs C -0.3)', () => {
  const got = Object.fromEntries(state().pairwise.comparisons.map((p) => [p.a + ' vs ' + p.b, p.common.est]));
  assert.deepEqual(Object.keys(got).sort(), ['A vs B', 'A vs C', 'B vs C']);
  assert.ok(Math.abs(got['A vs B'] - -1.5) < 1e-9 && Math.abs(got['A vs C'] - 0.5) < 1e-9 && Math.abs(got['B vs C'] - -0.3) < 1e-9);
});

test('R code converts netpairwise labels and signs to the page orientation', () => {
  const code = N.rCode(state());
  assert.match(code, /lev <- strsplit\(np\$subgroup\.levels, net\$sep\.trts, fixed = TRUE\)/);
  assert.match(code, /order\(x, method = "radix"\)/);
  assert.match(code, /common = sgn \* np\$TE\.common\.w/);
  assert.match(code, /random = sgn \* np\$TE\.random\.w/);
  assert.match(code, /comparison = comparison/);
});

test('the note no longer says "as entered" for the effect direction', () => {
  assert.ok(!/first treatment minus second, as entered/.test(src));
  assert.ok(/not the order of entry/.test(src));
});
