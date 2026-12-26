/* AlmPriorSens: instant prior sensitivity for the Bayesian random-effects meta-analysis, no MCMC.
 *   y_i ~ N(mu, v_i + tau^2),  mu ~ N(m0, s0^2) (or flat),  tau ~ half-Cauchy(scale) | half-normal(scale) | uniform(0, scale).
 * For fixed tau, mu is integrated out exactly (Gaussian); tau is integrated by composite 20-point Gauss-Legendre in log tau
 * (panels of 0.5), nodes with negligible weight dropped. The posterior of mu is the resulting mixture of normals; mean, SD and
 * the 95% CrI (exact 2.5% / 97.5% quantiles of the mixture, by bisection) are read from it.
 * Nothing here is sampled, so a slider can call fit() on every input event. tipping() finds the prior scales at which the CrI
 * starts or stops excluding the null. */
(function (global) {
  "use strict";
  var GL = (function () { var n = 20, x = [], w = [];
    for (var i = 1; i <= n; i++) { var z = Math.cos(Math.PI * (i - 0.25) / (n + 0.5)), pp = 0;
      for (var it = 0; it < 100; it++) { var p1 = 1, p2 = 0; for (var j = 1; j <= n; j++) { var p3 = p2; p2 = p1; p1 = ((2 * j - 1) * z * p2 - (j - 1) * p3) / j; } pp = n * (z * p1 - p2) / (z * z - 1); var z1 = z; z = z1 - p1 / pp; if (Math.abs(z - z1) < 1e-16) break; }
      x.push(z); w.push(2 / ((1 - z * z) * pp * pp)); }
    return { x: x, w: w }; })();
  var PANEL = 0.5;
  // standard normal CDF via erfc: Taylor series of erf for |x| < 2.5 (abs error ~1e-14), continued fraction for the tail
  function pnorm(z) { return 0.5 * erfc(-z / Math.SQRT2); }
  function erfc(x) {
    var ax = Math.abs(x), y;
    if (ax < 2.5) { var t = ax * ax, term = ax, sum = ax; for (var n = 1; n < 80; n++) { term *= -t / n; var add = term / (2 * n + 1); sum += add; if (Math.abs(add) < 1e-17) break; } y = 1 - 1.1283791670955126 * sum; }
    else { if (ax > 27) y = 0; else { var f = 0; for (var k = 40; k >= 1; k--) f = (k / 2) / (ax + f); y = Math.exp(-ax * ax) / (ax + f) / 1.7724538509055159; } }
    return x >= 0 ? y : 2 - y;
  }
  var FAMILY = {
    halfCauchy: function (t, s) { return 2 / (Math.PI * s * (1 + (t / s) * (t / s))); },
    halfNormal: function (t, s) { return Math.sqrt(2 / Math.PI) / s * Math.exp(-t * t / (2 * s * s)); },
    uniform: function (t, s) { return t <= s ? 1 / s : 0; }
  };
  function dataScale(yi, vi) { var m = 0, k = yi.length, i; for (i = 0; i < k; i++) m += yi[i]; m /= k; var s2 = 0, mv = 0; for (i = 0; i < k; i++) { s2 += (yi[i] - m) * (yi[i] - m); mv = Math.max(mv, vi[i]); } return Math.sqrt(s2 / Math.max(1, k - 1)) + Math.sqrt(mv) + 1e-12; }

  // opts: { family, scale, mu: null | {m0, sd} }
  function nodes(yi, vi, opts) {
    var fam = FAMILY[opts.family], s = opts.scale, k = yi.length, ds = dataScale(yi, vi);
    var uLo = Math.log(1e-9 * ds), uHi = opts.family === "uniform" ? Math.log(s) : Math.log(1e9 * Math.max(ds, s));
    if (!(uHi > uLo)) uHi = uLo + PANEL;
    var nP = Math.max(1, Math.ceil((uHi - uLo) / PANEL)), h = (uHi - uLo) / nP;
    // The effects are centred (on their mean) before anything is squared: sum(w y^2) - m^2 P below is a difference
    // of two numbers of size effect^2 / SE^2, and with effects near 1e6 (SE about 0.1) the log-weights lost five
    // digits (SD 0.0988 for 0.1084). The centre c is added back to the conditional means in fit().
    var c = centre(yi); yi = yi.map(function (y) { return y - c; });
    var p0 = opts.mu && isFinite(opts.mu.sd) ? 1 / (opts.mu.sd * opts.mu.sd) : 0, m0 = opts.mu && isFinite(opts.mu.sd) ? opts.mu.m0 - c : 0;
    var rows = [], maxLw = -Infinity;
    for (var p = 0; p < nP; p++) for (var j = 0; j < GL.x.length; j++) {
      var u = uLo + h * (p + 0.5 + 0.5 * GL.x[j]), tau = Math.exp(u), t2 = tau * tau, W = 0, Wy = 0, q = 0;
      for (var i = 0; i < k; i++) { var v = vi[i] + t2, w = 1 / v; W += w; Wy += w * yi[i]; q += -0.5 * Math.log(v) - 0.5 * w * yi[i] * yi[i]; }
      var P = W + p0, m = (Wy + p0 * m0) / P, logL = q + 0.5 * m * m * P - 0.5 * p0 * m0 * m0 * 0 - 0.5 * Math.log(P);
      // (the -p0*m0^2/2 term is constant in tau: it cancels in the posterior of tau and is omitted)
      var dens = fam(tau, s); if (!(dens > 0)) continue;
      var lw = Math.log(GL.w[j] * h / 2) + u + Math.log(dens) + logL + (p0 > 0 ? -0.5 * p0 * m0 * m0 + 0 : 0);
      rows.push({ lw: lw, m: m, sd: Math.sqrt(1 / P), tau: tau }); if (lw > maxLw) maxLw = lw;
    }
    var out = [], Z = 0; rows.forEach(function (r) { r.w = Math.exp(r.lw - maxLw); });
    rows.forEach(function (r) { if (r.w > 1e-14) { out.push(r); Z += r.w; } });
    out.forEach(function (r) { r.w /= Z; });
    out.centre = c;       // every r.m is the conditional mean minus this
    return out;
  }
  function centre(yi) { var m = 0; for (var i = 0; i < yi.length; i++) m += yi[i] / yi.length; return m; }
  function quantile(nd, p) {
    var lo = Infinity, hi = -Infinity; nd.forEach(function (r) { lo = Math.min(lo, r.m - 40 * r.sd); hi = Math.max(hi, r.m + 40 * r.sd); });
    var F = function (x) { var a = 0; for (var i = 0; i < nd.length; i++) a += nd[i].w * pnorm((x - nd[i].m) / nd[i].sd); return a; };
    for (var it = 0; it < 200; it++) { var mid = 0.5 * (lo + hi); if (F(mid) < p) lo = mid; else hi = mid; if (hi - lo < 1e-13 * Math.max(1, Math.abs(mid))) break; }
    return 0.5 * (lo + hi);
  }
  function fit(yi, vi, opts) {
    var k = yi.length; if (k < 2) return { ok: false, error: "Need at least 2 studies." };
    if (!FAMILY[opts.family]) return { ok: false, error: "Unknown prior family." };
    if (!(opts.scale > 0) || !isFinite(opts.scale)) return { ok: false, error: "Prior scale must be a positive number." };
    if (opts.mu && !(opts.mu.sd > 0)) return { ok: false, error: "Effect prior SD must be positive." };
    for (var i = 0; i < k; i++) if (!isFinite(yi[i]) || !(vi[i] > 0) || !isFinite(vi[i])) return { ok: false, error: "Every study needs a finite effect and a positive variance." };
    var nd = nodes(yi, vi, opts); if (!nd.length) return { ok: false, error: "The posterior could not be integrated for this input." };
    // nd holds the posterior of mu - c (c = nd.centre): moments are taken there and c is added to locations only
    var c = nd.centre, m1 = 0, m2 = 0; nd.forEach(function (r) { m1 += r.w * r.m; });
    // second moment about the mean itself: a normal effect prior far from the data puts mu - c far from zero as well
    nd.forEach(function (r) { var d = r.m - m1; m2 += r.w * (r.sd * r.sd + d * d); });
    var muFinite = !!(opts.mu && isFinite(opts.mu.sd)), sdFinite = muFinite || opts.family !== "halfCauchy" || k > 2;
    var t1 = 0; nd.forEach(function (r) { t1 += r.w * r.tau; });
    return { ok: true, mean: c + m1, sd: sdFinite ? Math.sqrt(m2) : null, lo: c + quantile(nd, 0.025), hi: c + quantile(nd, 0.975), tauMean: t1, nodes: nd.length,
      note: sdFinite ? "" : "The posterior SD of mu does not exist here (flat prior on mu, half-Cauchy on tau, two studies); the interval is still exact." };
  }
  function excludes(f) { return f.lo > 0 || f.hi < 0; }
  // log-spaced scan of the prior scale; returns the curve and the scales where "CrI excludes 0" changes (bisection on log scale)
  function curve(yi, vi, base, scales) { return scales.map(function (s) { var f = fit(yi, vi, { family: base.family, scale: s, mu: base.mu }); return { scale: s, ok: f.ok, mean: f.mean, lo: f.lo, hi: f.hi }; }); }
  function tipping(yi, vi, base, range) {
    var ds = dataScale(yi, vi), a = (range && range[0]) || ds / 1000, b = (range && range[1]) || ds * 100, N = 60, xs = [];
    for (var i = 0; i <= N; i++) xs.push(Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * i / N));
    var st = function (s) { var f = fit(yi, vi, { family: base.family, scale: s, mu: base.mu }); return f.ok ? excludes(f) : null; };
    var prev = st(xs[0]), pts = [], first = prev;
    for (var j = 1; j < xs.length; j++) { var cur = st(xs[j]); if (cur === null || prev === null) { prev = cur; continue; }
      if (cur !== prev) { var lo = Math.log(xs[j - 1]), hi = Math.log(xs[j]); for (var it = 0; it < 60; it++) { var mid = 0.5 * (lo + hi), sm = st(Math.exp(mid)); if (sm === prev) lo = mid; else hi = mid; if (hi - lo < 1e-12) break; }
        pts.push({ scale: Math.exp(0.5 * (lo + hi)), becomes: cur ? "excludes 0" : "includes 0" }); }
      prev = cur; }
    return { range: [a, b], excludesAtSmallest: first, excludesAtLargest: prev, points: pts };
  }
  var api = { fit: fit, tipping: tipping, curve: curve, dataScale: dataScale, _pnorm: pnorm, FAMILIES: Object.keys(FAMILY) };
  global.AlmPriorSens = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
