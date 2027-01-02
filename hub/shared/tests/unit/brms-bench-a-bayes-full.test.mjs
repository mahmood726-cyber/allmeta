// brms bench, lane A: bayesian-ma full Bayesian panel (bayes-full.js) against fault classes of the 24 Dec audit
// of brms 2.24.2 (register: brms_register.csv; brms itself was not run here). Pins for classes the panel does
// not show ON THESE INPUTS. Reference values are brute-force integrals written out below, not R.
//   C002  a marginal likelihood summed on the probability scale underflows (here: log-sum-exp throughout)
//   C011  known standard errors left out (here: the predictive is for a new study's true effect, and its
//         variance is that of mu plus E[tau^2]; study-level quantities use each study's own SE)
//   C023  results that depend on the unit of the outcome when the prior is given in that unit
//   numeric helpers: k = 1, equal effects (tau = 0 boundary), Bayes factors beyond double range
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const BF = require(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../../bayesian-ma/bayes-full.js'));
const DATA = [[0.25, 0.08], [0.18, 0.10], [0.40, 0.15], [0.30, 0.09], [0.12, 0.07]];
const close = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= rel * Math.abs(want), `${what}: ${got} vs ${want}`);

// Brute force for half-normal(ps) on tau and N(m0, s0^2) on mu: trapezoid over tau on [0, 12 ps] (the prior mass
// beyond is 1e-33), mu integrated in closed form. Returns log p(y), E[tau], E[mu], E[tau^2], Var(mu).
function brute(y, se, ps, m0, s0, N = 200000) {
  const k = y.length, h = 12 * ps / N, rows = [];
  let mx = -Infinity;
  for (let j = 0; j <= N; j++) {
    const t = j * h, w = (j === 0 || j === N) ? h / 2 : h;
    let A = 1 / (s0 * s0), B = m0 / (s0 * s0), ll = 0;
    for (let i = 0; i < k; i++) { const V = se[i] ** 2 + t * t; A += 1 / V; B += y[i] / V; }
    const m = B / A;
    for (let i = 0; i < k; i++) { const V = se[i] ** 2 + t * t; ll -= 0.5 * (Math.log(2 * Math.PI * V) + (y[i] - m) ** 2 / V); }
    ll += -0.5 * (Math.log(2 * Math.PI * s0 * s0) + (m - m0) ** 2 / (s0 * s0)) + 0.5 * Math.log(2 * Math.PI / A);
    const lp = ll + Math.log(2 / (ps * Math.sqrt(2 * Math.PI))) - 0.5 * (t / ps) ** 2;
    rows.push([lp, w, t, m, 1 / A]);
    if (lp > mx) mx = lp;
  }
  let Z = 0, et = 0, em = 0, et2 = 0, em2 = 0;
  for (const [lp, w, t, m, v] of rows) { const e = Math.exp(lp - mx) * w; Z += e; et += e * t; em += e * m; et2 += e * t * t; em2 += e * (v + m * m); }
  return { logml: mx + Math.log(Z), tau: et / Z, mu: em / Z, tau2: et2 / Z, varMu: em2 / Z - (em / Z) ** 2 };
}
const opts = (s) => ({ tauPrior: { type: 'halfnormal', scale: 0.5 * s }, muPrior: { type: 'normal', mean: 0, sd: 4 * s } });
const fitAt = (s) => BF.fit(DATA.map(([y, se]) => ({ est: y * s, se: se * s })), opts(s));

test('C002/marginal likelihood: log p(y), E[mu], E[tau] agree with a brute-force integral', () => {
  const f = fitAt(1), b = brute(DATA.map((r) => r[0]), DATA.map((r) => r[1]), 0.5, 0, 4);
  close(f.logml, b.logml, 1e-9, 'log marginal likelihood');
  close(f.mu.mean, b.mu, 1e-9, 'E[mu]');
  close(f.tau.mean, b.tau, 1e-7, 'E[tau]');
  close(f.mu.sd, Math.sqrt(b.varMu), 1e-7, 'SD(mu)');
});

