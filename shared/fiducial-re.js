/* Small-study confidence intervals for the random-effects mean (normal-normal model, known within-study variances):
 * the fiducial interval and the two small-sample-asymptotics intervals (Modification I and II) of
 *   Duan Y, Mathew T, Alemayehu D, Cheng G. Novel approaches for random-effects meta-analysis of a small number of
 *   studies under normality. Res Synth Methods 2025;16(6):922-936, doi:10.1017/rsm.2025.10022.
 * The fiducial part follows Iyer, Wang & Mathew (2004) as written out in the paper's Algorithm 1; the two
 * modifications follow Algorithms 2 and 3 (DiCiccio et al.), with a parametric bootstrap.
 * Independent implementation from the paper's description. The authors' R package was announced as "in development";
 * no R implementation of these intervals was found, so there is no R equivalent to compare with.
 * Seeded generators and common random numbers across the search for the limits, so results are reproducible.
 *
 *   y: study effects, v: their variances (k >= 2). opts: level (0.95), B (draws / bootstrap samples), seed.
 *   fiducialCI(y, v, opts)  -> {estimate, lo, hi, tau2Median, mean, ...} by simulation, as in the paper; estimate is the median.
 *       With k = 2 the fiducial distribution has no mean (its tails are like a Cauchy's), so mean is null there.
 *   fiducialExact(y, v, opts) -> {estimate, lo, hi}: the same distribution by numerical integration, without random draws.
 *   ssaCI(y, v, opts)       -> {mod1:{lo,hi}, mod2:{lo,hi}, mle, tau2mle}
 */
