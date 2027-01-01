import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const E = require(process.env.B4_MISSED_MODULE || '../../../../bucher/contrast-engine.js');
const F = JSON.parse(readFileSync(new URL('./b4-missed-reference.json', import.meta.url))).bucher;

test('Bucher trial count: both independent common-comparator links contribute, direct A-B trials do not', () => {
  const r = E.compute(F.rows, { A: 'A', B: 'B', C: 'C' });
  assert.equal(r.contributingTrials, F.contributingTrials);
  assert.equal(r.excludedDirectAB, F.excludedDirectAB);
});
