// Self-checks on the instant Bayesian prior-sensitivity engine (shared/prior-sensitivity.js) and the
// dose-response engine (shared/dose-response.js).
//  Bayesian, two ways: the page integrates tau with a 20-point Gauss-Legendre rule in log tau and mu exactly;
//    here the same posterior (flat prior on mu) is integrated again on a fine Simpson grid in log tau, and the
//    mean and the 95% interval of the mixture are compared (3 prior families x several scales).
//    Metamorphic: shuffle, sign flip (mean flips, interval mirrors), shift, rescale (the prior scale rescales too).
//  Dose-response (linear, 2-stage): shuffle the studies; flip the log-RRs (slope flips, tau2 and Q unchanged);
//    rescale doses by c (slope divides by c); GL, Hamling and independent covariance, REML and fixed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, dataset, rng, gauss, perm, pick, collector } from './_selfcheck.mjs';
const P = load('prior-sensitivity.js'), DR = load('dose-response.js');

const dens = {
  halfCauchy: (t, s) => 2 / (Math.PI * s * (1 + (t / s) ** 2)), halfNormal: (t, s) => Math.sqrt(2 / Math.PI) / s * Math.exp(-t * t / (2 * s * s)), uniform: (t, s) => (t <= s ? 1 / s : 0),
};
function Phi(z) { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989422804014327 * Math.exp(-z * z / 2), p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z > 0 ? 1 - p : p; }
function erfcPhi(z) { // accurate normal CDF (series/continued fraction via erfc) for the comparison
  const x = -z / Math.SQRT2, ax = Math.abs(x); let y;
  if (ax < 2.5) { let term = ax, sum = ax; const t = ax * ax; for (let n = 1; n < 80; n++) { term *= -t / n; const a = term / (2 * n + 1); sum += a; if (Math.abs(a) < 1e-17) break; } y = 1 - 1.1283791670955126 * sum; }
  else { let f = 0; for (let k = 60; k >= 1; k--) f = (k / 2) / (ax + f); y = ax > 27 ? 0 : Math.exp(-ax * ax) / (ax + f) / 1.7724538509055159; }
  return 0.5 * (x >= 0 ? y : 2 - y);
}
function brute(yi, vi, family, s) { // flat prior on mu, tau integrated on u = log tau by Simpson
  const unif = family === 'uniform', k = yi.length, a = unif ? 0 : -24, b = unif ? s : 24, n = unif ? 2000 : 4000, h = (b - a) / n, nodes = []; let W = 0;
  // log tau scale for the heavy-tailed priors; plain tau scale for the uniform (its cut-off is a corner on the log scale)
  for (let i = 0; i <= n; i++) { const u = a + i * h, tau = unif ? u : Math.exp(u), t2 = tau * tau; let sw = 0, swy = 0, ld = 0; for (let j = 0; j < k; j++) { const w = 1 / (vi[j] + t2); sw += w; swy += w * yi[j]; ld += Math.log(vi[j] + t2); }
    const m = swy / sw; let q = 0; for (let j = 0; j < k; j++) q += (yi[j] - m) ** 2 / (vi[j] + t2);
    const lw = Math.log(dens[family](tau, s) || 1e-300) + (unif ? 0 : u) - 0.5 * ld - 0.5 * q - 0.5 * Math.log(sw), simp = i === 0 || i === n ? 1 : i % 2 ? 4 : 2; nodes.push({ lw: lw + Math.log(simp), m, sd: Math.sqrt(1 / sw) }); }
  const mx = Math.max(...nodes.map((r) => r.lw)); nodes.forEach((r) => { r.w = Math.exp(r.lw - mx); W += r.w; }); nodes.forEach((r) => { r.w /= W; });
  const mean = nodes.reduce((t, r) => t + r.w * r.m, 0), F = (x) => nodes.reduce((t, r) => t + r.w * erfcPhi((x - r.m) / r.sd), 0);
  const qt = (p) => { let lo = -1e3, hi = 1e3; for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (F(mid) < p) lo = mid; else hi = mid; } return (lo + hi) / 2; };
  return { mean, lo: qt(0.025), hi: qt(0.975) };
}

