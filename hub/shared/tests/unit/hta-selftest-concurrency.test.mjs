import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';

const require = createRequire(import.meta.url);
const html = fs.readFileSync(new URL('../../../../HTA/index.html', import.meta.url), 'utf8');
const source = html.match(/window\.HTATestSuite = (\{[\s\S]*?\n        \});/)[1];

function loadSuite() {
  return loadHTA([
    ...CORE, 'validator/schema.js', 'validator/semantic.js', 'validator/validator.js',
    'engine/markov.js', 'engine/psa.js', 'engine/nma.js', 'engine/metaMethods.js',
    'engine/evppi.js', 'engine/editorialRevisions.js',
  ], [`suite: ${source}`], {
    AlmTail: require('../../../../shared/upper-tail.js'),
    AlmMaCore: require('../../../../shared/ma-core.js'),
  }).suite;
}

test('overlapping built-in HTA runs each report twelve independent results', async () => {
  const suite = loadSuite();
  const displayed = [];
  suite.displayResults = function () { displayed.push(this.results); };
  const summaries = await Promise.all([suite.runAllTests(), suite.runAllTests()]);
  for (const summary of summaries) {
    assert.deepEqual({ ...summary }, { passed: 12, failed: 0, total: 12 });
  }
  assert.equal(displayed.length, 2);
  assert.notEqual(displayed[0], displayed[1]);
  for (const results of displayed) {
    assert.equal(results.length, 12);
    assert.equal(new Set(results.map(r => r.name)).size, 12);
    assert.ok(results.every(r => r.status === 'pass'), JSON.stringify(results));
  }
  assert.equal(suite.results, displayed[1]);
});

test('a later built-in HTA run preserves earlier results', async () => {
  const suite = loadSuite();
  const first = await suite.runAllTests();
  const results = suite.results;
  const second = await suite.runAllTests();
  assert.deepEqual({ ...first }, { passed: 12, failed: 0, total: 12 });
  assert.deepEqual({ ...second }, { passed: 12, failed: 0, total: 12 });
  assert.notEqual(suite.results, results);
  assert.equal(results.length, 12);
  assert.deepEqual(suite.results, results);
});
