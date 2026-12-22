import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const S = require('../../../../crossed-ma/struct.js');
// Synthetic adversarial-review fixture, not study data.
const input = { yi: [1.1, 0.9, 3.1, 2.9], vi: Array(4).fill(0.1),
  inner: ['0', '0', '1', '1'], outer: Array(4).fill('study'),
  coords: [[0], [0], [1], [1]], struct: 'SPEXP', method: 'REML' };
const ridgeError = /variance and range.*not identifiable.*REML.*one study.*one distinct positive distance/i;

test('the reported REML ridge has equal likelihood but different mean precision', () => {
  const points = [0.01, 100].map(rho => {
    const correlation = Math.exp(-1 / rho), tau2 = 1.95 / -Math.expm1(-1 / rho);
    return { ll: S.logLikAt(input, [tau2], [rho]).logLik,
      // Balanced four-row GLS: Var(mean) = vi/4 + tau2*(1 + correlation)/2.
      se: Math.sqrt(0.1 / 4 + tau2 * (1 + correlation) / 2) };
  });
  assert.ok(Math.abs(points[0].ll - points[1].ll) < 1e-10);
  assert.ok(Math.abs(points[0].se - 1) < 1e-10);
  assert.ok(points[1].se > 13, 'the common likelihood does not identify mean precision');
});

for (const struct of ['SPEXP', 'SPGAU', 'SPLIN', 'SPRAT', 'SPSPH']) {
  test(`${struct} refuses the single-study REML ridge before reporting inference`, () => {
    assert.throws(() => S.fit({ ...input, struct }), ridgeError);
  });
}

test('the ridge guard handles row order, coordinate scale, unequal variances and correlated sampling errors', () => {
  const order = [3, 0, 2, 1];
  for (const scale of [1e-8, 1, 1e8]) {
    assert.throws(() => S.fit({ ...input, yi: order.map(i => input.yi[i]),
      coords: order.map(i => [input.coords[i][0] * scale]),
      vi: [0.1, 0.2, 0.15, 0.3], rhoW: 0.2, test: 't', start: [195, 100 * scale] }), ridgeError);
  }
});

test('the ridge guard covers distance matrices with repeated locations and unused labels', () => {
  const labels = ['a', 'b', 'c', 'd', 'unused'];
  const position = [0, 0, 1, 1, 9];
  assert.throws(() => S.fit({ ...input, coords: undefined, inner: labels.slice(0, 4),
    dist: { labels, matrix: position.map(a => position.map(b => Math.abs(a - b))) } }), ridgeError);
});

test('three equidistant locations in one study have the same REML confounding', () => {
  assert.throws(() => S.fit({ ...input, coords: [[0, 0], [0, 0], [1, 0], [0, 1]],
    distance: 'maximum' }), ridgeError);
});

test('the structural REML guard does not reject ML or independent study replication', () => {
  assert.ok(Number.isFinite(S.fit({ ...input, method: 'ML' }).se[0]));
  const replicated = { ...input, yi: [...input.yi, 1.4, 1.2, 2.8, 2.6],
    vi: [...input.vi, ...input.vi], inner: [...input.inner, ...input.inner],
    coords: [...input.coords, ...input.coords], outer: [...input.outer, ...Array(4).fill('second')] };
  assert.ok(Number.isFinite(S.fit(replicated).se[0]));
});

test('one study with distinct positive distances is not rejected by the structural guard', () => {
  assert.ok(Number.isFinite(S.fit({ ...input, coords: [[0], [0], [1], [3]] }).se[0]));
});
