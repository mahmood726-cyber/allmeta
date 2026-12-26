const {test} = require('node:test');
const assert = require('node:assert/strict');
const {page} = require('./harness.cjs');

// Reconstructed from the earlier L19 failure evidence: the held source was not supplied.
test('L19: no unqualified calibration/corpus/superiority claims', () => {
  const {html} = page();
  const stale = /coverage-calibrated|55%|70\u201381%|94\u201399%|correct method|correct interval|correct \(weighted-likelihood\)|externally validated vs metafor across 473/;
  assert.equal(stale.test(html), false, 'stale calibration, corpus or correctness claim remains');
  assert.match(html, /Coverage depends on the grid; superiority over a pre-specified analysis has not been established/);
  assert.match(html, /Re-analyses of one dataset are dependent; pooling them as independent exaggerates precision/);
});

test('L19: example banner describes the mixture without a calibration claim', () => {
  const {elements} = page();
  assert.match(elements.banner.innerHTML, /descriptive weighted-likelihood interval is fragile/);
});

test('L19: weighted verdict never implies an unchecked naive verdict', () => {
  const {ctx, elements} = page();
  const original = ctx.__lastSpec.result;
  // Synthetic branch fixtures, not research outputs: deliberately vary the independent verdicts.
  for (const naiveVerdict of ['robust', 'fragile']) {
    ctx.AlmSpecCollapse.analyze = () => ({...original,
      naive: {...original.naive, verdict: naiveVerdict},
      weighted: {...original.weighted, verdict: 'robust', ciLo: 0.1, ciHi: 0.2}});
    ctx.run();
    assert.equal(elements.banner.innerHTML,
      '✓ The weighted-likelihood interval excludes zero. Compare the naive verdict separately.');
  }
  ctx.AlmSpecCollapse.analyze = () => ({...original,
    naive: {...original.naive, verdict: 'fragile'}});
  ctx.run();
  assert.equal(elements.banner.innerHTML,
    'Fragile: the conclusion does not hold across the specification grid under the weighted-likelihood interval.');
});
