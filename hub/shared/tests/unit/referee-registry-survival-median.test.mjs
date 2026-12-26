// The "Median" column showed a value interpolated inside a step of the curve, which no R function reports.
// It must be the step-function median of summary(survfit). The engine's step median is checked against R survfit in
// registry-survival-r-validation.test.mjs; here the page has to show that one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from './helpers/page-vm.mjs';

for (const tier of ['A', 'B']) {
  test(`example ${tier}: the median shown is the step median of the reconstructed patients`, () => {
    const p = loadPage('registry-survival/index.html', { shared: ['shared/vendor/registry-ipd/engine.js', 'shared/vendor/registry-ipd/examples.js'] });
    p.fire('btn-ex-' + tier.toLowerCase());
    const r = p.ctx.__almRegistryIpd.run(), E = p.ctx.RIPD._;
    const shown = [...p.el('surv-summary').innerHTML.matchAll(/<tr><td>[^<]*<\/td><td>([^<]*)<\/td>/g)].map(m => m[1]);
    assert.equal(shown.length, r.arms.length);
    let differs = 0;
    r.arms.forEach((a, i) => {
      const km = E.kmFromIPD(a.ipd), m = E.medianFromKM(km);
      assert.equal(shown[i], m == null ? 'not reached' : m.toFixed(1));
      if (m != null && m.toFixed(1) !== E.medianFromKM(km, { interpolate: true }).toFixed(1)) differs++;
    });
    if (tier === 'A') assert.ok(differs > 0, 'the example tells the two medians apart');
  });
}
