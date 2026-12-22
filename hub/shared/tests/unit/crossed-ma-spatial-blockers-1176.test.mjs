import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const S = require('../../../../crossed-ma/struct.js');
// Synthetic adversarial-review fixtures, not study data.
const ridge = { yi: [0, 1, 2, 3], vi: Array(4).fill(0.05),
  inner: ['a', 'b', 'c', 'd'], outer: Array(4).fill('study'),
  coords: [[0], [1], [2], [3]], struct: 'SPLIN', method: 'REML' };
const ridgeError = /variance and range.*not identifiable.*REML.*largest within-study distance/i;
const reverse = (input, order) => Object.fromEntries(Object.entries(input).map(([k, v]) =>
  [k, ['yi', 'vi', 'inner', 'outer', 'coords'].includes(k) ? order.map(i => v[i]) : v]));

test('SPLIN REML likelihood is constant along tau2/rho beyond the largest distance', () => {
  const ll = [3, 10, 100].map(rho => S.logLikAt(ridge, [0.5 * rho], [rho]).logLik);
  ll.forEach(value => assert.ok(Math.abs(value - ll[0]) < 1e-10));
});

test('SPLIN refuses inference on the single-study REML ridge, including the cutoff', () => {
  for (const start of [undefined, [1.5, 3], [50, 100]]) {
    assert.throws(() => S.fit({ ...ridge, start }), ridgeError);
  }
});

test('SPLIN ridge detection is invariant to distance units and row order', () => {
  for (const scale of [1e-10, 1, 1e10]) {
    const input = { ...ridge, coords: ridge.coords.map(([x]) => [x * scale]) };
    assert.throws(() => S.fit(reverse(input, [3, 1, 0, 2])), ridgeError);
  }
});

test('SPLIN ridge detection uses observed distances, excluding unused matrix labels', () => {
  const positions = [0, 1, 2, 3, 1e6];
  assert.throws(() => S.fit({ ...ridge, coords: undefined,
    dist: { labels: [...ridge.inner, 'unused'],
      matrix: positions.map(a => positions.map(b => Math.abs(a - b))) } }), ridgeError);
});

test('SPLIN keeps identifiable short-range REML, ML and independent-study fits', () => {
  const short = S.fit({ ...ridge, yi: [0, 1, 0, -1] });
  assert.ok(short.rho[0] < 3 && short.tau2[0] > 0);
  assert.ok(Number.isFinite(short.se[0]));
  assert.ok(Number.isFinite(S.fit({ ...ridge, method: 'ML' }).se[0]));
  assert.ok(Number.isFinite(S.fit({ ...ridge, outer: ['x', 'x', 'y', 'y'] }).se[0]));
});

test('the panel clears results and disables downloads when SPLIN inference is unidentified', () => {
  const source = readFileSync(new URL('../../../../crossed-ma/struct-panel.js', import.meta.url), 'utf8');
  const status = source.slice(source.indexOf('  function setStatus('), source.indexOf('  // Estimates with intervals'));
  const runner = source.slice(source.indexOf('  function run()'), source.indexOf('  $("almst-run").addEventListener'));
  const elements = { 'almst-out': { innerHTML: 'previous result' } };
  let rendered = false;
  const context = vm.createContext({ G: S, window: { __almStruct: {} }, last: {},
    $: id => elements[id] ||= {}, readInputs: () => ({ input: ridge, issues: [] }),
    render() { rendered = true; } });
  vm.runInContext(status + runner, context);
  assert.equal(vm.runInContext('run()', context), false);
  assert.match(elements['almst-status'].textContent, ridgeError);
  assert.equal(rendered, false);
  assert.equal(elements['almst-out'].innerHTML, '');
  assert.equal(elements['almst-csv'].disabled, true);
  assert.equal(elements['almst-r'].disabled, true);
  assert.equal(context.window.__almStruct, null);
});

const distances = { yi: [0, 0.2, 0.4, 1, 1.2, 1.4], vi: Array(6).fill(0.05),
  inner: ['a', 'b', 'c', 'a', 'b', 'c'], outer: ['x', 'x', 'x', 'y', 'y', 'y'],
  struct: 'SPEXP', method: 'REML' };
const matrixInput = (matrix, scale) => ({ ...distances,
  dist: { labels: ['a', 'b', 'c'], matrix: matrix.map(row => row.map(x => x * scale)) } });

for (const scale of [1e-10, 1, 1e10]) {
  for (const entry of ['fit', 'logLikAt']) {
    test(`${entry} rejects asymmetric distances at scale ${scale} in either row order`, () => {
      const input = matrixInput([[0, 1, 2], [1.9, 0, 1], [2, 1, 0]], scale);
      for (const order of [[0, 1, 2, 3, 4, 5], [2, 1, 0, 5, 4, 3]]) {
        assert.throws(() => S[entry](reverse(input, order), [0.3], [scale]), /not symmetric/i);
      }
    });
  }
}

test('valid symmetric distances retain the same likelihood across units and row orders', () => {
  const expected = S.logLikAt(matrixInput([[0, 1, 2], [1, 0, 1], [2, 1, 0]], 1), [0.3], [1]);
  for (const scale of [1e-10, 1, 1e10]) {
    const input = matrixInput([[0, 1, 2], [1, 0, 1], [2, 1, 0]], scale);
    for (const order of [[0, 1, 2, 3, 4, 5], [2, 1, 0, 5, 4, 3]]) {
      const actual = S.logLikAt(reverse(input, order), [0.3], [scale]);
      assert.ok(Math.abs(actual.logLik - expected.logLik) < 1e-10);
    }
  }
});

test('symmetry validation allows relative roundoff at small distance scales', () => {
  const input = matrixInput([[0, 1, 2], [1 + 1e-12, 0, 1], [2, 1, 0]], 1e-10);
  assert.ok(Number.isFinite(S.logLikAt(input, [0.3], [1e-10]).logLik));
});
