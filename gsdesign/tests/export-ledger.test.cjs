const { test } = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('./page-harness.cjs');

test('ADV1: downloadable results name every encoded nonfinite value by path', async () => {
  const p = open(); await p.els.simrun.click();
  const b = await p.context.GSDWorkflow.bundle(p.context._almGSDExport);
  const ledger = b.payload.diagnostics.nonFiniteResults;
  const expected = [];
  function walk(value, path) {
    if (value !== null && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) walk(child, path + '/' + key);
    } else if (['NaN','Infinity','-Infinity'].includes(value)) expected.push({path, value});
  }
  walk(b.payload.results, '/results');
  assert.deepEqual(JSON.parse(JSON.stringify(ledger)), expected);
  assert.ok(ledger.some(x => x.path === '/results/boundaries/0/z_fut' && x.value === '-Infinity'));
  assert.ok(ledger.some(x => x.path === '/results/simulation/rows/0/conditionalPowerAchieved/0' && x.value === 'NaN'));
  assert.match(b.payload.diagnostics.note, /not.*statistical validity/i);
  assert.ok(p.context.GSDWorkflow.csv(b).includes('/results/boundaries/0/z_fut'));
  const hash = require('node:crypto').createHash('sha256').update(JSON.stringify(b.payload)).digest('hex');
  assert.equal(b.checksum.value, hash, 'diagnostic ledger is covered by the checksum');
});

test('ADV1: ledger is scoped to results, escapes paths, and permits finite-only exports', async () => {
  const io = require('../workflow.js');
  const b = await io.bundle({inputs:{label:'NaN'},results:{'a/b~c':NaN,finite:0,missing:null}});
  assert.deepEqual(b.payload.diagnostics.nonFiniteResults, [{path:'/results/a~1b~0c',value:'NaN'}]);
  const finite = await io.bundle({inputs:{label:'Infinity'},results:{finite:0,missing:null}});
  assert.deepEqual(finite.payload.diagnostics.nonFiniteResults, []);
});
