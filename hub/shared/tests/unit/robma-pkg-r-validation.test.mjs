// robma page (shared/robma.js) against the RoBMA R package (5.0.0, BMA(): effect x heterogeneity components only, no bias models).
// Reference: robma-pkg-r-validation.R -> robma-pkg-r-validation.json (5 configurations, 4 chains x 5000 samples, seed 1).
// RoBMA is Monte Carlo (JAGS + bridge sampling), the page is deterministic quadrature, so agreement is judged within RoBMA's own
// reported Monte Carlo error: the inclusion Bayes factors by their bridge-sampling error% (3 sigma on the log scale) and the
// model-averaged posterior mean of mu by its MCMC error (3 sigma). The exact-to-1e-8 comparison with independent R integration
// and bayesmeta stays in robma-r-validation.test.mjs.
// Run: node --test hub/shared/tests/unit/robma-pkg-r-validation.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const R = require(path.resolve(here, '../../../../shared/robma.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'robma-pkg-r-validation.json'), 'utf8'));
const SAT = 19999;   // RoBMA's inclusion BF when every posterior draw sits in one model class (post. prob 1 of 20000 draws)
const out = [];

test('fixture: RoBMA 5.0.0, five configurations, bias-free ensemble', () => {
  assert.equal(fx.cases.length, 5);
  for (const c of fx.cases) {
    assert.match(c.package, /^RoBMA 5\./);
    assert.match(c.settings, /^BMA\(\)/);
    assert.equal(c.inclusion.length, 2);
    assert.equal(c.inclusion[0].prior_prob, 0.5);
  }
});

for (const c of fx.cases) {
  test(`${c.id} (muSD=${c.muSD}, tauSD=${c.tauSD})`, () => {
    const r = R.analysis(c.yi, c.sei, { muSD: c.muSD, tauSD: c.tauSD });
    const [eff, het] = c.inclusion;
    // inclusion Bayes factors
    for (const [name, rob, page] of [['effect', eff, r.logBfEffect], ['heterogeneity', het, r.logBfHetero]]) {
      if (rob.inclusion_BF >= SAT || rob.post_prob >= 1) {      // saturated: R can only give a lower bound
        assert.ok(page >= Math.log(SAT) - 1e-9 || Math.exp(page) >= SAT * 0.5, `${c.id} ${name}: page log BF ${page} below RoBMA's saturation bound`);
        out.push(`${c.id} ${name}: RoBMA saturated (>= ${SAT}); page BF ${Math.exp(page).toPrecision(4)}`);
        continue;
      }
      const sig = rob.BF_error_percent / 100;
      const d = Math.abs(page - Math.log(rob.inclusion_BF));
      out.push(`${c.id} ${name}: page BF ${Math.exp(page).toPrecision(5)}, RoBMA BF ${rob.inclusion_BF.toPrecision(5)} (error ${rob.BF_error_percent.toFixed(2)}%), |dlogBF| ${d.toFixed(4)} = ${(d / sig).toFixed(2)} sigma`);
      assert.ok(d <= 3 * sig, `${c.id} ${name} BF: page ${Math.exp(page)}, RoBMA ${rob.inclusion_BF} +/- ${rob.BF_error_percent}%`);
    }
    // posterior probability of inclusion (RoBMA's draw share vs the page's exact value; binomial-type error from MCMC error)
    const pe = c.estimates[0], pt = c.estimates[2];
    assert.ok(Math.abs(r.pInclEffect - eff.post_prob) <= 3 * Math.max(pe.MCMC_error, 1e-3), `${c.id} P(effect): page ${r.pInclEffect}, RoBMA ${eff.post_prob}`);
    assert.ok(Math.abs(r.pInclHetero - het.post_prob) <= 3 * Math.max(pt.MCMC_error, 1e-3), `${c.id} P(hetero): page ${r.pInclHetero}, RoBMA ${het.post_prob}`);
    // model-averaged posterior mean of mu
    const mu = c.estimates[1];
    const dm = Math.abs(r.muMA - mu.Mean);
    out.push(`${c.id} E[mu]: page ${r.muMA.toFixed(5)}, RoBMA ${mu.Mean.toFixed(5)} (MCMC error ${mu.MCMC_error.toFixed(5)}), diff ${dm.toFixed(5)} = ${(dm / mu.MCMC_error).toFixed(2)} sigma`);
    assert.ok(dm <= 3 * mu.MCMC_error, `${c.id} E[mu]: page ${r.muMA}, RoBMA ${mu.Mean} +/- ${mu.MCMC_error}`);
  });
}

test('the comparison can fail (a shifted page BF is rejected)', () => {
  const c = fx.cases[0], r = R.analysis(c.yi, c.sei, { muSD: c.muSD, tauSD: c.tauSD });
  const d = Math.abs(r.logBfEffect + Math.log(5) - Math.log(c.inclusion[0].inclusion_BF));
  assert.ok(d > 3 * c.inclusion[0].BF_error_percent / 100 || c.inclusion[0].inclusion_BF >= SAT);
});

test('summary', () => { console.log(out.join('\n')); });
