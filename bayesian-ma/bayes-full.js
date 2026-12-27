/* Full Bayesian random-effects meta-analysis: the posterior is integrated over
 * tau instead of plugging in one tau value (cf. R package bayesmeta; Roever
 * 2020, J Stat Softw 93(6)).
 *
 *   y_i ~ N(theta_i, sigma_i^2),  theta_i ~ N(mu, tau^2),
 *   tau ~ p(tau),  mu ~ N(m0, s0^2) or flat (improper uniform).
 *
 * Given tau, mu has a normal conditional posterior and the likelihood with mu
 * integrated out is closed form. The marginal posterior of tau is evaluated
 * on a composite 20-point Gauss-Legendre rule in u = log(tau) (panels of
 * width 0.25 from tau = s*e^-40 to s*e^80, s = RMS standard error, or to the
 * upper end of a bounded prior). The marginal posteriors of mu, of a new
 * study's effect (posterior predictive) and of each study's own effect
 * (shrinkage) are the resulting normal mixtures. Quantiles are found by
 * safeguarded Newton steps. Modes: every local maximum of each marginal
 * density on a fine grid (tau: the quadrature nodes; mixtures: 3002 points
 * over [q(1e-6), q(1 - 1e-6)]) is refined by golden-section search and the
 * global maximum is reported; with more than one local maximum the result
 * carries multimodal = true, all local modes, a note, and the
 * highest-posterior-density set (possibly a union of intervals), and the
 * 'shortest' interval is the shortest single interval (found by scanning).
 * For a unimodal density the shortest interval solves
 * pdf(q(p)) = pdf(q(p + level)).
 *
 * Moments that do not exist are decided analytically, never from the
 * (necessarily truncated) quadrature: with p(tau) ~ tau^-a in the tail,
 * p(tau | y) ~ tau^-b with b = a + k - 1 (flat mu prior) or a + k (normal mu
 * prior); E[tau^m] exists iff b > m + 1. Under a flat mu prior the conditional
 * SD of mu grows like tau / sqrt(k), so E[mu] and SD(mu) need b > 2 and b > 3;
 * the predictive (conditional SD >= tau) needs the same; a normal mu prior
 * bounds the conditional variance of mu, and the shrinkage estimates always
 * have both moments. A missing moment is returned as null with the reason in
 * <quantity>.notes.<moment>. A posterior with b <= 1 is improper and the fit
 * is refused.
 *
 * Marginal likelihoods and Bayes factors are computed on the log scale
 * (log-sum-exp over the same quadrature rule); log_bf_* are reported beside
 * bf_* (which may under/overflow to 0 or Infinity while the log is finite).
 *
 * The existing plug-in modes of the page are not changed by this file.
 */
