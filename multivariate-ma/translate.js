/* multivariate-ma/translate.js — "if a treatment changes outcome 1 by x, what happens to outcome 2?"
 * from the page's bivariate random-effects REML fit. Pure: no DOM, no state.
 *
 * Model (Rabbee 2026, BMC Med Res Methodol, doi:10.1186/s12874-026-02852-x, "Model and model fitting"; the same model as
 * van Houwelingen, Arends and Stijnen 2002): y_i ~ N(mu + u_i, V_i), u_i ~ N(0, G), V_i known. With G = [t11 t12; t12 t22]
 *     eta  = t12 / t11                         ("Expected Translational Coefficient", Definition)
 *     m(x) = mu2 + eta (x - mu1)               (Derivation from conditional distribution; the standard bivariate-normal mean)
 *     s2   = t22 - t12^2 / t11                 (between-study conditional variance)
 * x is a TRUE effect on outcome 1. The paper's interval, m +- z sqrt(s2), leaves out the estimation error of mu and G; it is
 * returned as `paper` for comparison only.
 *
 * Intervals derived here, not in the paper (validation/translate-endpoints/RESULTS.md), t = t(k - 2) quantile, f = (k-1)/(k-2):
 *   delta:   Var m = c'Var(mu)c + (x - mu1)^2 Var(eta), c = (-eta, 1); Var(eta) from the expected REML information of G;
 *            mean m +- t sqrt(f Var m); prediction m +- t sqrt(f (Var m + s2)).
 *   profile: likelihood-ratio (ML) interval for m(x) with cut-off k log(1 + t^2/(k - 2)); unbounded exactly when
 *            the same cut-off does not rule out t11 = 0 (outcome 1 effects that do not differ, which say nothing about the slope). Prediction: m +- sqrt((distance to the limit)^2 + f t^2 s2) on each side.
 * With no sampling error both are exactly the ordinary least-squares confidence and prediction intervals.
 */
