// bayesian-mcmc (pairwise random-effects meta-analysis by MCMC): the answer must not depend on the unit of the outcome,
// and a uniform prior for tau must be sampled inside its limits.
// Class: prior or starting value fixed in absolute units (23 Dec audit of NMA packages: gemtc G02 prior scale differs
// with the unit, BUGSnet B07/B08 prior tied to the time unit). Two faults of that class on this page before the fix:
//  1. mu ~ N(0, 1000^2) whatever the unit. Effects x 1000 moved the pooled mean by 1.7%; x 100,000 took it to 0.2%
//     of its size (posterior mean 0.001 instead of 0.50 on the original scale), R-hat 1.00.
//  2. tau started at max(0.1, spread of the effects). With a uniform(0, U) prior and a start at or above U no proposal
//     could be accepted: tau stayed at its start, ABOVE the prior's upper limit, acceptance 0%, R-hat 1.00.
// The functions are read out of bayesian-mcmc/index.html, not copied.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from './helpers/page-vm.mjs';
const page = loadPage('bayesian-mcmc/index.html', { shared: ['shared/upper-tail.js'], pick: s => s.includes('function gibbs(') });
const BASE = [[0.5, 0.2], [0.3, 0.25], [0.8, 0.3], [0.45, 0.15], [0.6, 0.22]];
const fit = (k, scale, priorType) => page.ctx.__almMCMC(BASE.map(([t, s]) => ({ te: t * k, se: s * k })), { chains: 4, seed: 1, iter: 20000, burn: 3000, tauPrior: scale * k, priorType });

test('rescaling the outcome (and the tau prior with it) only rescales mu and tau', () => {
  for (const priorType of ['halfnormal', 'halfcauchy', 'uniform']) {
    const ref = fit(1, 0.5, priorType);
    for (const k of [1000, 1e5, 1e-4]) {
      const r = fit(k, 0.5, priorType);
      const mcse = 5 * Math.hypot(ref.mu.sd / Math.sqrt(ref.essMu), r.mu.sd / k / Math.sqrt(r.essMu));
      assert.ok(Math.abs(r.mu.mean / k - ref.mu.mean) < mcse, `${priorType} x${k}: mu ${r.mu.mean / k} vs ${ref.mu.mean}`);
      assert.ok(Math.abs(r.mu.sd / k / ref.mu.sd - 1) < 0.05, `${priorType} x${k}: sd of mu ${r.mu.sd / k} vs ${ref.mu.sd}`);
      assert.ok(Math.abs(r.tau.mean / k / ref.tau.mean - 1) < 0.08, `${priorType} x${k}: tau ${r.tau.mean / k} vs ${ref.tau.mean}`);
      assert.ok(r.acceptance > 0.1, `${priorType} x${k}: acceptance ${r.acceptance}`);
    }
  }
});

test('uniform(0, U) prior: every draw of tau lies inside the prior, whatever U', () => {
  for (const U of [1, 0.3, 0.15, 0.1, 0.05, 0.01]) {
    const r = fit(1, U, 'uniform');
    assert.ok(r.tau.hi <= U && r.tau.mean < U, `U = ${U}: tau mean ${r.tau.mean}, 97.5% point ${r.tau.hi}`);
    assert.ok(r.acceptance > 0.1, `U = ${U}: acceptance ${r.acceptance}`);
    assert.ok(Math.abs(r.rhatTau - 1) < 0.02, `U = ${U}: R-hat of tau ${r.rhatTau}`);
  }
});

test('the R check replays the same start and the same prior for mu', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../../../../bayesian-mcmc/r-check.js', import.meta.url), 'utf8');
  assert.match(src, /if \(priorType == \\"uniform\\" && tau >= tauPrior\) tau <- tauPrior \/ 2/);
  assert.match(src, /muSD <- 1e3 \* max\(1, abs\(te\), se\)/);
  assert.match(src, /mu\.prior\.sd = 1e3 \* max\(1, abs\(te\), se\)/);
  assert.doesNotMatch(src, /1e3\^2/);
});
