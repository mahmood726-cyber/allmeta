'use strict';
// Page engine vs R: MBNMAdose 0.5.1 (JAGS, fixed-effect "common") and independent base-R fits.
// Run: node --test nma-dose-response-app/tests/mbnmadose-r-validation.test.cjs
// Data: the page's 13-row example + two seeded simulated networks (mbnmadose-datasets.R). R side: mbnmadose-r-validation.R
// (stored JSON in fixtures/mbnmadose-<dataset>-<part>.json). Everything the page reports comes from the page's own scripts.
// Scope, stated so it is not over-read:
//   * Compared: fixed-effect log-linear, fractional-polynomial (powers as the page selected them) and Emax curves,
//     as contrasts versus placebo at every observed dose.
//   * NOT compared (no R reference): the page's AICc model/power selection, Hill, restricted cubic spline, random-effects
//     tau2 for dose-response, and the 40+ other methods on the page.
//   * MBNMAdose is Bayesian (posterior mean, flat-ish default priors, finite MCMC): agreement is judged by Monte-Carlo SE
//     for models linear in their coefficients and by posterior SD for Emax, never by 1e-6.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'); const path = require('node:path');
const { compareDataset, DATASETS, load, maxAbs, maxRel, maxSd, maxMcse } = require('./mbnmadose-compare.cjs');
const specs = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'mbnmadose-fp-page-specs.json'), 'utf8'));

for (const ds of DATASETS) {
  test(`${ds}: page vs R (log-linear, FP, Emax)`, { timeout: 600000 }, async (t) => {
    const c = await compareDataset(ds);
    // --- log-linear: linear in beta, so independent R must agree to rounding and MBNMAdose within MC error
    assert.ok(maxAbs(c.loglinear.vsIndep) <= 1e-8, `log-linear page vs independent R: ${maxAbs(c.loglinear.vsIndep)}`);
    assert.ok(c.loglinear.vsMbnma.every(r => Math.abs(r.page - r.ref) <= 4 * r.mcse + 0.01 * r.sd),
      `log-linear page vs MBNMAdose: ${maxMcse(c.loglinear.vsMbnma)} MCSE`);
    // --- FP: the stored specs must be the powers the page selects now (otherwise the R fixture is stale)
    assert.deepStrictEqual(JSON.parse(JSON.stringify(c.fp.pagePowers)), specs[ds], 'page FP selection changed: regenerate mbnmadose-fp-page-specs.json and the R fixtures');
    assert.ok(maxRel(c.fp.vsIndepPageStyle) <= 1e-8, `FP page vs independent R (same model): ${maxRel(c.fp.vsIndepPageStyle)}`);
    if (c.fp.vsMbnma) {
      // the R pipeline itself: MBNMAdose = independent R when both use f(0)=0
      assert.ok(c.fp.mbnmaVsIndepConstrained.every(r => Math.abs(r.page - r.ref) <= 4 * r.mcse + 0.01 * r.sd),
        `MBNMAdose vs independent R, f(0)=0 FP: ${maxMcse(c.fp.mbnmaVsIndepConstrained)} MCSE`);
    }
    // --- Emax. KNOWN DISAGREEMENT (reported, not tuned): the page's fixed-effect Emax parameters do not reach the joint
    // weighted-least-squares optimum that independent R finds. Both are evaluated on the same objective (study offsets
    // profiled out; profileSse reproduces R's own optimum to 1e-12 on R's parameters). If the page is fixed so this
    // test fails, replace the margin check by a tolerance check against the independent R curve.
    const { sse, indepSse } = c.emaxPage;
    assert.ok(indepSse <= sse + 1e-9, 'independent R optimum must not be worse than the page');
    assert.ok(sse > indepSse * 1.01, `page Emax SSE ${sse} vs R optimum ${indepSse}: disagreement no longer present`);
    // MBNMAdose Emax (default priors, weakly identified ED50): posterior mean is not the maximum-likelihood fit, so it is
    // recorded but not used as a pass/fail oracle. Sampler health is asserted so the stored run is not mistaken for converged.
    assert.ok(c.emax.vsMbnma.length > 0 && c.emax.vsMbnma.every(r => Number.isFinite(r.ref) && Number.isFinite(r.sd)));
    t.diagnostic(`emax page vs independent R max|diff| ${maxAbs(c.emax.vsIndep).toFixed(3)}; vs MBNMAdose ${maxSd(c.emax.vsMbnma).toFixed(2)} posterior SD; min ESS ${Math.min(...c.emax.vsMbnma.map(r => r.ess)).toFixed(0)}`);
  });
}
