import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const S = require('../../../../crossed-ma/struct.js');
// Synthetic review reproduction, not study data.
const ridge = { yi: [0, 1, 2, 3], vi: Array(4).fill(.05),
  coords: [[0], [1], [2], [3]], inner: ['a', 'b', 'c', 'd'],
  outer: Array(4).fill('s'), struct: 'SPSPH', method: 'REML' };
const ridgeError = /SPSPH.*REML.*ridge.*standard error.*undetermined/i;

test('SPSPH REML approaches the same likelihood as variance and range grow together', () => {
  // Fixed diagnostic ratio from the review; logLikAt remains available after refusal.
  const ll = [1e3, 1e4, 1e5, 1e6].map(rho => S.logLikAt(ridge, [.3427 * rho], [rho]).logLik);
  assert.ok(ll.every(Number.isFinite));
  assert.ok(ll[1] > ll[0]);
  assert.ok(Math.abs(ll[3] - ll[2]) < 1e-8);
  assert.ok(Math.abs(ll[3] - ll[0]) < 4e-6);
});

test('SPSPH withholds mean inference on the single-study ridge regardless of outcome origin', () => {
  for (const shift of [0, 1000, -1000]) {
    assert.throws(() => S.fit({ ...ridge, yi: ridge.yi.map(y => y + shift) }), ridgeError);
  }
});

test('SPSPH ridge refusal is invariant to distance units and row order', () => {
  for (const scale of [1e-10, 1, 1e10]) {
    for (const order of [[0, 1, 2, 3], [3, 1, 0, 2]]) {
      assert.throws(() => S.fit({ ...ridge,
        yi: order.map(i => ridge.yi[i]), inner: order.map(i => ridge.inner[i]),
        coords: order.map(i => [ridge.coords[i][0] * scale]) }), ridgeError);
    }
  }
});

test('SPSPH ridge refusal ignores unused distance-matrix locations', () => {
  const positions = [0, 1, 2, 3, 1e9];
  assert.throws(() => S.fit({ ...ridge, coords: undefined,
    dist: { labels: [...ridge.inner, 'unused'],
      matrix: positions.map(a => positions.map(b => Math.abs(a - b))) } }), ridgeError);
});

test('SPSPH retains finite-range REML, zero-variance, ML and independent-study fits', () => {
  // Unlike SPLIN, an SPSPH range beyond the largest distance can still be identified.
  const beyond = S.fit({ ...ridge, yi: [0, 1, 2, 1.5] });
  assert.ok(beyond.rho[0] > 3 && beyond.rho[0] < 4);
  assert.equal(beyond.converged, true);
  assert.ok(Number.isFinite(beyond.se[0]));
  for (const extra of [{ yi: [0, 1, 0, -1] }, { yi: [0, 0, 0, 0] },
    { method: 'ML' }, { outer: ['s', 's', 't', 't'] }]) {
    const fit = S.fit({ ...ridge, ...extra });
    assert.equal(fit.converged, true);
    assert.ok(Number.isFinite(fit.se[0]));
  }
});

test('the spatial panel clears stale inference and disables exports with profiles off on the SPSPH ridge', () => {
  const source = readFileSync(new URL('../../../../crossed-ma/struct-panel.js', import.meta.url), 'utf8');
  const status = source.slice(source.indexOf('  function setStatus('), source.indexOf('  // Estimates with intervals'));
  const runner = source.slice(source.indexOf('  function run()'), source.indexOf('  $("almst-run").addEventListener'));
  for (const shift of [0, 1000]) {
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
