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

// Independent review of #847: the cards beside the ratio-of-means ICER were titled "95% CI Lower/Upper" but hold the
// 2.5th/97.5th percentiles of the per-draw ICERs (fixture: -191,088 and 282,279 around 39,677), which is no interval
// for the ICER shown. They must say what they are, on both pages and in the text report.
test('the per-draw ICER percentiles are not labelled as a 95% CI of the ICER', () => {
  const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
  const root = path.join(__dirname, '..');
  for (const f of ['index.html', 'Submission/index.html']) {
    const html = fs.readFileSync(path.join(root, f), 'utf8');
    for (const id of ['psa-ci-lower', 'psa-ci-upper']) {
      const m = html.match(new RegExp('<div class="summary-card-label"[^>]*>([^<]*)</div>\\s*<div class="summary-card-value" id="' + id + '"'));
      assert.ok(m, f + ' ' + id);
      assert.match(m[1], /per-draw ICER/i, f + ' ' + id + ': ' + m[1]);
      assert.doesNotMatch(m[1], /CI/, f + ' ' + id + ': ' + m[1]);
    }
    assert.doesNotMatch(html, />Mean ICER</, f + ' still says Mean ICER');
  }
  const app = fs.readFileSync(path.join(root, 'src/ui/app.js'), 'utf8');
  assert.doesNotMatch(app, /ICER Lower:|ICER Upper:/, 'text report still calls the per-draw percentiles ICER Lower/Upper');
});
