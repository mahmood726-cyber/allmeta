'use strict';
// Pre-registered comparisons (VALIDATION_PROTOCOL.md Parts 1-4 and A1/A2). Pure functions of an engine and the fixtures,
// so planted-defects.test.cjs can rerun them on a mutated engine.
const path = require('path');
const fx = (f) => require(path.join(__dirname, 'fixtures', f));
const corpus = fx('corpus.json').corpus;

const PRIORS = {
  P1: { muPrior: { type: 'normal', mean: 0, sd: 10 }, sbPrior: { type: 'halfnormal', scale: 0.5 }, swPrior: { type: 'halfnormal', scale: 0.5 } },
  P2: { muPrior: { type: 'normal', mean: 0, sd: 10 }, sbPrior: { type: 'halfcauchy', scale: 0.5 }, swPrior: { type: 'halfcauchy', scale: 0.5 } },
  P3: { muPrior: { type: 'normal', mean: 0, sd: 1 }, sbPrior: { type: 'halft', df: 3, scale: 1 }, swPrior: { type: 'halft', df: 3, scale: 1 } },
  P4: { muPrior: { type: 'normal', mean: 0, sd: 10 }, sbPrior: { type: 'invgamma', shape: 2, scale: 0.05 }, swPrior: { type: 'invgamma', shape: 2, scale: 0.05 } },
};
// oracle quantity name -> accessor on the app result
const Q = {
  mu_mean: (r) => r.mu.mean, mu_sd: (r) => r.mu.sd, mu_q025: (r) => r.mu.lo, mu_q500: (r) => r.mu.median, mu_q975: (r) => r.mu.hi,
  sb_mean: (r) => r.sigmaBetween.mean, sb_q025: (r) => r.sigmaBetween.lo, sb_q500: (r) => r.sigmaBetween.median, sb_q975: (r) => r.sigmaBetween.hi,
  sw_mean: (r) => r.sigmaWithin.mean, sw_q025: (r) => r.sigmaWithin.lo, sw_q500: (r) => r.sigmaWithin.median, sw_q975: (r) => r.sigmaWithin.hi,
  pnew_q025: (r) => r.predictive.newCluster.lo, pnew_q975: (r) => r.predictive.newCluster.hi,
  pold_q025: (r) => r.predictive.existingCluster.lo, pold_q975: (r) => r.predictive.existingCluster.hi,
  icc_mean: (r) => r.icc.mean, i2b_mean: (r) => r.i2Between.mean,
};

function makeRunner(engine) {
  const cache = new Map();
  return (key) => {
    if (!cache.has(key)) { const [ds, pr] = key.split('_'); cache.set(key, engine.fit(corpus[ds], PRIORS[pr])); }
    return cache.get(key);
  };
}
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));

// Part 1: REML parity vs metafor rma.mv (7 quantities x 6 fits)
function part1(engine, only) {
  const R = fx('exact-oracle.json').reml, out = [];
  for (const ds of ['K', 'A', 'B', 'C', 'S1', 'S2']) {
    if (only && !only.includes(ds)) continue;
    const a = engine.remlPanel(corpus[ds]), r = R[ds];
    const pairs = [['mu', a.mu, r.mu], ['se', a.se, r.se], ['sigma2Between', a.sigma2Between, r.sigma2[0]], ['sigma2Within', a.sigma2Within, r.sigma2[1]],
      ['logLik', a.logLik, r.logLik], ['pi_lo_z', a.piZLo, r.pi[0]], ['pi_hi_z', a.piZHi, r.pi[1]]];
    for (const [q, x, y] of pairs) out.push({ part: 1, fit: ds, q, app: x, ref: y, diff: rel(x, y), tol: 1e-4, pass: Number.isFinite(x) && rel(x, y) <= 1e-4 });
  }
  return out;
}
// Supplementary A2.1: t(k-1) PI vs rma.mv(test="t")
function supplementT(engine, only) {
  const T = fx('t-pi-oracle.json').fits, out = [];
  for (const ds of Object.keys(T)) {
    if (only && !only.includes(ds)) continue;
    const a = engine.remlPanel(corpus[ds]);
    for (const [q, x, y] of [['pi_lo_t', a.piLo, T[ds].pi[0]], ['pi_hi_t', a.piHi, T[ds].pi[1]]])
      out.push({ part: 'A2', fit: ds, q, app: x, ref: y, diff: rel(x, y), tol: 1e-4, pass: Number.isFinite(x) && rel(x, y) <= 1e-4 });
  }
  return out;
}
// Part 2: exact deterministic reference (19 quantities x 14 fits)
function part2(engine, only) {
  const E = fx('exact-oracle.json').exact, run = makeRunner(engine), out = [];
  for (const key of Object.keys(E)) {
    if (only && !only.includes(key)) continue;
    const r = run(key);
    for (const q of Object.keys(Q)) {
      const ref = E[key][q], x = r.ok ? Q[q](r) : NaN, d = Math.abs(x - ref) / Math.max(1, Math.abs(ref));
      out.push({ part: 2, fit: key, q, app: x, ref, diff: d, tol: 1e-5, pass: Number.isFinite(x) && d <= 1e-5 });
    }
  }
  return out;
}
// Part 3: MCMCglmm long runs under P4 (19 quantities x 4 fits), gated on Rhat/ESS
function part3(engine, only) {
  const M = fx('mcmcglmm-oracle.json').long, run = makeRunner(engine), out = [];
  for (const key of ['K_P4', 'A_P4', 'B_P4', 'C_P4']) {
    if (only && !only.includes(key)) continue;
    const m = M[key], r = run(key);
    for (const q of Object.keys(Q)) {
      const ref = m.q[q].est, mcse = m.q[q].mcse, x = r.ok ? Q[q](r) : NaN, tol = 4 * mcse + 1e-6;
      if (!m.gate) { out.push({ part: 3, fit: key, q, app: x, ref, mcse, tol, pass: null, cls: 'not evaluable (R limitation: MCMC gate failed)' }); continue; }
      out.push({ part: 3, fit: key, q, app: x, ref, mcse, diff: Math.abs(x - ref), tol, z: (x - ref) / mcse, pass: Number.isFinite(x) && Math.abs(x - ref) <= tol });
    }
  }
  return out;
}
// Part 4: refusals
function part4(engine) {
  return ['S3', 'S4', 'S5'].map((ds) => {
    const r = engine.fit(corpus[ds], PRIORS.P1);
    const pass = r.ok === false && typeof r.reason === 'string' && r.reason.length > 20 && r.mu === undefined;
    return { part: 4, fit: ds, q: 'refusal', app: r.reason, pass };
  });
}
function all(engine, sel = {}) {
  return [...part1(engine, sel.reml), ...part2(engine, sel.fits), ...part3(engine, sel.mcmc), ...part4(engine), ...supplementT(engine, sel.reml)];
}
module.exports = { corpus, PRIORS, Q, part1, part2, part3, part4, supplementT, all, fx };