(function (global) {
  "use strict";
  function stats() { return global.AlmStats || require("../shared/stats-qt.js"); }

  // Expected REML information of (g11, g12, g22): 1/2 tr(P E_a P E_b), and Var(mu) = (sum W_i)^-1. Returns the inverse information.
  function varG(rows, G) {
    var E = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], W = [], C = [0, 0, 0], i, a, b;     // symmetric 2x2 as [11, 12, 22]
    for (i = 0; i < rows.length; i++) {
      var r = rows[i], w = inv([r.v[0] + G[0][0], r.cov + G[0][1], r.v[1] + G[1][1]]); if (!w) return null;
      W.push(w); C[0] += w[0]; C[1] += w[1]; C[2] += w[2];
    }
    C = inv(C); if (!C) return null;
    var B = E.map(function (e) { var t = [[0, 0], [0, 0]]; W.forEach(function (w) { add(t, mul(mul(full(w), full(e)), full(w))); }); return t; });
    var I = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], Cf = full(C);
    for (a = 0; a < 3; a++) for (b = 0; b < 3; b++) {
      var s = 0;
      for (i = 0; i < W.length; i++) {
        var w2 = full(W[i]), wcw = mul(mul(w2, Cf), w2), ea = full(E[a]), eb = full(E[b]);
        s += tr(mul(mul(w2, ea), mul(w2, eb))) - tr(mul(mul(w2, ea), mul(wcw, eb))) - tr(mul(mul(wcw, ea), mul(w2, eb)));
      }
      I[a][b] = 0.5 * (s + tr(mul(mul(Cf, B[a]), mul(Cf, B[b]))));
    }
    return inv3(I);
  }
  function inv(m) { var d = m[0] * m[2] - m[1] * m[1]; return d > 0 && isFinite(d) ? [m[2] / d, -m[1] / d, m[0] / d] : null; }
  function full(m) { return [[m[0], m[1]], [m[1], m[2]]]; }
  function mul(A, B) { return [[A[0][0] * B[0][0] + A[0][1] * B[1][0], A[0][0] * B[0][1] + A[0][1] * B[1][1]], [A[1][0] * B[0][0] + A[1][1] * B[1][0], A[1][0] * B[0][1] + A[1][1] * B[1][1]]]; }
  function add(A, B) { A[0][0] += B[0][0]; A[0][1] += B[0][1]; A[1][0] += B[1][0]; A[1][1] += B[1][1]; }
  function tr(A) { return A[0][0] + A[1][1]; }
  function inv3(M) {
    var c = function (i, j) { var p = [0, 1, 2].filter(function (q) { return q !== i; }), s = [0, 1, 2].filter(function (q) { return q !== j; }); return ((i + j) % 2 ? -1 : 1) * (M[p[0]][s[0]] * M[p[1]][s[1]] - M[p[0]][s[1]] * M[p[1]][s[0]]); };
    var d = M[0][0] * c(0, 0) + M[0][1] * c(0, 1) + M[0][2] * c(0, 2); if (!(Math.abs(d) > 0) || !isFinite(d)) return null;
    return [0, 1, 2].map(function (i) { return [0, 1, 2].map(function (j) { return c(j, i) / d; }); });
  }

  // -2 log likelihood (ML, constant dropped) at t11 = p0^2, slope eta = p1, s2 = p2^2. mean2 is free when m is null, otherwise the
  // mean of outcome 2 is held at m where outcome 1 is x, i.e. mu2 = m - eta (x - mu1).
  function dev(D, p, x, m) {
    var t = p[0] * p[0], e = p[1], g12 = e * t, g22 = e * g12 + p[2] * p[2], n = D.length, ld = 0, i;
    var A = 0, B = 0, C = 0, u = 0, v = 0, q = 0, off = m === null ? 0 : m - e * x;
    for (i = 0; i < n; i++) {
      var d = D[i], a = d[2] + t, b = d[4] + g12, c = d[3] + g22, det = a * c - b * b; if (!(det > 0)) return Infinity;
      var w1 = c / det, w2 = -b / det, w3 = a / det, y1 = d[0], y2 = d[1] - off;
      ld += Math.log(det); A += w1; B += w2; C += w3; u += w1 * y1 + w2 * y2; v += w2 * y1 + w3 * y2; q += w1 * y1 * y1 + 2 * w2 * y1 * y2 + w3 * y2 * y2;
    }
    if (m === null) { var D2 = A * C - B * B; if (!(D2 > 0)) return Infinity; return ld + q - (C * u * u - 2 * B * u * v + A * v * v) / D2; }
    var num = u + e * v; return ld + q - num * num / (A + 2 * e * B + e * e * C);
  }
  function nelderMead(f, x0, step, maxit) {
    var n = x0.length, S = [x0.slice()], i, j, it;
    for (i = 0; i < n; i++) { var z = x0.slice(); z[i] += step[i]; S.push(z); }
    S = S.map(function (s) { return { x: s, f: f(s) }; });
    for (it = 0; it < (maxit || 600); it++) {
      S.sort(function (a, b) { return a.f - b.f; });
      var spread = 0; for (i = 1; i <= n; i++) for (j = 0; j < n; j++) spread = Math.max(spread, Math.abs(S[i].x[j] - S[0].x[j]));
      if (S[n].f - S[0].f < 1e-9 && spread < 1e-4) break;
      var c = []; for (j = 0; j < n; j++) { c[j] = 0; for (i = 0; i < n; i++) c[j] += S[i].x[j] / n; }
      var at = function (h) { var y = c.map(function (cj, q) { return cj + h * (S[n].x[q] - cj); }); return { x: y, f: f(y) }; };
      var r = at(-1);
      if (r.f < S[0].f) { var e = at(-2); S[n] = e.f < r.f ? e : r; }
      else if (r.f < S[n - 1].f) S[n] = r;
      else { var k = r.f < S[n].f ? at(-0.5) : at(0.5);
        if (k.f < Math.min(r.f, S[n].f)) S[n] = k;
        else for (i = 1; i <= n; i++) { S[i].x = S[i].x.map(function (v, q) { return S[0].x[q] + 0.5 * (v - S[0].x[q]); }); S[i].f = f(S[i].x); } }
    }
    S.sort(function (a, b) { return a.f - b.f; }); return S[0];
  }
  // Short searches from several starts; the best two are finished and the better one is restarted.
  function best(f, starts) {
    var big = function (s) { return 0.1 * Math.max(1, Math.abs(s[1])); };
    var S = starts.map(function (s) { return nelderMead(f, s, [0.2, 3 * big(s), 0.2], 30); }).sort(function (a, b) { return a.f - b.f; });
    var a = nelderMead(f, S[0].x, [0.1, big(S[0].x), 0.1]), b = nelderMead(f, S[1].x, [0.1, big(S[1].x), 0.1]);
    return nelderMead(f, (a.f <= b.f ? a : b).x, [0.05, big((a.f <= b.f ? a : b).x) / 2, 0.05]);
  }
  // Profile likelihood of m(x). Outcomes are rescaled so that nothing depends on units.
  function profiler(rows, fit, x) {
    var k = rows.length, mean = function (j) { return rows.reduce(function (s, r) { return s + r.v[j]; }, 0) / k; };
    var c1 = Math.sqrt(fit.G[0][0] + mean(0)), c2 = Math.sqrt(fit.G[1][1] + mean(1)), o1 = fit.mu[0], o2 = fit.mu[1];
    var D = rows.map(function (r) { return [(r.y[0] - o1) / c1, (r.y[1] - o2) / c2, r.v[0] / c1 / c1, r.v[1] / c2 / c2, r.cov / c1 / c2]; }), X = (x - o1) / c1;
    var g = [fit.G[0][0] / c1 / c1, fit.G[0][1] / c1 / c2, fit.G[1][1] / c2 / c2], e0 = g[0] > 0 ? g[1] / g[0] : 0;
    var s0 = [Math.sqrt(g[0]), e0, Math.sqrt(Math.max(0, g[2] - e0 * g[1]))];
    var starts = [s0, [Math.max(0.3, s0[0]), 0, 0.5], [0.5, 1, 0.2], [0.5, -1, 0.2]];
    var full = best(function (p) { return dev(D, p, X, null); }, starts), warm = full.x;
    // t11 = 0: every m(x) is then possible (slope eta = (m - mu2)/(x - mu1) is free), so no m can fit worse than this.
    var none = nelderMead(function (p) { return dev(D, [0, 0, p[0]], X, null); }, [s0[2]], [0.3]); if (none.f < full.f) full = { x: [0, 0, none.x[0]], f: none.f };
    function lr(m) {
      var z = (m - o2) / c2, st = starts.concat([full.x, warm]); if (Math.abs(X) > 1e-3) st.push([0.05, z / X, none.x[0]]);
      var r = best(function (p) { return dev(D, p, X, z); }, st); warm = r.x; return Math.min(none.f - full.f, Math.max(0, r.f - full.f));
    }
    return { lr: lr, limit: none.f - full.f, scale: c2 };
  }
  function profileCut(k, t) { return k * Math.log(1 + t * t / (k - 2)); }
  function profileInterval(rows, fit, x, t, start, se) {
    var P = profiler(rows, fit, x), cut = profileCut(rows.length, t);
    if (!(P.limit > cut)) return [-Infinity, Infinity];                                // the studies are compatible with t11 = 0
    return [-1, 1].map(function (side) {
      var a = 0, b = Math.max(se, 1e-6 * P.scale), i, fa, fb;
      fa = P.lr(start) - cut; if (fa > 0) return NaN;
      while ((fb = P.lr(start + side * b) - cut) < 0) { a = b; fa = fb; b *= 2; if (b > 1e9 * P.scale) return side * Infinity; }
      for (i = 0; i < 40 && b - a > 1e-6 * Math.max(b, P.scale * 1e-3); i++) {       // Illinois false position
        var c = (a * fb - b * fa) / (fb - fa); if (!(c > a && c < b) || i % 4 === 3) c = (a + b) / 2;
        var fc = P.lr(start + side * c) - cut; if (fc < 0) { a = c; fa = fc; } else { b = c; fb = fc; }
      }
      return start + side * (a + b) / 2;
    });
  }

  var LEVEL_MIN = 50, LEVEL_MAX = 99.9;
  function refuse(reason) { return { status: "refused", reason: reason }; }
  function num(v) { return typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN; }
  // opts: { x, level (percent, default 95), profile (default false: also return the profile-likelihood interval),
  // check (default true: test t11 = 0) }
  function compute(rows, fit, opts) {
    opts = opts || {}; var x = num(opts.x), level = opts.level === undefined ? 95 : num(opts.level);
    if (!Number.isFinite(x)) return refuse("Enter the change in outcome 1 as a number.");
    if (!(level >= LEVEL_MIN && level <= LEVEL_MAX)) return refuse("The level must be a number from " + LEVEL_MIN + " to " + LEVEL_MAX + " (percent).");
    if (!Array.isArray(rows) || !fit || !fit.G || rows.length !== fit.k) return refuse("No fitted model for these studies.");
    var k = rows.length; if (k < 4) return refuse("At least 4 complete studies are needed to estimate how outcome 2 changes with outcome 1.");
    var t11 = fit.G[0][0], t12 = fit.G[0][1], t22 = fit.G[1][1], vbar = rows.reduce(function (s, r) { return s + r.v[0]; }, 0) / k;
    if (!(t11 > 1e-4 * vbar)) return refuse("The true effects on outcome 1 do not differ between these studies (estimated between-study variance zero or below 0.01% of the sampling variance), so they cannot show how outcome 2 changes with outcome 1.");
    var eta = t12 / t11, s2 = Math.max(0, t22 - eta * t12), d = x - fit.mu[0], m = fit.mu[1] + eta * d, Vg = varG(rows, fit.G), Vm = fit.muVcov;
    if (!Vg) return refuse("The between-study covariance is too poorly determined to give an interval.");
    var varEta = (eta * eta * Vg[0][0] - 2 * eta * Vg[0][1] + Vg[1][1]) / (t11 * t11), v0 = eta * eta * Vm[0][0] - 2 * eta * Vm[0][1] + Vm[1][1], v = v0 + d * d * varEta;
    if (!(varEta >= 0) || !(v > 0) || !Number.isFinite(v + m)) return refuse("The calculation left the range of ordinary numbers. Rescale the outcomes.");
    var p = 1 - (1 - level / 100) / 2, t = stats().qt(p, k - 2), z = stats().qnorm(p), f = (k - 1) / (k - 2);
    var h = function (w) { return [m - w, m + w]; };
    var out = { status: "ok", k: k, x: x, level: level, eta: eta, etaSE: Math.sqrt(f * varEta), mean: m, meanSE: Math.sqrt(v), s2: s2, rho: fit.rho, r2: t22 > 0 ? Math.min(1, t12 * t12 / (t11 * t22)) : null, df: k - 2,
      delta: { ci: h(t * Math.sqrt(f * v)), pi: h(t * Math.sqrt(f * (v + s2))), etaCI: [eta - t * Math.sqrt(f * varEta), eta + t * Math.sqrt(f * varEta)] },
      paper: h(z * Math.sqrt(s2)), reliability: t11 / (t11 + vbar), xRange: [Math.min.apply(null, rows.map(function (r) { return r.y[0]; })), Math.max.apply(null, rows.map(function (r) { return r.y[0]; }))] };
    // The page shows the delta intervals (chosen by the rule in validation/translate-endpoints/PREREG.md).
    out.ci = out.delta.ci; out.pi = out.delta.pi; out.etaCI = out.delta.etaCI;
    // Do the studies rule out t11 = 0 at this level? If not, the slope is hardly determined (the profile interval is then the whole line).
    if (opts.check !== false) out.t11Unclear = !(profiler(rows, fit, x).limit > profileCut(k, t));
    if (opts.profile === true) {
      var ci = profileInterval(rows, fit, x, t, m, Math.sqrt(v)), a = f * t * t * s2;
      if (!(ci[0] < m && ci[1] > m)) out.profile = null;
      else out.profile = { ci: ci, pi: [m - Math.sqrt(Math.pow(m - ci[0], 2) + a), m + Math.sqrt(Math.pow(ci[1] - m, 2) + a)] };
    }
    return out;
  }
  var api = { compute: compute, varG: varG, profiler: profiler, profileCut: profileCut, LEVEL_MIN: LEVEL_MIN, LEVEL_MAX: LEVEL_MAX };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmMvTranslate = api;
})(typeof window !== "undefined" ? window : globalThis);
