// Offline regressions for the three adversarial input-validation blockers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const G = require('../../../../shared/crossed-ma.js');
const K = require('../../../../crossed-ma/page-kit.js');
const read = name => readFileSync(new URL('../../../../crossed-ma/' + name, import.meta.url), 'utf8');
const panel = read('struct-panel.js');
const reader = panel.slice(panel.indexOf('  var SPEC ='), panel.indexOf('  // Estimates with intervals'));
const runner = panel.slice(panel.indexOf('  function run()'), panel.indexOf('  $("almst-run").addEventListener'));
const d = JSON.parse(read('validate/spatial-reference.json')).sets.line6;

function pageInput(coords) {
  const values = {
    data: ['region,lon,yi,vi', ...d.yi.map((y, i) => [d.region[i], d.x[i], y, d.vi[i]].join(','))].join('\n'),
    coords, outer: 'region', struct: 'SPEXP', method: 'REML', test: 'z',
    level: '0.95', rhow: '0', distance: 'euclidean',
  };
  const elements = Object.fromEntries(Object.entries(values).map(([id, value]) => ['almst-' + id, { value }]));
  let fits = 0;
  const context = vm.createContext({ K, window: {}, isSP: s => s.startsWith('SP'),
    $: id => elements[id] ||= {}, G: { fit() { fits++; return {}; } }, render() {} });
  vm.runInContext(reader + runner, context);
  return { elements, context, fits: () => fits };
}

for (const coords of ['lon, lon', 'lon, LON', ' lon , Lon ']) {
  test(`page rejects duplicate resolved coordinates (${coords}) before fitting or exporting`, () => {
    const page = pageInput(coords);
    assert.equal(vm.runInContext('run()', page.context), false);
    assert.equal(page.fits(), 0, 'invalid coordinates must never reach the engine');
    assert.match(page.elements['almst-issues'].innerHTML, /[Ll]ocation columns:.*lon.*(?:twice|duplicate)/);
    assert.equal(page.elements['almst-r'].disabled, true);
    assert.equal(page.elements['almst-csv'].disabled, true);
    assert.equal(page.context.window.__almStruct, null);
  });
}

test('a single coordinate resolved by case remains valid', () => {
  const page = pageInput('LON');
  const result = vm.runInContext('readInputs()', page.context);
  assert.equal(result.issues.length, 0);
  assert.deepEqual(Array.from(result.input.coordNames), ['lon']);
  assert.deepEqual(Array.from(result.input.coords, row => Array.from(row)), d.x.map(x => [x]));
});

// Synthetic data from the review, not research findings.
const input = { yi: [-1, -0.8, 0.1, 0.2, 1, 1.3], vi: Array(6).fill(0.05),
  columns: { group: ['a', 'a', 'b', 'b', 'c', 'c'] }, terms: ['group'], profile: false };
const known = { labels: ['a', 'b', 'c'], matrix: [[1, 0.4, 0.1], [0.4, 1, 0.2], [0.1, 0.2, 1]] };
const entryPoints = { fit: value => G.fit(value), logLikAt: value => G.logLikAt(value, [1]) };

for (const [name, run] of Object.entries(entryPoints)) {
  for (const R of [{ typo: known }, { group: known, typo: known }]) {
    test(`${name} rejects unmatched matrix names (${Object.keys(R).join(', ')})`, () => {
      assert.throws(() => run({ ...input, R }), /Known correlation matrix.*typo.*random-effects term/i);
    });
  }
  for (const scale of [1e-10, 1, 1e10]) {
    test(`${name} rejects asymmetry at matrix scale ${scale}`, () => {
      const matrix = [[1, 0.8, 0.1], [0.4, 1, 0.2], [0.1, 0.2, 1]].map(row => row.map(v => v * scale));
      assert.throws(() => run({ ...input, R: { group: { labels: known.labels, matrix } } }), /not symmetric/);
    });
  }
}

test('symmetric matrices remain valid at small, ordinary and large scales', () => {
  const expected = G.logLikAt({ ...input, R: { group: known } }, [1]);
  for (const scale of [1e-10, 1, 1e10]) {
    const matrix = known.matrix.map(row => row.map(v => v * scale));
    const actual = G.logLikAt({ ...input, R: { group: { labels: known.labels, matrix } } }, [1 / scale]);
    assert.ok(Math.abs(actual.logLik - expected.logLik) < 1e-6);
  }
});

test('valid known-matrix names can match a parent term expanded from nesting', () => {
  const columns = { ...input.columns, observation: input.yi.map((_, i) => String(i)) };
  assert.doesNotThrow(() => G.logLikAt({ ...input, columns, terms: ['group/observation'], R: { group: known } }, [1, 0.1]));
});
