/* dta-glmm/copas-t.js: sensitivity analysis for publication bias in diagnostic meta-analysis.
 *
 * Hu, Zhou, Zhou, Hattori (2026), Statistics in Medicine, doi:10.1002/sim.70465.
 * Bivariate binomial model (this page's model) with the Copas t-statistic selection function.
 * Equation numbers below are those of the paper. Written from the paper, not from the authors' code.
 *
 *   selection     P(select | t) = Phi(g0 + g1 t), 0 <= g1 <= 2 (the paper gives no limits)  (8)
 *   statistic     t = {c0 logit(spec) + c1 logit(sens)} / empirical SE                (6), (15)
 *                 (0.5 is added to all four cells only when one is 0, and only for t)
 *   likelihood    sum log f(TP, TN | n1, n0) + sum log a(t) - sum log P(select | n1, n0)   (13)
 *   constraint    1/p = mean of 1 / P(select | n1, n0), which fixes g0 given the rest      (12)
 *   P(select | n1, n0) = sum over every possible table of a(t) f(table)                    (14)
 *
 * c0 belongs to SPECIFICITY and c1 to SENSITIVITY, as in (6) and (15). The sentence after (7) in the
 * paper states the opposite, and (7) prints FN and FP the wrong way round; see validation/dta-copas-t.
 *
 * The model is held as (muA, muB, l11, l21, l22), as in shared/dta-glmm.js; the paper's
 * (theta, alpha, beta, sigma_theta, sigma_alpha) are a one-to-one transformation of it, so the
 * maximum is the same. log f is AlmDtaGlmm.logLikAt with the page's own quadrature setting, so p = 1
 * is the page's own fit.
 *
 * (14) is summed over the tables, not replaced by the paper's normal approximation of t. Numerics, all
 * checked against the plain double sum in validation/dta-copas-t:
 *  - random effects: trapezoidal rules with 43 to 163 points a side, more for larger studies;
 *  - a margin above FULL people: every count near 0 and near n, and between them a trapezoidal sum on the
 *    arcsine scale with a step of 0.9 binomial SD, joined by a smooth weight;
 *  - given the model parameters, the distribution of t is stored on a fine grid (cubic weights), so that
 *    g0 and g1 cost little.
 *
 * Browser: window.DtaCopasT. Node: module.exports.
 */
