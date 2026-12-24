// bayesian-ma region of practical equivalence (ROPE) against the effectsize register's equivalence-test rows:
//   C013 default range [-0.1, 0.1] clipped to [0, 0.1] for effects whose null is not 0;
//   C014 a single range such as 1.2 becoming [0, 1.2], so a strongly protective ratio is called equivalent;
//   C049 the result not depending on the range.
// The page reports P(|theta| < delta) on the analysis scale (log scale for ratios) and makes no accept/reject decision.
// Reference: exact normal probabilities (2 * pnorm(0.1) - 1 = 0.0796556745540579...; symmetry about 0).
// Result on the tested inputs: the page does not show these specific faults.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { read, load } from './rbug-es-absolute-helpers.mjs';

const require = createRequire(import.meta.url);
require('../../../../bayesian-ma/input-checks.js');
const B = globalThis.BayesInput;
const { normCDF } = load(read('bayesian-ma/index.html'), ['normCDF']);
const inside = (mu, sd, rope) => B.intervalMass((-rope - mu) / sd, (rope - mu) / sd, normCDF);

test('C013: the region is symmetric about 0 on the analysis scale, not clipped at 0', () => {
  assert.ok(Math.abs(inside(0, 1, 0.1) - 0.0796556745540579) < 1e-12);
  for (const mu of [0.05, 0.3, 2.2]) for (const sd of [0.05, 0.3]) for (const d of [0.1, 0.1823])
    assert.ok(Math.abs(inside(mu, sd, d) - inside(-mu, sd, d)) <= 1e-12 * Math.max(inside(mu, sd, d), 1e-300), 'mirror at mu = ' + mu);
  // a posterior centred at the null with a tiny SD is inside the region with probability 1 (a clipped [0, 0.1] would give 0.5)
  assert.ok(Math.abs(inside(0, 0.001, 0.1) - 1) < 1e-12);
});

test('C014: a strongly protective ratio (OR 0.11, log scale) is not inside a region of log(1.2)', () => {
  const mu = Math.log(0.1111), sd = (Math.log(0.1904) - Math.log(0.06483)) / (2 * 1.959963984540054);
  const p = inside(mu, sd, Math.log(1.2));
  assert.ok(p >= 0 && p < 1e-10, 'P(inside) = ' + p);
});

test('C049: the probability depends on the half-width and increases with it', () => {
  let last = -1;
  for (const d of [0, 0.05, 0.5, 5, 50]) { const p = inside(0.3, 0.2, d); assert.ok(p >= last && p <= 1); if (d > 0 && d < 50) assert.ok(p > last); last = p; }
  assert.equal(inside(0.3, 0.2, 0), 0);
  assert.ok(Math.abs(inside(0.3, 0.2, 50) - 1) < 1e-12);
});

test('a negative or non-numeric half-width is refused with a reason', () => {
  assert.match(B.targetError('0', '-0.1'), /ROPE must be blank or a finite nonnegative number/);
  assert.match(B.targetError('0', '0,1'), /ROPE/);
  assert.match(B.targetError('0', 'Infinity'), /ROPE/);
  assert.equal(B.targetError('0', '0.1'), '');
  assert.equal(B.targetError('', ''), '');
});
