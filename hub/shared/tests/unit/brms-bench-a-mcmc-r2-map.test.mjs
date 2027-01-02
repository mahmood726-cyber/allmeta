// brms bench, lane A: bayesian-mcmc, meta-regression (R^2), reverse-bayes and the mapriors MAP engine against
// fault classes of the 24 Dec audit of brms (brms was not run here). Pins for what these pages do not show ON
// THESE INPUTS; the faults that were shared are in draft PRs #1522, #1599, #1603 and #1606.
//   C011  R^2 of a model with known standard errors reported as exactly 1 (meta-regression: R^2 is the share of
//         the between-study variance explained, 1 - tau^2(model) / tau^2(null), between 0 and 1)
//   C013  two quantities of one summary taken from different subsets of the draws (bayesian-mcmc: the predictive
//         draw i uses mu[i] and tau[i] of the same iteration; every summary uses every kept draw)
//   C023  unit of the outcome (bayesian-mcmc at small units; reverse-bayes; MAP engine)
//   summaries: quantiles of few draws, ESS of a constant chain
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadPage } from './p08-meta-regression-harness.mjs';
import { loadEngine } from './mapriors-r-validation-engine.mjs';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const close = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= rel * Math.abs(want), `${what}: ${got} vs ${want}`);

// ---- bayesian-mcmc (functions read out of the page) ----
const html = fs.readFileSync(path.join(root, 'bayesian-mcmc/index.html'), 'utf8');
const a = html.indexOf('function mulberry32'), b = html.indexOf('function fmt(');
const ctx = { Math, Date, Number, Array };
vm.createContext(ctx);
vm.runInContext(html.slice(a, b) + '\nthis.gibbs=gibbs;this.summary=summary;this.ess=ess;this.makeRng=makeRng;', ctx);
const BF = require(path.join(root, 'bayesian-ma/bayes-full.js'));
const ROWS = [[0.25, 0.08], [0.18, 0.10], [0.40, 0.15], [0.30, 0.09], [0.12, 0.07], [0.22, 0.08], [0.32, 0.12], [0.45, 0.17], [0.28, 0.10]];

test('bayesian-mcmc C013: kept draws of mu, tau and every theta have one length, and the page pairs draw i of mu with draw i of tau', () => {
  const c = ctx.gibbs(ROWS.map(([te, se]) => ({ te, se })), 3000, 1000, 1, 11, 'halfnormal');
  assert.equal(c.mu.length, 3000);
  assert.equal(c.tau.length, 3000);
  c.theta.forEach((t) => assert.equal(t.length, 3000));
  assert.match(html, /const predSamples = muAll\.map\(\(m, i\) => m \+ predRng\.norm\(0, tauAll\[i\]\)\);/);
  assert.match(html, /const muAll = chains\.flatMap\(c => c\.mu\);\s*const tauAll = chains\.flatMap\(c => c\.tau\);/);
});

for (const s of [1e-6, 1e-3, 1]) {
  test(`bayesian-mcmc C023: outcome in units of ${s} (tau prior scale moved with it): mean of mu and of tau within 5 Monte Carlo SE of the exact posterior`, () => {
    const rows = ROWS.map(([te, se]) => ({ te: te * s, se: se * s }));
    const chains = [0, 1, 2, 3].map((k) => ctx.gibbs(rows, 20000, 2000, s, (20261224 + k * 0x9E3779B1) >>> 0, 'halfnormal'));
    const mu = chains.flatMap((c) => c.mu), tau = chains.flatMap((c) => c.tau);
    const ex = BF.fit(rows.map((r) => ({ est: r.te, se: r.se })), { tauPrior: { type: 'halfnormal', scale: s }, muPrior: { type: 'normal', mean: 0, sd: 1000 } });
    const em = ctx.ess(mu), et = ctx.ess(tau);
    assert.ok(em >= 400 && et >= 400, `ESS mu ${em}, tau ${et}`);
    const zm = (ctx.summary(mu).mean - ex.mu.mean) / (ex.mu.sd / Math.sqrt(em)), zt = (ctx.summary(tau).mean - ex.tau.mean) / (ex.tau.sd / Math.sqrt(et));
    assert.ok(Math.abs(zm) <= 5, `mu: ${ctx.summary(mu).mean / s} vs ${ex.mu.mean / s} per unit (${zm.toFixed(2)} MC SE)`);
    assert.ok(Math.abs(zt) <= 5, `tau: ${ctx.summary(tau).mean / s} vs ${ex.tau.mean / s} per unit (${zt.toFixed(2)} MC SE)`);
  });
}

test('bayesian-mcmc summaries: quantiles of two draws interpolate (R type 7); the median of an even count is the midpoint', () => {
  const s2 = ctx.summary([1, 2]);
  close(s2.lo, 1.025, 1e-12, '2.5% of {1, 2}');
  close(s2.hi, 1.975, 1e-12, '97.5% of {1, 2}');
  assert.equal(ctx.summary([4, 1, 3, 2]).median, 2.5);
  close(ctx.summary([1, 2, 3, 4, 5]).sd, Math.sqrt(2.5), 1e-12, 'SD with n - 1');
});

