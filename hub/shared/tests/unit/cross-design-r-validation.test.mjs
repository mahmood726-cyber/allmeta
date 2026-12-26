// cross-design vs R: shared/cross-design.js against the archived R reference cross-design-r-validation.json
// (written by cross-design-r-validation.R: metafor 4.8-0 on R 4.5.1, 400 generated datasets: 0-9 RCTs, 0-8
// observational studies, effect scales 1e-6 to 1e6, tau2 = 0 and > 0, identical effects, equal variances, alpha 0-1).
//   naive pool    rma(method = "DL"), prediction interval with t(k-1)
//   power prior   tau2: rma(method = "GENQ", weights = a / v); mu and SE: the power-prior posterior by quadrature
//   design bias   mu, SE, tau2: rma(RCTs, "DL"); biasVar: rma(obs, v + tau2, "DL")$tau2;
//                 deltaObs and its SE: rma(yi, v + tau2 + biasVar * obs, mods = ~ obs, method = "FE")
// Two faults this check found (both fixed with it):
//   1. biasVar was set to 0 whenever sum(w) - sum(w^2)/sum(w) <= 1e-12, i.e. for any data in large units
//      (variances of about 1e12 or more), however much the observational studies disagreed.
//   2. deltaObs was the mean of the observational residuals at weights 1/(v + tau2), leaving out the bias
//      variance the same fit had just estimated; the stated model weights them by 1/(v + tau2 + biasVar).
//      No standard error of deltaObs was returned.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/cross-design.js');
const J = JSON.parse(readFileSync(new URL('./cross-design-r-validation.json', import.meta.url), 'utf8'));
const TOL = 1e-9; // relative to the data scale s = sqrt(max v) (s^2 for variances)

function fits(c) {
  const rows = c.y.map((y, i) => ({ yi: y, vi: c.v[i], design: c.obs[i] ? 'obs' : 'rct' }));
  return { f: E.fitAll(rows, { alpha: c.alpha }), s: Math.sqrt(Math.max(...c.v)) };
}
function sweep(name, pick) {
  test(name, () => {
    let n = 0, max = 0;
    for (const c of J.cases) {
      const { f, s } = fits(c);
      for (const [label, got, want, scale] of pick(c, f, s)) {
        if (want === null) { assert.ok(got === null || got === undefined, `case ${c.id} ${label}: R has no value, page gives ${got}`); continue; }
        assert.ok(typeof got === 'number' && Number.isFinite(got), `case ${c.id} ${label}: page gives ${got}, R ${want}`);
        const e = Math.abs(got - want) / scale; if (e > max) max = e;
        assert.ok(e <= TOL, `case ${c.id} ${label}: page ${got} vs R ${want} (scaled difference ${e})`);
        n++;
      }
    }
    assert.ok(n > 300, `${n} comparisons`);
    console.log(`# ${name}: ${n} values, max scaled difference ${max.toExponential(2)}`);
  });
}

test('fixture: 400 cases from metafor 4.8', () => {
  assert.equal(J.cases.length, 400); assert.match(J.metafor, /^4\.8/);
});

sweep('naive pool equals rma(method = "DL") with the t(k-1) prediction interval', (c, f, s) => [
  ['mu', f.naive.mu, c.naive.mu, s], ['se', f.naive.sePost, c.naive.se, s], ['tau2', f.naive.tau2, c.naive.tau2, s * s],
  ['ci_lo', f.naive.ci_lo, c.naive.lo, s], ['ci_hi', f.naive.ci_hi, c.naive.hi, s],
  ['pi_lo', f.naive.pi_lo, c.naive.pi_lo, s], ['pi_hi', f.naive.pi_hi, c.naive.pi_hi, s]]);

sweep('power prior: tau2 equals rma(GENQ, weights = a / v); mu and SE equal the power-prior posterior', (c, f, s) => [
  ['mu', f.powerPrior.mu, c.power.mu, s], ['se', f.powerPrior.sePost, c.power.se, s], ['tau2', f.powerPrior.tau2, c.power.tau2, s * s]]);

sweep('design bias: mu, SE, tau2 equal rma(RCTs, "DL")', (c, f, s) => c.design.mu === null ? [] : [
  ['mu', f.designBias.mu, c.design.mu, s], ['se', f.designBias.sePost, c.design.se, s], ['tau2', f.designBias.tau2, c.design.tau2, s * s]]);

sweep('design bias: biasVar equals the DL moment estimate on the observational studies (any units)', (c, f, s) =>
  c.design.mu === null || c.design.delta === null ? [] : [['biasVar', f.designBias.biasVar, c.design.biasVar, s * s]]);

sweep('design bias: deltaObs and its SE equal the meta-regression on design at the fitted variances', (c, f, s) =>
  c.design.mu === null || c.design.delta === null ? [] : [
    ['deltaObs', f.designBias.deltaObs, c.design.delta, s], ['deltaSE', f.designBias.deltaSE, c.design.deltaSE, s]]);

test('design bias without observational studies: no bias estimate', () => {
  const f = E.fit_designBias([{ yi: 0.1, vi: 0.01, design: 'rct' }, { yi: 0.3, vi: 0.02, design: 'rct' }]);
  assert.equal(f.k_obs, 0); assert.equal(f.deltaSE, null);
});
