// bayesian-mcmc: the page's Gibbs / Metropolis sampler against the exact posterior.
//
// Reference: bayesian-mcmc-r-validation.R -> bayesian-mcmc-r-validation.json. bayesmeta 3.5 (Roever 2020)
// integrates the same model (mu ~ N(0, 1000^2), tau ~ half-normal(scale)) numerically, so its posterior
// summaries carry no Monte Carlo error. The page's draws (the functions are read out of
// bayesian-mcmc/index.html, not copied; 4 chains x 20,000 kept draws, fixed seeds) must agree with them
// within 5 Monte Carlo standard errors:
//   mean:      sd / sqrt(ESS)
//   sd:        sd / sqrt(2 ESS)        (normal-theory value; a guide, hence the wide 5 SE band)
//   quantile:  sqrt(p (1 - p) / ESS) / density(quantile)
// ESS is the page's own effective sample size of the pooled chains. The predictive draws are made as on
// the page (mu + N(0, tau)) and use the smaller of the two ESS values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, '../../../../bayesian-mcmc/index.html'), 'utf8');
const a = html.indexOf('function mulberry32'), b = html.indexOf('function fmt(');
assert.ok(a > 0 && b > a, 'sampler functions not found in bayesian-mcmc/index.html');
const ctx = { Math, Date, Number, Array };
vm.createContext(ctx);
vm.runInContext(html.slice(a, b) + '\nthis.gibbs=gibbs;this.summary=summary;this.ess=ess;this.makeRng=makeRng;', ctx);
const R = JSON.parse(fs.readFileSync(path.join(here, 'bayesian-mcmc-r-validation.json'), 'utf8'));

const Z_MAX = 5, ITER = 20000, BURN = 2000, CHAINS = 4, SEED = 20261215;

test('reference file: 13 cases from bayesmeta', () => {
  assert.equal(R.cases.length, 13);
  assert.match(R.reference, /^bayesmeta 3\.5/);
});

for (const c of R.cases) {
  test(`${c.id} (k = ${c.te.length}, tau prior scale ${c.tauPrior}): draws agree with the exact posterior within ${Z_MAX} MC standard errors`, () => {
    const rows = c.te.map((te, i) => ({ te, se: c.se[i] }));
    const chains = [];
    for (let k = 0; k < CHAINS; k++) chains.push(ctx.gibbs(rows, ITER, BURN, c.tauPrior, (SEED + k * 0x9E3779B1) >>> 0));
    const mu = chains.flatMap((x) => x.mu), tau = chains.flatMap((x) => x.tau);
    assert.equal(mu.length, CHAINS * ITER);
    const rng = ctx.makeRng(SEED ^ 0x2545F491);
    const pred = mu.map((m, i) => m + rng.norm(0, tau[i]));
    const essMu = ctx.ess(mu), essTau = ctx.ess(tau);
    assert.ok(essMu >= 400 && essTau >= 400, `ESS too small for a comparison (mu ${essMu}, tau ${essTau})`);
    for (const [name, draws, ess] of [['mu', mu, essMu], ['tau', tau, essTau], ['pred', pred, Math.min(essMu, essTau)]]) {
      const s = ctx.summary(draws), ref = c[name];
      const z = (got, want, se, what) => {
        const v = (got - want) / se;
        assert.ok(Math.abs(v) <= Z_MAX, `${c.id} ${name} ${what}: page ${got}, exact ${want}, ${v.toFixed(2)} MC standard errors (ESS ${Math.round(ess)})`);
      };
      z(s.mean, ref.mean, ref.sd / Math.sqrt(ess), 'mean');
      z(s.sd, ref.sd, ref.sd / Math.sqrt(2 * ess), 'sd');
      [s.lo, s.median, s.hi].forEach((q, i) => {
        const p = R.p[i];
        z(q, ref.q[i], Math.sqrt(p * (1 - p) / ess) / ref.dens[i], `${100 * p}% quantile`);
      });
    }
  });
}

test('the comparison can fail: draws from a sampler with the wrong tau prior are rejected', () => {
  // Same data, but sampled with a half-normal scale ten times too small: tau must then disagree with the reference.
  const c = R.cases.find((x) => x.id === 'heterogeneous');
  const rows = c.te.map((te, i) => ({ te, se: c.se[i] }));
  const ch = ctx.gibbs(rows, ITER, BURN, c.tauPrior / 10, SEED);
  const s = ctx.summary(ch.tau), ess = ctx.ess(ch.tau);
  assert.ok(Math.abs(s.mean - c.tau.mean) / (c.tau.sd / Math.sqrt(ess)) > Z_MAX);
});
