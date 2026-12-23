/* exact-optimal.js: optimal conditional confidence distribution for a common odds ratio or rate ratio in 2x2 tables.
 *
 * Cunen C, Hjort NL (2026), Optimal inference via confidence distributions for two-by-two tables modelled as Poisson pairs,
 * arXiv 2602.18087, section 2. The paper gives the rate ratio; the odds ratio is the same construction with binomial arms.
 *
 * Given the total events t_i of every study, the treatment events x_i follow a one-parameter exponential family in the log ratio
 * theta:  P(x_i = x) ~ c_i(x) exp(x theta), with
 *   odds ratio (binomial arms):       c_i(x) = choose(n_i, x) choose(m_i, t_i - x)      Fisher's noncentral hypergeometric
 *   rate ratio (Poisson pairs):       c_i(x) = choose(t_i, x) (n_i / m_i)^x             binomial(t_i, n r / (n r + m))
 * so S = sum x_i is sufficient, its law is the convolution of the c_i, and the confidence distribution is
 *   C(theta) = P(S > s) + P(S = s) / 2   (half-correction, "mid"),
 * whose alpha/2 and 1 - alpha/2 quantiles are the interval. The "strict" interval uses P(S >= s) and P(S <= s) instead and equals
 * stats::mantelhaen.test(exact = TRUE) for the odds ratio. A study whose total fixes its table carries no information here.
 * The paper simulates the law of S; the convolution below is exact. Browser: window.AlmExactOptimal. Node: module.exports.
 */