(function (global) {
  "use strict";
  var G = typeof module !== "undefined" && module.exports ? require("../shared/dta-glmm.js") : global.AlmDtaGlmm;
  var DT = 0.05, FULL = 150, TINY = 1e-15, G1_MAX = 2, LOG2PI = Math.log(2 * Math.PI);

  function fail(msg) { var e = new Error(msg); e.userMessage = msg; throw e; }
  function expit(x) { return x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x)); }

  // ---- Normal distribution function: series / continued fraction once, then a table with cubic Hermite interpolation ----
  function phi(z) { return Math.exp(-0.5 * z * z - 0.5 * LOG2PI); }
  function upperTail(z) {                                         // P(Z > z) for z >= 0
    var i;
    if (z < 3) { var s = z, t = z; for (i = 1; i < 200; i++) { t *= z * z / (2 * i + 1); s += t; if (t < 1e-18 * s) break; } return 0.5 - s * phi(z); }
    var f = 0; for (i = 120; i > 0; i--) f = i / (z + f);
    return phi(z) / (z + f);
  }
  function Phi(z) { return z >= 0 ? 1 - upperTail(z) : upperTail(-z); }
  function logPhi(z) {
    if (z > -3) return Math.log(Phi(z));
    var f = 0, x = -z; for (var i = 120; i > 0; i--) f = i / (x + f);
    return -0.5 * z * z - 0.5 * LOG2PI - Math.log(x + f);
  }
  var TH = 1 / 128, TZ = 9, TN = Math.round(2 * TZ / TH), TP = new Float64Array(TN + 2), TD = new Float64Array(TN + 2);
  for (var ti = 0; ti <= TN + 1; ti++) { TP[ti] = Phi(-TZ + ti * TH); TD[ti] = phi(-TZ + ti * TH); }
  function fastPhi(z) {
    if (z <= -TZ) return 0; if (z >= TZ) return 1;
    var u = (z + TZ) / TH, i = u | 0, x = u - i, y = 1 - x;
    return y * y * ((1 + 2 * x) * TP[i] + x * TH * TD[i]) + x * x * ((1 + 2 * y) * TP[i + 1] - y * TH * TD[i + 1]);
  }

  // Trapezoidal rule with K points on (-5.5, 5.5) for a standard normal variable. Selection on one measure
  // makes P(select | random effects) nearly a step when a study is large; there this rule, with K rising with
  // the study size, converges and Gauss-Hermite with 15 points does not (validation/dta-copas-t).
  var _rule = {};
  function rule(K) {
    if (_rule[K]) return _rule[K];
    var x = new Float64Array(K), w = new Float64Array(K), s = 0, i;
    for (i = 0; i < K; i++) { x[i] = -5.5 + 11 * i / (K - 1); w[i] = phi(x[i]); s += w[i]; }
    for (i = 0; i < K; i++) w[i] /= s;
    return (_rule[K] = { x: x, w: w });
  }
  function points(n, q) { var K = Math.ceil(q * Math.min(81, Math.max(21, 6 + 2.2 * Math.sqrt(n)))); return Math.max(11, K + 1 - K % 2); }

  // ---- The t-statistic, equation (15) ----
  function weights(c) {
    var c0 = c && c.c0, c1 = c && c.c1;
    if (!(typeof c0 === "number" && typeof c1 === "number" && c0 >= 0 && c1 >= 0 && isFinite(c0) && isFinite(c1) && c0 + c1 > 0)) fail("The selection weights for sensitivity and specificity must be 0 or more, and not both 0.");
    var s = Math.sqrt(c0 * c0 + c1 * c1); return { c0: c0 / s, c1: c1 / s };
  }
  function tStat(tp, fn, fp, tn, c) {
    if (!tp || !fn || !fp || !tn) { tp += 0.5; fn += 0.5; fp += 0.5; tn += 0.5; }
    return (c.c0 * Math.log(tn / fp) + c.c1 * Math.log(tp / fn)) / Math.sqrt(c.c0 * c.c0 * (1 / fp + 1 / tn) + c.c1 * c.c1 * (1 / tp + 1 / fn));
  }

  // Counts at which a margin of size n is evaluated, and their weights: sum over 0..n of g(m) = sum w[k] g(m[k])
  function lattice(n, full) {
    var m = [], w = [], k;
    if (n <= full) for (k = 0; k <= n; k++) { m.push(k); w.push(1); }
    else {
      var edge = function (d) { return Phi((4 - Math.sqrt(d)) / 0.42); }, a = [], st = 0.45 / Math.sqrt(n), N = Math.floor(Math.PI / 2 / st);
      for (k = 0; k <= 40; k++) { a.push([k, edge(k)]); a.push([n - k, edge(k)]); }
      for (k = 1; k < N; k++) { var x = n * Math.pow(Math.sin(k * Math.PI / 2 / N), 2), v = 1 - edge(x) - edge(n - x); if (v > 1e-13) a.push([x, v * n * Math.sin(k * Math.PI / N) * Math.PI / 2 / N]); }
      a.sort(function (p, q) { return p[0] - q[0]; }).forEach(function (r) { m.push(r[0]); w.push(r[1]); });
    }
    var L = m.length, o = { n: n, len: L, m: Float64Array.from(m), lw: new Float64Array(L), all: n <= full, up: null }, i;
    for (i = 0; i < L; i++) o.lw[i] = Math.log(w[i]) + lgamma(n + 1) - lgamma(m[i] + 1) - lgamma(n - m[i] + 1);
    if (o.all) { o.up = new Float64Array(n + 1); for (i = 0; i <= n; i++) o.up[i] = (n - i) / (i + 1); }
    return o;
  }
  function lgamma(x) {                                            // Stirling series after shifting x above 12
    var s = 0; while (x < 12) { s -= Math.log(x); x += 1; }
    var y = 1 / (x * x); return s + (x - 0.5) * Math.log(x) - x + 0.5 * LOG2PI + (1 / 12 - y * (1 / 360 - y * (1 / 1260 - y * (1 / 1680 - y / 1188)))) / x;
  }
  /* Binomial probabilities (times lattice weights) at logit eta, from the mode outwards until below 1e-17.
   * Written to buf; returns [first, last] index. */
  function pmf(T, eta, buf, out) {
    var n = T.n, pr = expit(eta), lp = Math.log(pr), lq = Math.log(expit(-eta)), i, j, v, m = T.m, lw = T.lw;
    if (T.all) {
      var od = Math.exp(eta), md = Math.min(n, Math.floor((n + 1) * pr)); v = Math.exp(lw[md] + md * lp + (n - md) * lq); buf[md] = v;
      for (i = md; i > 0 && v > 1e-17; i--) { v /= T.up[i - 1] * od; buf[i - 1] = v; }
      for (v = buf[md], j = md; j < n && v > 1e-17; j++) { v *= T.up[j] * od; buf[j + 1] = v; }
    } else {
      var c = n * pr, lo = 0, hi = T.len - 1; while (hi - lo > 1) { var h = (lo + hi) >> 1; if (m[h] <= c) lo = h; else hi = h; }
      for (i = lo, v = 1; ; i--) { v = Math.exp(lw[i] + m[i] * lp + (n - m[i]) * lq); buf[i] = v; if (i === 0 || (v < 1e-17 && c - m[i] > 5)) break; }
      for (j = lo + 1; ; j++) { v = Math.exp(lw[j] + m[j] * lp + (n - m[j]) * lq); buf[j] = v; if (j === T.len - 1 || (v < 1e-17 && m[j] - c > 5)) break; }
    }
    out[0] = i; out[1] = j; return out;
  }

  // Everything about one pair (n1, n0) that does not depend on the parameters.
  function prepare(n1, n0, c, opts) {
    var full = opts.full || FULL, T1 = lattice(n1, full), T0 = lattice(n0, full), M1 = T1.len, M0 = T0.len, S = { n1: n1, n0: n0, T1: T1, T0: T0, thinned: !(T1.all && T0.all) }, i, j, t = new Float64Array(M1 * M0), lo = Infinity, hi = -Infinity, k = 0;
    for (i = 0; i < M1; i++) for (j = 0; j < M0; j++, k++) { t[k] = tStat(T1.m[i], n1 - T1.m[i], n0 - T0.m[j], T0.m[j], c); if (t[k] < lo) lo = t[k]; if (t[k] > hi) hi = t[k]; }
    S.t = t; S.lo = lo - 2 * DT; S.nb = Math.ceil((hi - lo) / DT) + 6; S.bin = new Int32Array(k); S.fr = new Float64Array(k);
    for (i = 0; i < k; i++) { var u = (t[i] - S.lo) / DT, b = Math.floor(u); S.bin[i] = b; S.fr[i] = u - b; }
    return S;
  }
  /* The two factors of f(m11, m00) = sum_i U_i(m11) V_i(m00) over the K nodes x_i of the first random effect.
   * V_i integrates the second one, logit(spec) | x_i ~ N(muB + l21 x_i, l22^2), on one grid shared by all i;
   * when l22 is small against the total spread each x_i gets its own nodes. */
  function factors(S, th, q) {
    var K = points(Math.max(S.n1, S.n0), q), Ky = points(S.n0, q), rx = rule(K), T1 = S.T1, T0 = S.T0, M1 = T1.len, M0 = T0.len, i, j, k, g, w = [0, 0], buf = new Float64Array(Math.max(M1, M0));
    var U = new Float64Array(M1 * K), V = new Float64Array(M0 * K), A = new Int32Array(M1), B = new Int32Array(M1).fill(-1);
    A.fill(K);
    for (i = 0; i < K; i++) {
      pmf(T1, th[0] + th[2] * rx.x[i], buf, w);
      for (k = w[0]; k <= w[1]; k++) { var u = buf[k] * rx.w[i]; U[k * K + i] = u; if (u > TINY) { if (i < A[k]) A[k] = i; if (i > B[k]) B[k] = i; } }
    }
    var F = { K: K, rx: rx, U: U, V: V, A: A, B: B, nodes: [] }, l22 = Math.abs(th[4]), sB = Math.sqrt(th[3] * th[3] + l22 * l22), shared = l22 > 0.3 * sB && l22 > 1e-6;
    var use = function (eta) { pmf(T0, eta, buf, w); var o = { eta: eta, a: w[0], b: w[1], p: buf.slice(w[0], w[1] + 1), i: [], w: [], y: [] }; F.nodes.push(o); return o; };
    if (shared) {
      var h = 11 / (Ky - 1) * l22, G = Math.ceil(5.5 * (Math.abs(th[3]) + l22) / h), base = 11 / (Ky - 1);
      for (g = -G; g <= G; g++) { var o = null; for (i = 0; i < K; i++) { var y = (g * h - th[3] * rx.x[i]) / l22; if (y > 5.6 || y < -5.6) continue; var wy = base * phi(y); if (wy * rx.w[i] < 1e-13) continue; o = o || use(th[1] + g * h); o.i.push(i); o.w.push(wy); o.y.push(th[4] < 0 ? -y : y); } }
    } else { var ry = rule(Ky); for (i = 0; i < K; i++) for (j = 0; j < Ky; j++) { if (ry.w[j] * rx.w[i] < 1e-13) continue; var o2 = use(th[1] + th[3] * rx.x[i] + th[4] * ry.x[j]); o2.i.push(i); o2.w.push(ry.w[j]); o2.y.push(ry.x[j]); } }
    F.shared = shared;
    F.nodes.forEach(function (o) { var n = o.i.length, I = o.i, W = o.w, r, m, b, v; for (m = o.a; m <= o.b; m++) { v = o.p[m - o.a]; r = m * K; for (b = 0; b < n; b++) V[r + I[b]] += v * W[b]; } });
    return F;
  }

  // Distribution of t given (n1, n0) and the model, on the grid lo + DT * k (cubic Lagrange weights): the f_P part of (14).
  function tDistribution(S, th, q) {
    var F = factors(S, th, q), K = F.K, U = F.U, V = F.V, M1 = S.T1.len, M0 = S.T0.len, nb = S.nb, h = new Float64Array(4 * nb), i, j, k, m;
    for (m = 0; m < M1; m++) {
      var a = F.A[m], b = F.B[m], r = m * K, cell = m * M0; if (a > b) continue;
      for (j = 0; j < M0; j++, cell++) {
        var f = 0, q0 = j * K; for (i = a; i <= b; i++) f += U[r + i] * V[q0 + i];
        if (f < TINY) continue;
        var bi = 4 * S.bin[cell], x = S.fr[cell]; h[bi] += f; f *= x; h[bi + 1] += f; f *= x; h[bi + 2] += f; h[bi + 3] += f * x;
      }
    }
    // cubic Lagrange weights at -1, 0, 1, 2 of the fraction x, accumulated through its powers
    var H = new Float64Array(nb);
    for (k = 1; k < nb - 2; k++) {
      var A0 = h[4 * k], A1 = h[4 * k + 1], A2 = h[4 * k + 2], A3 = h[4 * k + 3]; if (A0 === 0) continue;
      H[k - 1] += (-A3 + 3 * A2 - 2 * A1) / 6; H[k] += (A3 - 2 * A2 - A1 + 2 * A0) / 2;
      H[k + 1] += (-A3 + A2 + 2 * A1) / 2; H[k + 2] += (A3 - A1) / 6;
    }
    for (k = 0; k < nb && H[k] === 0; k++) {} var first = k; for (k = nb - 1; k > first && H[k] === 0; k--) {}
    return { lo: S.lo + first * DT, H: H.slice(first, k + 1), F: F };
  }
  // Derivatives of (14) in (muA, muB, l11, l21, l22) at fixed g0, g1. In muA the score is count minus expected count;
  // in the second random effect it is that of the binomial (own nodes) or of the normal density (shared grid).
  function selectGradient(S, D, th, g0, g1) {
    var F = D.F, K = F.K, U = F.U, V = F.V, M1 = S.T1.len, M0 = S.T0.len, i, j, k, m, d = [0, 0, 0, 0, 0], E0 = new Float64Array(M0 * K), R = new Float64Array(K), ex = new Float64Array(K), e1 = new Float64Array(K);
    for (i = 0; i < K; i++) ex[i] = S.n1 * expit(th[0] + th[2] * F.rx.x[i]);
    for (m = 0; m < M1; m++) {
      var a = F.A[m], b = F.B[m], r = m * K, cell = m * M0; if (a > b) continue;
      for (i = a; i <= b; i++) e1[i] = 0;
      for (j = 0; j < M0; j++, cell++) {
        var A = fastPhi(g0 + g1 * S.t[cell]), q0 = j * K; if (A < 1e-14) continue;
        for (i = a; i <= b; i++) { e1[i] += A * V[q0 + i]; E0[q0 + i] += A * U[r + i]; }
      }
      for (i = a; i <= b; i++) R[i] += U[r + i] * (S.T1.m[m] - ex[i]) * e1[i];
    }
    for (i = 0; i < K; i++) { d[0] += R[i]; d[2] += R[i] * F.rx.x[i]; }
    var l = F.shared ? Math.abs(th[4]) : 0, sg = th[4] < 0 ? -1 : 1;
    F.nodes.forEach(function (o) {
      var n = o.i.length, I = o.i, z = new Float64Array(n), mu = S.n0 * expit(o.eta), b, r, v, s;
      for (m = o.a; m <= o.b; m++) { v = o.p[m - o.a]; if (!l) v *= S.T0.m[m] - mu; r = m * K; for (b = 0; b < n; b++) z[b] += v * E0[r + I[b]]; }
      for (b = 0; b < n; b++) {
        s = z[b] * o.w[b]; var x = F.rx.x[I[b]], y = o.y[b];
        if (l) { var ys = sg * y; d[1] += s * ys / l; d[3] += s * ys * x / l; d[4] += sg * s * (ys * ys - 1) / l; }
        else { d[1] += s; d[3] += s * x; d[4] += s * y; }
      }
    });
    return d;
  }
  // P(select | n1, n0), equation (14), with its derivatives in g0 and g1 when wantD
  function selectProb(D, g0, g1, wantD) {
    var z = g0 + g1 * D.lo, dz = g1 * DT, H = D.H, s = 0, d = 0, e = 0, v;
    for (var k = 0; k < H.length; k++, z += dz) { if (z > -TZ) { s += H[k] * fastPhi(z); if (wantD && z < TZ) { v = H[k] * phi(z); d += v; e += v * (D.lo + DT * k); } } }
    return wantD ? [s, d, e] : s;
  }

  // g0 that satisfies (12), by safeguarded Newton on log mean(1/P); mean(1/P) decreases in g0
  function solveG0(Ds, cnt, S, g1, p, start) {
    var lo = -Infinity, hi = Infinity, g = isFinite(start) ? start : 0, it, i;
    for (it = 0; it < 200; it++) {
      var s = 0, ds = 0, bad = false;
      for (i = 0; i < Ds.length; i++) { var r = selectProb(Ds[i], g, g1, true); if (!(r[0] > 1e-250)) { bad = true; break; } s += cnt[i] / r[0]; ds -= cnt[i] * r[1] / (r[0] * r[0]); }
      var e = bad ? Infinity : Math.log(s / S) + Math.log(p);     // > 0: too few selected, g0 must rise
      if (Math.abs(e) < 1e-13) return g;
      if (e > 0) lo = g; else hi = g;
      var gn = bad ? NaN : g - e * s / ds;
      if (!(gn > lo && gn < hi) || Math.abs(gn - g) > 20) gn = isFinite(lo) && isFinite(hi) ? 0.5 * (lo + hi) : (e > 0 ? g + 2 + Math.abs(g) * 0.5 : g - 2 - Math.abs(g) * 0.5);
      if (Math.abs(gn - g) < 1e-14 * (1 + Math.abs(g))) return gn;
      g = gn;
    }
    return g;
  }

  function normalise(studies) {
    if (!studies || !studies.length) fail("No studies.");
    var one = [];
    studies.forEach(function (s, i) {
      ["tp", "fn", "fp", "tn"].forEach(function (k) { if (!(typeof s[k] === "number" && isFinite(s[k]) && s[k] >= 0 && Math.floor(s[k]) === s[k])) fail("Study " + (i + 1) + ": " + k.toUpperCase() + " must be a whole number of 0 or more."); });
      if (s.tp + s.fn === 0 || s.fp + s.tn === 0) one.push(s.label ? String(s.label) : "study " + (i + 1));
    });
    if (one.length) fail("This analysis needs both groups in every study, because selection depends on sensitivity and specificity together. Only one group is reported by: " + one.slice(0, 8).join(", ") + (one.length > 8 ? " and " + (one.length - 8) + " more" : "") + ".");
    if (studies.length < 5) fail("At least 5 studies are needed (the model has 5 parameters and the selection function adds one).");
    return studies;
  }

  /* The objective (13) without its constant last term, for a fixed data set, selection statistic and p. */
  function problem(studies, cc, opts) {
    var c = weights(cc), groups = {}, pre = [], cnt = [], KF = opts.density || 1, nq = opts.nAGQ || 1, N = studies.length;
    studies.forEach(function (s) { var key = (s.tp + s.fn) + "/" + (s.fp + s.tn); if (groups[key] == null) { groups[key] = pre.length; pre.push(prepare(s.tp + s.fn, s.fp + s.tn, c, opts)); cnt.push(0); } cnt[groups[key]]++; });
    var tobs = studies.map(function (s) { return tStat(s.tp, s.fn, s.fp, s.tn, c); });
    var ll = function (th) { return G.logLikAt(studies, { muA: th[0], muB: th[1], l11: th[2], l21: th[3], l22: th[4] }, nq); };
    var cache = [];
    function dist(th, K) {                                        // the last few parameter vectors are kept
      var key = K + ":" + th.join(","), i; for (i = 0; i < cache.length; i++) if (cache[i].key === key) return cache[i];
      var e = { key: key, D: pre.map(function (S) { return tDistribution(S, th, K); }), ll: ll(th), g0: NaN };
      cache.unshift(e); if (cache.length > 2) cache.pop(); return e;
    }
    function evaluate(th, g1, p, K) {
      K = K || KF;
      var e = dist(th, K), g0 = solveG0(e.D, cnt, N, g1, p, isFinite(e.g0) ? e.g0 : (cache[1] ? cache[1].g0 : 0)), s = e.ll, i, P = [];
      e.g0 = g0;
      for (i = 0; i < tobs.length; i++) s += logPhi(g0 + g1 * tobs[i]);
      for (i = 0; i < e.D.length; i++) { P[i] = selectProb(e.D[i], g0, g1, false); s -= cnt[i] * Math.log(P[i]); }
      return { value: s, g0: g0, P: P };
    }
    // Gradient of (13) in (muA, muB, l11, l21, l22, g1), with g0 moving along the constraint (12)
    function gradient(th, g1, p, K) {
      K = K || KF;
      var v = evaluate(th, g1, p, K), e = dist(th, K), g0 = v.g0, out = [0, 0, 0, 0, 0, 0], B = 0, Bd = [0, 0, 0, 0, 0, 0], h0 = 0, i, k, z, m;
      for (i = 0; i < tobs.length; i++) { z = g0 + g1 * tobs[i]; m = Math.exp(-0.5 * z * z - 0.5 * LOG2PI - logPhi(z)); h0 += m; out[5] += m * tobs[i]; }
      for (i = 0; i < pre.length; i++) {
        var r = selectProb(e.D[i], g0, g1, true), d = selectGradient(pre[i], e.D[i], th, g0, g1), P = r[0], w = cnt[i]; d.push(r[2]);
        h0 -= w * r[1] / P; B += w * r[1] / (P * P);
        for (k = 0; k < 6; k++) { out[k] -= w * d[k] / P; Bd[k] += w * d[k] / (P * P); }
      }
      for (k = 0; k < 6; k++) out[k] -= h0 * Bd[k] / B;
      for (k = 0; k < 5; k++) { var h = 1e-4 * Math.max(1, Math.abs(th[k])), a = th.slice(), b = th.slice(); a[k] += h; b[k] -= h; out[k] += (ll(a) - ll(b)) / (2 * h); }
      return { value: v.value, g0: g0, g: out };
    }
    return { evaluate: evaluate, gradient: gradient, tobs: tobs, c: c, groups: groups, thinned: pre.filter(function (S) { return S.thinned; }).length };
  }

  // ---- Summary ROC curve, equations (3) to (5), from the bivariate parameters ----
  function summary(th) {
    var sA = Math.abs(th[2]), sB = Math.sqrt(th[3] * th[3] + th[4] * th[4]), o = { sens: expit(th[0]), spec: expit(th[1]), sauc: null };
    if (sA < 1e-4 || sB < 1e-4) return o;                         // the slope exp(-beta) = sA / sB is not defined
    var r = sA / sB;
    o.beta = -Math.log(r); o.alpha = th[0] / Math.sqrt(r) + th[1] * Math.sqrt(r); o.theta = 0.5 * (th[0] / Math.sqrt(r) - th[1] * Math.sqrt(r));
    o.a = th[0] + r * th[1]; o.slope = r; o.sauc = sauc(o.a, r);
    return o;
  }
  // integral over x in (0, 1) of expit(a + r logit x); trapezoidal rule in logit x, whose error decays exponentially
  function sauc(a, r) { var s = 0, h = 0.05; for (var u = -45; u <= 45 + 1e-9; u += h) s += expit(a + r * u) * expit(u) * expit(-u); return s * h; }
  function srocPoints(a, r) { var o = []; for (var i = 0; i <= 200; i++) { var u = -7 + 14 * i / 200; o.push({ fpr: expit(u), sens: expit(a + r * u) }); } o.unshift({ fpr: 0, sens: 0 }); o.push({ fpr: 1, sens: 1 }); return o; }

  // ---- Optimiser: BFGS with central differences; g1 = G1_MAX sin^2(u/2) keeps g1 in [0, G1_MAX] ----
  function bfgs(fn, x0, maxIt, gradFn, tol, H0) {
    var n = x0.length, x = x0.slice(), f = fn(x), H, i, j, it, conv = false, g;
    tol = tol || 1e-5;
    var grad = gradFn || function (x) { return x.map(function (v, k) { var h = 1e-4 * Math.max(1, Math.abs(v)), a = x.slice(), b = x.slice(); a[k] += h; b[k] -= h; return (fn(a) - fn(b)) / (2 * h); }); };
    var reset = function () { H = x.map(function (_, a) { return x.map(function (_, b) { return a === b ? 1 : 0; }); }); };
    reset(); g = grad(x); var fresh = true; if (H0) { H = H0.map(function (r) { return r.slice(); }); fresh = false; } var small = 0;
    for (it = 0; it < maxIt; it++) {
      var gm = Math.max.apply(null, g.map(Math.abs)); if (gm < tol) { conv = true; break; }
      var d = H.map(function (r) { var s = 0; for (j = 0; j < n; j++) s -= r[j] * g[j]; return s; }), sl = 0; for (i = 0; i < n; i++) sl += d[i] * g[i];
      if (!(sl < 0)) { reset(); fresh = true; d = g.map(function (v) { return -v; }); sl = -g.reduce(function (s, v) { return s + v * v; }, 0); }
      var mx = Math.max.apply(null, d.map(Math.abs)), st = fresh ? Math.min(1, 0.2 / mx) : Math.min(1, 1.5 / mx), nx, nf, ok = false;
      for (i = 0; i < 40; i++) { nx = x.map(function (v, k) { return v + st * d[k]; }); nf = fn(nx); if (isFinite(nf) && nf <= f + 1e-4 * st * sl) { ok = true; break; } st *= 0.4; }
      if (!ok) { if (!fresh) { reset(); fresh = true; continue; } conv = gm < 1e-3; break; }
      var ng = grad(nx), s = nx.map(function (v, k) { return v - x[k]; }), y = ng.map(function (v, k) { return v - g[k]; }), sy = 0; for (i = 0; i < n; i++) sy += s[i] * y[i];
      if (sy > 1e-12) {
        if (fresh) { var yy = y.reduce(function (a, v) { return a + v * v; }, 0); for (i = 0; i < n; i++) for (j = 0; j < n; j++) H[i][j] = i === j ? sy / yy : 0; }
        var Hy = H.map(function (r) { var q = 0; for (j = 0; j < n; j++) q += r[j] * y[j]; return q; }), yHy = 0; for (i = 0; i < n; i++) yHy += y[i] * Hy[i];
        for (i = 0; i < n; i++) for (j = 0; j < n; j++) H[i][j] += (1 + yHy / sy) * s[i] * s[j] / sy - (Hy[i] * s[j] + s[i] * Hy[j]) / sy;
        fresh = false;
      }
      small = f - nf < 1e-11 ? small + 1 : 0; x = nx; f = nf; g = ng;
      if (small >= 3) { conv = Math.max.apply(null, g.map(Math.abs)) < 1e-3; break; }
    }
    return { x: x, f: f, g: g, H: H, converged: conv, iterations: it };
  }
  function g1of(u) { var s = Math.sin(u / 2); return G1_MAX * s * s; }
  function uof(g) { return 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, g / G1_MAX)))); }

  function inverse(A) {
    var n = A.length, M = A.map(function (r, i) { return r.concat(r.map(function (_, j) { return i === j ? 1 : 0; })); }), i, j, k;
    for (i = 0; i < n; i++) { var p = i; for (j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j; if (!(Math.abs(M[p][i]) > 1e-300)) return null;
      var t = M[i]; M[i] = M[p]; M[p] = t; var d = M[i][i]; for (k = 0; k < 2 * n; k++) M[i][k] /= d;
      for (j = 0; j < n; j++) if (j !== i) { var f = M[j][i]; for (k = 0; k < 2 * n; k++) M[j][k] -= f * M[i][k]; } }
    return M.map(function (r) { return r.slice(n); });
  }
  function hessian(fn, x, gradFn) {
    var n = x.length, H = x.map(function () { return new Array(n).fill(0); }), i, j;
    if (gradFn) {                                                 // central differences of the gradient, made symmetric
      for (i = 0; i < n; i++) { var hh = 2e-3 * Math.max(1, Math.abs(x[i])), a = x.slice(), b = x.slice(); a[i] += hh; b[i] -= hh; var ga = gradFn(a), gb = gradFn(b); for (j = 0; j < n; j++) { var q = (ga[j] - gb[j]) / (4 * hh); H[i][j] += q; H[j][i] += q; } }
      return H;
    }
    var f0 = fn(x), h = x.map(function (v) { return 5e-3 * Math.max(1, Math.abs(v)); });
    var at = function (i, a, j, b) { var q = x.slice(); q[i] += a; if (j != null) q[j] += b; return fn(q); };
    for (i = 0; i < n; i++) { H[i][i] = (at(i, h[i]) - 2 * f0 + at(i, -h[i])) / (h[i] * h[i]);
      for (j = 0; j < i; j++) H[i][j] = H[j][i] = (at(i, h[i], j, h[j]) - at(i, h[i], j, -h[j]) - at(i, -h[i], j, h[j]) + at(i, -h[i], j, -h[j])) / (4 * h[i] * h[j]); }
    return H;
  }
  function posDef(A) { var n = A.length, L = A.map(function (r) { return r.slice(); }), i, j, k; for (i = 0; i < n; i++) for (j = 0; j <= i; j++) { var s = L[i][j]; for (k = 0; k < j; k++) s -= L[i][k] * L[j][k]; if (i === j) { if (!(s > 0)) return false; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j]; } return true; }

  // Intervals: inverse observed information, delta method on the logit scale (end of Section 3.2)
  function intervals(th, cov, z) {
    var one = function (g) { var e = g(th), d = th.map(function (v, k) { var h = 1e-5 * Math.max(1, Math.abs(v)), a = th.slice(), b = th.slice(); a[k] += h; b[k] -= h; return (g(a) - g(b)) / (2 * h); }), v = 0;
      if (e == null || !isFinite(e)) return null; for (var i = 0; i < 5; i++) for (var j = 0; j < 5; j++) v += d[i] * d[j] * cov[i][j]; if (!(v >= 0)) return null; var se = Math.sqrt(v); return { logit: e, se: se, lower: expit(e - z * se), upper: expit(e + z * se) }; };
    return { sens: one(function (t) { return t[0]; }), spec: one(function (t) { return t[1]; }), sauc: summary(th).sauc == null ? null : one(function (t) { var s = summary(t).sauc; return s == null ? NaN : Math.log(s / (1 - s)); }) };
  }

  /* Fit at one p < 1. ev(th, g1, q) returns { value, g0 }; gr, when given, also g (6 derivatives).
   * starts: list of [th..., g1]; base: { th, value } of the fit without selection, which is the point g1 = 0.
   * With gr, the search uses a thinner rule (q) and the best result is polished with the full rule.
   * The likelihood can have several peaks, so the others found are returned too (peaks). */
  function fitAt(ev, gr, starts, z, wantSE, base) {
    var found = [], q = gr ? 0.6 * (gr.density || 1) : 0, neg = function (q) { return function (x) { var r = ev(x.slice(0, 5), g1of(x[5]), q).value; return isFinite(r) ? -r : Infinity; }; };
    var ngr = gr && function (q) { return function (x) { var g = gr(x.slice(0, 5), g1of(x[5]), q).g.map(function (v) { return -v; }); g[5] *= 0.5 * G1_MAX * Math.sin(x[5]); return g; }; };
    var saucOf = function (x) { var o = summary(x); return o.sauc == null ? o.sens + o.spec : o.sauc; };
    var add = function (r) {                                      // keep one entry per peak
      if (!isFinite(r.f)) return;
      for (var i = 0; i < found.length; i++) if (Math.abs(saucOf(found[i].x) - saucOf(r.x)) < 0.01 && Math.abs(found[i].x[0] - r.x[0]) + Math.abs(found[i].x[1] - r.x[1]) < 0.1) { if (r.f < found[i].f) found[i] = r; return; }
      found.push(r);
    };
    starts.forEach(function (s) { add(bfgs(neg(q), s.slice(0, 5).concat([uof(s[5])]), 200, gr && ngr(q), gr ? 1e-2 : 0)); });
    if (base) add({ x: base.th.concat([0]), f: -base.value, g: [0, 0, 0, 0, 0, 0], converged: true, none: true });
    if (!found.length) fail("The fit failed: the likelihood could not be evaluated.");
    var byF = function (a, b) { return a.f - b.f; }; found.sort(byF);
    if (gr) {                                                     // full rule for every peak that could be the highest
      var top = found.slice(0, 4).filter(function (r) { return r.f < found[0].f + 1; }); found = [];
      top.forEach(function (r) { add(r.none ? r : bfgs(neg(0), r.x, 200, ngr(0), 2e-2, r.H)); }); found.sort(byF); if (!found[0].none) found[0] = bfgs(neg(0), found[0].x, 200, ngr(0), 1e-4, found[0].H); if (base) add({ x: base.th.concat([0]), f: -base.value, g: [0, 0, 0, 0, 0, 0], converged: true, none: true });
      found.sort(byF);
    }
    var best = found[0], peaks = found.map(function (r) { var o = summary(r.x); return { th: r.x.slice(0, 5), g1: g1of(r.x[5]), value: -r.f, sens: o.sens, spec: o.spec, sauc: o.sauc, none: !!r.none }; });
    var th = best.x.slice(0, 5), g1 = g1of(best.x[5]); if (th[2] < 0) { th[2] = -th[2]; th[3] = -th[3]; } th[4] = Math.abs(th[4]);
    var e = ev(th, g1), low = g1 < 1e-3, high = g1 > G1_MAX - 1e-2;
    if (low) { var e0 = ev(th, 0); if (e0.value >= e.value - 1e-6) { g1 = 0; e = e0; } }
    var o = { th: th, g1: g1, g0: e.g0, P: e.P, value: e.value, converged: best.converged, gradient: Math.max.apply(null, best.g.map(Math.abs)), atLower: low, atUpper: high, summary: summary(th), ci: null, peaks: peaks };
    var sB = Math.sqrt(th[3] * th[3] + th[4] * th[4]);
    o.onBoundary = th[2] < 1e-3 || sB < 1e-3 || Math.abs(th[3] / sB) > 1 - 1e-5;
    if (wantSE !== false && !o.onBoundary) {
      // g1 is part of the information matrix, except at a limit of its range, where it is held
      var free = !(low || high), x = free ? th.concat([g1]) : th, val = function (x) { return -ev(x.slice(0, 5), free ? x[5] : g1).value; };
      var H = hessian(val, x, gr && function (x) { return gr(x.slice(0, 5), free ? x[5] : g1).g.slice(0, x.length).map(function (v) { return -v; }); }), cov = posDef(H) ? inverse(H) : null;
      if (cov) { o.cov = cov; o.ci = intervals(th, cov, z); }
    }
    return o;
  }

  /* fit(studies, { c0, c1, ps, nAGQ, level, onRow }): the sensitivity analysis over ps (descending). */
  function fit(studies, opts) {
    opts = opts || {}; normalise(studies);
    var level = opts.level == null ? 0.95 : opts.level, z = G._dist.qnorm(1 - (1 - level) / 2), ps = (opts.ps || [1, 0.8, 0.6, 0.4, 0.2]).slice();
    if (!ps.length) fail("Give at least one selection probability.");
    ps.forEach(function (p) { if (!(typeof p === "number" && p >= 0.05 && p <= 1)) fail("Each marginal selection probability must be between 0.05 and 1."); });
    ps = ps.filter(function (p, i) { return ps.indexOf(p) === i; }).sort(function (a, b) { return b - a; });
    var nq = opts.nAGQ || 1, base = opts.base || G.fit(studies, { nAGQ: nq, level: level }), pr = base.par, th0 = [pr.muA, pr.muB, pr.l11, pr.l21, pr.l22];
    // twice the points of rule(): the between-study spread can grow threefold from p = 1 to a low p, and the plain rule is
    // then too coarse for selection on one measure (sensitivity off by up to 0.01 in the AUDIT-C example at p = 0.2)
    var dens = opts.density || 2;
    var pb = problem(studies, opts, { full: opts.full, density: dens, nAGQ: nq }), rows = [], prev = null;
    var bs = summary(th0), full = base.covariance && base.covarianceUsable && !base.between.onBoundary && posDef(base.covariance) ? intervals(th0, base.covariance, z) : null;
    var baseRow = { p: 1, th: th0, g0: null, g1: null, value: base.logLik, converged: base.converged, onBoundary: base.between.onBoundary, summary: bs, ci: full || (base.covarianceUsable ? { sens: base.logitSens && { lower: base.sens.lower, upper: base.sens.upper }, spec: { lower: base.spec.lower, upper: base.spec.upper }, sauc: null } : null), unpublished: 0 };
    ps.forEach(function (p) {
      var row;
      if (p === 1) row = baseRow;
      else {
        var ev = function (th, g1, K) { return pb.evaluate(th, g1, p, K); }, gr = function (th, g1, K) { return pb.gradient(th, g1, p, K); }; gr.density = dens;
        // starts: the page's fit nudged off a zero variance, once as it is and once with the measures under
        // selection 1.5 logits lower, and every peak found at the previous p
        var s0 = th0.slice(), s1; if (s0[2] < 0.05) s0[2] = 0.05; if (s0[4] < 0.05) s0[4] = 0.05;
        s1 = s0.slice(); s1[0] -= 1.5 * pb.c.c1; s1[1] -= 1.5 * pb.c.c0;
        var starts = [s0.concat([0.4]), s1.concat([0.5])];
        if (prev) prev.peaks.forEach(function (k) { if (!k.none) { var t = k.th.slice(); t[4] = Math.abs(t[4]) < 0.02 ? 0.02 : t[4]; starts.push(t.concat([Math.min(Math.max(k.g1, 0.05), 0.9 * G1_MAX)])); } });
        row = fitAt(ev, gr, starts, z, opts.se, { th: th0, value: base.logLik }); row.p = p; prev = row;
        row.others = row.peaks.slice(1).filter(function (k) { return row.value - k.value < 2; });
        row.unpublished = Math.round(studies.length * (1 / p - 1));
      }
      rows.push(row); if (opts.onRow) opts.onRow(row, rows.length, ps.length);
    });
    return { k: studies.length, level: level, nAGQ: nq, c0: pb.c.c0, c1: pb.c.c1, rows: rows, tobs: pb.tobs, thinned: pb.thinned, base: base };
  }

  /* Comparator: the same sensitivity analysis with the bivariate NORMAL model (Zhou et al. 2023, the paper's
   * reference 12): logits after adding 0.5 where a study has a zero cell, known within-study variances,
   * t ~ N(c'mu / s, 1 + c' Omega c / s^2), so P(select | s) has a closed form. Maximum likelihood. */
  function normalProblem(studies, cc) {
    var c = weights(cc), Y = studies.map(function (d) {
      var a = d.tp, b = d.fn, e = d.fp, f = d.tn; if (!a || !b || !e || !f) { a += 0.5; b += 0.5; e += 0.5; f += 0.5; }
      var o = { y1: Math.log(a / b), y2: Math.log(f / e), v1: 1 / a + 1 / b, v2: 1 / f + 1 / e }; o.s = Math.sqrt(c.c1 * c.c1 * o.v1 + c.c0 * c.c0 * o.v2); o.t = (c.c1 * o.y1 + c.c0 * o.y2) / o.s; return o; });
    var om = function (th) { return [th[2] * th[2], th[2] * th[3], th[3] * th[3] + th[4] * th[4]]; };
    function ll(th) { var O = om(th), s = 0; Y.forEach(function (d) { var a = O[0] + d.v1, b = O[1], e = O[2] + d.v2, D = a * e - b * b, x = d.y1 - th[0], y = d.y2 - th[1]; s -= LOG2PI + 0.5 * Math.log(D) + 0.5 * (e * x * x - 2 * b * x * y + a * y * y) / D; }); return s; }
    function evaluate(th, g1, p) {
      var O = om(th), cm = c.c1 * th[0] + c.c0 * th[1], cv = c.c1 * c.c1 * O[0] + 2 * c.c0 * c.c1 * O[1] + c.c0 * c.c0 * O[2];
      var q = Y.map(function (d) { return [g1 * cm / d.s, 1 / Math.sqrt(1 + g1 * g1 * (1 + cv / (d.s * d.s)))]; }), g0 = 0, lo = -1e4, hi = 1e4, it, e;
      for (it = 0; it < 300; it++) { var s = 0, ds = 0; q.forEach(function (r) { var z = (g0 + r[0]) * r[1], P = Phi(z); s += 1 / P; ds -= phi(z) * r[1] / (P * P); }); e = Math.log(s / Y.length) + Math.log(p); if (Math.abs(e) < 1e-13) break; if (!(e < 0)) lo = g0; else hi = g0; var n = g0 - e * s / ds; g0 = n > lo && n < hi ? n : 0.5 * (lo + hi); if (hi - lo < 1e-14) break; }
      var v = ll(th), P2 = []; Y.forEach(function (d, i) { var z = (g0 + q[i][0]) * q[i][1]; P2.push(Phi(z)); v += logPhi(g0 + g1 * d.t) - logPhi(z); });
      return { value: v, g0: g0, P: P2 };
    }
    return { evaluate: evaluate, ll: ll, Y: Y };
  }
  function fitNormal(studies, opts) {
    opts = opts || {}; normalise(studies);
    var level = opts.level == null ? 0.95 : opts.level, z = G._dist.qnorm(1 - (1 - level) / 2), pb = normalProblem(studies, opts), ps = (opts.ps || [1, 0.8, 0.6, 0.4, 0.2]).slice().sort(function (a, b) { return b - a; });
    var mean = function (k) { return pb.Y.reduce(function (s, d) { return s + d[k]; }, 0) / pb.Y.length; }, m1 = mean("y1"), m2 = mean("y2"), sd = function (k, m) { return Math.max(0.3, 0.8 * Math.sqrt(pb.Y.reduce(function (s, d) { return s + (d[k] - m) * (d[k] - m); }, 0) / pb.Y.length)); };
    var x0 = [m1, m2, sd("y1", m1), 0, sd("y2", m2)], neg = function (x) { return -pb.ll(x); };
    var rs = [bfgs(neg, x0, 300), bfgs(neg, [m1, m2, x0[2], -0.3, x0[4]], 300)], r0 = rs[1].f < rs[0].f - 1e-8 ? rs[1] : rs[0], t0 = r0.x.slice(); if (t0[2] < 0) { t0[2] = -t0[2]; t0[3] = -t0[3]; } t0[4] = Math.abs(t0[4]);
    var rows = [], prev = null;
    ps.forEach(function (p) {
      if (p === 1) { var H = opts.se === false ? null : hessian(neg, t0); rows.push({ p: 1, th: t0, g0: null, g1: null, value: -r0.f, converged: r0.converged, summary: summary(t0), ci: H && posDef(H) ? intervals(t0, inverse(H), z) : null }); return; }
      var ev = function (th, g1) { return pb.evaluate(th, g1, p); }, st = [t0.concat([0.4]), t0.concat([1.5])]; st.forEach(function (s) { s[2] = Math.max(s[2], 0.05); s[4] = Math.max(s[4], 0.05); });
      st.push(st[0].slice()); st[2][0] -= 1.5 * weights(opts).c1; st[2][1] -= 1.5 * weights(opts).c0; if (prev) st.unshift(prev.th.slice(0, 4).concat([Math.max(prev.th[4], 0.02), Math.min(Math.max(prev.g1, 0.05), 0.9 * G1_MAX)]));
      var row = fitAt(ev, null, st, z, opts.se, { th: t0, value: -r0.f }); row.p = p; prev = row; rows.push(row);
    });
    return { k: studies.length, level: level, rows: rows };
  }

  var api = { fit: fit, check: normalise, fitNormal: fitNormal, sauc: sauc, summary: summary, srocPoints: srocPoints, G1_MAX: G1_MAX,
    _test: { bfgs: bfgs, fitAt: fitAt, tStat: tStat, weights: weights, problem: problem, normalProblem: normalProblem, prepare: prepare, tDistribution: tDistribution, selectProb: selectProb, Phi: Phi, fastPhi: fastPhi, logPhi: logPhi, rule: rule, points: points } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.DtaCopasT = api;
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
