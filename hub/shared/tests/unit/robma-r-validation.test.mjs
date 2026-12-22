// robma page (shared/robma.js, the four-model effect x heterogeneity ensemble) against R.
// Reference: robma-r-validation.R -> robma-r-validation.json
//   (1) base R integrate() on the log-tau scale, written independently of the page;
//   (2) bayesmeta 3.5 on six datasets (marginal likelihood, Bayes factors for tau = 0 and mu = 0, E[mu]).
// This is not a check against the RoBMA package (it needs JAGS and adds publication-bias models).
// Run: node --test hub/shared/tests/unit/robma-r-validation.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const R = require(path.resolve(here, '../../../../shared/robma.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'robma-r-validation.json'), 'utf8'));

const TOL_LOG = 1e-8;      // log marginal likelihoods and log Bayes factors (absolute, i.e. relative on the natural scale)
const TOL_PROB = 1e-8;     // posterior model probabilities (absolute)
const TOL_MU = 1e-8;       // posterior means, in units of max(|y|, se)
const TOL_BM = 2e-4;       // bayesmeta integrates numerically to about 1e-5 by default
const M = ['H0FE', 'H1FE', 'H0RE', 'H1RE'];
const worst = { log: 0, prob: 0, mu: 0, bm: 0 };

test('fixture is broad', () => {
  assert.ok(fx.cases.length >= 48);
  assert.ok(new Set(fx.cases.map((c) => c.id)).size >= 16);
  assert.ok(fx.cases.filter((c) => c.bayesmeta).length >= 6);
});

for (const c of fx.cases) {
  test(`${c.id} muSD=${c.muSD} tauSD=${c.tauSD} priors=${c.priors.join('/')}`, () => {
    const r = R.analysis(c.yi, c.sei, { muSD: c.muSD, tauSD: c.tauSD, priors: c.priors });
    const scale = Math.max(...c.yi.map(Math.abs), ...c.sei);
    for (const m of M) {
      const d = Math.abs(r.logMarginal[m] - c.logMarginal[m]); worst.log = Math.max(worst.log, d);
      assert.ok(d <= TOL_LOG, `logMarginal.${m}: page ${r.logMarginal[m]} R ${c.logMarginal[m]}`);
    }
    M.forEach((m, i) => {
      const d = Math.abs(r.postProb[m] - c.postProb[i]); worst.prob = Math.max(worst.prob, d);
      assert.ok(d <= TOL_PROB, `postProb.${m}: page ${r.postProb[m]} R ${c.postProb[i]}`);
    });
    for (const q of ['logBfEffect', 'logBfHetero']) {
      const d = Math.abs(r[q] - c[q]); worst.log = Math.max(worst.log, d);
      assert.ok(d <= TOL_LOG, `${q}: page ${r[q]} R ${c[q]}`);
    }
    for (const q of ['muH1FE', 'muH1RE', 'muMA']) {
      const d = Math.abs(r[q] - c[q]) / scale; worst.mu = Math.max(worst.mu, d);
      assert.ok(d <= TOL_MU, `${q}: page ${r[q]} R ${c[q]}`);
    }
    if (c.bayesmeta) {
      const b = c.bayesmeta;
      for (const m of ['H1RE', 'H1FE', 'H0RE']) {
        const d = Math.abs(r.logMarginal[m] - b[m]); worst.bm = Math.max(worst.bm, d);
        assert.ok(d <= TOL_BM, `bayesmeta ${m}: page ${r.logMarginal[m]} bayesmeta ${b[m]}`);
      }
      const d = Math.abs(r.muH1RE - b.muH1RE) / scale; worst.bm = Math.max(worst.bm, d);
      assert.ok(d <= TOL_BM, `bayesmeta E[mu]: page ${r.muH1RE} bayesmeta ${b.muH1RE}`);
    }
  });
}

test('the comparison can fail (a perturbed reference is rejected)', () => {
  const c = fx.cases[0];
  const r = R.analysis(c.yi, c.sei, { muSD: c.muSD, tauSD: c.tauSD, priors: c.priors });
  assert.ok(Math.abs(r.logMarginal.H1RE - (c.logMarginal.H1RE + 1e-6)) > TOL_LOG);
});

test('summary', () => {
  console.log(`robma vs R: log marginal likelihoods / log BF abs ${worst.log.toExponential(2)}; model probabilities abs ${worst.prob.toExponential(2)}; posterior means ${worst.mu.toExponential(2)} of scale; bayesmeta ${worst.bm.toExponential(2)}`);
});
