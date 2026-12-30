// Narrow follow-up: LINEAR beta spending is skipped by sequential-ma-r-validation.R.
// Reference: fresh base-R integrate()/uniroot(), three synthetic two-look designs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const engine = require('../../../../shared/sequential-ma.js');
const reference = JSON.parse(readFileSync(new URL('./sequential-ma-linear-futility.json', import.meta.url), 'utf8'));
const tolerance = 1e-6; // Absolute, deterministic integration/root finding; never relaxed.
// Inputs are explicit here as well as in R, so stale/edited reference inputs fail closed.
const cases = [
  { id: 'early-suppressed', t: [0.2, 1], z: [0.1, 0.1], suppressed: true },
  { id: 'half-information', t: [0.5, 1], z: [0.1, 0.1], suppressed: false },
  { id: 'late-negative-z', t: [0.8, 1], z: [-0.1, -0.1], suppressed: false },
];
const options = { alpha: 0.05, beta: 0.2, family: 'LINEAR', sided: 2,
  spendingConvention: 'total', futility: true, futilityFamily: 'LINEAR' };

function close(actual, expected, label) {
  assert.ok(Number.isFinite(actual) && Number.isFinite(expected), `${label}: nonfinite page=${actual}, R=${expected}`);
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `${label}: page=${actual}, R=${expected}, absDiff=${Math.abs(actual - expected)}, tolerance=${tolerance}`);
}

test('reference inputs and page script wiring match this check', () => {
  const html = readFileSync(new URL('../../../../sequential-ma/index.html', import.meta.url), 'utf8');
  assert.match(html, /<script\s+src="\.\.\/shared\/sequential-ma\.js"/);
  assert.deepEqual(reference.options, options);
  assert.deepEqual(reference.cases.map(({ id, t, z, suppressed }) => ({ id, t, z, suppressed })), cases);
  assert.match(reference.provenance.R, /^R version /);
});

for (const cf of cases) test(`LINEAR non-binding futility vs R: ${cf.id}`, () => {
  const expected = reference.cases.find(c => c.id === cf.id);
  const actual = engine.computeBoundary(cf.t.map((t, i) => ({ t, z: cf.z[i] })), options);
  // Opt-in negative control: simulate forgetting the design information inflation.
  // Only this returned object changes; the production engine is never written.
  if (process.env.SEQ_LINEAR_MUTATION === '1' && cf.id === 'half-information') actual.infoInflation = 1;
  close(actual.infoInflation, expected.infoInflation, `${cf.id} information inflation`);
  assert.equal(actual.looks.length, 2);
  for (let i = 0; i < 2; i++) {
    close(actual.looks[i].alpha_boundary, expected.alpha_boundary[i], `${cf.id} efficacy look ${i + 1}`);
    if (expected.futility_boundary[i] === null) assert.equal(actual.looks[i].futility_boundary, null);
    else close(actual.looks[i].futility_boundary, expected.futility_boundary[i], `${cf.id} futility look ${i + 1}`);
  }
  assert.deepEqual(actual.looks.map(l => l.decision), expected.decisions);
  console.log(`${cf.id}: R=${actual.infoInflation}, R-reference=${expected.infoInflation}; futility=${JSON.stringify(actual.looks.map(l => l.futility_boundary))}`);
});
