// netpairwise labels each direct comparison "later:earlier" in the order of the treatment names (netmeta 3.4 on rows
// entered B,A with TE = 2 prints "B:A" = 2) and the page's table and CSV must print the same label and sign.
// Earlier the page printed "A vs B" = -2 while saying "as entered", and the R download printed "B:A" = 2.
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

test('CSV: comparisons as netpairwise labels them (B:A, C:A, B:C) with netmeta 3.4 common-effect values 1.5, -0.5, -0.3', () => {
  const lines = N.csv(state()).trim().split('\n').filter((l) => l.startsWith('pairwise'));
  const got = Object.fromEntries(lines.map((l) => { const f = l.split(','); return [f[2] + ':' + f[3], { k: +f[4], common: +f[6] }]; }));
  assert.deepEqual(Object.keys(got).sort(), ['B:A', 'B:C', 'C:A']);
  assert.ok(Math.abs(got['B:A'].common - 1.5) < 1e-9 && got['B:A'].k === 3);
  assert.ok(Math.abs(got['C:A'].common - -0.5) < 1e-9);
  assert.ok(Math.abs(got['B:C'].common - -0.3) < 1e-9);
});

test('rOrient: the later treatment first, estimate and limits reversed, SE and p unchanged', () => {
  const p = state().pairwise.comparisons.find((x) => x.a === 'A' && x.b === 'B');
  const o = N.rOrient(p);
  assert.equal(o.a, 'B'); assert.equal(o.b, 'A');
  assert.ok(Math.abs(o.common.est + p.common.est) < 1e-12 && o.common.lower === -p.common.upper && o.common.upper === -p.common.lower);
  assert.equal(o.common.se, p.common.se); assert.equal(o.common.p, p.common.p);
});

test('the note no longer says "as entered"', () => {
  assert.ok(!/first treatment minus second, as entered/.test(src));
  assert.ok(/later treatment minus the earlier/.test(src));
});
