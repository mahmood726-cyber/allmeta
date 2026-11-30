const { test } = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('./page-harness.cjs');

test('L14: export preserves all engine boundary and simulation summary fields', async () => {
  const p = open();
  const simulate = p.context.AlmGSDesign.simulateMeans;
  let actual;
  // Capture the actual engine return, before export encodes nonfinite numbers as strings.
  p.context.AlmGSDesign.simulateMeans = (...args) => (actual = simulate(...args));
  await p.els.simrun.click();
  const b = await p.context.GSDWorkflow.bundle(p.context._almGSDExport);
  const row = b.payload.results.boundaries[0];
  for (const key of ['cumBeta','probEffH0','probFutH0','probFutH1','infoRatio'])
    assert.equal(row[key], p.context._almLastGSD.rows[0][key], key);
  const sim = b.payload.results.simulation;
  assert.deepEqual(JSON.parse(JSON.stringify(sim.rows)), JSON.parse(JSON.stringify(p.context.GSDWorkflow.clone(actual))));
  for (const key of ['counts','iterations','sdNumberOfSubjects','conditionalPowerAchieved'])
    assert.ok(key in sim.rows[0], key);
});