// ---- meta-regression R^2 ----
const page = loadPage();
test('meta-regression C011: R^2 is the share of tau^2 explained: between 0 and 1, and below 1 while residual heterogeneity remains', () => {
  const c = { yi: [0.10, 0.35, 0.42, 0.80, 0.75, 1.20, 1.05, 1.60], se: [0.10, 0.12, 0.10, 0.15, 0.10, 0.12, 0.10, 0.15], x: [1, 2, 3, 4, 5, 6, 7, 8] };
  const r = page(c);
  assert.ok(r.fitted.tau2 > 0, `residual tau2 ${r.fitted.tau2}`);
  assert.ok(r.result.R2_tau2 > 0.5 && r.result.R2_tau2 < 1, `R2 ${r.result.R2_tau2}`);
  close(r.result.R2_tau2, 1 - r.fitted.tau2 / r.result.tau2Null, 1e-12, 'R2 = 1 - tau2 / tau2(null)');
});
test('meta-regression C011: a moderator that explains nothing gives R^2 = 0, never a negative value; no heterogeneity at all gives 0, not 1', () => {
  const none = page({ yi: [0.9, 0.1, 0.7, 0.2, 0.8, 0.15, 0.75, 0.1], se: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1], x: [1, 1, -1, -1, -1, -1, 1, 1] });
  assert.ok(none.result.R2_tau2 >= 0 && none.result.R2_tau2 < 0.2, `R2 ${none.result.R2_tau2}`);
  const homog = page({ yi: [0.30, 0.31, 0.29, 0.30, 0.31, 0.29], se: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2], x: [1, 2, 3, 4, 5, 6] });
  assert.equal(homog.result.R2_tau2, 0);
});
test('meta-regression C011/C023: R^2 does not change with the unit of the outcome or of the moderator', () => {
  const c = { yi: [0.10, 0.35, 0.42, 0.80, 0.75, 1.20, 1.05, 1.60], se: [0.10, 0.12, 0.10, 0.15, 0.10, 0.12, 0.10, 0.15], x: [1, 2, 3, 4, 5, 6, 7, 8] };
  const ref = page(c).result.R2_tau2;
  for (const s of [1e-3, 1e3]) {
    close(page({ yi: c.yi.map((v) => v * s), se: c.se.map((v) => v * s), x: c.x }).result.R2_tau2, ref, 1e-6, `outcome unit ${s}`);
    close(page({ yi: c.yi, se: c.se, x: c.x.map((v) => v * s) }).result.R2_tau2, ref, 1e-6, `moderator unit ${s}`);
  }
});

// ---- reverse-bayes ----
const rb = { console }; rb.globalThis = rb; rb.window = rb; vm.createContext(rb);
vm.runInContext(fs.readFileSync(path.join(root, 'shared/reverse-bayes.js'), 'utf8'), rb);
test('reverse-bayes C023: z and p do not change with the unit (1e-6 to 1e6); the sign of the effect does not change p', () => {
  const ref = rb.AlmReverseBayes.analyze(0.5, 0.2, { alpha: 0.05 });
  for (const s of [1e-6, 1e6, -1]) {
    const r = rb.AlmReverseBayes.analyze(0.5 * s, 0.2 * Math.abs(s), { alpha: 0.05 });
    close(Math.abs(r.z), ref.z, 1e-12, `z at unit ${s}`);
    close(r.pObs, ref.pObs, 1e-12, `p at unit ${s}`);
  }
});

// ---- mapriors MAP engine ----
const E = loadEngine();
test('mapriors MAPEngine C023: with priors given in the unit of the outcome the MAP prior scales exactly with the unit (1e-3 to 1e6)', () => {
  const fit = (s) => E.gMAP({ family: 'normal', data: [[1, 0.5], [1.4, 0.3], [0.2, 0.4]].map(([y, se]) => ({ y: y * s, se: se * s })), tauScale: 0.5 * s, betaMean: 0, betaSD: 10 * s, sigma: s });
  const ref = fit(1);
  for (const s of [1e-3, 1e3, 1e6]) {
    const r = fit(s);
    for (const key of ['mean', 'sd', 'q2_5', 'q50', 'q97_5']) close(r.predictive[key] / s, ref.predictive[key], 1e-9, `predictive.${key} at unit ${s}`);
    close(r.beta.mean / s, ref.beta.mean, 1e-9, `beta mean at unit ${s}`);
    close(r.tau.mean / s, ref.tau.mean, 1e-9, `tau mean at unit ${s}`);
  }
});
test('mapriors MAPEngine C011: the MAP predictive SD is above the SD of the population mean (tau is in it)', () => {
  const r = E.gMAP({ family: 'normal', data: [[1, 0.5], [1.4, 0.3], [0.2, 0.4]].map(([y, se]) => ({ y, se })), tauScale: 0.5, betaMean: 0, betaSD: 10, sigma: 1 });
  assert.ok(r.predictive.sd > r.beta.sd, `${r.predictive.sd} vs ${r.beta.sd}`);
});
