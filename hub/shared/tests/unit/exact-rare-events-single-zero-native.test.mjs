// Native R gmeta mixed-beta adjustment on synthetic single-zero tables.
// Regenerate: Rscript --vanilla exact-rare-events/validate/single-zero-native.R
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const G = require('../../../../shared/gmeta-exact.js');
const reference = JSON.parse(readFileSync(new URL('../../../../exact-rare-events/validate/single-zero-native.json', import.meta.url), 'utf8'));
const cases = [
  { id: 'treated-zero', x: [0, 2, 4], n: [80, 120, 100], y: [3, 4, 7], m: [90, 110, 120] },
  { id: 'control-zero', x: [3, 4, 7], n: [90, 110, 120], y: [0, 2, 4], m: [80, 120, 100] },
  { id: 'two-study-zero', x: [0, 3], n: [50, 80], y: [2, 5], m: [60, 90] },
];
const html = readFileSync(new URL('../../../../exact-rare-events/index.html', import.meta.url), 'utf8');
assert.match(html, /<script src="\.\.\/shared\/gmeta-exact\.js"><\/script>/);
assert.equal(reference.cases.length, cases.length);
const tolerance = 1e-6;
assert.equal(reference.absoluteTolerance, tolerance);

for (const s of cases) test(`native R adjusted exact1: ${s.id}`, t => {
  const r = reference.cases.find(c => c.id === s.id);
  assert.ok(r, `missing R case ${s.id}`);
  for (const key of ['x', 'n', 'y', 'm']) assert.deepEqual(s[key], r[key], `${s.id} ${key} input`);
  assert.equal(r.level, 0.95);
  const g = G.exact1(s.x, s.n, s.y, s.m, { level: 0.95 });
  assert.equal(g.adjustedAvailable, true);
  const actual = { meanAdj: g.meanAdj, lowerAdj: g.ciAdj[0], upperAdj: g.ciAdj[1], pvalueAdj: g.pvalueAdj };
  assert.deepEqual(Object.keys(r.expected).sort(), Object.keys(actual).sort(), 'all four R fields required');
  // Negative control: accidentally display the unadjusted median in the adjusted row.
  // Only mutate the returned comparison value; never alter the production engine.
  if (process.env.EXACT_SINGLE_ZERO_PLANT === '1') actual.meanAdj = g.mean;
  const differences = Object.entries(r.expected).map(([key, want]) => {
    const got = actual[key];
    assert.ok(Number.isFinite(got) && Number.isFinite(want), `${s.id} ${key}: finite values required`);
    return { key, got, want, error: Math.abs(got - want) };
  });
  const failures = differences.filter(d => d.error > tolerance);
  assert.deepEqual(failures, [], `${s.id}: absolute tolerance ${tolerance}\n${JSON.stringify(differences, null, 2)}`);
  t.diagnostic(`${differences.length} comparisons; largest absolute error ${Math.max(...differences.map(d => d.error))}`);
});
