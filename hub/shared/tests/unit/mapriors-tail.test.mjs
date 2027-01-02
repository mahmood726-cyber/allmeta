import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadEngine } from './mapriors-r-validation-engine.mjs';

const reference = JSON.parse(fs.readFileSync(new URL('./mapriors-tail-reference.json', import.meta.url), 'utf8'));
const engine = loadEngine();
for (const c of reference.cases) {
  test(`H016 ${c.id}: full posterior agrees with independent R integration`, () => {
    const result = engine.gMAP(c.input);
    for (const group of ['predictive', 'beta', 'tau']) {
      for (const [key, expected] of Object.entries(c[group])) {
        const actual = result[group][key];
        assert.ok(Number.isFinite(actual) && Math.abs(actual-expected) <= 1e-6,
          `${group}.${key}: engine ${actual}, R ${expected}`);
      }
    }
    assert.equal(result.convergence.converged, true);
    assert.ok(result.convergence.tailMassBound <= 1e-12, 'omitted tau mass must be bounded');
    if (c.tauAboveInitialBound > 1e-12) {
      assert.ok(result.convergence.tauUpper > 12*c.input.tauScale, 'expand past the original cutoff');
    }
  });
}

test('H016: unresolved tail and nonfinite normalization are refused', () => {
  const input = reference.cases.find(c => c.id === 'y200').input;
  assert.throws(() => engine.gMAP({...input, data:[{y:1e100,se:1}]}),
    /could not bound the omitted tau posterior mass/);
  assert.throws(() => engine.gMAP({...input, data:[{y:1e308,se:1}]}),
    /posterior normalization is not finite/);
});
