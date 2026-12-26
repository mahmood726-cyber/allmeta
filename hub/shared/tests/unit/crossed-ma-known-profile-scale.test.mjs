import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const G = require('../../../../shared/crossed-ma.js');
// Synthetic review fixture; multiplying K by a constant only changes sigma2 units.
function fit(scale) {
  return G.fit({ yi: [-1, -.8, .1, .2, 1, 1.3], vi: Array(6).fill(.05),
    columns: { g: ['a', 'a', 'b', 'b', 'c', 'c'] }, terms: ['g'],
    R: { g: { labels: ['a', 'b', 'c'],
      matrix: [[1, .4, .1], [.4, 1, .2], [.1, .2, 1]].map(row => row.map(x => x * scale)) } } });
}

const reference = fit(1);
for (const scale of [1e12, 1e-12]) {
  test(`known-matrix profile limits respect matrix units at scale ${scale}`, () => {
    const f = fit(scale);
    assert.equal(f.converged, true);
    for (const side of ['lower', 'upper']) {
      const bound = f.terms[0][side];
      assert.ok(Number.isFinite(bound), `${side} must be resolved for this identifiable fixture`);
      assert.ok(Math.abs(f.profileDeviance(0, bound) - 3.841458820694124) < 1e-6,
        `${side} deviance: ${f.profileDeviance(0, bound)}`);
      assert.ok(Math.abs(bound * scale - reference.terms[0][side]) < 1e-6,
        `${side}: scaled ${bound * scale}, ordinary ${reference.terms[0][side]}`);
    }
  });
}
