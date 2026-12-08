// B7: the PSA "Mean ICER" must be the probabilistic ICER mean(dC) / mean(dE), as BCEA and dampack report,
// not the mean of the per-draw ICERs. Oracle: tests/fixtures/b7_psa_icer.json (base R, b7_psa_icer.R):
// 1000 draws whose dE straddles 0 give a probabilistic ICER of 39,677; the mean of per-draw ratios is 66,108,
// which would put the intervention on the wrong side of a 50,000 threshold.
const {test} = require('node:test'); const assert = require('node:assert/strict');
const {harness} = require('./lane-harness.cjs');
const ref = require('./fixtures/b7_psa_icer.json');
const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
test('PSA summary ICER equals R mean(dc) / mean(de)', () => {
  const {PSAEngine} = harness();
  const icers = ref.dc.map((c, i) => c / ref.de[i]).filter((_, i) => ref.de[i] !== 0);
  const s = new PSAEngine().computeSummary(ref.dc, ref.de, icers, {});
  assert.ok(close(s.mean_icer, ref.icer), `page ${s.mean_icer}, R ${ref.icer} (mean of ratios ${ref.mean_of_ratios})`);
});
test('PSA run: the reported ICER is the ratio of the reported mean increments', async () => {
  const {PSAEngine} = harness();
  const project = require('../reference-models/psa_demo/project.json');
  const r = await new PSAEngine({iterations: 300, seed: 7}).run(project, project.strategies.intervention.parameter_overrides, project.strategies.comparator.parameter_overrides);
  const s = r.summary;
  assert.ok(close(s.mean_icer, s.mean_incremental_costs / s.mean_incremental_qalys),
    `${s.mean_icer} vs ${s.mean_incremental_costs / s.mean_incremental_qalys}`);
});
test('no ICER when the mean incremental QALY is 0', () => {
  const {PSAEngine} = harness();
  const s = new PSAEngine().computeSummary([100, 300], [0.1, -0.1], [1000, -3000], {});
  assert.equal(s.mean_icer, null);
});
