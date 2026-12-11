// living-meta LMA.failsafeN against metafor fsn(type = "Rosenthal") (R 4.6.0, metafor 5.2.1, run 2026-12-11).
// metafor (Rosenthal 1979): N = (sum z_i / z_{1-alpha})^2 - k with the ONE-sided z_{0.95} = 1.645, rounded UP.
// LMA used the two-sided 1.96 and Math.round, while its comment said "Matches R metafor fsn()":
// yi 0.5, 0.6, 0.4, 0.55, 0.45, vi 0.04 x5 gave N = 36; metafor 53.
// (Only the library and the console self-test LMA.runTests() call failsafeN; no page shows it.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from './helpers/page-vm.mjs';

const L = loadPage('living-meta/living-meta-complete.html', { shared: ['shared/ma-core.js', 'shared/upper-tail.js'] }).ctx.LMA;

test('living-meta: fail-safe N equals metafor fsn(type = "Rosenthal")', () => {
  // fsn(yi, vi, type = "Rosenthal")$fsnum
  assert.equal(L.failsafeN([0.5, 0.6, 0.4, 0.55, 0.45], [0.04, 0.04, 0.04, 0.04, 0.04]).failsafeN, 53);
  assert.equal(L.failsafeN([0.10, 0.30, -0.05, 0.22, 0.41, 0.12, 0.08], [0.020, 0.050, 0.030, 0.040, 0.090, 0.010, 0.060]).failsafeN, 6);
  assert.equal(L.failsafeN([0.05, -0.02, 0.03], [0.04, 0.05, 0.06]).failsafeN, 0);
});
