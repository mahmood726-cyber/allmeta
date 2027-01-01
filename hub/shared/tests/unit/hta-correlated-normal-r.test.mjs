// Conditional correlated-normal mixing, checked against fresh base-R chol().
// Explicit z replaces only the RNG input, leaving the page's mixing/scaling intact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadHTA, readFixture } from './_hta_load.mjs';

const cases = [
  { id: 'identity', correlation: [[1, 0], [0, 1]], means: [2, -1], sds: [3, 0.5],
    z: [[-2, 0.5], [0, 0], [1.25, -1]] },
  { id: 'negative', correlation: [[1, -0.75], [-0.75, 1]], means: [10, 2], sds: [2, 4],
    z: [[1, 0], [-0.5, 2], [0, -1]] },
  { id: 'mixed-three', correlation: [[1, 0.4, -0.2], [0.4, 1, 0.3], [-0.2, 0.3, 1]],
    means: [-2, 5, 10], sds: [0.25, 2, 3], z: [[1, -1, 0.5], [-2, 0.25, 1.5], [0, 0, -1]] },
  { id: 'strong-positive', correlation: [[1, 0.999], [0.999, 1]], means: [0, 100], sds: [1, 10],
    z: [[1, -1], [-1, 1], [0.5, 2]] },
];
const fx = readFixture('hta-correlated-normal-reference.json');
const tolerance = 1e-6; // Absolute, deterministic; no optimizer or Monte Carlo allowance.
const { CorrelatedPSAEngine } = loadHTA(['utils/pcg32.js', 'engine/correlatedPSA.js'], ['CorrelatedPSAEngine']);
const html = fs.readFileSync(new URL('../../../../HTA/index.html', import.meta.url), 'utf8');
assert.match(html, /<script\s+src="src\/engine\/correlatedPSA\.js"\s*>/);
assert.equal(fx.tolerance_absolute, tolerance);
assert.deepEqual(fx.cases.map(({ lower, values, ...input }) => input), cases);

function close(actual, expected, label) {
  assert.ok(Number.isFinite(actual) && Number.isFinite(expected), `${label}: nonfinite output`);
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `${label}: page=${actual}, R=${expected}, absDiff=${Math.abs(actual - expected)}, tolerance=${tolerance}`);
}

for (const [index, input] of cases.entries()) {
  test(`HTA correlated normals vs R: ${input.id}`, () => {
    const engine = new CorrelatedPSAEngine({ seed: 1 });
    const normals = input.z.flat();
    let consumed = 0;
    engine._rng = { normal(mean, sd) {
      assert.equal(mean, 0); assert.equal(sd, 1);
      assert.ok(consumed < normals.length, 'unexpected extra RNG draw');
      return normals[consumed++];
    } };
    const names = input.means.map((_, i) => `parameter_${i}`);
    const lower = engine.cholesky(input.correlation);
    const actual = engine.correlatedNormal(input.means, input.sds, input.correlation, input.z.length, names);
    assert.equal(consumed, normals.length);
    assert.equal(actual.length, input.z.length);
    // Opt-in negative control: omit the off-diagonal contribution in one output.
    // It mutates a returned value only; production files and engine methods stay untouched.
    if (process.env.HTA_CORRELATED_NORMAL_NEGATIVE_CONTROL === '1' && input.id === 'negative') {
      actual[0][names[1]] -= input.sds[1] * lower[1][0] * input.z[0][0];
    }
    lower.forEach((row, i) => row.forEach((v, j) => close(v, fx.cases[index].lower[i][j], `${input.id} L[${i},${j}]`)));
    actual.forEach((row, i) => {
      assert.deepEqual(Object.keys(row), names);
      names.forEach((name, j) => close(row[name], fx.cases[index].values[i][j], `${input.id} sample[${i}].${name}`));
    });
  });
}
