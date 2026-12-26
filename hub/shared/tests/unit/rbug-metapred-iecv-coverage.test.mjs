// IPD-Meta-Pro, Beyond R card 20 (internal-external cross-validation of study effects). Found while checking the page
// against metamisc 0.4.0 metapred(); it is not a fault of metapred itself.
// The page asked whether each left-out study's OBSERVED effect lies inside mu +/- z sqrt(SE^2 + tau2). An observed
// effect also carries its own sampling variance, so the check needs sqrt(SE^2 + tau2 + vi). Without it, 20
// homogeneous studies are covered 46% of the time at a nominal 95% and are reported as "Undercoverage detected".
// Reference: metafor 4.8-0 rma(yi, vi, subset = -i, method = "REML") for each i in webR (R 4.5.1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { page } = createRequire(import.meta.url)('../../../../IPD-Meta-Pro/tests/lane-harness.cjs');

const YI = [-.45, .6, .1, -.2, .55, -.5, .3, .05, -.35, .4, .62, -.15];
const VI = [.09, .1, .02, .03, .12, .11, .05, .04, .08, .06, .13, .02];
// (y_i - mu_(-i)) / sqrt(SE^2 + tau2 + v_i) from metafor
const Z = [-1.404744, 1.540066, 0.153903, -0.911074, 1.267928, -1.434250, 0.801986, -0.016872, -1.150580, 1.128716, 1.413303, -0.760238];
const MU = [0.083569, 0.013561, 0.049826, 0.084183, 0.022022, 0.082075, 0.027455, 0.055913, 0.081161, 0.018371, 0.019691, 0.082435];

const run = (p, level) => {
  p.sandbox.__s = YI.map((yi, i) => ({ study: 'S' + (i + 1), yi, vi: VI[i] }));
  if (level) p.run(`APP.config.confLevel = ${level}`);
  return p.run('BeyondR40.internalExternalCV(__s)');
};

test('leave-one-study-out predictions equal metafor', () => {
  run(page()).results.forEach((r, i) => assert.ok(Math.abs(r.predicted - MU[i]) < 2e-5, `${i}: ${r.predicted}`));
});

test('coverage of the left-out effects includes their sampling variance', () => {
  assert.ok(Z.every(z => Math.abs(z) < 1.96), 'control: metafor covers all 12');
  const o = run(page());
  assert.equal(o.summary.coverage, 100);   // was 58.3 without v_i
  assert.equal(o.interpretation.coverage, 'Adequate coverage');
});

test('nominal coverage follows the page confidence level', () => {
  const at = l => run(page(), l);
  assert.equal(at(0.9).summary.expectedCoverage, 90);     // was 95 at every level
  assert.equal(at(0.95).summary.expectedCoverage, 95);
  assert.equal(at(0.99).summary.expectedCoverage, 99);
});

test('the verdict is judged against the page confidence level, not against 90', () => {
  // ten equal studies at 0 and one at y: only the far one can be missed, so coverage is 10/11 = 90.9 or 100
  const p = page(), at = l => {
    p.sandbox.__s = [...Array(10).fill(0), 3].map((yi, i) => ({ study: 'S' + i, yi, vi: .04 }));
    p.run(`APP.config.confLevel = ${l}`);
    return p.run('BeyondR40.internalExternalCV(__s)');
  };
  for (const [l, verdict] of [[.95, 'Adequate coverage'], [.99, 'Undercoverage detected']]) {
    const o = at(l);
    assert.ok(Math.abs(o.summary.coverage - 1000 / 11) < 1e-9, String(o.summary.coverage));
    assert.equal(o.interpretation.coverage, verdict);     // limits 90 and 94; a fixed 90 calls both adequate
  }
});
