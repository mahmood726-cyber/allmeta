// HTA networkMCDA.js, probabilisticRanking: effects against a common reference are correlated, so drawing each from
// its own N(effect, SE) makes the rank probabilities depend on which treatment the NMA used as reference. With the
// NMA's covariance matrix the effects are drawn jointly and the reference does not matter.
//
// Network P, A, B, one criterion (higher is better). Against P: A = 3.00, B = 2.95, Var = 0.04 each, Cov = 0.03.
// So Var(A - B) = 0.04 + 0.04 - 2 * 0.03 = 0.02 and P(A better than B) = pnorm(0.05 / sqrt(0.02)) = 0.6381632 (R).
// P is 15 standard errors behind and never ranks first. The same network against A: P = -3.00 (Var 0.04),
// B = -0.05 (Var 0.02), Cov = Var(A) - Cov(A, B) = 0.01.
// Independent draws against P give pnorm(0.05 / sqrt(0.08)) = 0.5701581 instead.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE } from './_hta_load.mjs';

const H = loadHTA([...CORE, 'engine/networkMCDA.js'], ['NetworkMCDAEngine']);
const crit = [{ name: 'eff', direction: 'maximize', scale: [-10, 10] }];
const TRUE = 0.6381632, INDEP = 0.5701581, n = 200000, tol = 4.5 * Math.sqrt(0.25 / n);
const vsP = { treatments: ['P', 'A', 'B'], effects: { eff: { P: 0, A: 3.0, B: 2.95 } }, uncertainty: { eff: { P: 0, A: 0.2, B: 0.2 } },
  covariance: { eff: [[0, 0, 0], [0, 0.04, 0.03], [0, 0.03, 0.04]] } };
const vsA = { treatments: ['P', 'A', 'B'], effects: { eff: { P: -3.0, A: 0, B: -0.05 } }, uncertainty: { eff: { P: 0.2, A: 0, B: Math.sqrt(0.02) } },
  covariance: { eff: [[0.04, 0, 0.01], [0, 0, 0], [0.01, 0, 0.02]] } };
const best = (nma, seed = 7) => {
  const r = new H.NetworkMCDAEngine({ seed }).probabilisticRanking(nma, crit, { eff: 1 }, n);
  return { r, pA: Array.from(r.treatments).find(t => t.name === 'A').bestProb };
};

test('with the covariance matrix, P(A best) is the true value whichever treatment is the reference', () => {
  const a = best(vsP), b = best(vsA);
  assert.ok(Math.abs(a.pA - TRUE) < tol, `reference P: ${a.pA}, expected ${TRUE}`);
  assert.ok(Math.abs(b.pA - TRUE) < tol, `reference A: ${b.pA}, expected ${TRUE}`);
  assert.equal(Array.from(a.r.warnings).length, 0);
  assert.equal(Array.from(a.r.independentCriteria).length, 0);
});

test('without it the draws are independent, the answer depends on the reference, and the result says so', () => {
  const { covariance: _c1, ...p } = vsP; const { covariance: _c2, ...a } = vsA;
  const rp = best(p), ra = best(a);
  assert.ok(Math.abs(rp.pA - INDEP) < tol, `reference P, independent draws: ${rp.pA}, expected ${INDEP}`);
  assert.ok(Math.abs(ra.pA - TRUE) < tol, `reference A (A has no uncertainty of its own): ${ra.pA}`);
  assert.deepEqual(Array.from(rp.r.independentCriteria), ['eff']);
  assert.match(Array.from(rp.r.warnings)[0], /depend on which treatment the NMA used as reference/);
});

test('a criterion with at most one uncertain treatment needs no covariance and gets no warning', () => {
  const r = new H.NetworkMCDAEngine({ seed: 3 }).probabilisticRanking(
    { treatments: ['P', 'A'], effects: { eff: { P: 0, A: 0.3 } }, uncertainty: { eff: { P: 0, A: 0.2 } } }, crit, { eff: 1 }, 2000);
  assert.equal(Array.from(r.warnings).length, 0);
});

test('a covariance matrix that is not symmetric, not positive semi-definite or of the wrong size is refused', () => {
  const run = cov => new H.NetworkMCDAEngine({ seed: 3 }).probabilisticRanking({ ...vsP, covariance: { eff: cov } }, crit, { eff: 1 }, 100);
  assert.throws(() => run([[0, 0, 0], [0, 0.04, 0.03], [0, 0.01, 0.04]]), /not symmetric/);
  assert.throws(() => run([[0, 0, 0], [0, 0.04, 0.05], [0, 0.05, 0.04]]), /not positive semi-definite/);
  assert.throws(() => run([[0.04, 0.03], [0.03, 0.04]]), /square matrix in the order of treatments/);
  assert.throws(() => run([[0, 0, 0], [0, NaN, 0.03], [0, 0.03, 0.04]]), /non-finite/);
});

test('value of information keeps the joint distribution of the other criteria', () => {
  const two = [{ name: 'eff', direction: 'maximize', scale: [-10, 10] }, { name: 'harm', direction: 'minimize', scale: [-10, 10] }];
  const nma = { treatments: ['P', 'A', 'B'], effects: { eff: vsP.effects.eff, harm: { P: 0, A: 0.2, B: 0.1 } },
    uncertainty: { eff: vsP.uncertainty.eff, harm: { P: 0, A: 0.1, B: 0.1 } }, covariance: { eff: vsP.covariance.eff, harm: [[0, 0, 0], [0, 0.01, 0.005], [0, 0.005, 0.01]] } };
  const v = Array.from(new H.NetworkMCDAEngine({ seed: 5 }).valueOfInformation(nma, two, { eff: 0.5, harm: 0.5 }, 4000));
  assert.equal(v.length, 2);
  v.forEach(x => assert.ok(Number.isFinite(x.voi) && x.voi >= 0));
});
