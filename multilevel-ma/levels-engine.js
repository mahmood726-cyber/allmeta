/* Three-level likelihood fits and tests of each level (intercept-only, diagonal sampling V).
 *
 * Model: y_ij = mu + u_i + w_ij + e_ij, u_i ~ N(0, s2_between) per cluster (level 3),
 * w_ij ~ N(0, s2_within) per effect (level 2), e_ij ~ N(0, v_ij) known sampling variance.
 * Same model as metafor::rma.mv(yi, vi, random = ~ 1 | cluster/effect).
 *
 * For REML and ML this module gives, as metafor does:
 *  - the full fit and the two reduced fits with one variance component fixed at zero
 *    (rma.mv sigma2 = c(0, NA) and c(NA, 0));
 *  - the likelihood-ratio test of each level (anova.rma full vs reduced: LRT on 1 df,
 *    p from the chi-square(1) upper tail; the 50:50 boundary-mixture p is reported beside it);
 *  - logLik, deviance, AIC, BIC and AICc (fitstats.rma);
 *  - z and t inference for mu, t with dfs = "contain" (number of clusters - 1);
 *  - level-specific I^2 (Cheung 2014; metafor FAQ): 100 s2 / (s2_between + s2_within + typical),
 *    typical = (k - 1) / tr(P), P = W - W 1 (1'W1)^-1 1'W, W = diag(1/v);
 *  - Cochran's Q_E residual heterogeneity test.
 *
 * Each cluster block of V is inverted in closed form (the between term is rank one).
 * Variance components are found by solving the score equations: a logarithmic bracketing grid
 * with an explicit zero boundary, then bisection on the score; the within component is
 * profiled with the between component re-optimised at each evaluation. A fit whose score is
 * not zero at an interior optimum (or points out of the parameter space at a zero boundary)
 * is refused, never reported.
 */