test('prior sensitivity: agrees with a second integration on a fine grid; shuffle, sign flip, shift, rescale', () => {
  const c = collector();
  for (let seed = 1; seed <= 5; seed++) {
    const k = 3 + (seed % 9), { yi, vi } = dataset(seed, k, [0.05, 0.3, 0.8][seed % 3]);
    for (const family of ['halfCauchy', 'halfNormal', 'uniform']) for (const s of [0.1, 0.5, 2]) {
      const tag = `${family} scale=${s} seed=${seed} k=${k}`, f = P.fit(yi, vi, { family, scale: s, mu: null }); if (!f.ok) continue;
      const g = brute(yi, vi, family, s); c.same(tag + ' second integration', f, g, ['mean', 'lo', 'hi'], 2e-5, 2e-6);
      const p = perm(k, seed);
      c.same(tag + ' shuffle', f, P.fit(pick(yi, p), pick(vi, p), { family, scale: s, mu: null }), ['mean', 'lo', 'hi', 'tauMean'], 1e-9, 1e-10);
      const fl = P.fit(yi.map((z) => -z), vi, { family, scale: s, mu: null }); c.same(tag + ' sign flip', { mean: -f.mean, lo: -f.hi, hi: -f.lo, tauMean: f.tauMean }, fl, ['mean', 'lo', 'hi', 'tauMean'], 1e-7, 1e-9);
      c.same(tag + ' shift', { mean: f.mean + 50, lo: f.lo + 50, hi: f.hi + 50 }, P.fit(yi.map((z) => z + 50), vi, { family, scale: s, mu: null }), ['mean', 'lo', 'hi'], 1e-7, 1e-8);
      const sc = 4; c.same(tag + ' rescale', { mean: f.mean * sc, lo: f.lo * sc, hi: f.hi * sc, tauMean: f.tauMean * sc }, P.fit(yi.map((z) => z * sc), vi.map((v) => v * sc * sc), { family, scale: s * sc, mu: null }), ['mean', 'lo', 'hi', 'tauMean'], 1e-7, 1e-8);
    }
  }
  c.done(assert);
});

function drStudies(seed, k, type = 'cc') {
  const r = rng(seed * 11 + 5), out = [];
  for (let s = 0; s < k; s++) { const doses = [0, 1, 2.5, 5].map((d, i) => (i ? d * (0.8 + 0.4 * r()) : 0)), slope = 0.12 + 0.05 * gauss(r), n = doses.map(() => 300 + Math.floor(r() * 500)), cases = doses.map((d, i) => Math.max(5, Math.round(n[i] * 0.1 * Math.exp(slope * d)))), rows = [];
    doses.forEach((d, i) => { const se = i ? Math.sqrt(1 / cases[i] + 1 / cases[0] + 1 / (n[i] - cases[i]) + 1 / (n[0] - cases[0])) * 0.9 : null; rows.push({ dose: d, cases: cases[i], n: n[i], logrr: i ? slope * d + 0.04 * gauss(r) : 0, se, type }); });
    out.push({ id: 's' + s, rows }); }
  return out;
}
test('dose-response linear: shuffle studies, flip log-RRs, rescale doses', () => {
  const c = collector(); let fits = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const k = 4 + (seed % 7), st = drStudies(seed, k);
    for (const covariance of ['gl', 'h', 'indep']) for (const method of ['reml', 'fixed']) {
      const o = { model: 'linear', covariance, method }, f = DR.fitDR(st, o); if (!f.ok) continue; fits++;
      const tag = `seed=${seed} k=${k} ${covariance}/${method}`, slope = (g) => (g.coef ? g.coef[0] : g.beta[0]), b0 = slope(f);
      assert.ok(Number.isFinite(b0), tag + ' slope ' + b0);
      const g = DR.fitDR(pick(st, perm(k, seed)), o); c.same(tag + ' shuffle', { b: slope(f), t: f.tau2 ?? null }, { b: slope(g), t: g.tau2 ?? null }, ['b', 't'], 1e-6, 1e-9);
      // GL and Hamling rebuild counts from the log-RR, so flipping the sign is not a symmetry of those two
      if (covariance === 'indep') { const fl = DR.fitDR(st.map((s) => ({ ...s, rows: s.rows.map((r) => ({ ...r, logrr: -r.logrr })) })), o); c.same(tag + ' flip', { b: -b0, t: f.tau2 ?? null }, { b: slope(fl), t: fl.tau2 ?? null }, ['b', 't'], 1e-6, 1e-9); }
      const sc = DR.fitDR(st.map((s) => ({ ...s, rows: s.rows.map((r) => ({ ...r, dose: r.dose * 4 })) })), o); c.same(tag + ' dose x4', { b: b0 / 4, t: f.tau2 ?? null }, { b: slope(sc), t: sc.tau2 ?? null }, ['b', 't'], 1e-5, 1e-9);
    }
  }
  assert.ok(fits >= 100, 'fits ' + fits);
  c.done(assert);
});
