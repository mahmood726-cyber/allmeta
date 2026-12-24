import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const S = require('../../../../crossed-ma/struct.js');
const K = require('../../../../crossed-ma/page-kit.js');
// Synthetic review reproduction, not study data. The checkerboard contrast is
// an eigenvector of the square's Manhattan Gaussian covariance block.
const coords = [[0, 0], [1, 0], [0, 1], [1, 1]];
const input = {
  yi: [.2, .9, 1.1, 2, 0, 1.1, .9, 2.2], vi: Array(8).fill(.1),
  coords: [...coords, ...coords], inner: ['a', 'b', 'c', 'd', 'a', 'b', 'c', 'd'],
  outer: ['s1', 's1', 's1', 's1', 's2', 's2', 's2', 's2'],
  struct: 'SPGAU', distance: 'manhattan', method: 'REML',
};

test('Manhattan SPGAU discloses an indefinite observed covariance block', () => {
  const f = S.fit(input), contrast = [1, -1, -1, 1];
  const quadratic = contrast.reduce((sum, x, i) => sum + x *
    contrast.reduce((s, y, j) => s + f.G[i][j] * y, 0), 0) / 4;
  assert.equal(f.converged, true);
  assert.ok(quadratic < -.08, `negative covariance eigenvalue: ${quadratic}`);
  assert.equal(f.indefiniteG, true);
});

test('spatial panel explains invalid covariance without calling the range a CS correlation', () => {
  const f = S.fit(input), output = {};
  const panel = readFileSync(new URL('../../../../crossed-ma/struct-panel.js', import.meta.url), 'utf8');
  const render = panel.slice(panel.indexOf('  function render('), panel.indexOf('  function rName('));
  vm.runInNewContext(render + '\nrender({input, notes: []}, f, null, null);',
    { K, input, f, $: () => output, rScript: () => '' });
  assert.match(output.innerHTML, /id="almst-indefinite"/);
  assert.match(output.innerHTML, /spatial.*not positive semidefinite/i);
  assert.doesNotMatch(output.innerHTML, /correlation is below/);
});

test('valid Euclidean Gaussian and zero-variance spatial fits are not indefinite', () => {
  assert.equal(S.fit({ ...input, distance: 'euclidean' }).indefiniteG, false);
  assert.equal(S.fit({ ...input, yi: Array(8).fill(0) }).indefiniteG, false);
});
