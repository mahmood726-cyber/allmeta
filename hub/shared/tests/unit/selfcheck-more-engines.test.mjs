// Compact self-checks on three more engines: three-level REML (multilevel-reml.js), robust variance
// estimation (rve.js, CORR and HIER weights) and Bayesian model averaging over tau priors (bma-tau.js).
//  - multilevel REML, two ways: the page's own optimum against an independently written REML likelihood on a
//    grid of (level-2, level-3) variances (the source says the local search does not guarantee the global
//    optimum); shuffle rows and clusters; flip effects.
//  - RVE: shuffle rows, flip effects (coefficients flip, SEs and tau2 do not), shift the intercept.
//  - BMA: shuffle, flip (CrI mirrors), shift.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, dataset, rng, gauss, perm, pick, collector } from './_selfcheck.mjs';
const ML = load('multilevel-reml.js'), V = load('rve.js'), B = load('bma-tau.js');

function mlLL(rows, s2, s3) { // REML log-likelihood of mu, written again (dense, cluster blocks)
  const cl = {}; rows.forEach((r) => { (cl[r.cluster] = cl[r.cluster] || []).push(r); });
  let ld = 0, A = 0, b = 0; const parts = Object.values(cl).map((blk) => { const n = blk.length, D = blk.map((r) => s2 + r.v), invD = D.map((d) => 1 / d), t = invD.reduce((x, y) => x + y, 0), den = 1 + s3 * t;
    ld += D.reduce((x, d) => x + Math.log(d), 0) + Math.log(den);
    const w = (a, c) => { const ia = blk.map((_, i) => invD[i] * a[i]); return ia.reduce((x, y) => x + y, 0); }; const one = blk.map(() => 1), ys = blk.map((r) => r.y);
    const q1 = (u, v) => u.reduce((x, ui, i) => x + ui * v[i] * invD[i], 0) - s3 * w(u) * w(v) / den; // u' S^-1 v
    A += q1(one, one); b += q1(one, ys); return { blk, q1, ys, one }; });
  const mu = b / A; let q = 0; parts.forEach((p) => { const res = p.ys.map((y) => y - mu); q += p.q1(res, res); });
  return -0.5 * (ld + q + Math.log(A));
}
test('three-level REML: no higher likelihood on a variance grid; shuffle; flip', () => {
  const c = collector(); let fits = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const r = rng(seed * 7), nC = 3 + (seed % 5), rows = [];
    for (let j = 0; j < nC; j++) { const u = 0.3 * gauss(r), m = 1 + Math.floor(r() * 4); for (let i = 0; i < m; i++) { const v = 0.01 + 0.1 * r(); rows.push({ cluster: 'c' + j, y: 0.2 + u + 0.2 * gauss(r) + Math.sqrt(v) * gauss(r), v }); } }
    if (rows.length < 5) continue; let f; try { f = ML.fit(rows, {}); } catch (e) { continue; } if (!f || !Number.isFinite(f.logLik)) continue; fits++;
    const mine = mlLL(rows, f.sigma2Within, f.sigma2Between); let best = -Infinity, bs = null; const grid = [0, 0.001, 0.01, 0.03, 0.06, 0.1, 0.2, 0.4, 0.8, 1.6];
    for (const a of grid) for (const b of grid) { const l = mlLL(rows, a, b); if (l > best) { best = l; bs = [a, b]; } }
    c.ok(`grid seed=${seed}`, best <= mine + 1e-6, `page (within, between) = (${f.sigma2Within}, ${f.sigma2Between}) ll=${mine}; grid ${bs} ll=${best}`);
    const p = perm(rows.length, seed), g = ML.fit(pick(rows, p), {});
    c.same(`shuffle seed=${seed}`, f, g, ['mu', 'se', 'sigma2Between', 'sigma2Within', 'logLik'], 1e-6, 1e-8);
    const h = ML.fit(rows.map((x) => ({ ...x, y: -x.y })), {});
    c.same(`flip seed=${seed}`, { mu: -f.mu, se: f.se, s3: f.sigma2Between, s2: f.sigma2Within }, { mu: h.mu, se: h.se, s3: h.sigma2Between, s2: h.sigma2Within }, ['mu', 'se', 's3', 's2'], 1e-6, 1e-8);
  }
  assert.ok(fits >= 25, 'fits ' + fits);
  c.done(assert);
});