(function (root) {
  'use strict';
  var LOG2PI = Math.log(2 * Math.PI);
  function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
  function isFiniteNumber(x) { return typeof x === 'number' && isFinite(x); }

  function groups(rows) {
    if (!Array.isArray(rows) || rows.length < 3) throw Error('Need at least three valid effect rows');
    var m = new Map();
    rows.forEach(function (r) {
      if (!isFiniteNumber(r.y) || !isFiniteNumber(r.v) || !(r.v > 0) || r.cluster == null) {
        throw Error('Need finite effects, positive sampling variances and cluster labels');
      }
      var key = String(r.cluster);
      if (!m.has(key)) m.set(key, []);
      m.get(key).push(r);
    });
    if (m.size < 2) throw Error('Need at least two clusters');
    if (m.size === rows.length) throw Error('The two variance components are not identifiable without a cluster with two or more effects');
    return Array.from(m.values());
  }

  // Negative log-likelihood kernel (up to constants) and its gradient in (b, w) at the GLS mu.
  function evaluate(g, b, w, reml) {
    var blocks = g.map(function (a) {
      var d = a.map(function (r) { return 1 / (r.v + w); }), s = sum(d), den = 1 + b * s;
      return { a: a, d: d, s: s, den: den, i: s / den, yd: sum(a.map(function (r, j) { return r.y * d[j]; })) / den };
    });
    var info = sum(blocks.map(function (x) { return x.i; })), mu = sum(blocks.map(function (x) { return x.yd; })) / info;
    var logdet = 0, quad = 0, gb = 0, gw = 0, gbR = 0, gwR = 0;
    blocks.forEach(function (x) {
      var rr = x.a.map(function (r) { return r.y - mu; });
      var rd = sum(rr.map(function (r, j) { return r * x.d[j]; }));
      var wr = rr.map(function (r, j) { return x.d[j] * (r - b * rd / x.den); });
      var d2 = sum(x.d.map(function (v) { return v * v; }));
      logdet += sum(x.a.map(function (r) { return Math.log(r.v + w); })) + Math.log(x.den);
      quad += sum(rr.map(function (r, j) { return r * wr[j]; }));
      gb += x.i - (rd / x.den) * (rd / x.den);
      gw += x.s - b * d2 / x.den - sum(wr.map(function (r) { return r * r; }));
      gbR -= x.i * x.i;
      gwR -= d2 / (x.den * x.den);
    });
    var value = logdet + quad, gradB = gb, gradW = gw;
    if (reml) { value += Math.log(info); gradB += gbR / info; gradW += gwR / info; }
    var n = sum(g.map(function (a) { return a.length; }));
    var logLik = reml
      ? -0.5 * ((n - 1) * LOG2PI + logdet + Math.log(info) + quad) + 0.5 * Math.log(n)
      : -0.5 * (n * LOG2PI + logdet + quad);
    return { value: value / 2, gradient: [gradB / 2, gradW / 2], mu: mu, info: info, logLik: logLik, n: n };
  }

  // Minimise fn on [0, inf): fn(x) -> { value, derivative }. Every negative-to-positive
  // derivative crossing on a logarithmic grid is solved by bisection; zero is a candidate.
  function scalar(fn, scale) {
    var best = Object.assign({}, fn(0), { x: 0 }), prev = best;
    for (var j = -40; j <= 30; j++) {
      var x = scale * Math.pow(2, j), cur = Object.assign({}, fn(x), { x: x });
      if (cur.value < best.value) best = cur;
      if (prev.derivative < 0 && cur.derivative >= 0) {
        var lo = prev.x, hi = x;
        for (var it = 0; it < 200; it++) {
          var mid = (lo + hi) / 2;
          if (mid <= lo || mid >= hi) break;
          if (fn(mid).derivative > 0) hi = mid; else lo = mid;
        }
        var xx = (lo + hi) / 2, r = Object.assign({}, fn(xx), { x: xx });
        if (r.value < best.value) best = r;
      }
      prev = cur;
      if (j > 8 && cur.derivative > 0 && cur.value > best.value + 50) break;
    }
    return best;
  }

  function optimise(g, reml, fixB, fixW) {
    var all = [].concat.apply([], g), mean = sum(all.map(function (r) { return r.y; })) / all.length;
    var scale = Math.max(sum(all.map(function (r) { return (r.y - mean) * (r.y - mean); })) / all.length,
      sum(all.map(function (r) { return r.v; })) / all.length, 1e-12);
    var b = 0, w = 0;
    if (fixB && fixW) { /* both fixed */ }
    else if (fixB) w = scalar(function (x) { var r = evaluate(g, 0, x, reml); return { value: r.value, derivative: r.gradient[1] }; }, scale).x;
    else if (fixW) b = scalar(function (x) { var r = evaluate(g, x, 0, reml); return { value: r.value, derivative: r.gradient[0] }; }, scale).x;
    else {
      var inner = function (ww) {
        var o = scalar(function (x) { var r = evaluate(g, x, ww, reml); return { value: r.value, derivative: r.gradient[0] }; }, scale);
        var r = evaluate(g, o.x, ww, reml);
        return { value: r.value, derivative: r.gradient[1], b: o.x };
      };
      var o = scalar(inner, scale);
      w = o.x; b = o.b;
    }
    var f = evaluate(g, b, w, reml);
    // Convergence check on the scaled score (Karush-Kuhn-Tucker conditions at zero).
    var tol = 1e-5 * Math.max(1, Math.abs(f.value));
    [[b, f.gradient[0], fixB], [w, f.gradient[1], fixW]].forEach(function (c) {
      if (c[2]) return;
      var scaled = c[1] * scale;
      if (c[0] > 0 ? Math.abs(scaled) > tol : scaled < -tol) throw Error('Variance components did not converge');
    });
    if (!isFiniteNumber(f.logLik) || !isFiniteNumber(f.mu)) throw Error('Variance components did not converge');
    return { b: b, w: w, f: f, scale: scale };
  }

  // Student t and chi-square(1) tails.
  function logGamma(z) {
    var c = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (z < 0.5) return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * z)) - logGamma(1 - z);
    z -= 1; var x = 0.99999999999980993;
    for (var i = 0; i < c.length; i++) x += c[i] / (z + i + 1);
    var t = z + 7.5; return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }
  function betaFraction(a, b, x) {
    var tiny = 1e-300, c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < tiny) d = tiny; d = 1 / d; var h = d;
    for (var m = 1; m <= 10000; m++) {
      var pair = [m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)), -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1))];
      for (var k = 0; k < 2; k++) {
        var aa = pair[k];
        d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d;
        var delta = d * c; h *= delta;
        if (k === 1 && Math.abs(delta - 1) < 2e-15) return h;
      }
    }
    throw Error('Student t probability did not converge');
  }
  function ibeta(a, b, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var k = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log1p(-x));
    return x < (a + 1) / (a + b + 2) ? k * betaFraction(a, b, x) / a : 1 - k * betaFraction(b, a, 1 - x) / b;
  }
  function pt2(t, df) { return ibeta(df / 2, 0.5, df / (df + t * t)); }
  function qt975(df) {
    var lo = 0, hi = 2;
    while (pt2(hi, df) > 0.05) { hi *= 2; if (!isFinite(hi)) throw Error('Student t interval unavailable'); }
    for (var i = 0; i < 200; i++) { var m = (lo + hi) / 2; if (m <= lo || m >= hi) break; if (pt2(m, df) > 0.05) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  // erfc with relative accuracy ~1e-15 (continued fraction for large x, series for small x).
  function erfc(x) {
    if (x < 0) return 2 - erfc(-x);
    if (x < 2) {
      var term = x, s = x, n = 0;
      while (Math.abs(term) > 1e-17 * Math.abs(s)) { n++; term *= -x * x / n; s += term / (2 * n + 1); }
      return 1 - 2 / Math.sqrt(Math.PI) * s;
    }
    var f = 0; for (var k = 60; k >= 1; k--) f = (k / 2) / (x + f);
    return Math.exp(-x * x) / Math.sqrt(Math.PI) / (x + f);
  }
  function pnorm2(z) { return erfc(Math.abs(z) / Math.SQRT2); }   // two-sided normal p
  function pchisq1(x) { return x <= 0 ? 1 : erfc(Math.sqrt(x / 2)); } // chi-square(1) upper tail
  var Z975 = 1.959963984540054;

  function model(g, method, fixB, fixW) {
    var reml = method === 'REML', o = optimise(g, reml, fixB, fixW), f = o.f;
    var k = f.n, p = 1, parms = p + (fixB ? 0 : 1) + (fixW ? 0 : 1);
    var se = Math.sqrt(1 / f.info), z = f.mu / se;
    var ll = f.logLik, dev;
    if (reml) dev = -2 * ll;
    else { var llSat = -0.5 * sum([].concat.apply([], g).map(function (r) { return LOG2PI + Math.log(r.v); })); dev = -2 * (ll - llSat); }
    var kEff = reml ? k - p : k, m2 = Math.max(kEff, parms + 2);
    return {
      method: method, sigma2_between: o.b, sigma2_within: o.w, mu: f.mu, se: se, zval: z, pval: pnorm2(z),
      ci_lb: f.mu - Z975 * se, ci_ub: f.mu + Z975 * se, logLik: ll, deviance: dev, parms: parms,
      AIC: -2 * ll + 2 * parms, BIC: -2 * ll + parms * Math.log(kEff), AICc: -2 * ll + 2 * parms * m2 / (m2 - parms - 1)
    };
  }

  function lrt(full, reduced) {
    var stat = Math.max(0, 2 * (full.logLik - reduced.logLik)), p = pchisq1(stat);
    return { LRT: stat, df: 1, pval: p, pval_mixture: stat > 0 ? p / 2 : 1 };
  }

  function analyse(rows, options) {
    var g = groups(rows), methods = (options && options.methods) || ['REML', 'ML'];
    var all = [].concat.apply([], g), k = all.length, J = g.length;
    var wv = all.map(function (r) { return 1 / r.v; }), sw = sum(wv), sw2 = sum(wv.map(function (x) { return x * x; }));
    var trP = sw - sw2 / sw, typical = (k - 1) / trP;
    var yw = sum(all.map(function (r, i) { return r.y * wv[i]; })) / sw;
    var Q = sum(all.map(function (r, i) { return wv[i] * (r.y - yw) * (r.y - yw); }));
    var out = { k: k, clusters: J, typical: typical, QE: { Q: Q, df: k - 1, pval: chisqUpper(Q, k - 1) } };
    methods.forEach(function (method) {
      if (method !== 'REML' && method !== 'ML') throw Error('Unknown method ' + method);
      var full = model(g, method, false, false), noB = model(g, method, true, false), noW = model(g, method, false, true);
      var df = J - 1, q = qt975(df), tval = full.mu / full.se;
      var tot = full.sigma2_between + full.sigma2_within + typical;
      out[method] = {
        full: full, no_between: noB, no_within: noW,
        t: { df: df, tval: tval, pval: pt2(tval, df), ci_lb: full.mu - q * full.se, ci_ub: full.mu + q * full.se },
        lrt_between: lrt(full, noB), lrt_within: lrt(full, noW),
        I2: { between: 100 * full.sigma2_between / tot, within: 100 * full.sigma2_within / tot,
              total: 100 * (full.sigma2_between + full.sigma2_within) / tot }
      };
    });
    return out;
  }
  // Chi-square upper tail with df degrees of freedom (regularised upper incomplete gamma).
  function chisqUpper(x, df) {
    if (!(x > 0)) return 1;
    var a = df / 2, y = x / 2, lg = logGamma(a);
    if (y < a + 1) {
      var ap = a, s = 1 / a, del = s;
      for (var n = 0; n < 100000; n++) { ap += 1; del *= y / ap; s += del; if (Math.abs(del) < Math.abs(s) * 1e-16) break; }
      return 1 - s * Math.exp(-y + a * Math.log(y) - lg);
    }
    var b = y + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
    for (var i = 1; i < 100000; i++) {
      var an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; var del2 = d * c; h *= del2;
      if (Math.abs(del2 - 1) < 1e-16) break;
    }
    return Math.exp(-y + a * Math.log(y) - lg) * h;
  }

  root.AlmMultilevelLevels = { analyse: analyse, groups: groups };
})(typeof window === 'undefined' ? globalThis : window);
