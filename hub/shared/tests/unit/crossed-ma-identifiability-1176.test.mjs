import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const G = require('../../../../shared/crossed-ma.js');
const S = require('../../../../crossed-ma/struct.js');
// Synthetic review reproductions, not study data.
const yi = [1, 1.1, -1, -1.1, 2, 2.1], vi = Array(6).fill(0.1);
const groups = ['a', 'a', 'b', 'b', 'c', 'c'];
const labels = ['a', 'b', 'c'];
const compound = [[1, 0.5, 0.5], [0.5, 1, 0.5], [0.5, 0.5, 1]];
function known(matrix = compound, extra = {}) {
  return { yi, vi, columns: { g: groups, h: groups }, terms: ['g', 'h'],
    R: { g: { labels, matrix } }, method: 'REML', profile: false, ...extra };
}

for (const scale of [1, 2, 1e-8, 1e8]) {
  test(`REML refuses confounded known and ordinary variances at matrix scale ${scale}`, () => {
    assert.throws(() => G.fit(known(compound.map(row => row.map(x => scale * x)))),
      /not identifiable.*REML.*fixed effects/i);
  });
}

test('the REML guard accounts for moderators, row order, unequal sampling variances and term order', () => {
  // K = I + z z': removing the moderator z makes this term identical to the ordinary grouping.
  const z = [-1, 0, 2], matrix = z.map((a, i) => z.map((b, j) => (i === j ? 1 : 0) + a * b));
  const order = [5, 0, 3, 1, 4, 2], permute = values => order.map(i => values[i]);
  const input = known(matrix, { yi: permute(yi), vi: [0.2, 0.1, 0.3, 0.15, 0.25, 0.12],
    columns: { g: permute(groups), h: permute(groups) }, terms: ['h', 'g'],
    mods: { z: permute(z.flatMap(value => [value, value])) } });
  assert.throws(() => G.fit(input), /not identifiable.*REML.*fixed effects/i);
});

test('distinct known covariance components remain usable, including a single compound-symmetric term', () => {
  const matrix = [[1, 0.2, 0.1], [0.2, 1, 0.4], [0.1, 0.4, 1]];
  assert.ok(Number.isFinite(G.fit(known(matrix)).se[0]));
  assert.equal(G.fit(known(compound, { terms: ['g'] })).converged, true);
  // ML uses the full covariance, where I and the all-ones matrix are distinct.
  assert.ok(Number.isFinite(G.fit(known(compound, { method: 'ML' })).se[0]));
});

function spatial(struct, method = 'REML') {
  return { yi, vi, outer: groups, inner: ['0', '0', '1', '1', '2', '2'],
    coords: [[0], [0], [1], [1], [2], [2]], struct, method, fixed: 'intercept' };
}

for (const struct of ['SPEXP', 'SPGAU', 'SPLIN', 'SPRAT', 'SPSPH']) {
  for (const method of ['REML', 'ML']) {
    test(`${struct} ${method} refuses a range with only between-study positive distances`, () => {
      assert.throws(() => S.fit(spatial(struct, method)), /range.*not identifiable.*positive within-study distance/i);
    });
  }
  test(`${struct} refuses a distance matrix with zero distances between distinct within-study labels`, () => {
    const inner = yi.map((_, i) => String(i));
    const dist = { labels: inner, matrix: inner.map((_, i) => inner.map((__, j) =>
      groups[i] === groups[j] ? 0 : Math.abs(i - j))) };
    assert.throws(() => S.fit({ ...spatial(struct), coords: undefined, inner, dist }),
      /range.*not identifiable.*positive within-study distance/i);
  });
}

test('repeated coordinates remain valid when a positive within-study distance exists', () => {
  const input = { ...spatial('SPEXP'), outer: ['a', 'a', 'a', 'b', 'b', 'b'],
    coords: [[0], [0], [1], [0], [0], [1]] };
  assert.ok(Number.isFinite(S.fit(input).logLik));
});