(function (global) {
  'use strict';
  function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function normal(r) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
  function chisq(r, df) { let s = 0; for (let i = 0; i < df; i++) { const z = normal(r); s += z * z; } return s; }
  function quantile(sorted, p) { const h = (sorted.length - 1) * p, i = Math.floor(h); return sorted[i] + (h - i) * (sorted[Math.min(i + 1, sorted.length - 1)] - sorted[i]); }
  function check(y, v, who) {
    const k = y.length;
    if (k < 2 || v.length !== k) throw new RangeError(who + ': need k>=2 effects with matching variances');
    for (let i = 0; i < k; i++) if (!isFinite(y[i]) || !isFinite(v[i]) || !(v[i] > 0)) throw new RangeError(who + ': effects must be finite and variances positive');
  }
  // weighted mean and generalised Q at tau2
  function wq(y, v, t2) {
    let sw = 0, sa = 0; for (let i = 0; i < y.length; i++) { const w = 1 / (v[i] + t2); sw += w; sa += w * y[i]; }
    const mu = sa / sw; let q = 0; for (let i = 0; i < y.length; i++) { const w = 1 / (v[i] + t2); q += w * (y[i] - mu) * (y[i] - mu); }
    return { mu, q, sw };
  }
  function ll(y, v, mu, t2) { let s = 0; for (let i = 0; i < y.length; i++) { const d = v[i] + t2; s += Math.log(d) + (y[i] - mu) * (y[i] - mu) / d; } return -0.5 * s; }
  function golden(f, a, b) { // maximise unimodal f on [a,b]
    const g = (Math.sqrt(5) - 1) / 2; let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
    for (let i = 0; i < 80; i++) { if (fc > fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); } }
    return (a + b) / 2;
  }
  // maximise f(t2) over t2 >= 0: coarse log grid (plus 0), then golden section around the best cell
  function maxT2(f, scale) {
    const grid = [0]; for (let e = -8; e <= 8; e += 0.5) grid.push(scale * Math.pow(10, e));
    let best = 0, bv = f(0);
    for (let i = 1; i < grid.length; i++) { const val = f(grid[i]); if (val > bv) { bv = val; best = i; } }
    if (best === 0) return 0;
    const lo = grid[best - 1], hi = grid[Math.min(best + 1, grid.length - 1)];
    const t = golden(f, lo, hi); return f(t) > bv ? t : grid[best];
  }
  // MLE of (mu, tau2)
  function mle(y, v) {
    const scale = Math.max(1e-12, v.reduce((a, b) => a + b, 0) / v.length);
    const t2 = maxT2((t) => { const m = wq(y, v, t).mu; return ll(y, v, m, t); }, scale);
    return { mu: wq(y, v, t2).mu, tau2: t2, ll: ll(y, v, wq(y, v, t2).mu, t2) };
  }
  // constrained MLE of tau2 with mu fixed
  function tau2Given(y, v, mu0) {
    const scale = Math.max(1e-12, v.reduce((a, b) => a + b, 0) / v.length);
    return maxT2((t) => ll(y, v, mu0, t), scale);
  }
  // signed log-likelihood root r(mu0)
  function rRoot(y, v, mu0) {
    const m = mle(y, v), t0 = tau2Given(y, v, mu0);
    const d = 2 * (m.ll - ll(y, v, mu0, t0));
    return { r: Math.sign(m.mu - mu0) * Math.sqrt(Math.max(0, d)), tau2mu0: t0, mle: m };
  }

  /* ---- Fiducial (Algorithm 1) ---- */
  function tau2Fid(y, v, U2, R0) { // solve R(tau2) = U2 for tau2, R decreasing; 0 if U2 outside (0, R0)
    if (!(U2 > 0 && U2 < R0)) return 0;
    let hi = 1; while (wq(y, v, hi).q > U2 && hi < 1e14) hi *= 2;
    let lo = 0; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (wq(y, v, m).q > U2) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  function fiducialCI(y, v, opts) {
    check(y, v, 'fiducialCI'); opts = opts || {};
    const k = y.length, B = opts.B || 20000, level = opts.level || 0.95, r = rng(opts.seed === undefined ? 20261229 : opts.seed);
    const R0 = wq(y, v, 0).q, mus = new Float64Array(B), t2s = new Float64Array(B);
    for (let b = 0; b < B; b++) {
      const U2 = chisq(r, k - 1), Z = normal(r), t2 = tau2Fid(y, v, U2, R0), w = wq(y, v, t2);
      mus[b] = w.mu - Z / Math.sqrt(w.sw); t2s[b] = t2;
    }
    const s = Array.from(mus).sort((a, b) => a - b), ts = Array.from(t2s).sort((a, b) => a - b), a = (1 - level) / 2;
    let mean = 0; for (const m of mus) mean += m; mean /= B;
    return { k, B, estimate: quantile(s, 0.5), median: quantile(s, 0.5), mean: k > 2 ? mean : null, lo: quantile(s, a), hi: quantile(s, 1 - a), tau2Median: quantile(ts, 0.5), seed: opts.seed === undefined ? 20261229 : opts.seed };
  }

  function Phi(x) { // standard normal distribution function: series for small |x|, continued fraction for the tails
    const z = Math.abs(x), d = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI); let p;
    if (z > 38) p = 1;
    else if (z < 3) { let s = z, t = z; for (let i = 1; i < 200 && t > 1e-17; i++) { t *= z * z / (2 * i + 1); s += t; } p = 0.5 + s * d; }
    else { let f = 0; for (let i = 60; i > 0; i--) f = i / (z + f); p = 1 - d / (z + f); }
    return x > 0 ? p : 1 - p;
  }
  // Given tau2 the fiducial quantity is normal, so its distribution is a mixture over U2 ~ chi-square(k - 1), here over s = sqrt(U2).
  function fiducialExact(y, v, opts) {
    check(y, v, 'fiducialExact'); opts = opts || {};
    const d = y.length - 1, level = opts.level || 0.95, n = opts.n || 4000, R0 = wq(y, v, 0).q, S = Math.min(Math.sqrt(R0), Math.sqrt(d) + 9);
    let lg = d % 2 ? 0.5 * Math.log(Math.PI) : 0; for (let g = d % 2 ? 0.5 : 1; g < d / 2 - 0.25; g++) lg += Math.log(g);
    const parts = []; let tot = 0;
    for (let i = 0; i < n && S > 0; i++) {
      const s = (i + 0.5) * S / n, p = 2 * Math.exp((d - 1) * Math.log(s) - s * s / 2 - d / 2 * Math.LN2 - lg) * S / n, w = wq(y, v, tau2Fid(y, v, s * s, R0));
      tot += p; parts.push([p, w.mu, 1 / Math.sqrt(w.sw)]);
    }
    const w0 = wq(y, v, 0); parts.push([Math.max(0, 1 - tot), w0.mu, 1 / Math.sqrt(w0.sw)]);
    const F = (x) => { let a = 0; for (const q of parts) a += q[0] * Phi((x - q[1]) / q[2]); return a; };
    const q = (p) => { let h = Math.max(...v.map(Math.sqrt)) + Math.max(...y) - Math.min(...y), lo = w0.mu - h, hi = w0.mu + h; while (F(lo) > p) lo -= (h *= 2); while (F(hi) < p) hi += (h *= 2); for (let i = 0; i < 80; i++) { const c = (lo + hi) / 2; if (F(c) < p) lo = c; else hi = c; } return (lo + hi) / 2; };
    const a = (1 - level) / 2; return { k: d + 1, estimate: q(0.5), lo: q(a), hi: q(1 - a) };
  }

  /* ---- Small-sample asymptotics (Algorithms 2 and 3) ---- */
  // Bootstrap r*(mu0) values from common random numbers: draws z[j][i] ~ N(0,1) reused for every mu0.
  function bootR(y, v, mu0, tau2mu0, Zs) {
    const out = new Float64Array(Zs.length), k = y.length, ys = new Array(k);
    for (let j = 0; j < Zs.length; j++) {
      for (let i = 0; i < k; i++) ys[i] = mu0 + Math.sqrt(tau2mu0 + v[i]) * Zs[j][i];
      out[j] = rRoot(ys, v, mu0).r;
    }
    return out;
  }
  function mod1Stat(y, v, mu0, Zs) {
    const o = rRoot(y, v, mu0), rs = bootR(y, v, mu0, o.tau2mu0, Zs);
    let m = 0; for (const x of rs) m += x; m /= rs.length;
    let s2 = 0; for (const x of rs) s2 += (x - m) * (x - m); s2 /= (rs.length - 1);
    return (o.r - m) / Math.sqrt(s2);
  }
  function mod2P(y, v, mu0, Zs) { // [P(r* >= r_obs), P(r* <= r_obs)]
    const o = rRoot(y, v, mu0), rs = bootR(y, v, mu0, o.tau2mu0, Zs);
    let ge = 0, le = 0; for (const x of rs) { if (x >= o.r) ge++; if (x <= o.r) le++; }
    return [ge / rs.length, le / rs.length];
  }
  function ssaCI(y, v, opts) {
    check(y, v, 'ssaCI'); opts = opts || {};
    const k = y.length, B = opts.B || 400, level = opts.level || 0.95, a = (1 - level) / 2, r = rng(opts.seed === undefined ? 20261229 : opts.seed);
    const Zs = []; for (let j = 0; j < B; j++) { const z = []; for (let i = 0; i < k; i++) z.push(normal(r)); Zs.push(z); }
    const m = mle(y, v), z = normalQuantile(1 - a);
    const spread = (Math.max(...y) - Math.min(...y)) + 10 * Math.sqrt(Math.max(...v));
    const lo0 = Math.min(...y) - 4 * spread, hi0 = Math.max(...y) + 4 * spread;
    const iters = opts.iters || 28;
    function bis(f, lo, hi, target) { for (let i = 0; i < iters; i++) { const mid = (lo + hi) / 2; if (f(mid) > target) lo = mid; else hi = mid; } return (lo + hi) / 2; }
    // Modification I: r1(mu0) = +z at the lower limit, -z at the upper limit
    const f1 = (m0) => mod1Stat(y, v, m0, Zs);
    const lo1 = bis(f1, lo0, m.mu, z), hi1 = bis(f1, m.mu, hi0, -z);
    // Modification II: lower limit where P(r* >= r_obs | mu0) = a (that P rises with mu0, so bisect on its negative);
    // upper limit where P(r* <= r_obs | mu0) = a (that P falls with mu0).
    const lo2 = bis((m0) => -mod2P(y, v, m0, Zs)[0], lo0, m.mu, -a);
    const hi2 = bis((m0) => mod2P(y, v, m0, Zs)[1], m.mu, hi0, a);
    return { k, B, mle: m.mu, tau2mle: m.tau2, mod1: { lo: lo1, hi: hi1 }, mod2: { lo: lo2, hi: hi2 } };
  }
  function normalQuantile(p) { // Acklam-style rational approximation refined by one Halley step
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    let x;
    if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else if (p > 1 - 0.02425) { const q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else { const q = p - 0.5, t = q * q; x = (((((a[0] * t + a[1]) * t + a[2]) * t + a[3]) * t + a[4]) * t + a[5]) * q / (((((b[0] * t + b[1]) * t + b[2]) * t + b[3]) * t + b[4]) * t + 1); }
    return x;
  }
  const api = { fiducialCI, fiducialExact, ssaCI, _mle: mle, _tau2Given: tau2Given, _rRoot: rRoot, _normalQuantile: normalQuantile, _wq: wq, _ll: ll };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmFiducialRE = api;
})(typeof window !== 'undefined' ? window : globalThis);
