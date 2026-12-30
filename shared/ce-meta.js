/* Meta-analysis of cost-effectiveness: pool the cost difference and the effectiveness difference separately, then form the ICER
 * from the pooled values, with a quadrant count and a bootstrap "wedge" confidence arc for the ICER.
 * Method: Bang H, et al. Meta-analysis of cost-effectiveness. Stat Med 2026, doi:10.1002/sim.70352 (open access, PMC12999371).
 *   Scenario 1 (no SEs): Shuster's "Ratio" method, Y_j = N_j dC_j, Z_j = N_j, pooled = mean(Y)/mean(Z), Taylor variance with the
 *   sample moments (denominator M-1), t with M-2 df; and "Ratio-constant" (N treated as fixed), t with M-1 df.
 *   Scenario 2 (SEs given): fixed-effect inverse-variance and random-effects (DerSimonian-Laird) pooling, normal limits.
 * Independent implementation from the paper's description (the authors' code is SAS/Excel, not read). No R package found.
 * Pooling is of means on their original scale; the caller must put costs in one currency/year and effectiveness on one scale.
 */
(function (global) {
  'use strict';
  function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // Student t quantile by bisection on the CDF (regularised incomplete beta by continued fraction)
  function lgamma(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -0.000005395239384953]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (let j = 0; j < 6; j++) s += c[j] / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
  function betacf(a, b, x) { let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; let h = d; for (let m = 1; m <= 300; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; h *= d * c; aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-16) break; } return h; }
  function ibeta(a, b, x) { if (x <= 0) return 0; if (x >= 1) return 1; const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x)); return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b; }
  function tCdf(t, df) { const x = df / (df + t * t), p = 0.5 * ibeta(df / 2, 0.5, x); return t > 0 ? 1 - p : p; }
  function tQuantile(p, df) { let lo = -1e3, hi = 1e3; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (tCdf(m, df) < p) lo = m; else hi = m; } return (lo + hi) / 2; }
  function zQuantile(p) { let lo = -10, hi = 10; const phi = (x) => 0.5 * (1 + erf(x / Math.SQRT2)); for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (phi(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; }
  function erf(x) { const s = Math.sign(x); x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return s * y; }
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  function check(studies, who, needSE) {
    if (!Array.isArray(studies) || studies.length < 3) throw new RangeError(who + ': need at least 3 studies');
    for (const s of studies) {
      if (![s.dC, s.dE, s.N].every(Number.isFinite) || !(s.N > 0)) throw new RangeError(who + ': each study needs finite dC, dE and N > 0');
      if (needSE && !(s.seC > 0 && s.seE > 0)) throw new RangeError(who + ': each study needs seC > 0 and seE > 0');
    }
  }
  // Ratio method for one outcome key ('dC' or 'dE'): returns {est, lo, hi, se, df}
  function ratioOne(studies, key, level) {
    const M = studies.length, Y = studies.map((s) => s.N * s[key]), Z = studies.map((s) => s.N), my = mean(Y), mz = mean(Z);
    const sd = (a, mu) => Math.sqrt(a.reduce((s, v) => s + (v - mu) * (v - mu), 0) / (M - 1));
    const sy = sd(Y, my), sz = sd(Z, mz); let cov = 0; for (let i = 0; i < M; i++) cov += (Y[i] - my) * (Z[i] - mz); cov /= (M - 1);
    const rho = sy > 0 && sz > 0 ? cov / (sy * sz) : 0;
    const v = ((sy / mz) ** 2 + (my * sz / (mz * mz)) ** 2 - 2 * rho * my * sy * sz / (mz ** 3)) / M, se = Math.sqrt(Math.max(0, v)), est = my / mz, t = tQuantile(1 - (1 - level) / 2, M - 2);
    return { est, lo: est - t * se, hi: est + t * se, se, df: M - 2 };
  }
  function ratioConstantOne(studies, key, level) {
    const M = studies.length, N = studies.map((s) => s.N), x = studies.map((s) => s[key]), sN = N.reduce((a, b) => a + b, 0), est = studies.reduce((s, r) => s + r.N * r[key], 0) / sN, mx = mean(x);
    const s2 = x.reduce((s, v) => s + (v - mx) * (v - mx), 0) / (M - 1), se = Math.sqrt(N.reduce((s, n) => s + n * n, 0) / (sN * sN) * s2), t = tQuantile(1 - (1 - level) / 2, M - 1);
    return { est, lo: est - t * se, hi: est + t * se, se, df: M - 1 };
  }
  function ivwOne(studies, key, seKey, level, random) {
    const M = studies.length, y = studies.map((s) => s[key]), w = studies.map((s) => 1 / (s[seKey] * s[seKey])), sw = w.reduce((a, b) => a + b, 0), fe = y.reduce((s, v, i) => s + w[i] * v, 0) / sw;
    const Q = y.reduce((s, v, i) => s + w[i] * (v - fe) * (v - fe), 0), df = M - 1, I2 = Q > 0 ? Math.max((Q - df) / Q, 0) : 0;
    const tau2 = Math.max(0, (Q - df) / (sw - w.reduce((s, v) => s + v * v, 0) / sw));
    let est = fe, se = Math.sqrt(1 / sw);
    if (random) { const w2 = studies.map((s) => 1 / (s[seKey] * s[seKey] + tau2)), s2 = w2.reduce((a, b) => a + b, 0); est = y.reduce((s, v, i) => s + w2[i] * v, 0) / s2; se = Math.sqrt(1 / s2); }
    const z = zQuantile(1 - (1 - level) / 2);
    return { est, lo: est - z * se, hi: est + z * se, se, Q, I2, tau2 };
  }
  function quadrant(dC, dE) { return (dC >= 0 ? 'N' : 'S') + (dE >= 0 ? 'E' : 'W'); }
  function quadrantCounts(studies) { const q = { NE: 0, NW: 0, SE: 0, SW: 0 }; for (const s of studies) q[quadrant(s.dC, s.dE)]++; return q; }
  /* Bootstrap wedge for the ICER (Obenchain, as adapted by Bang): resample studies with replacement, pool, plot (dE, dC);
   * the ICER is the slope, so the arc is described by directions (angles) around the origin. The replicates are put in angular
   * order and the circle is cut at its largest empty gap, then the central (level) share is kept: its two ends are the
   * counterclockwise bound (CCB) and clockwise bound (CB). Where replicates fall in all four quadrants the arc is unhelpful. */
  function icerArc(studies, opts) {
    opts = opts || {}; const B = opts.B || 1000, level = opts.level || 0.95, method = opts.method || 'ratio', r = rng(opts.seed === undefined ? 20261230 : opts.seed), M = studies.length, pts = [];
    for (let b = 0; b < B; b++) {
      const bs = []; for (let i = 0; i < M; i++) bs.push(studies[Math.floor(r() * M)]);
      const c = method === 'ratio' ? ratioOne(bs, 'dC', level).est : ratioConstantOne(bs, 'dC', level).est, e = method === 'ratio' ? ratioOne(bs, 'dE', level).est : ratioConstantOne(bs, 'dE', level).est;
      if (Number.isFinite(c) && Number.isFinite(e)) pts.push({ c, e, a: Math.atan2(c, e) });
    }
    pts.sort((p, q) => p.a - q.a);
    let gap = -1, at = 0; for (let i = 0; i < pts.length; i++) { const nxt = i === pts.length - 1 ? pts[0].a + 2 * Math.PI : pts[i + 1].a; if (nxt - pts[i].a > gap) { gap = nxt - pts[i].a; at = (i + 1) % pts.length; } }
    const lin = pts.slice(at).concat(pts.slice(0, at)), a = (1 - level) / 2, lo = lin[Math.floor(a * (lin.length - 1))], hi = lin[Math.ceil((1 - a) * (lin.length - 1))];
    const q = { NE: 0, NW: 0, SE: 0, SW: 0 }; for (const p of pts) q[quadrant(p.c, p.e)]++;
    return { B: pts.length, ccb: lo.c / lo.e, cb: hi.c / hi.e, ccbAngle: lo.a, cbAngle: hi.a, replicateQuadrants: q, quadrantsOccupied: Object.values(q).filter((v) => v > 0).length };
  }
  function ceMeta(studies, opts) {
    opts = opts || {}; const level = opts.level || 0.95, scen = opts.scenario || 1;
    check(studies, 'ceMeta', scen === 2);
    let cost, eff, costConstant, effConstant;
    if (scen === 1) { cost = ratioOne(studies, 'dC', level); eff = ratioOne(studies, 'dE', level); costConstant = ratioConstantOne(studies, 'dC', level); effConstant = ratioConstantOne(studies, 'dE', level); }
    else { const rnd = opts.random !== false; cost = ivwOne(studies, 'dC', 'seC', level, rnd); eff = ivwOne(studies, 'dE', 'seE', level, rnd); }
    const out = { scenario: scen, M: studies.length, cost, effectiveness: eff, costConstant, effectivenessConstant: effConstant, icer: cost.est / eff.est, quadrants: quadrantCounts(studies), denominatorNearZero: Math.abs(eff.est) < 1e-12 };
    if (opts.arc) out.arc = icerArc(studies, { B: opts.B, seed: opts.seed, level });
    return out;
  }
  const api = { ceMeta, icerArc, _tQuantile: tQuantile, _ratioOne: ratioOne };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmCeMeta = api;
})(typeof window !== 'undefined' ? window : globalThis);