(function (root) {
  'use strict';

  // ---------- special functions ----------
  function pnorm(x) {          // West (2009), absolute accuracy ~1e-15
    const z = Math.abs(x);
    let p;
    if (z > 37) p = 0;
    else {
      const e = Math.exp(-z * z / 2);
      if (z < 7.07106781186547) {
        let b = 3.52624965998911e-2 * z + 0.700383064443688;
        b = b * z + 6.37396220353165; b = b * z + 33.912866078383;
        b = b * z + 112.079291497871; b = b * z + 221.213596169931;
        b = b * z + 220.206867912376;
        let d = 8.83883476483184e-2 * z + 1.75566716318264;
        d = d * z + 16.064177579207; d = d * z + 86.7807322029461;
        d = d * z + 296.564248779674; d = d * z + 637.333633378831;
        d = d * z + 793.826512519948; d = d * z + 440.413735824752;
        p = e * b / d;
      } else {
        const f = z + 1 / (z + 2 / (z + 3 / (z + 4 / (z + 13 / 20))));
        p = e / (2.506628274631 * f);
      }
    }
    return x > 0 ? 1 - p : p;
  }
  const LOG2PI = Math.log(2 * Math.PI);
  const dnorm = z => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  function lgamma(x) {          // Lanczos (g = 7, n = 9)
    const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028,
      771.32342877765313, -176.61502916214059, 12.507343278686905,
      -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    let a = c[0];
    const t = x + 7.5;
    for (let i = 1; i < 9; i++) a += c[i] / (x + i);
    return 0.5 * LOG2PI + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }

  // 20-point Gauss-Legendre nodes / weights on [-1, 1]
  const GL = (function () {
    const n = 20, x = [], w = [];
    for (let i = 1; i <= n; i++) {
      let z = Math.cos(Math.PI * (i - 0.25) / (n + 0.5)), pp = 0;
      for (let it = 0; it < 100; it++) {
        let p1 = 1, p2 = 0;
        for (let j = 1; j <= n; j++) { const p3 = p2; p2 = p1; p1 = ((2 * j - 1) * z * p2 - (j - 1) * p3) / j; }
        pp = n * (z * p1 - p2) / (z * z - 1);
        const z1 = z; z = z1 - p1 / pp;
        if (Math.abs(z - z1) < 1e-16) break;
      }
      x.push(z); w.push(2 / ((1 - z * z) * pp * pp));
    }
    return { x: x.reverse(), w: w.reverse() };   // ascending nodes
  })();
  const PANEL = 0.25, U_LO = -40, U_HI = 80;

  // ---------- tau priors ----------
  const PRIORS = {
    halfnormal: { label: 'Half-normal', params: ['scale'] },
    halfcauchy: { label: 'Half-Cauchy', params: ['scale'] },
    halft: { label: 'Half-Student-t', params: ['scale', 'df'] },
    uniform: { label: 'Uniform(0, upper)', params: ['upper'] },
    exponential: { label: 'Exponential', params: ['rate'] },
    lognormal: { label: 'Log-normal', params: ['meanlog', 'sdlog'] },
    jeffreys: { label: 'Jeffreys (Tibshirani; improper)', params: [] },
    dumouchel: { label: 'DuMouchel', params: [] },
    conventional: { label: 'Conventional', params: [] }
  };
  function num(v, name, positive) {
    const x = typeof v === 'number' ? v : (String(v == null ? '' : v).trim() === '' ? NaN : Number(v));
    if (!Number.isFinite(x)) throw new Error(name + ' = ' + v + ': expected a finite number.');
    if (positive && !(x > 0)) throw new Error(name + ' = ' + v + ': must be positive.');
    return x;
  }
  // returns {logd(t) (normalised when proper), tail a, upper, proper, describe}
  function makePrior(spec, se) {
    const type = spec && spec.type;
    if (!PRIORS[type]) throw new Error('Unknown tau prior: ' + type);
    const s2 = se.map(s => s * s), k = se.length;
    const P = name => num(spec[name], 'Tau prior ' + name, name !== 'meanlog');
    const LN2 = Math.LN2;
    let pr;
    switch (type) {
      case 'halfnormal': {
        const s = P('scale');
        pr = { logd: t => LN2 - 0.5 * LOG2PI - Math.log(s) - 0.5 * (t / s) * (t / s), tail: Infinity, describe: 'half-normal(scale ' + s + ')' };
        break;
      }
      case 'halfcauchy': {
        const s = P('scale');
        pr = { logd: t => LN2 - Math.log(Math.PI * s) - Math.log1p((t / s) * (t / s)), tail: 2, describe: 'half-Cauchy(scale ' + s + ')' };
        break;
      }
      case 'halft': {
        const s = P('scale'), df = P('df');
        const c = LN2 + lgamma((df + 1) / 2) - lgamma(df / 2) - 0.5 * Math.log(df * Math.PI) - Math.log(s);
        pr = { logd: t => c - (df + 1) / 2 * Math.log1p((t / s) * (t / s) / df), tail: df + 1, describe: 'half-Student-t(scale ' + s + ', df ' + df + ')' };
        break;
      }
      case 'uniform': {
        const a = P('upper');
        pr = { logd: t => (t >= 0 && t <= a) ? -Math.log(a) : -Infinity, tail: Infinity, upper: a, describe: 'uniform(0, ' + a + ')' };
        break;
      }
      case 'exponential': {
        const r = P('rate');
        pr = { logd: t => Math.log(r) - r * t, tail: Infinity, describe: 'exponential(rate ' + r + ')' };
        break;
      }
      case 'lognormal': {
        const m = P('meanlog'), sl = P('sdlog');
        pr = { logd: t => t > 0 ? -Math.log(t * sl) - 0.5 * LOG2PI - 0.5 * ((Math.log(t) - m) / sl) ** 2 : -Infinity, tail: Infinity, describe: 'log-normal(meanlog ' + m + ', sdlog ' + sl + ')' };
        break;
      }
      case 'jeffreys':
        pr = { logd: t => { let s = 0; for (const v of s2) { const r = t / (v + t * t); s += r * r; } return 0.5 * Math.log(s); }, tail: 1, proper: false, describe: 'Jeffreys (Tibshirani 1989), improper' };
        break;
      case 'dumouchel': {
        const s0 = Math.sqrt(k / s2.reduce((a, v) => a + 1 / v, 0));
        pr = { logd: t => Math.log(s0) - 2 * Math.log(s0 + t), tail: 2, describe: 'DuMouchel (s0 = ' + s0 + ')' };
        break;
      }
      case 'conventional': {
        const u = t => { if (!(t > 0)) return -Infinity; let s = 0; for (const v of s2) s += Math.log(v + t * t); return Math.log(t) - 1.5 * s / k; };
        const sc = Math.sqrt(s2.reduce((a, v) => a + v, 0) / k);
        let mx = -Infinity; const vals = [];
        eachNode(Math.log(sc) + U_LO, Math.log(sc) + U_HI, (uu, w) => { const l = Math.log(w) + uu + u(Math.exp(uu)); vals.push(l); if (l > mx) mx = l; });
        const lc = mx + Math.log(vals.reduce((a, l) => a + Math.exp(l - mx), 0));
        pr = { logd: t => u(t) - lc, tail: 2, describe: 'conventional' };
        break;
      }
    }
    if (pr.proper == null) pr.proper = true;
    if (pr.upper == null) pr.upper = Infinity;
    pr.type = type;
    return pr;
  }
  function eachNode(uLo, uHi, f) {
    const n = Math.max(1, Math.ceil((uHi - uLo) / PANEL)), h = (uHi - uLo) / n;
    for (let p = 0; p < n; p++) {
      const mid = uLo + (p + 0.5) * h;
      for (let g = 0; g < 20; g++) f(mid + 0.5 * h * GL.x[g], 0.5 * h * GL.w[g], p);
    }
    return { n, h };
  }

  function logSumExp(a) {
    let m = -Infinity;
    for (const x of a) if (x > m) m = x;
    if (!Number.isFinite(m)) return m;
    let s = 0;
    for (const x of a) s += Math.exp(x - m);
    return m + Math.log(s);
  }

  // ---------- normal mixtures ----------
  // mixture over nodes: weights w (sum 1), means m, sds s
  function Mixture(w, m, s) {
    const keep = [], mw = Math.max(...w);
    for (let j = 0; j < w.length; j++) if (w[j] > 1e-17 * mw) keep.push(j);
    // Most nodes sit at tau far below the standard errors, where the component no longer changes: thousands of
    // equal normals that made the page freeze for seconds. A run of neighbours whose mean and SD stay within EQ
    // SDs of its first member becomes one component at the weighted means; the density changes by about EQ^2.
    const EQ = 1e-7;
    this.w = []; this.m = []; this.s = [];
    for (let a = 0; a < keep.length;) {
      const m0 = m[keep[a]], s0 = s[keep[a]];
      let sw = 0, dm = 0, ds = 0, e = a;
      for (; e < keep.length; e++) {
        const j = keep[e];
        if (e > a && !(Math.abs(m[j] - m0) <= EQ * s0 && Math.abs(s[j] - s0) <= EQ * s0)) break;
        sw += w[j]; dm += w[j] * (m[j] - m0); ds += w[j] * (s[j] - s0);
      }
      this.w.push(sw); this.m.push(m0 + dm / sw); this.s.push(s0 + ds / sw);
      a = e;
    }
    const tw = this.w.reduce((a, b) => a + b, 0);
    this.w = this.w.map(x => x / tw);
  }
  Mixture.prototype.cdf = function (x) { let a = 0; for (let j = 0; j < this.w.length; j++) a += this.w[j] * pnorm((x - this.m[j]) / this.s[j]); return a; };
  Mixture.prototype.pdf = function (x) {
    if (!this.is) { this.is = this.s.map(s => 1 / s); this.cf = this.w.map((w, j) => w * this.is[j] / Math.sqrt(2 * Math.PI)); }
    const m = this.m, is = this.is, cf = this.cf;
    let a = 0;
    for (let j = 0; j < m.length; j++) { const z = (x - m[j]) * is[j]; if (z * z < 1500) a += cf[j] * Math.exp(-0.5 * z * z); }
    return a;
  };
  Mixture.prototype.quantile = function (p) {
    let c = 0, sc = 0;
    for (let j = 0; j < this.w.length; j++) { c += this.w[j] * this.m[j]; }
    for (let j = 0; j < this.w.length; j++) sc = Math.max(sc, this.s[j] * (this.w[j] > 1e-3 ? 1 : 0));
    if (!(sc > 0)) sc = Math.max(...this.s);
    let lo = c - sc, hi = c + sc;
    for (let i = 0; i < 2000 && this.cdf(lo) > p; i++) lo -= (hi - lo);
    for (let i = 0; i < 2000 && this.cdf(hi) < p; i++) hi += (hi - lo);
    let x = 0.5 * (lo + hi);
    for (let it = 0; it < 200; it++) {
      const F = this.cdf(x) - p;
      if (F < 0) lo = x; else hi = x;
      const f = this.pdf(x);
      let nx = x - F / f;
      if (!(nx > lo && nx < hi)) nx = 0.5 * (lo + hi);
      // stopping rule relative to the mixture's own scale (sc), never to 1: an absolute floor made quantiles
      // wrong for outcomes measured in very small units
      if (Math.abs(nx - x) <= 1e-14 * Math.max(sc, Math.abs(x)) || hi - lo <= 1e-15 * Math.max(sc, Math.abs(x))) { x = nx; break; }
      x = nx;
    }
    return x;
  };
  Mixture.prototype.mode = function (lo, hi) { return goldenMax(x => this.pdf(x), lo, hi); };

  function goldenMax(f, a, b) {
    const gr = (Math.sqrt(5) - 1) / 2;
    let c = b - gr * (b - a), d = a + gr * (b - a), fc = f(c), fd = f(d);
    // stop relative to the starting bracket (and to rounding), never to an absolute width: the result must not
    // depend on the unit of x
    const w0 = b - a;
    for (let it = 0; it < 300 && (b - a) > Math.max(1e-12 * w0, 2.3e-16 * (Math.abs(a) + Math.abs(b))); it++) {
      if (fc > fd) { b = d; d = c; fd = fc; c = b - gr * (b - a); fc = f(c); }
      else { a = c; c = d; fc = fd; d = a + gr * (b - a); fd = f(d); }
    }
    return 0.5 * (a + b);
  }
  // ---------- multimodality ----------
  // All local maxima of a density on a sorted grid xs (lf = log density at
  // xs), each refined by golden-section search on its bracketing grid cell
  // pair [x_(i-1), x_(i+1)]. Maxima whose valley to a higher maximum dips by
  // less than DIP (relative), or whose height is below MINH of the global
  // maximum, are numerical ripples and are dropped. Returns [{x, lf}] in
  // increasing x; the global mode is the one with the largest lf.
  const DIP = 1e-6, MINH = 1e-6;
  function localModes(logf, xs, lf) {
    const n = xs.length, cand = [];
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(lf[i])) continue;
      const l = i > 0 ? lf[i - 1] : -Infinity, r = i < n - 1 ? lf[i + 1] : -Infinity;
      if (lf[i] > l && lf[i] >= r) cand.push(i);
    }
    let top = -Infinity;
    for (const i of cand) if (lf[i] > top) top = lf[i];
    const refined = cand.filter(i => lf[i] >= top + Math.log(MINH)).map(i => {
      const a = xs[Math.max(0, i - 1)], b = xs[Math.min(n - 1, i + 1)];
      let x = xs[i], v = lf[i];
      if (b > a) { const xr = goldenMax(logf, a, b), vr = logf(xr); if (vr >= v) { x = xr; v = vr; } }
      return { i, x, lf: v };
    });
    const byHeight = refined.slice().sort((p, q) => q.lf - p.lf), kept = [];
    for (const c of byHeight) {
      let separate = true;
      for (const a of kept) {
        let valley = Infinity;
        for (let j = Math.min(a.i, c.i); j <= Math.max(a.i, c.i); j++) if (lf[j] < valley) valley = lf[j];
        if (!(valley < c.lf + Math.log1p(-DIP))) { separate = false; break; }
      }
      if (separate) kept.push(c);
    }
    return kept.sort((p, q) => p.x - q.x).map(c => ({ x: c.x, lf: c.lf }));
  }
  // Highest-posterior-density set: {x : pdf(x) >= c} with mass = level, found
  // on the grid xs (values pd = pdf(xs)): crossings are refined by bisection,
  // masses taken from the exact cdf, and c is found by bisection on log c.
  // Returns a list of [lower, upper] intervals (one when the set is connected).
  function hpdSet(pdf, cdf, xs, pd, level, loBound) {
    const n = xs.length;
    const cross = (i, c) => {             // pdf - c changes sign between xs[i] and xs[i+1]
      let a = xs[i], b = xs[i + 1];
      const up = pd[i] < c;
      for (let it = 0; it < 80 && b - a > 2.3e-16 * (Math.abs(a) + Math.abs(b)); it++) {
        const m = 0.5 * (a + b);
        if ((pdf(m) < c) === up) a = m; else b = m;
      }
      return 0.5 * (a + b);
    };
    const set = c => {
      const iv = [];
      let start = null;
      for (let i = 0; i < n; i++) {
        const inside = pd[i] >= c;
        if (inside && start === null) start = i === 0 ? (loBound != null ? loBound : xs[0]) : cross(i - 1, c);
        if (!inside && start !== null) { iv.push([start, cross(i - 1, c)]); start = null; }
      }
      if (start !== null) iv.push([start, xs[n - 1]]);
      return iv;
    };
    const mass = iv => iv.reduce((a, r) => a + cdf(r[1]) - cdf(r[0]), 0);
    let hiC = -Infinity;
    for (const v of pd) if (v > hiC) hiC = v;
    let a = Math.log(hiC) - 60, b = Math.log(hiC);
    for (let it = 0; it < 100 && b - a > 1e-13; it++) {
      const m = 0.5 * (a + b);
      if (mass(set(Math.exp(m))) >= level) a = m; else b = m;
    }
    return set(Math.exp(a));
  }
  // shortest single interval [q(p), q(p + level)] of any density (used when
  // it is multimodal, where the root of pdf(q(p)) = pdf(q(p + level)) need
  // not be unique): widths are scanned on the grid xs with cdf values F
  // (linear interpolation of the upper end), and the narrowest is refined by
  // golden-section search in p with exact quantiles
  function shortestScan(q, level, xs, F, pLo) {
    const n = xs.length, lo = pLo == null ? 1e-12 : pLo, top = 1 - level - 1e-12;
    let bi = -1, bw = Infinity, j = 0;
    for (let i = 0; i < n; i++) {
      const p = F[i];
      if (p < lo || p > top) continue;
      const t = p + level;
      while (j < n - 1 && F[j + 1] < t) j++;
      if (j >= n - 1) break;
      const f = F[j + 1] > F[j] ? (t - F[j]) / (F[j + 1] - F[j]) : 0;
      const w = xs[j] + f * (xs[j + 1] - xs[j]) - xs[i];
      if (w < bw) { bw = w; bi = i; }
    }
    const w = p => q(p + level) - q(p);
    if (bi < 0) return [q(lo), q(lo + level)];
    const a = Math.max(lo, F[Math.max(0, bi - 1)]), b = Math.min(top, F[Math.min(n - 1, bi + 1)]);
    let best = F[bi] < lo ? lo : Math.min(F[bi], top);
    if (b > a) { const p = goldenMax(t => -w(t), a, b); if (w(p) < w(best)) best = p; }
    if (pLo === 0 && w(0) <= w(best)) best = 0;
    return [q(best), q(best + level)];
  }
  const fmtModes = ms => ms.map(m => Number(m.x.toPrecision(4)).toString()).join(', ');
  function multimodalNote(what, modes, global, hpd) {
    let s = 'The posterior of ' + what + ' is multimodal; local modes at ' + fmtModes(modes) + ' (global mode ' + Number(global.toPrecision(4)) + ').';
    if (hpd) s += hpd.length > 1
      ? ' The shortest CrI shown is the shortest single interval; the highest-posterior-density set is the union ' + hpd.map(r => Number(r[0].toPrecision(4)) + ' to ' + Number(r[1].toPrecision(4))).join(' and ') + '.'
      : ' The highest-posterior-density set is a single interval (the shortest CrI shown).';
    return s;
  }

  // shortest interval of a unimodal density from its quantile and pdf
  function shortest(q, pdf, level, atZero) {
    if (atZero) return [0, q(level)];
    const h = p => pdf(q(p + level)) - pdf(q(p));
    const e = 1e-12, top = 1 - level;
    let a = e, b = top - e, fa = h(a), fb = h(b);
    if (fa <= 0) return [q(0), q(level)];
    if (fb >= 0) return [q(top), q(1)];
    let side = 0, p = a, prev = NaN;
    for (let it = 0; it < 200; it++) {          // Illinois regula falsi on [a, b]
      p = (a * fb - b * fa) / (fb - fa);
      if (Math.abs(p - prev) <= 1e-16 || !(p > a && p < b)) { if (!(p > a && p < b)) p = 0.5 * (a + b); else break; }
      prev = p;
      const fp = h(p);
      if (fp === 0) break;
      if (fp * fb > 0) { b = p; fb = fp; if (side === -1) fa /= 2; side = -1; }
      else { a = p; fa = fp; if (side === 1) fb /= 2; side = 1; }
      if (b - a < 1e-15) break;
    }
    return [q(p), q(p + level)];
  }

  // ---------- main fit ----------
  function fit(studies, opts) {
    opts = opts || {};
    if (!Array.isArray(studies) || !studies.length) throw new Error('At least one study is required.');
    const y = [], se = [];
    studies.forEach((s, i) => {
      const lab = 'Study ' + (i + 1) + (s.label != null ? ' (' + s.label + ')' : '');
      y.push(num(s.est != null ? s.est : s.y, lab + ' estimate'));
      se.push(num(s.se, lab + ' SE', true));
    });
    const k = y.length, v = se.map(s => s * s);
    // the tau grid runs from e^-40 to e^80 times the RMS standard error and tau is squared
    // below about 1e-145 the precisions 1 / SE^2 are near the largest number and their weighted sums lose digits or overflow
    v.forEach((x, i) => { if (!(x > 1e-290) || !Number.isFinite(x * Math.exp(2 * U_HI))) throw new Error('Study ' + (i + 1) + ' SE = ' + se[i] + ': outside the supported numerical range (about 1e-145 to 1e+100). Rescale the outcome (for example to other units) and run again.'); });
    const level = opts.level == null ? 0.95 : num(opts.level, 'Credible level', true);
    if (!(level > 0 && level < 1)) throw new Error('Credible level = ' + level + ': must be between 0 and 1.');
    const mp = opts.muPrior || { type: 'flat' };
    const flat = mp.type !== 'normal';
    const m0 = flat ? 0 : num(mp.mean, 'Effect prior mean'), A0 = flat ? 0 : 1 / Math.pow(num(mp.sd, 'Effect prior SD', true), 2);
    const prior = makePrior(opts.tauPrior || { type: 'halfnormal', scale: 0.5 }, se);
    const warnings = [];
    let b = prior.tail + (k - 1) + (flat ? 0 : 1);
    if (Number.isFinite(prior.upper)) b = Infinity;
    if (!(b > 1)) throw new Error('Posterior is improper: ' + prior.describe + ' with ' + (flat ? 'a flat effect prior' : 'this effect prior') + ' and k = ' + k + '. Use a proper tau prior or more studies.');

    const cond = t => {
      const t2 = t * t;
      let A = A0, B = m0 * A0;
      for (let i = 0; i < k; i++) { const w = 1 / (v[i] + t2); A += w; B += w * y[i]; }
      return { m: B / A, s2: 1 / A, A };
    };
    const loglik = t => {
      const c = cond(t), t2 = t * t;
      let ll = 0;
      for (let i = 0; i < k; i++) { const V = v[i] + t2, r = y[i] - c.m; ll -= 0.5 * (LOG2PI + Math.log(V) + r * r / V); }
      if (!flat) ll -= 0.5 * (LOG2PI - Math.log(A0) + A0 * (m0 - c.m) * (m0 - c.m));
      return ll + 0.5 * (LOG2PI - Math.log(c.A));
    };
    const logpost = t => loglik(t) + prior.logd(t);

    const sc = Math.sqrt(v.reduce((a, x) => a + x, 0) / k);
    const uLo = Math.log(sc) + U_LO;
    const uHi = Number.isFinite(prior.upper) ? Math.log(prior.upper) : Math.log(sc) + U_HI;
    if (!(uHi > uLo)) throw new Error('Tau prior upper bound is too small relative to the standard errors.');
    const nodes = [];
    let C = -Infinity;
    let priorMass = 0;
    const geom = eachNode(uLo, uHi, (u, w, p) => {
      const t = Math.exp(u), lp = logpost(t);
      if (prior.proper) { const ld = prior.logd(t); if (Number.isFinite(ld)) priorMass += w * Math.exp(u + ld); }
      if (!Number.isFinite(lp)) return;
      const l = Math.log(w) + u + lp;
      nodes.push({ t, l, p, c: cond(t) });
      if (lp > C) C = lp;
    });
    // A proper prior must integrate to 1 on the grid that integrates the posterior. If it does not, the prior is
    // too narrow for the panels (a log-normal with sdlog near 0.001) or lies below or above the grid (a scale of
    // 1e-20 standard errors), and the posterior, the marginal likelihood and the Bayes factors would be wrong
    // with no sign of it. (The conventional prior is normalised on this grid, so it is not checked.)
    if (prior.proper && prior.type !== 'conventional' && !(Math.abs(priorMass - 1) <= 1e-6))
      throw new Error('The tau prior (' + prior.describe + ') cannot be integrated accurately by this panel: its grid, which runs from ' +
        Math.exp(uLo).toPrecision(3) + ' to ' + Math.exp(uHi).toPrecision(3) + ' (set from the standard errors), holds ' + Number(priorMass.toPrecision(6)) +
        ' of the prior mass instead of 1. The prior is too narrow, or lies almost entirely below or above that range. Not fitted. Use a wider prior; for a known tau use the fixed-tau tools above.');
    if (!nodes.length || !Number.isFinite(C)) throw new Error('Posterior of tau could not be evaluated (degenerate integrand).');
    let Z = 0;
    for (const n of nodes) { n.e = Math.exp(n.l - C); Z += n.e; }
    if (!(Z > 0) || !Number.isFinite(Z)) throw new Error('Posterior of tau could not be normalised.');
    const W = nodes.map(n => n.e / Z);
    const dens = t => t < 0 ? 0 : Math.exp(logpost(t) - C) / Z;

    // ---- tau: cdf via panel masses + partial panel
    const panelMass = new Array(geom.n).fill(0);
    nodes.forEach((n, j) => { panelMass[n.p] += W[j]; });
    const cum = [0];
    for (let p = 0; p < geom.n; p++) cum.push(cum[p] + panelMass[p]);
    const partial = (p, u) => {                 // mass of panel p from its start to u
      const a = uLo + p * geom.h;
      if (u <= a) return 0;
      const h = u - a, mid = a + h / 2;
      let s = 0;
      for (let g = 0; g < 20; g++) { const uu = mid + 0.5 * h * GL.x[g], t = Math.exp(uu); const d = dens(t); if (d > 0) s += 0.5 * h * GL.w[g] * t * d; }
      return s;
    };
    const tauCdf = t => {
      if (!(t > 0)) return 0;
      const u = Math.log(t);
      if (u <= uLo) return 0;
      if (u >= uHi) return 1;
      const p = Math.min(geom.n - 1, Math.floor((u - uLo) / geom.h));
      return Math.min(1, cum[p] + partial(p, u));
    };
    const tauQ = pr => {
      if (pr <= 0) return 0;
      if (pr >= 1) return Number.isFinite(prior.upper) ? prior.upper : Infinity;
      let p = 0;
      while (p < geom.n - 1 && cum[p + 1] < pr) p++;
      let a = uLo + p * geom.h, bb = a + geom.h;
      for (let it = 0; it < 100 && bb - a > 1e-15; it++) {
        const mid = 0.5 * (a + bb);
        if (cum[p] + partial(p, mid) < pr) a = mid; else bb = mid;
      }
      return Math.exp(0.5 * (a + bb));
    };
    // tau moments
    const tailText = 'p(tau | y) decays like tau^-' + b + ' (tau prior tail tau^-' + prior.tail + ', k = ' + k + ', ' + (flat ? 'flat' : 'normal') + ' effect prior)';
    const why = (what, need, extra) => what + ' does not exist' + (extra || '') + ': ' + tailText + ', and it needs an exponent above ' + need + '.';
    // Tail beyond the grid's upper end T: there p(tau | y) ~ tau^-b, so for f(tau) ~ tau^r the omitted
    // part of E[f] is p(T) T f(T) / (b - 1 - r) (relative to the grid mass). Near a moment's existence
    // boundary (b just above r + 1) this is a large share and must be added, not dropped.
    const T = Math.exp(uHi);
    const hasTail = !Number.isFinite(prior.upper) && Number.isFinite(b);
    const lpT = hasTail ? logpost(T) : -Infinity;
    const dT = Number.isFinite(lpT) ? Math.exp(lpT - C) / Z : 0;
    const nodeT = { t: T, c: cond(T) }, nodeTe = { t: T / Math.E, c: cond(T / Math.E) };
    const tailOf = f => {
      if (!(dT > 0)) return 0;
      const fT = f(nodeT), fe = f(nodeTe);
      if (!Number.isFinite(fT) || fT === 0) return 0;
      const ratio = fT / fe, r = ratio > 0 && Number.isFinite(ratio) ? Math.log(ratio) : 0;
      return b - 1 - r > 0 ? dT * T * fT / (b - 1 - r) : 0;
    };
    const tail0 = tailOf(() => 1);
    const avg = (vals, f) => (vals.reduce((a, x, j) => a + W[j] * x, 0) + tailOf(f)) / (1 + tail0);
    const mom = m => avg(nodes.map(n => Math.pow(n.t, m)), n => Math.pow(n.t, m));
    const tmean = b > 2 ? mom(1) : null;
    const tsd = b > 3 ? Math.sqrt(Math.max(0, mom(2) - tmean * tmean)) : null;
    // tau modes: every local maximum of p(tau | y) on the quadrature grid
    // (tau = 0, every node, and a finite prior upper bound), each refined
    // by golden-section search; the global maximum is the mode
    const lp0 = logpost(0);
    const tg = [0].concat(nodes.map(n => n.t));
    if (Number.isFinite(prior.upper) && prior.upper > tg[tg.length - 1]) tg.push(prior.upper);
    const tl = tg.map(t => logpost(t));
    const tModes = localModes(logpost, tg, tl);
    // a maximum next to tau = 0 that is no higher than tau = 0 itself is the boundary mode 0
    for (const m of tModes) if (m.x <= tg[2] && Number.isFinite(lp0) && lp0 >= m.lf) { m.x = 0; m.lf = lp0; }
    let tg0 = tModes[0];
    for (const m of tModes) if (m.lf > tg0.lf) tg0 = m;
    // At tau far below the standard errors log p(tau | y) is flat to rounding, so the top ripple there is the boundary mode 0
    if (tg0.x < 1e-6 * sc && Number.isFinite(lp0) && tg0.lf - lp0 <= 1e-9) { tg0.x = 0; tg0.lf = lp0; }
    const tmode = tg0.x;
    const lowerP = (1 - level) / 2;
    let tauShort, tauHpd = null;
    if (tModes.length > 1) {
      tauHpd = hpdSet(dens, tauCdf, tg, tg.map(dens), level, 0);
      tauShort = tauHpd.length === 1 ? tauHpd[0] : shortestScan(tauQ, level, tg, tg.map(tauCdf), 0);
    } else tauShort = shortest(tauQ, dens, level, tmode === 0);
    const tau = { mode: tmode, median: tauQ(0.5), mean: tmean, sd: tsd, lower: tauQ(lowerP), upper: tauQ(1 - lowerP), slower: tauShort[0], supper: tauShort[1], notes: {} };
    tau.modes = tModes.map(m => m.x); tau.multimodal = tModes.length > 1;
    if (tau.multimodal) { tau.hpd = tauHpd; tau.notes.mode = multimodalNote('tau', tModes, tmode, tauHpd); }
    if (tmean === null) tau.notes.mean = why('The posterior mean of tau', 2) + ' Use the median.';
    if (tsd === null) tau.notes.sd = why('The posterior SD of tau', 3);

    // ---- mixtures
    // has1 / has2: whether the mean / SD exist (decided analytically above)
    function summarise(mf, vf, has1, has2, full, what) {
      const m = nodes.map(n => mf(n)), s2 = nodes.map(n => vf(n));
      // about the first value: a mean of 1e6 with a spread of 1e-9 has no digits left for the SD otherwise
      const at = m[0], mean = has1 ? at + avg(m.map(x => x - at), n => mf(n) - at) : null;
      // Variance about the mean, not E[x^2] - mean^2: with estimates far from zero beside their SEs (a shift of
      // 1e6 at SEs of 0.1) the difference of two numbers near mean^2 lost its digits and the SD was wrong while
      // the quantiles were right. avg() is a normalised average, so the two forms are the same quantity.
      const sd = has1 && has2 ? Math.sqrt(Math.max(0, avg(s2.map((x, j) => x + (m[j] - mean) * (m[j] - mean)), n => vf(n) + (mf(n) - mean) * (mf(n) - mean)))) : null;
      const mix = new Mixture(W, m, s2.map(Math.sqrt));
      const q = p => mix.quantile(p);
      const out = { mean, sd, median: q(0.5), lower: q(lowerP), upper: q(1 - lowerP), notes: {} };
      if (full !== false) {
        // every local maximum of the mixture density on a fine grid over
        // [q(1e-6), q(1 - 1e-6)] (2001 points, plus 1001 over the central
        // [q(0.005), q(0.995)]), each refined by golden-section search
        const a = q(1e-6), z = q(1 - 1e-6), c0 = q(0.005), c1 = q(0.995), xs = [];
        for (let i = 0; i <= 2000; i++) xs.push(a + (z - a) * i / 2000);
        for (let i = 0; i <= 1000; i++) xs.push(c0 + (c1 - c0) * i / 1000);
        xs.sort((u, w) => u - w);
        const pd = xs.map(x => mix.pdf(x)), lpdf = x => Math.log(mix.pdf(x));
        const modes = localModes(lpdf, xs, pd.map(Math.log));
        let g = modes[0];
        for (const m of modes) if (m.lf > g.lf) g = m;
        out.mode = g.x; out.modes = modes.map(m => m.x); out.multimodal = modes.length > 1;
        let sh;
        if (out.multimodal) {
          out.hpd = hpdSet(x => mix.pdf(x), x => mix.cdf(x), xs, pd, level);
          sh = out.hpd.length === 1 ? out.hpd[0] : shortestScan(q, level, xs, xs.map(x => mix.cdf(x)));
          out.notes.mode = multimodalNote(what, modes, g.x, out.hpd);
        } else sh = shortest(q, x => mix.pdf(x), level, false);
        out.slower = sh[0]; out.supper = sh[1];
      }
      out.cdf = x => mix.cdf(x); out.pdf = x => mix.pdf(x); out.quantile = q;
      return out;
    }
    const mu = summarise(n => n.c.m, n => n.c.s2, !flat || b > 2, !flat || b > 3, true, 'mu');
    const pred = summarise(n => n.c.m, n => n.c.s2 + n.t * n.t, b > 2, b > 3, true, 'the predictive effect (theta new)');
    const flatNote = ' (flat effect prior: the conditional SD of mu grows like tau / sqrt(k))';
    if (mu.mean === null) mu.notes.mean = why('The posterior mean of mu', 2, flatNote) + ' Use the median.';
    if (mu.sd === null) mu.notes.sd = why('The posterior SD of mu', 3, flatNote);
    if (pred.mean === null) pred.notes.mean = why('The mean of the posterior predictive distribution', 2) + ' Use the median.';
    if (pred.sd === null) pred.notes.sd = why('The SD of the posterior predictive distribution', 3);
    for (const o of [tau, mu, pred]) for (const key of ['mean', 'sd']) if (o.notes[key]) warnings.push(o.notes[key]);
    // f = v / (v + tau^2) written as 1 / (1 + tau^2 / v): tau^2 times y or v overflowed for outcomes of order
    // 1e76 and above (the tau grid runs to e^80 standard errors) and the fit stopped with a TypeError
    const shrinkF = (n, i) => 1 / (1 + n.t * n.t / v[i]);
    const shrink = y.map((yi, i) => summarise(
      n => { const f = shrinkF(n, i); return yi + (n.c.m - yi) * f; },
      n => { const r = n.t * n.t / v[i], f = shrinkF(n, i); return v[i] * (Number.isFinite(r) ? r / (1 + r) : 1) + f * f * n.c.s2; },
      true, true, opts.shrinkFull !== false, 'the effect of study ' + (i + 1)));

    // ---- Bayes factors H0:H1 and marginal likelihood (need proper priors)
    //      all on the log scale: log p(y) = log sum_j w_j t_j p(t_j) p(y | t_j)
    let bf_tau0 = null, bf_mu0 = null, logml = null, log_bf_tau0 = null, log_bf_mu0 = null;
    if (prior.proper) {
      const lZ = C + Math.log(Z);            // = logsumexp(n.l): C is subtracted before exp
      log_bf_tau0 = loglik(0) - lZ;          // improper flat-mu constants cancel
      if (!flat) {
        logml = lZ;
        const l0 = t => { let s = 0; for (let i = 0; i < k; i++) { const V = v[i] + t * t; s -= 0.5 * (LOG2PI + Math.log(V) + y[i] * y[i] / V); } return s; };
        const terms = [];
        eachNode(uLo, uHi, (u, w) => { const t = Math.exp(u), l = Math.log(w) + u + prior.logd(t) + l0(t); if (Number.isFinite(l)) terms.push(l); });
        log_bf_mu0 = logSumExp(terms) - logml;
      }
      bf_tau0 = Math.exp(log_bf_tau0);
      if (log_bf_mu0 !== null) bf_mu0 = Math.exp(log_bf_mu0);
    }
    // Under a flat mu prior the tau = 0 Bayes factor is kept, but flagged: it
    // relies on the improper prior's arbitrary constant cancelling between H0
    // and H1, and bayesmeta::bayesmeta() returns NA for it.
    const bf_tau0_note = (flat && log_bf_tau0 !== null) ? FLAT_BF_NOTE : null;
    for (const o of [tau, mu, pred].concat(shrink)) if (o.notes.mode) warnings.push(o.notes.mode);
    if (k < 3) warnings.push('k = ' + k + ': results depend strongly on the tau prior; compare several priors.');

    const strip = o => {
      const r = { mode: o.mode, median: o.median, mean: o.mean, sd: o.sd, lower: o.lower, upper: o.upper, slower: o.slower, supper: o.supper, notes: o.notes };
      if (o.modes) { r.modes = o.modes; r.multimodal = o.multimodal; r.hpd = o.hpd || [[o.slower, o.supper]]; }
      return r;
    };
    return {
      k, level, flatMu: flat, prior: prior.describe, priorProper: prior.proper,
      tau: strip(tau), mu: strip(mu), pred: strip(pred), shrink: shrink.map(strip),
      bf_tau0, bf_mu0, log_bf_tau0, log_bf_mu0, bf_tau0_note, logml, tailExponent: b, warnings,
      tauCdf, tauQuantile: tauQ, tauPdf: dens,
      muCdf: mu.cdf, muPdf: mu.pdf, muQuantile: mu.quantile,
      predCdf: pred.cdf, predQuantile: pred.quantile,
      labels: studies.map((s, i) => s.label != null ? String(s.label) : 'Study ' + (i + 1)), y, se
    };
  }

  const FLAT_BF_NOTE = 'Note on the Bayes factor for tau = 0: the effect prior is flat (improper), so this Bayes factor depends on the improper prior\'s arbitrary constant cancelling between tau = 0 and tau > 0. bayesmeta does not report it (NA) under an improper effect prior. Use a proper normal effect prior for a Bayes factor that does not rest on this cancellation.';

  // ---------- optional panel ----------
  const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = x => x == null ? 'n/a' : Number.isFinite(x) ? Number(x.toPrecision(6)).toString() : 'n/a';
  // a location of a posterior: 6 significant digits, and more where its interval is narrow beside it, so that
  // 1000000.0946 to 1000000.3816 is not printed as "1000000 to 1000000"
  const fmtIn = (x, o) => {
    const w = o.upper - o.lower;
    if (x == null || !Number.isFinite(x) || !(w > 0) || !(Math.abs(x) > 100 * w)) return fmt(x);
    return Number(x.toPrecision(Math.min(17, 4 + Math.ceil(Math.log10(Math.abs(x) / w))))).toString();
  };
  // a log Bayes factor / log marginal likelihood: 6 significant digits, and never fewer than 4 decimals, so that the
  // log printed beside a Bayes factor reproduces that factor's 4 digits (6 significant digits of -997168.7383 is
  // -997169, whose exponential differs from the printed BF in the first digit)
  const fmtLog = x => x == null ? 'n/a' : !Number.isFinite(x) ? 'n/a' : Math.abs(x) < 100 ? Number(x.toPrecision(6)).toString() : Number(x.toFixed(4)).toString();
  // a Bayes factor from its natural log: plain for 1e-4..1e4, else scientific
  // notation built from the log, so values beyond double range still print
  function fmtBF(lb) {
    if (lb == null || Number.isNaN(lb)) return 'n/a';
    if (!Number.isFinite(lb)) return lb > 0 ? 'Infinity' : '0';
    const l10 = lb / Math.LN10;
    if (Math.abs(l10) < 4) return Number(Math.exp(lb).toPrecision(4)).toString();
    let e = Math.floor(l10), m = Math.pow(10, l10 - e);
    if (Number(m.toPrecision(4)) >= 10) { m /= 10; e += 1; }
    return m.toPrecision(4) + 'e' + (e < 0 ? '-' : '+') + Math.abs(e);
  }
  function table(caption, headers, rows) {
    return '<table><caption>' + escape(caption) + '</caption><thead><tr>' + headers.map(h => '<th scope="col">' + escape(h) + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map(r => '<tr>' + r.map((c, i) => (i === 0 ? '<th scope="row">' : '<td>') + escape(c) + (i === 0 ? '</th>' : '</td>')).join('') + '</tr>').join('') + '</tbody></table>';
  }
  function renderHTML(r, parseWarnings) {
    const L = Number((r.level * 100).toPrecision(8)) + '%';
    const notes = [];
    const mom = (o, key) => {
      if (o[key] != null || !(o.notes && o.notes[key])) return key === 'mean' ? fmtIn(o.mean, o) : fmt(o[key]);
      if (notes.indexOf(o.notes[key]) < 0) notes.push(o.notes[key]);
      return 'does not exist [' + (notes.indexOf(o.notes[key]) + 1) + ']';
    };
    // multimodal marginals: the mode cell says so, a single shortest interval
    // that is not the whole highest-density set is labelled as such, and the
    // note (local modes, HPD set) is shown below the table
    const sCell = o => fmtIn(o.slower, o) + ' to ' + fmtIn(o.supper, o) + (o.multimodal && o.hpd && o.hpd.length > 1 ? ' (single interval; HPD set: see multimodality note)' : '');
    const mCell = o => fmtIn(o.mode, o) + (o.multimodal ? ' (global; multimodal: see note)' : '');
    const row = (name, o) => [name, mCell(o), fmtIn(o.median, o), mom(o, 'mean'), mom(o, 'sd'), fmtIn(o.lower, o) + ' to ' + fmtIn(o.upper, o), sCell(o)];
    const heads = ['Quantity', 'Mode', 'Median', 'Mean', 'SD', L + ' equal-tailed CrI', L + ' shortest CrI'];
    let h = '<p>Full Bayesian fit, integrated over tau. Tau prior: ' + escape(r.prior) + '. Effect prior: ' + (r.flatMu ? 'flat (improper uniform)' : 'normal') + '. k = ' + r.k + '.</p>';
    const momentNotes = [r.tau, r.mu, r.pred].flatMap(o => ['mean', 'sd'].map(key => o.notes && o.notes[key]).filter(Boolean));
    const modeNotes = [r.tau, r.mu, r.pred].concat(r.shrink).map(o => o.notes && o.notes.mode).filter(Boolean);
    const warns = (parseWarnings || []).concat(r.warnings.filter(w => momentNotes.indexOf(w) < 0 && modeNotes.indexOf(w) < 0));
    if (warns.length) h += '<ul class="bf-warnings">' + warns.map(w => '<li>' + escape(w) + '</li>').join('') + '</ul>';
    h += table('Marginal posterior summaries', heads, [row('tau (heterogeneity SD)', r.tau), row('mu (overall effect)', r.mu), row('theta new (posterior predictive)', r.pred)]);
    if (notes.length) h += '<ol class="bf-notes">' + notes.map(n => '<li>' + escape(n) + '</li>').join('') + '</ol>';
    if (modeNotes.length) h += '<ul class="bf-multimodal" role="note">' + modeNotes.map(n => '<li>' + escape(n) + '</li>').join('') + '</ul>';
    h += table('Shrinkage estimates (posterior of each study\'s own effect)', ['Study', 'y', 'SE', 'Median', 'Mean', 'SD', L + ' equal-tailed CrI', L + ' shortest CrI'],
      r.shrink.map((o, i) => [r.labels[i], fmtIn(r.y[i], o), fmt(r.se[i]), fmtIn(o.median, o), fmtIn(o.mean, o), fmt(o.sd), fmtIn(o.lower, o) + ' to ' + fmtIn(o.upper, o), sCell(o)]));
    const bfNote = r.priorProper ? '' : ' (not available: the tau prior is improper)';
    const muNote = r.flatMu ? ' (needs a proper effect prior)' : bfNote;
    const tauNote = r.bf_tau0_note ? ' (flat effect prior: see note below)' : '';
    h += table('Bayes factors (H0 : H1) and marginal likelihood', ['Quantity', 'Value'], [
      ['BF for tau = 0' + bfNote + tauNote, fmtBF(r.log_bf_tau0)],
      ['log BF for tau = 0' + bfNote + tauNote, fmtLog(r.log_bf_tau0)],
      ['BF for mu = 0' + muNote, fmtBF(r.log_bf_mu0)],
      ['log BF for mu = 0' + muNote, fmtLog(r.log_bf_mu0)],
      ['log marginal likelihood' + muNote, fmtLog(r.logml)]]);
    if (r.bf_tau0_note) h += '<p class="bf-flat-note" role="note">' + escape(r.bf_tau0_note) + '</p>';
    return h;
  }
  function readOptions(get) {
    const type = get('prior').value, spec = { type };
    for (const p of (PRIORS[type] || { params: [] }).params) spec[p] = get(p).value;
    const muPrior = get('flat').checked ? { type: 'flat' } : { type: 'normal', mean: get('mu0').value, sd: get('musd').value };
    return { tauPrior: spec, muPrior, level: get('level').value };
  }
  function mount(d) {
    const s = d.createElement('section');
    s.id = 'bf-panel'; s.setAttribute('aria-label', 'Full Bayesian (integrate over tau)');
    const opt = Object.entries(PRIORS).map(([k, p]) => '<option value="' + k + '">' + escape(p.label) + '</option>').join('');
    const inp = (id, label, val) => '<label>' + escape(label) + ' <input id="bf-' + id + '" type="number" step="any" value="' + val + '"></label> ';
    s.innerHTML = '<details><summary>Full Bayesian (integrate over tau)</summary>' +
      '<p>Integrates the posterior over the heterogeneity SD tau under a chosen tau prior, instead of plugging in one tau value. Gives marginal posteriors of tau and mu, the posterior predictive for a new study, shrinkage estimates and Bayes factors. Uses the current study input above. The plug-in result above is unchanged. Run explicitly after changes.</p>' +
      '<label>Tau prior <select id="bf-prior">' + opt + '</select></label> ' +
      inp('scale', 'Scale (half-normal, half-Cauchy, half-t)', '0.5') + inp('df', 'Degrees of freedom (half-t)', '3') +
      inp('upper', 'Upper bound (uniform)', '2') + inp('rate', 'Rate (exponential)', '2') +
      inp('meanlog', 'Mean of log tau (log-normal)', '-1') + inp('sdlog', 'SD of log tau (log-normal)', '1') +
      '<label><input id="bf-flat" type="checkbox" checked> Flat effect prior (mu)</label> ' +
      inp('mu0', 'Effect prior mean', '0') + inp('musd', 'Effect prior SD', '4') + inp('level', 'Credible level', '0.95') +
      '<button type="button" id="bf-run">Run full Bayesian fit</button><div id="bf-result" aria-live="polite"></div></details>';
    d.body.appendChild(s);
    const get = id => d.getElementById('bf-' + id), out = get('result');
    // an R answer on the page was for the panel as it was: r-check.js clears it
    const changed = () => { if (root.dispatchEvent && root.Event) root.dispatchEvent(new root.Event('bayesian-ma:analysis-change')); };
    get('run').addEventListener('click', () => {
      out.textContent = '';
      try {
        const parsed = root.BayesInput.parseStudies(d.getElementById('f-data').value);
        // no partial fit after a refused row, as on the rest of the page
        if (parsed.warnings.length) throw new Error('Not fitted. Correct or remove: ' + parsed.warnings.join('; '));
        if (!parsed.studies.length) throw new Error('No valid study rows.');
        const o = readOptions(get), n = x => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === 'type' ? v : Number(v)]));
        const r = fit(parsed.studies, o);
        r.options = { tauPrior: n(o.tauPrior), muPrior: n(o.muPrior) };   // what the R script (r-check.js) repeats
        api.last = r;
        out.innerHTML = renderHTML(r, []);
      } catch (e) { api.last = null; out.textContent = e.message; }
      changed();
    });
    const invalidate = () => { if (out.innerHTML || out.textContent) { const had = api.last; api.last = null; out.textContent = 'Inputs changed. Run full Bayesian fit again.'; if (had) changed(); } };
    s.addEventListener('input', invalidate); s.addEventListener('change', invalidate);
    d.getElementById('f-data').addEventListener('input', invalidate);
    d.addEventListener('change', e => { if (e.target && e.target.id === 'file-import') invalidate(); });
    d.addEventListener('click', e => { if (e.target && /^btn-(?!r-)/.test(e.target.id || '')) invalidate(); });   // btn-r-*: the R check changes no input
  }

  const api = { fit, makePrior, PRIORS, renderHTML, mount, readOptions, pnorm, fmtBF, last: null };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.BayesFull = api;
    root.__almBayesFull = (studies, opts) => fit(studies, opts);
    if (root.document && root.document.addEventListener) root.document.addEventListener('DOMContentLoaded', () => mount(root.document));
  }
})(typeof window !== 'undefined' ? window : globalThis);
