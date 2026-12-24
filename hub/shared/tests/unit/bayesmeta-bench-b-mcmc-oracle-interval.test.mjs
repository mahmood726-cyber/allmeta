// bayesian-mcmc: the "2.5%" and "97.5%" rows of tests/fixtures/mcmc-oracle.json.
//
// The page reports equal-tailed limits (the 2.5% and 97.5% order statistics of the draws) and
// hub/shared/tests/bayesian-mcmc-parity.spec.mjs compares them with oracle.mu.lo / oracle.mu.hi under the labels
// "mu 2.5%" and "mu 97.5%". The oracle was written from bayesmeta's summary table, whose default interval is the
// SHORTEST 95% interval, not the equal-tailed one: mu 0.0581 to 0.4430 (shortest) for 0.0644 to 0.4498
// (equal-tailed), and tau 0 to 0.3706 for 0.0133 to 0.4393. The comparison passed only because its band is 0.02.
// Truth here: independent Gauss-Legendre quadrature in log tau (base R, no bayesmeta; webR R 4.5.1) of the page's
// model, mu ~ N(0, 1000^2), tau ~ half-normal(0.5). bayesmeta's own qposterior() agrees with it to 2e-4 for mu
// (its documented grid approximation) and to 1e-12 for tau (bayesian-mcmc-r-validation.json, case "example").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../../../..');
const O = JSON.parse(fs.readFileSync(path.join(root, 'bayesian-mcmc/tests/fixtures/mcmc-oracle.json'), 'utf8'));
const EXACT = { mu: { lo: 0.0644036304392, hi: 0.4497819372107, median: 0.233560156476, mean: 0.239879402166, sd: 0.0962278179797 },
  tau: { lo: 0.0133132943826, hi: 0.4392541723233, median: 0.145013893279, mean: 0.164975620844, sd: 0.110452805444 } };

test('mcmc-oracle.json: lo and hi are the equal-tailed 2.5% and 97.5% quantiles the page reports', () => {
  for (const q of ['mu', 'tau']) for (const s of ['lo', 'hi'])
    assert.ok(Math.abs(O[q][s] - EXACT[q][s]) < 5e-4, `${q}.${s}: oracle ${O[q][s]}, equal-tailed quantile ${EXACT[q][s]}`);
  assert.ok(O.tau.lo > 0, 'a 2.5% quantile of tau is above 0 (0 is the lower end of the shortest interval)');
});

test('mcmc-oracle.json: mean, SD and median agree with the independent quadrature', () => {
  for (const q of ['mu', 'tau']) for (const s of ['mean', 'sd', 'median'])
    assert.ok(Math.abs(O[q][s] - EXACT[q][s]) < 5e-5, `${q}.${s}: oracle ${O[q][s]}, quadrature ${EXACT[q][s]}`);
});

test('the page sampler (seed and settings of the parity spec) is nearer the equal-tailed limits than the shortest ones', () => {
  const html = fs.readFileSync(path.join(root, 'bayesian-mcmc/index.html'), 'utf8');
  const a = html.indexOf('function mulberry32'), b = html.indexOf('function fmt(');
  const ctx = { Math, Date, Number, Array }; vm.createContext(ctx);
  vm.runInContext(html.slice(a, b) + '\nthis.gibbs=gibbs;this.summary=summary;', ctx);
  const chains = [0, 1].map((c) => ctx.gibbs(O.studies, 15000, 3000, O.tauPrior, (12345 + c * 0x9E3779B1) >>> 0));
  const mu = ctx.summary(chains.flatMap((c) => c.mu)), tau = ctx.summary(chains.flatMap((c) => c.tau));
  const SHORTEST = { mu: { lo: 0.058111403302, hi: 0.44302186283 }, tau: { lo: 0, hi: 0.37061769709 } };   // bayesmeta 3.5 summary, default interval type
  for (const [name, s] of [['mu', mu], ['tau', tau]]) for (const e of ['lo', 'hi']) {
    assert.ok(Math.abs(s[e] - EXACT[name][e]) < 0.01, `${name} ${e}: page ${s[e]}, equal-tailed ${EXACT[name][e]}`);
    assert.ok(Math.abs(s[e] - EXACT[name][e]) < Math.abs(s[e] - SHORTEST[name][e]), `${name} ${e}: page ${s[e]} is nearer the shortest-interval end`);
  }
});
