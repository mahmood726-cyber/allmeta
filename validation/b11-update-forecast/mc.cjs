// Seeded Monte Carlo for shared/living-forecast.js.
// One replication: simulate k trials (y_i ~ N(mu0, v_i + tau2)), pool them, forecast P(updated pool significant) for
// one new trial of variance v_new, then simulate that trial (theta ~ N(mu0, tau2), y ~ N(theta, v_new)), re-pool k+1
// trials and record whether the re-pool is significant. Because the forecast p_r is a probability, I_r - p_r has mean
// zero if the forecast is exact; the mean difference and its paired Monte Carlo SE are reported.
//   truth "fixed" (default; mu0 fixed, a frequentist simulation: the forecast is a flat-prior posterior-predictive
//   probability, so at one fixed mu0 it is NOT exactly calibrated: this is the plug-in deviation to report),
//   truth "posterior" (mu ~ N(mu_hat, se^2) drawn after the first-stage fit: checks the derivation with an independent
//   re-pool) and truth "flat" (mu0 ~ Uniform(-1.5, 1.5) per replication: calibrated on average under a wide flat prior).
//   estimator "known": tau2 fixed at its true value in both pools and in the forecast (tests the derivation itself);
//   "DL" | "REML" | "PM": tau2 estimated by that estimator in the first pool (plug-in) and RE-estimated in the update.
"use strict";
const core = require("../../shared/ma-core.js");
const LF = require("../../shared/living-forecast.js");
const G = [0.6, 1, 1.7, 0.8, 1.3, 1.0, 0.7, 1.5];   // fixed design: v_i = vTyp * G[i % 8]
const Z975 = core._qnorm(0.975);

function rng(seed) {   // mulberry32 + Box-Muller
  let a = seed >>> 0, spare = null;
  const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const norm = () => { if (spare !== null) { const s = spare; spare = null; return s; } let x = 0; while (x === 0) x = u(); const y = u(); const r = Math.sqrt(-2 * Math.log(x)); spare = r * Math.sin(2 * Math.PI * y); return r * Math.cos(2 * Math.PI * y); };
  norm.unif = u;
  return norm;
}

function design(k, vTyp) { const vi = []; for (let i = 0; i < k; i++) vi.push(vTyp * G[i % G.length]); return vi; }

function runCell(c) {
  const mu0 = c.mu0 == null ? 0.2 : c.mu0, vTyp = c.vTyp == null ? 0.04 : c.vTyp, reps = c.reps, est = c.estimator;
  const vi = design(c.k, vTyp), typ = LF.typicalVariance(vi), vNew = typ / c.mult;
  const rnd = rng(c.seed * 1000003 + c.k * 101 + Math.round(c.tau2 * 1e4) * 7 + Math.round(c.mult * 100) * 13);
  let sumP = 0, sumI = 0, sumD = 0, sumD2 = 0, zeroTau = 0, sumBias = 0;
  const bins = Array.from({ length: 10 }, () => ({ n: 0, p: 0, i: 0 }));
  const truth = c.truth || "fixed";
  for (let r = 0; r < reps; r++) {
    const m0r = truth === "flat" ? (2 * rnd.unif() - 1) * 1.5 : mu0;
    const yi = vi.map(v => m0r + Math.sqrt(v + c.tau2) * rnd());
    const pool = (y, v) => est === "known" ? core.pool(y, v, { method: "DL", tau2: c.tau2 }) : core.pool(y, v, { method: est });
    const f = pool(yi, vi);
    if (f.tau2 === 0) zeroTau++;
    const p = LF.forecast({ mu: f.mu, se: f.se, tau2: f.tau2, k: c.k }, { v: vNew }, { type: "significance" }).p_event;
    const mTrue = truth === "posterior" ? f.mu + f.se * rnd() : m0r;
    const yNew = mTrue + Math.sqrt(truth === "posterior" ? f.tau2 : c.tau2) * rnd() + Math.sqrt(vNew) * rnd();
    const u = pool(yi.concat([yNew]), vi.concat([vNew]));
    const I = Math.abs(u.mu) / u.se >= Z975 ? 1 : 0;
    sumP += p; sumI += I; const d = I - p; sumD += d; sumD2 += d * d;
    const b = bins[Math.min(9, Math.floor(p * 10))]; b.n++; b.p += p; b.i += I;
  }
  const diff = sumD / reps, varD = Math.max(0, (sumD2 - reps * diff * diff) / (reps - 1));
  return { k: c.k, tau2: c.tau2, mult: c.mult, estimator: est, truth, reps, v_new: vNew,
    predicted: sumP / reps, empirical: sumI / reps, diff, mcse: Math.sqrt(varD / reps), frac_tau2_zero: zeroTau / reps,
    calibration: bins.map((b, i) => b.n ? { bin: i / 10, n: b.n, mean_p: b.p / b.n, freq: b.i / b.n } : null).filter(Boolean) };
}

module.exports = { runCell, rng, design };