(function (global) {
  'use strict';
  const LF = [0, 0];
  function lfact(n) { for (let i = LF.length; i <= n; i++) LF.push(LF[i - 1] + Math.log(i)); return LF[n]; }
  const lchoose = (n, k) => lfact(n) - lfact(k) - lfact(n - k);
  const isCount = v => Number.isSafeInteger(v) && v >= 0;

  function prepare(studies, measure) {
    if (measure !== 'OR' && measure !== 'RR') throw Error('measure must be OR or RR');
    if (!Array.isArray(studies) || !studies.length) throw Error('at least 1 study is needed');
    const parts = []; let s = 0, min = 0, max = 0;
    studies.forEach((d, i) => {
      if (![d.x, d.n, d.y, d.m].every(isCount) || d.n < 1 || d.m < 1 || d.x > d.n || d.y > d.m) throw Error('study ' + (i + 1) + ': counts must be whole numbers with events no larger than the arm');
      const t = d.x + d.y, lo = measure === 'OR' ? Math.max(0, t - d.m) : 0, hi = measure === 'OR' ? Math.min(d.n, t) : t;
      if (lo === hi) return;
      const l = [];
      for (let x = lo; x <= hi; x++) l.push(measure === 'OR' ? lchoose(d.n, x) + lchoose(d.m, t - x) : lchoose(t, x) + x * Math.log(d.n / d.m));
      parts.push({ lo, l }); s += d.x; min += lo; max += hi;
    });
    if (!parts.length) throw Error('no study has both an event and a non-event to compare, so the ratio cannot be estimated');
    return { parts, s, min, max, used: parts.length, cache: null };
  }
  // Law of S at theta, by convolution of the tilted, normalised study laws. A law computed at theta0 is re-tilted to a
  // nearby theta: the variance of S changes by at most exp(|theta - theta0|), so within 0.7 and 6 standard deviations of S no
  // relevant probability has underflowed.
  function law(F, theta) {
    let c = F.cache;
    if (!c || Math.abs(theta - c.theta) > 0.7 || Math.abs(theta - c.theta) * c.sd > 6) {
      let p = [1];
      for (const q of F.parts) {
        const e = q.l.map((v, j) => v + j * theta), top = e.reduce((a, b) => (b > a ? b : a), -Infinity), w = e.map(v => Math.exp(v - top));
        const tot = w.reduce((a, b) => a + b, 0), r = new Array(p.length + w.length - 1).fill(0);
        for (let i = 0; i < p.length; i++) if (p[i] > 0) for (let j = 0; j < w.length; j++) r[i + j] += p[i] * w[j] / tot;
        p = r;
      }
      let m = 0, v = 0; p.forEach((q, i) => { m += i * q; }); p.forEach((q, i) => { v += (i - m) * (i - m) * q; });
      c = F.cache = { theta, p, m, sd: Math.sqrt(v) };
    }
    const d = theta - c.theta, w = d === 0 ? c.p : c.p.map((q, i) => (q > 0 ? q * Math.exp((i - c.m) * d) : 0));       // 0 * Infinity would be NaN
    let below = 0, above = 0, mean = 0; const at = F.s - F.min;
    for (let i = 0; i < w.length; i++) { if (i < at) below += w[i]; else if (i > at) above += w[i]; mean += i * w[i]; }
    const tot = below + above + w[at];
    if (!(tot > 0 && tot < Infinity)) throw Error('numerical failure in the exact distribution');
    return { below: below / tot, at: w[at] / tot, above: above / tot, mean: F.min + mean / tot };
  }
  // Root of an increasing function of theta, bracketed outwards from `at`; the caller has checked that a finite root exists.
  function root(f, at, step) {
    let lo = at, hi = at, h = step;
    if (f(at) > 0) do { hi = lo; lo -= h; h *= 2; if (lo < -1e4) throw Error('lower bracket not found'); } while (f(lo) > 0);
    else do { lo = hi; hi += h; h *= 2; if (hi > 1e4) throw Error('upper bracket not found'); } while (f(hi) < 0);
    for (let i = 0; i < 200 && hi - lo > 1e-11 * Math.max(1, Math.abs(lo)); i++) { const c = (lo + hi) / 2; if (f(c) > 0) hi = c; else lo = c; }
    return (lo + hi) / 2;
  }
  function fit(studies, opts) {
    const o = Object.assign({ measure: 'OR', level: 0.95 }, opts);
    if (!(o.level > 0.5 && o.level < 1)) throw Error('level must lie between 0.5 and 1');
    const F = prepare(studies, o.measure), a = (1 - o.level) / 2, atMin = F.s === F.min, atMax = F.s === F.max;
    const z = law(F, 0), tail = Math.min(z.above, z.below);        // the smaller tail, so that a tiny p-value is not lost to rounding
    const up = (h) => th => { const w = law(F, th); return w.above + h * w.at; }, down = (h) => th => { const w = law(F, th); return w.below + h * w.at; };
    const mle = atMin ? -Infinity : atMax ? Infinity : root(th => law(F, th).mean - F.s, 0, 0.5), from = Number.isFinite(mle) ? mle : 0;
    law(F, from); const step = Math.min(2, 1 / Math.max(F.cache.sd, 0.5));
    const lower = h => (atMin ? -Infinity : root(th => up(h)(th) - a, from, step)), upper = h => (atMax ? Infinity : root(th => a - down(h)(th), from, step));
    return {
      measure: o.measure, level: o.level, used: F.used, dropped: studies.length - F.used, s: F.s, min: F.min, max: F.max, mle,
      median: atMin ? -Infinity : atMax ? Infinity : root(th => up(0.5)(th) - 0.5, from, step),
      ci: [lower(0.5), upper(0.5)], p: Math.min(1, 2 * tail + z.at),
      strict: { ci: [lower(1), upper(1)], p: Math.min(1, 2 * (tail + z.at)) }
    };
  }
  // C(theta) at one theta, for a confidence curve.
  function cdf(studies, theta, measure) { const w = law(prepare(studies, measure || 'OR'), theta); return w.above + w.at / 2; }
  const api = { fit, cdf };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.AlmExactOptimal = api;
})(typeof window !== 'undefined' ? window : globalThis);
