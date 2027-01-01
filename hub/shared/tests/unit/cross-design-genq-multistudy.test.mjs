// H009 follow-up: dominant weights with k > 2, against freshly computed R GENQ/FE.
// Absolute 1e-6 on deterministic estimates; no optimizer or scale-dependent relaxation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const engine = require('../../../../shared/cross-design.js');
const reference = JSON.parse(readFileSync(new URL('./cross-design-genq-multistudy-reference.json', import.meta.url), 'utf8'));
const cases = [
  { id: 'dominant-rct-k3', y: [0, 3, -2], v: [1e-6, 1, .5], obs: [0, 1, 1], alpha: .25 },
  { id: 'dominant-obs-k4', y: [-1, .5, 2, -3], v: [.3, .6, 1e-6, 1], obs: [0, 0, 1, 1], alpha: .75 },
  { id: 'dominant-middle-k5', y: [2, -1, .2, 3, -.5], v: [.4, .8, 1e-6, .3, 1], obs: [0, 1, 0, 1, 1], alpha: .1 },
  { id: 'dominant-null-k3', y: [.1, .12, .08], v: [1e-6, .5, 1], obs: [0, 1, 1], alpha: .5 },
];
const fields = ['tau2', 'mu', 'sePost', 'ci_lo', 'ci_hi'];
assert.deepEqual(reference.cases.map(({ expected, ...input }) => input), cases);
assert.equal(reference.tolerance_absolute, 1e-6);
// Keep the real module tied to the page's script tag, rather than testing a copied engine.
assert.match(readFileSync(new URL('../../../../cross-design/index.html', import.meta.url), 'utf8'),
  /<script src="\.\.\/shared\/cross-design\.js"><\/script>/);

for (const [i, cs] of cases.entries()) {
  test(`cross-design GENQ vs R: ${cs.id}`, () => {
    const expected = reference.cases[i].expected;
    assert.deepEqual(Object.keys(expected).sort(), [...fields].sort());
    assert.ok(i === 3 ? expected.tau2 === 0 : expected.tau2 > 0);
    const rows = cs.y.map((yi, j) => ({ yi, vi: cs.v[j], design: cs.obs[j] ? 'obs' : 'rct' }));
    let maxError = 0;
    for (const [order, input] of [['forward', rows], ['reverse', [...rows].reverse()]]) {
      const actual = engine.fit_powerPrior(input, cs.alpha);
      // Deliberate output perturbation models an erroneous dominant-weight cutoff.
      // It never writes production source; the exact same comparison must reject it.
      if (process.env.CROSS_DESIGN_GENQ_PLANT === '1' && i === 0) actual.tau2 = 0;
      for (const field of fields) {
        const got = actual[field], want = expected[field];
        const error = Math.abs(got - want);
        assert.ok(Number.isFinite(got) && Number.isFinite(want) && error <= 1e-6,
          `${cs.id} ${order} ${field}: page=${got}, R=${want}, absolute difference=${error}, tolerance=0.000001`);
        maxError = Math.max(maxError, error);
      }
    }
    console.log(`# ${cs.id}: 10 comparisons, max absolute difference ${maxError}`);
  });
}
