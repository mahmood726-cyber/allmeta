import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const G = require('../../../../crossed-ma/struct.js');
const K = require('../../../../crossed-ma/page-kit.js');
// Synthetic independent-study review inputs, not study findings.
const input = { yi: [0, .3, 2, 2.3], vi: Array(4).fill(.01),
  inner: ['a', 'b', 'c', 'd'], outer: ['s', 's', 't', 't'],
  coords: [[0, 0], [1, 0], [0, 1], [1, 1]],
  struct: 'SPGAU', distance: 'manhattan', method: 'REML' };

test('spatial covariance validity checks independent study blocks', () => {
  const f = G.fit(input);
  for (const [a, b] of [[0, 1], [2, 3]]) {
    assert.ok(f.G[a][a] + f.G[a][b] > 0);
    assert.ok(f.G[a][a] - f.G[a][b] > 0);
  }
  assert.equal(f.converged, true);
  assert.equal(f.indefiniteG, false);
});

test('moving an independent study preserves inference and covariance validity', () => {
  const a = G.fit(input), b = G.fit({ ...input, coords: [[0, 0], [1, 0], [0, 101], [1, 101]] });
  for (const key of ['theta', 'beta', 'se', 'logLik', 'AIC']) assert.deepEqual(a[key], b[key]);
  assert.equal(a.indefiniteG, b.indefiniteG);
  assert.equal(b.indefiniteG, false);
});

test('supplied distances retain the same valid study blocks', () => {
  const f = G.fit({ ...input, coords: undefined, dist: { labels: input.inner,
    matrix: input.coords.map(a => input.coords.map(b => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]))) } });
  assert.equal(f.indefiniteG, false);
});

test('valid study blocks remain eligible in panel comparison and CSV output', () => {
  const source = readFileSync(new URL('../../../../crossed-ma/struct-panel.js', import.meta.url), 'utf8');
  const render = source.slice(source.indexOf('  function render('), source.indexOf('  function rName('));
  const actions = source.slice(source.indexOf('  function csv('), source.indexOf('  $("almst-run").addEventListener'));
  const elements = {}, status = {};
  const $ = id => elements[id] ||= { checked: id === 'almst-compare' };
  const context = vm.createContext({ K, G, $, window: {}, last: null,
    SPATIAL: ['SPEXP', 'SPGAU', 'SPLIN', 'SPRAT', 'SPSPH'],
    readInputs: () => ({ input, issues: [], notes: [] }), rScript: () => '',
    setStatus: (kind, text) => Object.assign(status, { kind, text }),
    clearOut: message => assert.fail(message) });
  vm.runInContext(render + actions + '\nrun();', context);
  assert.equal(context.window.__almStruct.comp.find(c => c.struct === 'SPGAU').indefiniteG, false);
  assert.equal(status.kind, 'ok');
  assert.doesNotMatch($('almst-out').innerHTML, /invalid covariance|id="almst-indefinite"/i);
  assert.doesNotMatch(vm.runInContext('csv()', context), /invalid covariance/i);
});
