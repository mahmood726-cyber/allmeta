// Offline, signed FE node-split comparison against freshly generated native R.
// Run: node --test hub/shared/tests/unit/nma-inconsistency-netsplit-followup.test.mjs
// Reference: Rscript --vanilla nma-inconsistency/validate/netsplit-followup-reference.R
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { harness } from '../../../../nma-inconsistency/tests/numerics-harness.mjs';

// Entirely synthetic, independent two-arm studies. No sampled or clinical data.
const cases = [
  { id: 'consistent-triangle', csv: 'A,B,0.2,0.2,s1\nB,C,0.3,0.3,s2\nA,C,0.5,0.25,s3' },
  { id: 'reversed-replicates', csv: 'B,A,-0.2,0.1,s1\nA,B,0.4,0.2,s2\nC,B,-0.3,0.15,s3\nB,C,0.1,0.25,s4\nC,A,-0.9,0.3,s5\nA,C,0.7,0.2,s6' },
  { id: 'weak-indirect', csv: 'A,B,0.2,0.1,s1\nB,C,0.3,20,s2\nA,C,0.8,20,s3' },
  { id: 'bridge-not-split', csv: 'A,B,0.2,0.2,s1\nB,C,-0.3,0.3,s2\nA,C,0.5,0.25,s3\nC,D,-0.4,0.2,s4' },
];

if (process.argv[2] === '--write-inputs') {
  assert.equal(process.argv.length, 4, 'supply one output path');
  writeFileSync(process.argv[3], JSON.stringify(cases) + '\n', 'utf8');
} else {
  const oracle = JSON.parse(readFileSync(new URL('../../../../nma-inconsistency/validate/netsplit-followup-reference.json', import.meta.url), 'utf8'));
  assert.deepEqual(oracle.inputs, cases, 'reference inputs must equal test inputs');
  const tolerance = 1e-6; // absolute; deterministic common-effect linear fits
  for (const [i, fixture] of cases.entries()) test(`FE netsplit vs R: ${fixture.id}`, () => {
    const { c, elements } = harness(); // executes the actual inline index.html engine
    elements.get('src').value = fixture.csv;
    elements.get('f-model').value = 'FE';
    c.run();
    const shown = c._almLastInco();
    assert.notEqual(shown.status, 'refused', shown.reason);
    const actual = Array.from(shown.nodeSplit, s => ({
      comparison: s.comparison, direct: s.direct.mean, directSE: s.direct.se,
      indirect: s.indirect.mean, indirectSE: s.indirect.se,
      difference: s.diff, differenceSE: s.seDiff, z: s.z, p: s.p,
    })).sort((a, b) => a.comparison.localeCompare(b.comparison));
    // Fail-first probe: reproduce the historical missing orientation negation.
    // Only a returned test value is changed; no engine file is edited.
    if (process.env.NMA_SPLIT_MUTATION === 'indirect-sign') actual[0].indirect *= -1;
    const expected = oracle.cases[i].splits;
    assert.equal(oracle.cases[i].id, fixture.id);
    assert.deepEqual(actual.map(s => s.comparison), expected.map(s => s.comparison), 'split membership');
    assert.equal(actual.length, 3, 'all triangle edges, but no bridge');
    let maxError = 0;
    for (let j = 0; j < actual.length; j++) for (const key of Object.keys(expected[j])) {
      if (key === 'comparison') continue;
      const got = actual[j][key], want = expected[j][key];
      assert.ok(Number.isFinite(got) && Number.isFinite(want), `${key}: finite values required`);
      maxError = Math.max(maxError, Math.abs(got - want));
      assert.ok(Math.abs(got - want) <= tolerance,
        `${fixture.id} ${actual[j].comparison} ${key}: page=${got}, R=${want}, abs tolerance=${tolerance}`);
    }
    console.log(`${fixture.id}: ${actual.length * 8} numeric comparisons; max absolute error=${maxError}`);
  });
}