test('RVE (CORR and HIER): shuffle rows, flip effects, shift effects', () => {
  const c = collector(); let fits = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const r = rng(seed * 3), nC = 6 + (seed % 6), rows = [];
    for (let j = 0; j < nC; j++) { const u = 0.2 * gauss(r), m = 1 + Math.floor(r() * 3); for (let i = 0; i < m; i++) { const x = gauss(r), v = 0.02 + 0.1 * r(); rows.push({ cluster: 'c' + j, yi: 0.3 + 0.2 * x + u + Math.sqrt(v) * gauss(r), vi: v, X: [1, x] }); } }
    for (const [name, fn] of [['CORR', (z, o) => V.fitCORR(z, o)], ['HIER', (z, o) => V.fitHIER(z, o)]]) for (const method of ['CR1', 'CR2']) {
      let f; try { f = fn(rows, { method }); } catch (e) { continue; } if (!f) continue; fits++; const tag = `${name} ${method} seed=${seed}`;
      const g = fn(pick(rows, perm(rows.length, seed)), { method });
      c.same(tag + ' shuffle', { b0: f.beta[0], b1: f.beta[1], s0: f.se_robust[0], s1: f.se_robust[1], tau2: f.tau2 }, { b0: g.beta[0], b1: g.beta[1], s0: g.se_robust[0], s1: g.se_robust[1], tau2: g.tau2 }, ['b0', 'b1', 's0', 's1', 'tau2'], 1e-6, 1e-9);
      const h = fn(rows.map((x) => ({ ...x, yi: -x.yi })), { method });
      c.same(tag + ' flip', { b0: -f.beta[0], b1: -f.beta[1], s0: f.se_robust[0], s1: f.se_robust[1], tau2: f.tau2 }, { b0: h.beta[0], b1: h.beta[1], s0: h.se_robust[0], s1: h.se_robust[1], tau2: h.tau2 }, ['b0', 'b1', 's0', 's1', 'tau2'], 1e-6, 1e-9);
      const s = fn(rows.map((x) => ({ ...x, yi: x.yi + 10 })), { method });
      c.same(tag + ' shift', { b0: f.beta[0] + 10, b1: f.beta[1], s0: f.se_robust[0], s1: f.se_robust[1] }, { b0: s.beta[0], b1: s.beta[1], s0: s.se_robust[0], s1: s.se_robust[1] }, ['b0', 'b1', 's0', 's1'], 1e-6, 1e-8);
    }
  }
  assert.ok(fits >= 60, 'fits ' + fits);
  c.done(assert);
});

test('Bayesian model averaging over tau priors: shuffle, flip, shift', () => {
  const c = collector();
  for (let seed = 1; seed <= 15; seed++) {
    const k = 3 + (seed % 8), { yi, vi } = dataset(seed, k, [0.1, 0.4][seed % 2]), m = B.defaultModels(), f = B.fit(yi, vi, m, {}), key = (g) => ({ m: g.muHat, s: g.sePost, lo: g.ci_lo, hi: g.ci_hi });
    c.same(`shuffle seed=${seed}`, key(f), key(B.fit(...(([a, b]) => [pick(yi, a), pick(vi, a), m, {}])([perm(k, seed)]))), ['m', 's', 'lo', 'hi'], 1e-7, 1e-9);
    const h = B.fit(yi.map((z) => -z), vi, m, {}); c.same(`flip seed=${seed}`, { m: -f.muHat, s: f.sePost, lo: -f.ci_hi, hi: -f.ci_lo }, key(h), ['m', 's', 'lo', 'hi'], 1e-6, 1e-8);
    c.same(`shift seed=${seed}`, { m: f.muHat + 20, s: f.sePost, lo: f.ci_lo + 20, hi: f.ci_hi + 20 }, key(B.fit(yi.map((z) => z + 20), vi, m, {})), ['m', 's', 'lo', 'hi'], 1e-6, 1e-7);
    f.perModel.forEach((p) => c.ok(`weights seed=${seed}`, p.weight >= 0 && p.weight <= 1, String(p.weight))); c.ok(`weights sum seed=${seed}`, Math.abs(f.perModel.reduce((t, p) => t + p.weight, 0) - 1) < 1e-9, 'sum');
  }
  c.done(assert);
});
