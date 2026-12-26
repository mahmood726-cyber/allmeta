// Pins: the Bayesian pages do not show the faults found in metaBMA 0.6.9 on these inputs (R package fault bench, 26 Dec 2026).
// Reference values (rbug-metabma-reference.json, made by rbug-metabma-reference.R) are dense-grid quadratures in base R with
// the effect integrated in closed form; they are not metaBMA output, because metaBMA is wrong or refuses on several cases.
//   M1  small units (risk differences, SEs 0.0005 to 0.005): the integrals start from a grid of unit width at 0 and miss the
//       peak, without a warning. Fixed effect, case "rd" below, default prior: BF10 2.9e-11 where the value is 0.022;
//       other sets: posterior SD 0.05 to 4.5 times its value
//   M2  tau summaries 7% off, without a warning, when the data and the priors are in units 100 times larger
//   M3  NA or 1e108 for a posterior mean far from zero compared with its SE
//   M4  inclusion Bayes factor Inf above about 1e16, and NaN when every log marginal likelihood is below -745 or above 709
//   M5  a model whose name contains "H1" changes the averaged estimate
//   M6  the parameters of a prior given by name in another order are used by position
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const BF = require('../../../../bayesian-ma/bayes-full.js');
const RoBMA = require('../../../../shared/robma.js');
const BMA = require('../../../../shared/bma-tau.js');
const PS = require('../../../../shared/prior-sensitivity.js');
const R = JSON.parse(readFileSync(new URL('./rbug-metabma-reference.json', import.meta.url), 'utf8'));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b} (tolerance ${tol})`);
const lse = (v) => { const m = Math.max(...v); return m + Math.log(v.reduce((s, x) => s + Math.exp(x - m), 0)); };

const full = (c, u = 1, o = {}) => BF.fit(c.y.map((y, i) => ({ label: 'S' + i, est: y * u, se: c.s[i] * u })),
  { tauPrior: { type: 'halfnormal', scale: c.ts * u }, muPrior: { type: 'normal', mean: 0, sd: c.ms * u }, ...o });

for (const [name, c] of Object.entries(R)) {
  test(`bayesian-ma full Bayesian, ${name}: marginal likelihood, mean, SD, limits, tau and study effects against quadrature`, () => {
    const r = full(c);
    near(r.logml, c.logml[3], 1e-5, 'log marginal likelihood');
    near(r.log_bf_mu0, c.logml[2] - c.logml[3], 1e-5, 'log BF for mu = 0');
    for (const [a, b, w] of [[r.mu.mean, c.mu, 'mean'], [r.mu.sd, c.sd, 'SD'], [r.mu.lower, c.lo, 'lower'], [r.mu.median, c.med, 'median'], [r.mu.upper, c.hi, 'upper']])
      near(a, b, 2e-5 * c.sd[0], 'mu ' + w);
    near(r.tau.mean, c.tmean, 1e-4 * c.tsd[0], 'tau mean');
    near(r.tau.sd, c.tsd, 1e-4 * c.tsd[0], 'tau SD');
    near(r.tau.median, c.tmed, 1e-3 * c.tsd[0], 'tau median');
    r.shrink.forEach((s, i) => near(s.mean, c.theta[i], 1e-4 * c.s[i], 'study effect ' + i));
  });
  test(`robma engine, ${name}: four marginal likelihoods, inclusion Bayes factor with equal and unequal model priors, averaged effect`, () => {
    for (const w of [[1, 1, 1, 1], [2, 2, 1, 1], [1, 3, 5, 2]]) {
      const tot = w.reduce((a, b) => a + b, 0), a = RoBMA.analysis(c.y, c.s, { muSD: c.ms[0] ?? c.ms, tauSD: c.ts[0] ?? c.ts, priors: w.map((x) => x / tot) });
      ['H0FE', 'H1FE', 'H0RE', 'H1RE'].forEach((m, i) => near(a.logMarginal[m], c.logml[i], 1e-5 * Math.max(1, Math.abs(c.logml[i]) * 1e-3), 'log ml ' + m));
      const lp = c.logml.map((l, i) => l + Math.log(w[i])), z = lse(lp), post = lp.map((l) => Math.exp(l - z));
      ['H0FE', 'H1FE', 'H0RE', 'H1RE'].forEach((m, i) => near(a.postProb[m], post[i], 1e-5, 'posterior ' + m));
      near(a.logBfEffect, lse([lp[1], lp[3]]) - lse([lp[0], lp[2]]) - Math.log((w[1] + w[3]) / (w[0] + w[2])), 1e-4, 'log inclusion BF');
      near(a.muMA, post[1] * c.fmean + post[3] * c.mu, 1e-4 * c.sd, 'averaged effect');
    }
  });
}

test('M1, M2: multiplying data and prior scales by u multiplies every summary by u (metaBMA: fixed-effect SD 0.16 of its value at u = 0.01, tau median 11% off at u = 100)', () => {
  const c = R.towels, a = full(c);
  for (const u of [1e-4, 1e-3, 0.01, 0.1, 10, 100, 1e4]) {
    const b = full(c, u);
    for (const q of ['mu', 'tau', 'pred']) for (const f of ['mean', 'sd', 'median', 'lower', 'upper', 'slower', 'supper'])
      near(b[q][f] / u, a[q][f], 1e-6 * a[q].sd, `${q} ${f} at u = ${u}`);
    near(b.log_bf_mu0, a.log_bf_mu0, 1e-8, 'log BF at u = ' + u);
  }
});
test('M1: the posterior SD with a flat effect prior and a tiny tau prior is 1 / sqrt(sum 1/SE^2) (risk differences, SE 0.0014 to 0.0082)', () => {
  const y = [.0038, .0030, .0021, .0025, .0029, -.0012, -.0146], s = [.0020, .0014, .0019, .0017, .0082, .0025, .0076];
  const r = BF.fit(y.map((v, i) => ({ est: v, se: s[i] })), { tauPrior: { type: 'halfnormal', scale: 1e-9 }, muPrior: { type: 'flat' } });
  near(r.mu.sd, 1 / Math.sqrt(s.reduce((a, x) => a + 1 / x / x, 0)), 1e-9, 'SD');
});
test('M4: Bayes factors stay finite on the log scale when they, or every marginal likelihood, leave double precision', () => {
  const y = [1, 1.01, .99, 1.02], s = [.01, .01, .01, .01], a = RoBMA.analysis(y, s, {});
  near(a.logMarginal.H1FE - a.logMarginal.H0FE, R.k4z.logml[1] - R.k4z.logml[0], 1e-3, 'log BF fixed effect');
  assert.ok(a.logMarginal.H0FE < -745 && Number.isFinite(a.logBfEffect) && a.logBfEffect > 5);
  assert.ok(Object.values(a.postProb).every(Number.isFinite));
});
test('M4: posterior probabilities survive when all four log marginal likelihoods are below -745', () => {
  // SE 0.01 and effects spread over -40 to 40: no model fits, exp() of every one is 0
  const y = Array.from({ length: 150 }, (_, i) => -40 + 80 * i / 149), s = y.map(() => .01), a = RoBMA.analysis(y, s, {});
  const l = ['H0FE', 'H1FE', 'H0RE', 'H1RE'].map((m) => a.logMarginal[m]);
  assert.ok(l.every((v) => Number.isFinite(v) && v < -745), l.join(' '));
  const z = lse(l);
  ['H0FE', 'H1FE', 'H0RE', 'H1RE'].forEach((m, i) => near(a.postProb[m], Math.exp(l[i] - z), 1e-12, 'posterior ' + m));
  near(a.logBfEffect, lse([l[1], l[3]]) - lse([l[0], l[2]]), 1e-9, 'log inclusion BF');
});
test('M5: the names of the models do not enter the average across tau priors', () => {
  const v = R.towels.s.map((x) => x * x), pr = [BMA.halfNormal(.5), BMA.halfCauchy(1)];
  const f = (n) => BMA.fit(R.towels.y, v, pr.map((p, i) => ({ name: n[i], prior: p })));
  const a = f(['a', 'b']), b = f(['H1 half-normal', 'H1 half-Cauchy']);
  assert.deepEqual([b.muHat, b.sePost, b.ci_lo, b.ci_hi], [a.muHat, a.sePost, a.ci_lo, a.ci_hi]);
});
test('M6: a prior is read by the names of its parameters, in any order', () => {
  const st = R.towels.y.map((y, i) => ({ est: y, se: R.towels.s[i] }));
  const a = BF.fit(st, { tauPrior: { type: 'lognormal', meanlog: -1, sdlog: .7 } }), b = BF.fit(st, { tauPrior: { sdlog: .7, meanlog: -1, type: 'lognormal' } });
  assert.equal(b.mu.mean, a.mu.mean); assert.equal(b.tau.median, a.tau.median);
});
test('row order does not change the result', () => {
  const c = R.towels, a = full(c), b = full({ ...c, y: [...c.y].reverse(), s: [...c.s].reverse() });
  near(b.mu.mean, a.mu.mean, 1e-10, 'mean'); near(b.shrink[0].mean, a.shrink[c.y.length - 1].mean, 1e-10, 'study effect');
});
for (const [name, c] of Object.entries(R)) test(`prior-sensitivity panel engine (bma-tau-priors page), ${name}: mean, SD and limits against quadrature`, () => {
  const r = PS.fit(c.y, c.s.map((s) => s * s), { family: 'halfNormal', scale: c.ts, mu: { m0: 0, sd: c.ms } });
  assert.equal(r.ok, true);
  for (const [a, b, w] of [[r.mean, c.mu, 'mean'], [r.sd, c.sd, 'SD'], [r.lo, c.lo, 'lower'], [r.hi, c.hi, 'upper']]) near(a, b[0] ?? b, 1e-3 * c.sd[0], w);
});