test('C002: a study 60 standard errors from the others: the log marginal likelihood is finite and right, the Bayes factor is reported on the log scale', () => {
  const y = [0, 60, 0.1], se = [1, 1, 1];
  const f = BF.fit(y.map((v, i) => ({ est: v, se: se[i] })), opts(1)), b = brute(y, se, 0.5, 0, 4);
  assert.ok(Number.isFinite(f.logml));
  close(f.logml, b.logml, 1e-6, 'log marginal likelihood');   // brute force stops at tau = 6
  assert.ok(Number.isFinite(f.log_bf_tau0) && f.log_bf_tau0 < -1000, String(f.log_bf_tau0));
  assert.equal(f.bf_tau0, 0);                                 // exp() underflows; the log is what the page prints from
  assert.match(BF.fmtBF(f.log_bf_tau0), /^\d\.\d{3}e-\d+$/);
});

test('C011: the predictive variance is Var(mu) + E[tau^2] (a new study\'s true effect; no sampling SE is dropped or invented)', () => {
  const f = fitAt(1), b = brute(DATA.map((r) => r[0]), DATA.map((r) => r[1]), 0.5, 0, 4);
  close(f.pred.sd ** 2, b.varMu + b.tau2, 1e-6, 'Var(theta new)');
  assert.ok(f.pred.sd > f.mu.sd);
  // each study's own effect: never more uncertain than its own SE, never less than mu's contribution allows
  f.shrink.forEach((s, i) => assert.ok(s.sd < DATA[i][1] && s.sd > 0, `study ${i + 1}: SD ${s.sd}, SE ${DATA[i][1]}`));
});

test('C023: with the priors given in the unit of the outcome, every summary scales exactly with the unit (1e-6 to 1e12)', () => {
  const ref = fitAt(1);
  for (const s of [1e-6, 1e-3, 1e3, 1e6, 1e12]) {
    const f = fitAt(s);
    for (const [q, keys] of [['mu', ['mean', 'sd', 'median', 'lower', 'upper', 'slower', 'supper']], ['pred', ['mean', 'sd', 'lower', 'upper']], ['tau', ['mean', 'sd', 'median', 'lower', 'upper', 'supper']]])
      for (const key of keys) close(f[q][key] / s, ref[q][key], 1e-9, `${q}.${key} at unit ${s}`);
    close(f.logml + DATA.length * Math.log(s), ref.logml, 1e-10, `log p(y) + k log(unit) at unit ${s}`);
    close(f.log_bf_tau0, ref.log_bf_tau0, 1e-9, `log BF(tau = 0) at unit ${s}`);
    close(f.log_bf_mu0, ref.log_bf_mu0, 1e-9, `log BF(mu = 0) at unit ${s}`);
  }
});

test('edges: one study, equal effects, two studies far apart', () => {
  const one = BF.fit([{ est: 0.3, se: 0.1 }], { tauPrior: { type: 'halfnormal', scale: 0.5 } });
  close(one.mu.mean, 0.3, 1e-12, 'k = 1 mean');
  close(one.tau.mean, 0.5 * Math.sqrt(2 / Math.PI), 1e-9, 'k = 1: the posterior of tau is its prior');
  close(one.mu.sd, Math.sqrt(0.01 + 0.25), 1e-9, 'k = 1: Var(mu) = se^2 + E[tau^2]');
  assert.ok(one.warnings.some((w) => /k = 1/.test(w)));
  const eq = BF.fit([0.3, 0.3, 0.3].map((est) => ({ est, se: 0.1 })), {});
  assert.equal(eq.tau.mode, 0);
  close(eq.mu.mean, 0.3, 1e-12, 'equal effects mean');
  const far = BF.fit([{ est: 0, se: 1e-3 }, { est: 600, se: 1e-3 }], opts(1));
  assert.ok(Number.isFinite(far.logml) && Number.isFinite(far.log_bf_tau0) && far.log_bf_tau0 < -1e9);
  assert.ok(far.tau.mean > 5);
});
