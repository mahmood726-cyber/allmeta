/* Cross-design synthesis under stated bias limits.
 *
 * Study j estimates theta + D_j with variance v_j (+ tau^2, tau fixed in advance). The only assumption about the biases is
 * |D_j| <= boundRct for trials and |D_j| <= boundObs for observational studies. The estimate gives the observational pool
 * a share s; its largest bias is M = (1 - s) boundRct + s boundObs, and its interval has half-length se * q(M / se), q(m)
 * being the quantile of |N(m, 1)|. s minimises that half-length. It depends on the variances and limits only, so coverage
 * is kept whatever the biases inside the limits.
 *
 * Bounded-bias model, critical value and Q check: Zou and Ding, Bias-aware meta-analysis, arXiv 2610.32183v2, which uses
 * fixed-effect weights and one limit for all studies (published() below). Limits by design and weights chosen from the
 * limits are an extension made here. Benchmark: benchmark/beyond-r/bias-bounds/.
 */
(function (global) {
  "use strict";

  // Upper normal tail, relative error about 1e-13 (series near 0, continued fraction beyond).
  function upper(z) {
    if (z < 0) return 1 - upper(-z);
    if (z > 38) return 0;
    var d = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI), i;
    if (z < 3) { var t = z, s = z; for (i = 1; i < 200; i++) { t *= z * z / (2 * i + 1); s += t; if (t < 1e-17 * s) break; } return 0.5 - d * s; }
    var f = 0; for (i = 120; i > 0; i--) f = i / (z + f);
    return d / (z + f);
  }
  // Root of a monotone function on [lo, hi] with a sign change.
  function bisect(f, lo, hi) {
    var up = f(hi) > 0;
    for (var i = 0; i < 100 && hi - lo > 1e-14 * Math.max(1, Math.abs(hi)); i++) { var m = (lo + hi) / 2; if ((f(m) > 0) === up) hi = m; else lo = m; }
    return (lo + hi) / 2;
  }
  // c with P(|N(m, 1)| <= c) = level. The offset c - m is the root of a decreasing convex function, so Newton started
  // below it (at the one-sided normal quantile) climbs to it without overshooting.
  var zOne = {};
  function foldedQuantile(m, level) {
    var a = 1 - level, o, i, step; m = Math.abs(m);
    if (zOne[level] === undefined) zOne[level] = bisect(function (x) { return a - upper(x); }, 0, 40);
    o = zOne[level];
    for (i = 0; i < 50; i++) {
      step = (upper(o) + upper(2 * m + o) - a) * Math.sqrt(2 * Math.PI) / (Math.exp(-o * o / 2) + Math.exp(-(2 * m + o) * (2 * m + o) / 2));
      o += step;
      if (Math.abs(step) < 1e-14) break;
    }
    return m + o;
  }

  function lgamma(x) {
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5], y = x, t = x + 5.5, s = 1.000000000190015;
    t -= (x + 0.5) * Math.log(t);
    for (var i = 0; i < 6; i++) s += c[i] / ++y;
    return -t + Math.log(2.5066282746310005 * s / x);
  }
  function chisqUpper(q, df) {   // regularised upper incomplete gamma
    var a = df / 2, x = q / 2, i;
    if (x <= 0) return 1;
    var pre = Math.exp(-x + a * Math.log(x) - lgamma(a));
    if (x < a + 1) { var t = 1 / a, s = t; for (i = 1; i < 5000; i++) { t *= x / (a + i); s += t; if (t < s * 1e-16) break; } return 1 - s * pre; }
    var b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (i = 1; i < 5000; i++) { var an = -i * (i - a); b += 2; d = 1 / (an * d + b); c = b + an / c; h *= d * c; if (Math.abs(d * c - 1) < 1e-15) break; }
    return pre * h;
  }
  function ncChisqUpper(q, df, ncp) {   // Poisson mixture, summed outwards from its mode
    if (!(ncp > 0)) return chisqUpper(q, df);
    var l = ncp / 2, m = Math.floor(l), p0 = Math.exp(-l + m * Math.log(l) - lgamma(m + 1)), s = 0, p, i;
    for (p = p0, i = m; i >= 0 && p > 1e-17; p *= i / l, i--) s += p * chisqUpper(q, df + 2 * i);
    for (p = p0 * l / (m + 1), i = m + 1; p > 1e-17; i++, p *= l / i) s += p * chisqUpper(q, df + 2 * i);
    return Math.min(1, s);
  }

  // Smallest |sum of +-a_j|. Exact for up to 20 values; 0 (which makes the model check conservative) beyond that.
  function partition(a) {
    a = a.filter(function (x) { return x > 0; });
    if (!a.length || a.length > 20) return 0;
    var sums = [a[0]];
    for (var i = 1; i < a.length; i++) { var next = new Array(sums.length * 2); for (var j = 0; j < sums.length; j++) { next[2 * j] = sums[j] + a[i]; next[2 * j + 1] = sums[j] - a[i]; } sums = next; }
    return sums.reduce(function (m, x) { return Math.min(m, Math.abs(x)); }, Infinity);
  }

  // The published method: fixed-effect estimate, one limit b (in units of sqrt(J) * se) for all studies.
  function published(rows, opts) {
    opts = opts || {};
    var level = opts.level || 0.95, a = 1 - level, J = rows.length, W = 0, mu = 0, Q = 0;
    rows.forEach(function (r) { W += 1 / r.vi; mu += r.yi / r.vi; }); mu /= W;
    rows.forEach(function (r) { Q += (r.yi - mu) * (r.yi - mu) / r.vi; });
    var se = 1 / Math.sqrt(W), t = (mu - (opts.nullValue || 0)) / se, at = Math.abs(t), rJ = Math.sqrt(J), p = partition(rows.map(function (r) { return 1 / r.vi / W; }));
    var z = foldedQuantile(0, level), mult = J * (1 - p * p);
    var maxB = at <= z ? 0 : bisect(function (m) { return upper(at - m) + upper(at + m) - a; }, 0, at) / rJ;
    var tail = function (b) { return ncChisqUpper(Q, J - 1, mult * b * b); };
    var minB = tail(0) >= a ? 0 : bisect(function (b) { return tail(b) - a; }, 0, 2 * Math.sqrt((Q + 10) / mult) + 1);
    var ci = function (b) { var h = se * foldedQuantile(rJ * b, level); return [mu - h, mu + h]; };
    return { mu: mu, se: se, t: t, Q: Q, maxB: maxB, minB: minB, optimistic: ci(minB), ciAt: ci };
  }

  function fit(rows, opts) {
    opts = opts || {};
    var level = opts.level || 0.95, bR = opts.boundRct == null ? 0 : opts.boundRct, bO = opts.boundObs, tau = opts.tau == null ? 0 : opts.tau, null0 = opts.nullValue || 0;
    if (!rows.length) throw new Error("There are no studies.");
    [bR, bO].forEach(function (b) { if (!(typeof b === "number" && isFinite(b) && b >= 0)) throw new Error("Each bias limit must be a number, 0 or more."); });
    if (!(typeof tau === "number" && isFinite(tau) && tau >= 0)) throw new Error("The between-study SD must be a number, 0 or more.");
    var g = { rct: { w: 0, m: 0, k: 0 }, obs: { w: 0, m: 0, k: 0 } };
    rows.forEach(function (r) { var x = g[r.design], w = 1 / (r.vi + tau * tau); x.w += w; x.m += w * r.yi; x.k++; });
    ["rct", "obs"].forEach(function (d) { if (g[d].k) g[d].m /= g[d].w; });
    var vR = g.rct.k ? 1 / g.rct.w : 0, vO = g.obs.k ? 1 / g.obs.w : 0, iv = g.obs.w / (g.rct.w + g.obs.w);

    function half(s, lim) { var se = Math.sqrt((1 - s) * (1 - s) * vR + s * s * vO); return se * foldedQuantile(((1 - s) * bR + s * lim) / se, level); }
    function at(s, lim) { var mu = (1 - s) * g.rct.m + s * g.obs.m, h = half(s, lim); return { mu: mu, lo: mu - h, hi: mu + h, half: h, shareObs: s }; }
    // The half-length is convex in s (convex se and linear bias, in a function increasing and convex in both).
    function best(lim) {
      if (!g.rct.k) return 1;
      if (!g.obs.k) return 0;
      if (lim === bR) return iv;
      var lo = 0, hi = 1, r = (Math.sqrt(5) - 1) / 2, a = hi - r, b = r, fa = half(a, lim), fb = half(b, lim);
      while (hi - lo > 1e-9) { if (fa <= fb) { hi = b; b = a; fb = fa; a = hi - r * (hi - lo); fa = half(a, lim); } else { lo = a; a = b; fa = fb; b = lo + r * (hi - lo); fb = half(b, lim); } }
      var s = (lo + hi) / 2, h = half(s, lim);
      return h > half(0, lim) ? 0 : h > half(iv, lim) ? iv : s;
    }
    var s = best(bO), out = at(s, bO);
    out.se = Math.sqrt((1 - s) * (1 - s) * vR + s * s * vO);
    out.maxBias = (1 - s) * bR + s * bO;
    out.k_rct = g.rct.k; out.k_obs = g.obs.k;
    out.alpha = s < 1 && g.rct.k && g.obs.k ? s / (1 - s) * g.rct.w / g.obs.w : null;   // the power-prior weight this share equals
    if (opts.quick) return out;
    out.rctOnly = g.rct.k ? at(0, bO) : null;
    out.ivWeights = at(iv, bO);

    // Model check at the stated limits, and the smallest observational limit the data allow at 5%.
    var W = g.rct.w + g.obs.w, mu = (g.rct.w * g.rct.m + g.obs.w * g.obs.m) / W, Q = 0, k = rows.length, sq = { rct: 0, obs: 0 };
    rows.forEach(function (r) { var w = 1 / (r.vi + tau * tau); Q += w * (r.yi - mu) * (r.yi - mu); sq[r.design] += w; });
    var unit = bR === 0 ? partition(rows.filter(function (r) { return r.design === "obs"; }).map(function (r) { return 1 / (r.vi + tau * tau); })) : 0;
    function p(lim) {
      if (k < 2) return 1;
      return ncChisqUpper(Q, k - 1, sq.rct * bR * bR + (sq.obs - unit * unit / W) * lim * lim);
    }
    out.Q = Q; out.compatP = p(bO); out.minBoundObs = 0;
    if (p(0) < 0.05) {
      if (!g.obs.k) out.minBoundObs = null;
      else { var top = 1; while (p(top) < 0.05 && top < 1e9) top *= 2; out.minBoundObs = bisect(function (b) { return p(b) - 0.05; }, 0, top); }
    }
    // Tipping limit: the smallest observational limit at which the interval reaches the no-effect value.
    function gap(lim) { var f = at(best(lim), lim); return Math.max(f.lo - null0, null0 - f.hi); }   // > 0: excludes it
    out.level = level;
    if (opts.tipping === false) return out;
    out.tipping = Infinity;
    if (g.obs.k) {
      if (gap(0) <= 0) out.tipping = 0;
      else {
        var span = 4 * Math.max(Math.abs(g.obs.m - null0), Math.abs(g.obs.m - g.rct.m) || 0, 10 * Math.sqrt(vR + vO)), prev = 0;
        for (var i = 1; i <= 400; i++) { var x = span * i * i / 160000; if (gap(x) <= 0) { out.tipping = bisect(function (b) { return -gap(b); }, prev, x); break; } prev = x; }
      }
    }
    return out;
  }

  // Seeded generator (mulberry32) with normal draws, for the tests and the benchmark.
  function rng(seed) {
    var a = seed >>> 0, spare = null;
    function u() { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    return { uniform: u, normal: function () { if (spare !== null) { var s = spare; spare = null; return s; } var r = Math.sqrt(-2 * Math.log(1 - u())), th = 2 * Math.PI * u(); spare = r * Math.sin(th); return r * Math.cos(th); } };
  }

  // Base R script that repeats the fit.
  function rScript(rows, opts) {
    var v = function (a) { return "c(" + a.join(", ") + ")"; };
    return [
      "# Cross-design synthesis under stated bias limits (allmeta). Base R, no packages.",
      "# Bounded-bias model and critical value: Zou and Ding, arXiv 2610.32183v2. Limits by design with chosen weights: allmeta.",
      "yi <- " + v(rows.map(function (r) { return r.yi; })),
      "vi <- " + v(rows.map(function (r) { return r.vi; })),
      "obs <- " + v(rows.map(function (r) { return r.design === "obs" ? 1 : 0; })) + "   # 1 = observational, 0 = trial",
      "bound_rct <- " + (opts.boundRct || 0) + "; bound_obs <- " + opts.boundObs + "; tau <- " + (opts.tau || 0) + "; level <- " + (opts.level || 0.95),
      "w <- 1 / (vi + tau^2); bound <- ifelse(obs == 1, bound_obs, bound_rct)",
      "crit <- function(m) uniroot(function(x) pnorm(x - m) - pnorm(-x - m) - level, c(0, m + 40), tol = 1e-13)$root",
      "lambda <- function(s) { l <- w; l[obs == 1] <- s * w[obs == 1] / sum(w[obs == 1]); l[obs == 0] <- (1 - s) * w[obs == 0] / sum(w[obs == 0]); l }",
      "half <- function(s) { l <- lambda(s); se <- sqrt(sum(l^2 / w)); se * crit(sum(l * bound) / se) }",
      "s <- if (all(obs == 1)) 1 else if (all(obs == 0)) 0 else optimize(half, c(0, 1), tol = 1e-10)$minimum",
      "mu <- sum(lambda(s) * yi)",
      "cat(sprintf(\"share_obs = %.8g\\nmu = %.8g\\nci_lo = %.8g\\nci_hi = %.8g\\n\", s, mu, mu - half(s), mu + half(s)))",
      ""
    ].join("\n");
  }

  var api = { fit: fit, published: published, foldedQuantile: foldedQuantile, ncChisqUpper: ncChisqUpper, rng: rng, rScript: rScript };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmBiasBounds = api;
})(typeof window !== "undefined" ? window : globalThis);
