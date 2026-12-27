import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../../shared/pima.js');

test('non-converged Farebrother evaluations cannot be inverted as probabilities', () => {
  const sn = [.1, .1, .1, 1, 1, 1], A = P.getA(sn), tau2 = 1, qa = 200;
  const z = sn.map(s => Math.sqrt(s * s + tau2));
  const lambda = P.eigvals(A.map((row, i) => row.map((a, j) => z[i] * a * z[j])), sn.length).slice(1);
  assert.equal(P.pQ(qa, lambda, 1, 1e-10).ifault, 4, 'exercise actual non-convergence');
  assert.throws(() => P.fx(tau2, .2655086631421, qa, sn, A, 1, 1e-10), /Farebrother.*ifault.?4/i);
});

for (const sampling of ['exact', 'table']) test(`${sampling} bootstrap refuses failed probability evaluations`, () => {
  assert.throws(() => P.pima([-1, 0, 1, 0, 0, 0], [.1, .1, .1, 1, 1, 1],
    { method: 'boot', B: 2, seed: 1, sampling, maxit1: 1 }), /Farebrother.*failed/i);
});
