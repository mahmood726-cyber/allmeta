import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const S = require('../../../../crossed-ma/struct.js');
// Synthetic review inputs, not study findings.
const ridge = { yi: [10, 11, 12], vi: [.05, .05, .05],
  coords: [[0], [1], [2]], inner: ['a', 'b', 'c'], outer: ['s', 's', 's'],
  struct: 'SPEXP', method: 'REML' };
const ridgeError = /SPEXP.*REML.*ridge.*standard error.*undetermined/i;

test('SPEXP contrast likelihood keeps improving along the variance/range ridge', () => {
  const ll = [100, 1000, 10000].map(rho => S.logLikAt(ridge, [.5 * rho], [rho]).logLik);
  assert.ok(ll.every(Number.isFinite));
  assert.ok(ll[1] > ll[0] && ll[2] > ll[1]);
});

test('SPEXP withholds single-study ridge inference at either outcome origin', () => {
  for (const shift of [0, 990, -1010]) {
    assert.throws(() => S.fit({ ...ridge, yi: ridge.yi.map(y => y + shift) }), ridgeError);
  }
});

test('SPEXP ridge refusal is invariant to distance units and row order', () => {
  for (const scale of [1e-10, 1, 1e10]) {
    for (const order of [[0, 1, 2], [2, 0, 1]]) {
      assert.throws(() => S.fit({ ...ridge, yi: order.map(i => ridge.yi[i]),
        inner: order.map(i => ridge.inner[i]),
        coords: order.map(i => [ridge.coords[i][0] * scale]) }), ridgeError);
    }
  }
});

test('SPEXP ridge refusal uses observed distances in supplied distance matrices', () => {
  const positions = [0, 1, 2, 1e9];
  assert.throws(() => S.fit({ ...ridge, coords: undefined,
    dist: { labels: [...ridge.inner, 'unused'],
      matrix: positions.map(a => positions.map(b => Math.abs(a - b))) } }), ridgeError);
});

test('SPEXP keeps finite-range REML, zero-variance, ML and independent-study inference', () => {
  for (const extra of [{ yi: [0, 1, 0] }, { yi: [0, 0, 0] }, { method: 'ML' },
    { yi: [0, .3, 2, 2.3], vi: Array(4).fill(.01), coords: [[0], [1], [0], [1]],
      inner: ['a', 'b', 'a', 'b'], outer: ['s', 's', 't', 't'] }]) {
    const f = S.fit({ ...ridge, ...extra });
    assert.equal(f.converged, true);
    assert.ok(Number.isFinite(f.se[0]));
  }
});

test('SPEXP panel clears stale inference and disables exports with profiles off', () => {
  const source = readFileSync(new URL('../../../../crossed-ma/struct-panel.js', import.meta.url), 'utf8');
  const status = source.slice(source.indexOf('  function setStatus('), source.indexOf('  // Estimates with intervals'));
  const runner = source.slice(source.indexOf('  function run()'), source.indexOf('  $("almst-run").addEventListener'));
  for (const shift of [0, 990]) {
    const elements = { 'almst-out': { innerHTML: 'previous result' }, 'almst-profile': { checked: false } };
    let rendered = false;
    const context = vm.createContext({ G: S, window: { __almStruct: {} }, last: {},
      $: id => elements[id] ||= {},
      readInputs: () => ({ input: { ...ridge, yi: ridge.yi.map(y => y + shift) }, issues: [] }),
      render() { rendered = true; } });
    vm.runInContext(status + runner, context);
    assert.equal(vm.runInContext('run()', context), false);
    assert.match(elements['almst-status'].textContent, ridgeError);
    assert.equal(rendered, false);
    assert.equal(elements['almst-out'].innerHTML, '');
    assert.equal(elements['almst-csv'].disabled, true);
    assert.equal(elements['almst-r'].disabled, true);
    assert.equal(context.window.__almStruct, null);
  }
});
