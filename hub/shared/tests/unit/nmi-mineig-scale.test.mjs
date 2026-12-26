// nmi: the smallest eigenvalue of the min-norm covariance must not depend on the units of the data.
// Found 17 Dec 2026 by the page-level R comparison (nmi-e2e-r-reference.R, case E3, study S2): effects in units of
// 1e-4 gave a covariance with entries near 1e-13; the Jacobi loop's absolute stopping rule (off-diagonal sum of
// squares < 1e-24) ended before the first rotation and returned the smallest DIAGONAL entry (8.2e-15, positive)
// for a matrix whose smallest eigenvalue is -3.5e-13. The reference's eigenvalue shift was then skipped and the
// page showed SE* = 2.288e-5 where the authors' formula (run in R) gives 0.0720069...
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
require('../../../../shared/ma-core.js');
require('../../../../shared/nma-multiarm-v1.js');
const NMI = require('../../../../shared/nmi.js');

test('nmi minEig: scale-free (k * A has k times the smallest eigenvalue of A)', () => {
  const A = [[8.182119482495533, 394.5416225107809], [394.5416225107809, 89.99436754978438]];
  const exact = (A[0][0] + A[1][1]) / 2 - Math.sqrt(((A[0][0] - A[1][1]) / 2) ** 2 + A[0][1] ** 2);
  for (const k of [1, 1e-15, 1e-30, 1e12]) {
    const got = NMI._minEig(A.map((r) => r.map((v) => v * k)));
    assert.ok(Math.abs(got - exact * k) <= 1e-12 * Math.abs(exact * k), `k = ${k}: ${got} vs ${exact * k}`);
  }
  const B = [[2, 1, 0], [1, 2, 1], [0, 1, 2]];              // eigenvalues 2 - sqrt 2, 2, 2 + sqrt 2
  for (const k of [1, 1e-14]) assert.ok(Math.abs(NMI._minEig(B.map((r) => r.map((v) => v * k))) / k - (2 - Math.SQRT2)) < 1e-12);
});

test('nmi min-norm SE in small units equals the R value of the authors\' formula (case E3, study S2)', () => {
  const r = NMI.interpolateStudy({ X: [[40], [60]], TE: [-0.00005609, -0.000015484], se: [0.00001325, 0.00001927] }, [72],
    { cov: 'minnorm', points: 'subgroups' });
  assert.ok(!r.error, r.error);
  assert.ok(Math.abs(r.se - 0.07200696025728723) < 1e-9, `SE* ${r.se} vs R 0.07200696025728723`);
});
