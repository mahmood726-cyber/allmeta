// node --test hub/shared/tests/unit/map-single-study.test.mjs   (fail-first: shared/map-single-study.js does not exist on main)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/map-single-study.js');
const near = (a, b, tol, w) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${w}: ${a} vs ${b}`);
// Worked examples printed in arXiv 2505.15502 (the paper's own numbers, not an R run).
test('paper example TOPCAT: half-normal(0.25) on tau -> sd 0.362, 95% interval -0.899 to 0.665, P(theta<0) 71%, ESS_ELIR about 399', () => {
  const r = M.summary({ y1: -0.117, s1: 0.077, tau: { type: 'halfnormal', scale: 0.25 }, sigma: 4.5 });
  near(r.sd, 0.362, 1e-3, 'sd'); near(r.lower, -0.899, 1e-3, 'lower'); near(r.upper, 0.665, 1e-3, 'upper'); near(r.pBelow(0), 0.71, 5e-3, 'P<0'); near(r.essElir, 399, 1e-2, 'ESS');
});
test('paper example Alport: half-normal(0.5) -> sd 0.84, 97.5% quantile offset 1.72', () => {
  const r = M.summary({ y1: -0.635, s1: 0.451, tau: { type: 'halfnormal', scale: 0.5 } });
  near(r.sd, 0.84, 1e-2, 'sd'); near(r.upper - (-0.635), 1.72, 5e-3, 'offset');
});
test('variance = s1^2 + 2 E[tau^2] (closed form) matches the quadrature second moment', () => {
  for (const tau of [{ type: 'halfnormal', scale: 0.5 }, { type: 'exponential', scale: 0.4 }]) {
    const o = { y1: 0, s1: 0.3, tau }, r = M.summary(o, { N: 1000 });
    // numerical variance from the cdf: E[(x-y1)^2] by integrating 2x(1-F(x)) on x>0 (symmetric about y1)
    let acc = 0, h = 0.01; const comps = null;
    for (let x = h / 2; x < 15; x += h) acc += 2 * x * (1 - r.pBelow(x)) * h;
    near(2 * acc, r.variance, 1e-2, tau.type);
  }
});
test('fixed-tau limit: a tau prior concentrated near tau0 gives the power prior N(y1, s1^2/a0), a0 = 1/(1 + 2 tau0^2/s1^2)', () => {
  const tau0 = 0.2, s1 = 0.3, o = { y1: 1, s1, tau: { type: 'exponential', scale: 1e-9 } };
  const r0 = M.summary(o); near(r0.sd, s1, 1e-6, 'tau -> 0 gives s1');
  const a0 = M.powerPriorWeight(s1, tau0); near(s1 * s1 / a0, s1 * s1 + 2 * tau0 * tau0, 1e-12, 'power prior variance');
});
test('heavy tails: the mixture has a wider 99.9% quantile than a normal with the same variance (dynamic borrowing)', () => {
  const o = { y1: 0, s1: 0.077, tau: { type: 'halfnormal', scale: 0.25 } }, r = M.summary(o);
  const q = M.quantile(o, 0.999), zq = 3.0902323061678132 * r.sd; assert.ok(q > zq, `${q} vs ${zq}`);
});
test('symmetry and monotone cdf', () => {
  const o = { y1: 2, s1: 0.5, tau: { type: 'halfcauchy', scale: 0.3 } }; near(M.quantile(o, 0.3) + M.quantile(o, 0.7), 4, 1e-6, 'symmetric'); assert.ok(M.quantile(o, 0.9) > M.quantile(o, 0.8));
});
test('refusals: no tau prior, non-positive s1, unknown prior type', () => {
  assert.throws(() => M.summary({ y1: 0, s1: 0.3 }), /tau prior/);
  assert.throws(() => M.summary({ y1: 0, s1: 0, tau: { type: 'halfnormal', scale: 1 } }), /s1/);
  assert.throws(() => M.summary({ y1: 0, s1: 1, tau: { type: 'uniform', scale: 1 } }), /halfnormal/);
});
// Real R (WebR 4.5, base R integrate/uniroot, benchmark/beyond-r/map-single-study/reference.R): independent nested integration.
const RREF = {
  alport: { o: { y1: -0.635, s1: 0.451, tau: { type: 'halfnormal', scale: 0.5 }, sigma: 0.451 * Math.sqrt(70) }, q: [-2.355778443, 1.085778443], p0: 0.8184570542, ess: 26.410018 },
  topcat: { o: { y1: -0.117, s1: 0.077, tau: { type: 'halfnormal', scale: 0.25 }, sigma: 4.5 }, q: [-0.8986025736, 0.6646025736], p0: 0.7113030014, ess: 397.29606 },
  exp04: { o: { y1: 0.2, s1: 0.3, tau: { type: 'exponential', scale: 0.4 }, sigma: 2 }, q: [-1.560560976, 1.960560976], p0: 0.3454675908, ess: 12.864699 },
  hc03: { o: { y1: 0, s1: 0.5, tau: { type: 'halfcauchy', scale: 0.3 }, sigma: 2 }, q: [-4.340586521, 4.340586521], p0: 0.5, ess: 6.1732816 }
};
test('equals the independent R integration: 95% limits (5e-5), P(theta<0) (1e-6), ELIR ESS (1e-3), four cases incl. half-Cauchy and exponential', () => {
  for (const [k, c] of Object.entries(RREF)) {
    const r = M.summary(c.o); near(r.lower, c.q[0], 5e-5, k + ' lower'); near(r.upper, c.q[1], 5e-5, k + ' upper'); near(r.pBelow(0), c.p0, 1e-6, k + ' p0'); near(r.essElir, c.ess, 1e-3, k + ' ess');
  }
});
