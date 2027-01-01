import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const G = require('../../../../shared/rate-glmm.js');
const ref = JSON.parse(readFileSync(new URL('../fixtures/h008-rate-cmel-reference.json', import.meta.url), 'utf8'));
const { x1, t1, x2, t2 } = ref.input;
const refused = /CM\.EL.*not identifiable/i;

test('H008 exact input cannot publish a likelihood above the independent maximum', () => {
  let fit;
  try { fit = G.ratio(x1, t1, x2, t2, { model: 'CM.EL' }); }
  catch (e) { assert.match(e.message, refused); return; }
  assert.ok(fit.logLik <= ref.maxLogLik + 1e-6, `${fit.logLik} exceeds ${ref.maxLogLik}`);
});

test('H008 refuses nonidentifiable inference, including with the quadrature check disabled', () => {
  for (const nAGQ of [1, 7, 31]) {
    for (const quadratureCheck of [true, false]) {
      assert.throws(() => G.ratio(x1, t1, x2, t2, { model: 'CM.EL', nAGQ, quadratureCheck }), refused);
    }
  }
});

test('H008 same exposure ratio need not mean equal times or equal arms', () => {
  assert.throws(() => G.ratio(x1, [2, 6, 10], x2, [1, 3, 5], { model: 'CM.EL' }), refused);
  assert.throws(() => G.ratio(x2, t2, x1, t1, { model: 'CM.EL' }), refused);
});

test('H008 zero-total rows supply no identification, whether retained or dropped', () => {
  for (const drop00 of [true, false]) {
    assert.throws(() => G.ratio([...x1, 0], [...t1, 7], [...x2, 0], [...t2, 99],
      { model: 'CM.EL', drop00 }), refused);
  }
});

test('independent R ridge attains the closed-form maximum at multiple variances', () => {
  assert.equal(ref.R, '4.6.0');
  assert.ok(Math.abs(ref.maxProbability - 2 / 3) < 1e-6);
  assert.ok(Math.abs(ref.maxLogLik - Math.log(4 / 27)) < 1e-6);
  for (const point of ref.ridge) {
    assert.ok(Math.abs(point.probability - ref.maxProbability) < 1e-6);
    assert.ok(Math.abs(point.logLik - ref.maxLogLik) < 1e-6);
    // At tau=0 the kernel is an exact Bernoulli likelihood, independently check it.
    if (point.tau2 === 0) {
      const ll = x1.reduce((sum, y) => sum + G.clusterLogLik('binomial', [y], [1], [point.theta], [[0]], 1, 7), 0);
      assert.ok(Math.abs(ll - ref.maxLogLik) < 1e-6);
    }
  }
  assert.ok(ref.atOldParameters.logLik < ref.maxLogLik);
});
