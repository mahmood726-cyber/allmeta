/* multilevel-ma/che-engine.js: correlated and hierarchical effects (CHE) working model with robust variance
 * estimation (Pustejovsky & Tipton 2022), intercept only.
 *
 *   y_ij = mu + u_i + w_ij + e_ij,  u_i ~ N(0, tau2),  w_ij ~ N(0, omega2),
 *   Cov(e_ij, e_ik) = rho * sqrt(v_ij v_ik)  (one assumed correlation between the sampling errors of a study).
 *
 * R equivalent:
 *   V   <- metafor::vcalc(vi, cluster = study, obs = esid, data = dat, rho = rho)
 *   res <- metafor::rma.mv(yi, V, random = ~ 1 | study/esid, data = dat)          (CHE; "CE": random = ~ 1 | study)
 *   clubSandwich::coef_test(res, vcov = "CR2", cluster = dat$study)               (= robust(res, study, clubSandwich = TRUE))
 *   robust(res, cluster = study)                                                  (metafor's default sandwich)
 *
 * Engine. Each study block of the marginal covariance, V_i + tau2 11' + omega2 I, is factorised (Cholesky) and
 * inverted. The restricted (or full) log-likelihood, its gradient and its matrix of second derivatives are exact.
 * The maximum over tau2 >= 0 and omega2 >= 0 is found by Newton steps with an active set from several starts, and
 * finished with plain Newton steps until the score is zero to rounding. CR2: the adjustment matrices use the fitted
 * covariance as working model, A_i = L_i B_i^(-1/2) L_i' with B_i = L_i'(Sigma_i - 11'/S) L_i (symmetric square root
 * by Jacobi rotations; eigenvalues below 1e-10 of the largest are treated as 0, a relative rule, where clubSandwich
 * uses the absolute cut-off 1e-12). Satterthwaite degrees of freedom are exact for this working model. */
(function (root) {
  'use strict';
  function fail(msg) { var e = new Error(msg); e.refusal = true; throw e; }
  var finite = Number.isFinite;

  // ---- Student t for any positive degrees of freedom (regularised incomplete beta, Lentz) ----
  var LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
    x -= 1; var a = LG[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += LG[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function betacf(a, b, x) {
    var FPMIN = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN; d = 1 / d; var h = d;
    for (var m = 1; m <= 10000; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d;
      var del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  function ibeta(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log1p(-x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  function ptUpper(t, df) {
    if (Number.isNaN(t) || !(df > 0)) return NaN;
    if (t === Infinity) return 0; if (t === -Infinity) return 1;
    var half = 0.5 * ibeta(df / (df + t * t), df / 2, 0.5);
    return t >= 0 ? half : 1 - half;
  }
  function qtUpper(p, df) {
    if (!(p > 0 && p < 1) || !(df > 0)) return NaN;
    if (p === 0.5) return 0;
    if (p > 0.5) return -qtUpper(1 - p, df);
    var logc = lgamma((df + 1) / 2) - lgamma(df / 2) - 0.5 * Math.log(df * Math.PI);
    var lo = 0, hi = 1;
    while (ptUpper(hi, df) > p) { lo = hi; hi *= 2; if (hi > 1e300) return Infinity; }
    var t = 0.5 * (lo + hi);
    for (var it = 0; it < 300; it++) {
      var f = ptUpper(t, df) - p;
      if (f > 0) lo = t; else hi = t;
      if (f === 0 || hi - lo <= 1e-16 * Math.abs(t)) break;
      var dens = Math.exp(logc - 0.5 * (df + 1) * Math.log1p(t * t / df)), next = t + f / dens;
      if (!(next > lo && next < hi)) next = 0.5 * (lo + hi);
      if (next === t) break;
      t = next;
    }
    return t;
  }
  function erfc(x) {                           // complementary error function, relative accuracy about 1e-15
    var z = Math.abs(x), r;
    if (z < 2.5) { var s = z, term = z, n = 0; while (Math.abs(term) > 1e-17 * Math.abs(s)) { n++; term *= -z * z / n; s += term / (2 * n + 1); if (n > 200) break; } r = 1 - 2 / Math.sqrt(Math.PI) * s; }
    else { var f = 0; for (var k = 80; k >= 1; k--) f = k / 2 / (z + f); r = Math.exp(-z * z) / Math.sqrt(Math.PI) / (z + f); }
    return x >= 0 ? r : 2 - r;
  }
  var pnorm2 = function (z) { return erfc(Math.abs(z) / Math.SQRT2); };
  function qnormUpper(p) {                     // Newton on the normal tail, from a rational start
    if (!(p > 0 && p < 1)) return NaN;
    if (p > 0.5) return -qnormUpper(1 - p);
    var t = Math.sqrt(-2 * Math.log(p)), x = t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t * t * t);
    for (var i = 0; i < 50; i++) { var q = 0.5 * erfc(x / Math.SQRT2), d = Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI), nx = x + (q - p) / d; if (nx === x) break; x = nx; }
    return x;
  }

  // ---- small dense linear algebra ----
  function cholesky(A, n) {                    // lower L with A = L L'; null when A is not positive definite
    var L = new Float64Array(n * n);
    for (var j = 0; j < n; j++) {
      var d = A[j * n + j];
      for (var k = 0; k < j; k++) d -= L[j * n + k] * L[j * n + k];
      if (!(d > 0)) return null;
      var ljj = Math.sqrt(d); L[j * n + j] = ljj;
      for (var i = j + 1; i < n; i++) { var s = A[i * n + j]; for (var k2 = 0; k2 < j; k2++) s -= L[i * n + k2] * L[j * n + k2]; L[i * n + j] = s / ljj; }
    }
    return L;
  }
  function invFromChol(L, n) {                 // (L L')^-1
    var Li = new Float64Array(n * n), W = new Float64Array(n * n), i, j, k;
    for (j = 0; j < n; j++) { Li[j * n + j] = 1 / L[j * n + j]; for (i = j + 1; i < n; i++) { var s = 0; for (k = j; k < i; k++) s -= L[i * n + k] * Li[k * n + j]; Li[i * n + j] = s / L[i * n + i]; } }
    for (i = 0; i < n; i++) for (j = 0; j <= i; j++) { var t = 0; for (k = i; k < n; k++) t += Li[k * n + i] * Li[k * n + j]; W[i * n + j] = t; W[j * n + i] = t; }
    return W;
  }
  function jacobi(Ain, n) {                    // eigenvalues and vectors (columns of V) of a symmetric matrix
    var A = Float64Array.from(Ain), V = new Float64Array(n * n), i, p, q;
    for (i = 0; i < n; i++) V[i * n + i] = 1;
    for (var sweep = 0; sweep < 100; sweep++) {
      var off = 0, diag = 0;
      for (p = 0; p < n; p++) { diag += A[p * n + p] * A[p * n + p]; for (q = p + 1; q < n; q++) off += A[p * n + q] * A[p * n + q]; }
      if (off <= 1e-34 * (diag + off) || off === 0) break;
      for (p = 0; p < n - 1; p++) for (q = p + 1; q < n; q++) {
        var apq = A[p * n + q]; if (apq === 0) continue;
        var theta = (A[q * n + q] - A[p * n + p]) / (2 * apq), t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        var c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (i = 0; i < n; i++) { var aip = A[i * n + p], aiq = A[i * n + q]; A[i * n + p] = c * aip - s * aiq; A[i * n + q] = s * aip + c * aiq; }
        for (i = 0; i < n; i++) { var api = A[p * n + i], aqi = A[q * n + i]; A[p * n + i] = c * api - s * aqi; A[q * n + i] = s * api + c * aqi; }
        for (i = 0; i < n; i++) { var vip = V[i * n + p], viq = V[i * n + q]; V[i * n + p] = c * vip - s * viq; V[i * n + q] = s * vip + c * viq; }
      }
    }
    var vals = new Float64Array(n); for (i = 0; i < n; i++) vals[i] = A[i * n + i];
    return { values: vals, vectors: V };
  }

  // ---- data ----
  function prepare(rows, rho, Vfull) {
    if (!Array.isArray(rows) || rows.length < 3) fail('At least three effect sizes are needed.');
    if (!Vfull && !(typeof rho === 'number' && rho >= 0 && rho < 1)) fail('The assumed correlation must be at least 0 and below 1 (for example 0.6).');
    var m = new Map();
    rows.forEach(function (r, i) {
      if (!finite(r.y) || !finite(r.v) || !(r.v > 0) || r.cluster === null || r.cluster === undefined || String(r.cluster) === '') fail('Row ' + (i + 1) + ' needs a study label, a finite effect and a positive variance.');
      var key = String(r.cluster); if (!m.has(key)) m.set(key, []); m.get(key).push({ y: r.y, v: r.v, i: i });
    });
    if (Vfull) {
      // a covariance matrix given in full (one row and column per effect size, as built by vcalc.js): it must be symmetric
      // up to rounding, and zero between studies
      if (!Array.isArray(Vfull) || Vfull.length !== rows.length || Vfull.some(function (r) { return !r || r.length !== rows.length; })) fail('The covariance matrix must have one row and one column per effect size.');
      rows.forEach(function (r, i) { rows.forEach(function (q, j) {
        var x = Vfull[i][j]; if (!finite(x)) fail('The covariance matrix has a value that is not a number (rows ' + (i + 1) + ' and ' + (j + 1) + ').');
        if (String(r.cluster) !== String(q.cluster) && x !== 0) fail('The covariance matrix links rows ' + (i + 1) + ' and ' + (j + 1) + ', which belong to different studies.');
        if (Math.abs(x - Vfull[j][i]) > 1e-9 * Math.sqrt(Math.abs(Vfull[i][i] * Vfull[j][j]))) fail('The covariance matrix is not symmetric (rows ' + (i + 1) + ' and ' + (j + 1) + ').');
      }); });
    }
    if (m.size < 2) fail('At least two studies are needed.');
    var sw = 0, swy = 0; rows.forEach(function (r) { sw += 1 / r.v; swy += r.y / r.v; });
    var offset = swy / sw, k = rows.length, mean = 0, vbar = 0;
    rows.forEach(function (r) { mean += (r.y - offset) / k; vbar += r.v / k; });
    var ss = 0; rows.forEach(function (r) { ss += (r.y - offset - mean) * (r.y - offset - mean) / Math.max(1, k - 1); });
    var blocks = Array.from(m.entries()).map(function (e) {
      var a = e[1], n = a.length, V = new Float64Array(n * n), y = new Float64Array(n);
      for (var i = 0; i < n; i++) { y[i] = a[i].y - offset; for (var j = 0; j < n; j++) V[i * n + j] = Vfull ? 0.5 * (Vfull[a[i].i][a[j].i] + Vfull[a[j].i][a[i].i]) : i === j ? a[i].v : rho * Math.sqrt(a[i].v * a[j].v); }
      if (Vfull && !cholesky(Float64Array.from(V), n)) fail('The covariance matrix of study ' + e[0] + ' is not positive definite, so the model cannot be fitted with it.');
      return { label: e[0], n: n, V: V, y: y };
    });
    return { blocks: blocks, k: k, m: m.size, offset: offset, vbar: vbar, vary: ss, rho: rho, multi: blocks.some(function (b) { return b.n > 1; }) };
  }

  /* Log-likelihood (metafor's constants), gradient and second derivatives in (tau2, omega2) at given values. */
  function evaluate(D, tau2, omega2, reml, keep) {
    var B = D.blocks, S = 0, Sy = 0, logdet = 0, per = [], bi;
    for (bi = 0; bi < B.length; bi++) {
      var b = B[bi], n = b.n, Sig = new Float64Array(n * n), i, j;
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) Sig[i * n + j] = b.V[i * n + j] + tau2 + (i === j ? omega2 : 0);
      var L = cholesky(Sig, n); if (!L) return null;
      for (i = 0; i < n; i++) logdet += 2 * Math.log(L[i * n + i]);
      var W = invFromChol(L, n), a = new Float64Array(n), wy = new Float64Array(n), s = 0, sy = 0, trW = 0, frob = 0;
      for (i = 0; i < n; i++) { var ai = 0, wi = 0; for (j = 0; j < n; j++) { ai += W[i * n + j]; wi += W[i * n + j] * b.y[j]; frob += W[i * n + j] * W[i * n + j]; } a[i] = ai; wy[i] = wi; s += ai; sy += wi; trW += W[i * n + i]; }
      S += s; Sy += sy;
      per.push({ n: n, W: W, a: a, wy: wy, s: s, trW: trW, frob: frob, Sig: Sig, L: L });
    }
    var mu = Sy / S, rss = 0;
    // sums over blocks of the pieces of the derivatives
    var trT = 0, trO = 0, qT = 0, qO = 0, xT = 0, xO = 0;                      // tr(W D), u'D u, 1'W D W 1
    var tTT = 0, tTO = 0, tOO = 0, x3TT = 0, x3TO = 0, x3OO = 0;                // tr(W D W D), 1'W D W D W 1
    var uTT = 0, uTO = 0, uOO = 0, cT = 0, cO = 0;                              // u'D W D u, 1'W D u
    for (bi = 0; bi < B.length; bi++) {
      var p = per[bi], n2 = p.n, u = new Float64Array(n2), su = 0, aa = 0, au = 0, uu = 0, aWa = 0, uWu = 0, aWu = 0, i2, j2;
      for (i2 = 0; i2 < n2; i2++) { u[i2] = p.wy[i2] - mu * p.a[i2]; su += u[i2]; aa += p.a[i2] * p.a[i2]; au += p.a[i2] * u[i2]; uu += u[i2] * u[i2]; rss += (B[bi].y[i2] - mu) * u[i2]; }
      for (i2 = 0; i2 < n2; i2++) { var wa = 0, wu = 0; for (j2 = 0; j2 < n2; j2++) { wa += p.W[i2 * n2 + j2] * p.a[j2]; wu += p.W[i2 * n2 + j2] * u[j2]; } aWa += p.a[i2] * wa; uWu += u[i2] * wu; aWu += p.a[i2] * wu; }
      p.u = u;
      trT += p.s; trO += p.trW; qT += su * su; qO += uu; xT += p.s * p.s; xO += aa;
      tTT += p.s * p.s; tTO += aa; tOO += p.frob;
      x3TT += p.s * p.s * p.s; x3TO += p.s * aa; x3OO += aWa;
      uTT += su * su * p.s; uTO += su * au; uOO += uWu; cT += p.s * su; cO += au;
    }
    var k = D.k, ll = -0.5 * logdet - 0.5 * rss, g, H;
    if (reml) {
      ll += -0.5 * (k - 1) * Math.log(2 * Math.PI) + 0.5 * Math.log(k) - 0.5 * Math.log(S);
      g = [-0.5 * (trT - xT / S) + 0.5 * qT, -0.5 * (trO - xO / S) + 0.5 * qO];
      H = [[0.5 * (tTT - 2 * x3TT / S + xT * xT / (S * S)) - (uTT - cT * cT / S), 0.5 * (tTO - 2 * x3TO / S + xT * xO / (S * S)) - (uTO - cT * cO / S)], [0, 0.5 * (tOO - 2 * x3OO / S + xO * xO / (S * S)) - (uOO - cO * cO / S)]];
    } else {
      ll += -0.5 * k * Math.log(2 * Math.PI);
      g = [-0.5 * trT + 0.5 * qT, -0.5 * trO + 0.5 * qO];
      H = [[0.5 * tTT - (uTT - cT * cT / S), 0.5 * tTO - (uTO - cT * cO / S)], [0, 0.5 * tOO - (uOO - cO * cO / S)]];
    }
    H[1][0] = H[0][1];
    var out = { ll: ll, g: g, H: H, mu: mu, S: S };
    if (keep) out.per = per;
    return out;
  }

  // Newton with an active set on x = (tau2, omega2) >= 0; free[1] false keeps omega2 at 0 (correlated effects model).
  function climb(D, x0, reml, free) {
    var x = x0.slice(), cur = evaluate(D, x[0], x[1], reml); if (!cur) return null;
    var scale = Math.max(D.vbar, D.vary, 1e-300);
    function step(c, xx) {
      var act = [free[0] && !(xx[0] === 0 && c.g[0] <= 0), free[1] && !(xx[1] === 0 && c.g[1] <= 0)], d = [0, 0], H = c.H, g = c.g;
      for (var pass = 0; pass < 3; pass++) {
        d = [0, 0];
        if (act[0] && act[1]) {
          var det = H[0][0] * H[1][1] - H[0][1] * H[0][1];
          if (H[0][0] < 0 && det > 0) { d[0] = -(H[1][1] * g[0] - H[0][1] * g[1]) / det; d[1] = -(-H[0][1] * g[0] + H[0][0] * g[1]) / det; }
          else { var sc = Math.max(Math.abs(H[0][0]), Math.abs(H[1][1]), 1e-300); d[0] = g[0] / sc; d[1] = g[1] / sc; }
        } else if (act[0]) d[0] = H[0][0] < 0 ? -g[0] / H[0][0] : g[0] / Math.max(Math.abs(H[0][0]), 1e-300);
        else if (act[1]) d[1] = H[1][1] < 0 ? -g[1] / H[1][1] : g[1] / Math.max(Math.abs(H[1][1]), 1e-300);
        // a parameter that sits on the boundary and would be pushed below it is held there for this step
        var held = false;
        for (var q = 0; q < 2; q++) if (act[q] && xx[q] === 0 && d[q] < 0) { act[q] = false; held = true; }
        if (!held) break;
      }
      return { d: d, act: act };
    }
    for (var it = 0; it < 500; it++) {
      var st = step(cur, x), d = st.d;
      if (d[0] === 0 && d[1] === 0) break;
      var t = 1, i;
      for (i = 0; i < 2; i++) if (d[i] < 0 && x[i] + d[i] < 0) t = Math.min(t, x[i] / -d[i]);      // stop at the boundary
      var cap = 50 * scale / Math.max(Math.abs(d[0]), Math.abs(d[1]), 1e-300); if (t > cap) t = cap;
      var next = null, nx = x;
      for (var h = 0; h < 70; h++, t /= 2) {
        nx = [x[0] + t * d[0], x[1] + t * d[1]];
        for (i = 0; i < 2; i++) if (nx[i] < 1e-14 * scale && d[i] < 0) nx[i] = 0;
        var c = evaluate(D, nx[0], nx[1], reml);
        if (c && c.ll >= cur.ll) { next = c; break; }
      }
      if (!next) break;
      var moved = Math.abs(nx[0] - x[0]) + Math.abs(nx[1] - x[1]), gain = next.ll - cur.ll;
      x = nx; cur = next;
      if (moved < 1e-15 * scale || (gain <= 0 && it > 2)) break;
    }
    // plain Newton steps on the active set until the score stops shrinking
    var size = function (c, act) { return (act[0] ? Math.abs(c.g[0]) : 0) + (act[1] ? Math.abs(c.g[1]) : 0); };
    for (var p = 0; p < 10; p++) {
      var s2 = step(cur, x), act = s2.act;
      if (!act[0] && !act[1]) break;
      var H = cur.H, ok = act[0] && act[1] ? (H[0][0] < 0 && H[0][0] * H[1][1] - H[0][1] * H[0][1] > 0) : (act[0] ? H[0][0] < 0 : H[1][1] < 0);
      if (!ok) break;
      var y2 = [x[0] + s2.d[0], x[1] + s2.d[1]];
      if (!(y2[0] >= 0 && y2[1] >= 0) || (y2[0] === x[0] && y2[1] === x[1])) break;
      var c2 = evaluate(D, y2[0], y2[1], reml);
      if (!c2 || !(c2.ll >= cur.ll - 1e-12 * (1 + Math.abs(cur.ll))) || !(size(c2, act) < size(cur, act))) break;
      x = y2; cur = c2;
    }
    return { x: x, e: cur };
  }

  /**
   * Fit the CHE (or CE) working model and report model-based and cluster-robust inference for the pooled effect.
   * rows: [{ cluster, y, v }]. opts: rho (0.6), model ("CHE" | "CE"), method ("REML" | "ML"), level (0.95);
   * V: a full covariance matrix of the sampling errors (zero between studies) in place of rho.
   */
  function fit(rows, opts) {
    opts = opts || {};
    var rho = opts.rho === undefined ? 0.6 : opts.rho, model = opts.model || 'CHE', method = opts.method || 'REML', level = opts.level === undefined ? 0.95 : opts.level;
    if (model !== 'CHE' && model !== 'CE') fail('The model must be "CHE" (study and effect-size random effects) or "CE" (study random effect only).');
    if (method !== 'REML' && method !== 'ML') fail('The method must be "REML" or "ML".');
    if (!(typeof level === 'number' && level > 0 && level < 1)) fail('The confidence level must be between 0 and 1.');
    var D = prepare(rows, rho, opts.V), reml = method === 'REML', notes = [];
    if (opts.V) rho = null;
    var free = [true, model === 'CHE'];
    if (model === 'CHE' && !D.multi) fail('Every study has one effect size, so the within-study variance cannot be told apart from the between-study variance. Use the CE model, or an ordinary random-effects meta-analysis.');
    var s0 = D.vbar, vy = D.vary, starts = [[0, 0], [s0, free[1] ? s0 : 0], [vy, 0], [vy / 2, free[1] ? vy / 2 : 0]];
    if (free[1]) starts.push([0, vy], [0.1 * s0, vy]);
    // The likelihood can dip just above a boundary value and rise further out, so a climb from 0 (or from a few
    // fixed points) can stop at the wrong maximum: add the best points of a coarse grid on a log scale as starts.
    var gscale = Math.max(s0, vy, 1e-300), gridPts = [], gs = [0], gi;
    for (gi = -3; gi <= 3; gi += 0.5) gs.push(gscale * Math.pow(10, gi));
    gs.forEach(function (a) { (free[1] ? gs : [0]).forEach(function (b) { var e = evaluate(D, a, b, reml); if (e && isFinite(e.ll)) gridPts.push({ x: [a, b], ll: e.ll }); }); });
    gridPts.sort(function (p, q) { return q.ll - p.ll; });
    var gtaken = 0;
    gridPts.forEach(function (p) { if (gtaken < 4 && !starts.some(function (st) { return st[0] === p.x[0] && st[1] === p.x[1]; })) { starts.push(p.x); gtaken++; } });
    var best = null, found = [];
    starts.forEach(function (st) {
      var r = climb(D, st, reml, free); if (!r) return;
      if (!found.some(function (o) { return Math.abs(o.x[0] - r.x[0]) + Math.abs(o.x[1] - r.x[1]) < 1e-5 * (s0 + vy); })) found.push(r);
      if (!best || r.e.ll > best.e.ll) best = r;
    });
    if (!best) fail('The covariance matrix is not positive definite for these data and this correlation.');
    if (found.length > 1) notes.push('The log-likelihood has ' + found.length + ' local maxima; the highest is reported.');
    var tau2 = best.x[0], omega2 = best.x[1], E = evaluate(D, tau2, omega2, reml, true), M = 1 / E.S, mu = E.mu;
    // cluster-robust variances
    var m = D.m, cr1 = 0, cr2 = 0, sumP = 0, sumT2 = 0, sumT4 = 0, sumOwn = 0, rankLoss = false;
    D.blocks.forEach(function (b, bi) {
      var p = E.per[bi], n = p.n, i, j, k2, e = new Float64Array(n), ae = 0;
      for (i = 0; i < n; i++) { e[i] = b.y[i] - mu; ae += p.a[i] * e[i]; }
      cr1 += M * M * ae * ae;
      // B = L'(Sigma - M 11')L
      var L = p.L, T = new Float64Array(n * n), Bm = new Float64Array(n * n), l1 = new Float64Array(n);
      for (j = 0; j < n; j++) { var c = 0; for (i = j; i < n; i++) c += L[i * n + j]; l1[j] = c; }                      // L'1
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) { var s = 0; for (k2 = 0; k2 < n; k2++) s += p.Sig[i * n + k2] * L[k2 * n + j]; T[i * n + j] = s; }   // Sigma L
      for (i = 0; i < n; i++) for (j = i; j < n; j++) { var s3 = 0; for (k2 = i; k2 < n; k2++) s3 += L[k2 * n + i] * T[k2 * n + j]; s3 -= M * l1[i] * l1[j]; Bm[i * n + j] = s3; Bm[j * n + i] = s3; }
      var eg = jacobi(Bm, n), top = 0; for (i = 0; i < n; i++) top = Math.max(top, eg.values[i]);
      // b = A a M with A = L B^(-1/2) L';  first z = L'a
      var z = new Float64Array(n), z2 = new Float64Array(n), bvec = new Float64Array(n);
      for (j = 0; j < n; j++) { var c2 = 0; for (i = j; i < n; i++) c2 += L[i * n + j] * p.a[i]; z[j] = c2; }
      for (var q = 0; q < n; q++) {
        var lam = eg.values[q]; if (!(lam > 1e-10 * top)) { rankLoss = true; continue; }
        var proj = 0; for (i = 0; i < n; i++) proj += eg.vectors[i * n + q] * z[i];
        proj /= Math.sqrt(lam); for (i = 0; i < n; i++) z2[i] += eg.vectors[i * n + q] * proj;
      }
      for (i = 0; i < n; i++) { var c3 = 0; for (j = 0; j <= i; j++) c3 += L[i * n + j] * z2[j]; bvec[i] = c3 * M; }
      var be = 0, t1 = 0, qf = 0;
      for (i = 0; i < n; i++) { be += bvec[i] * e[i]; t1 += bvec[i]; var sb = 0; for (j = 0; j < n; j++) sb += p.Sig[i * n + j] * bvec[j]; qf += bvec[i] * sb; }
      cr2 += be * be;
      var own = qf - M * t1 * t1; sumP += own; sumOwn += own * own; sumT2 += t1 * t1; sumT4 += t1 * t1 * t1 * t1;
    });
    var dfSatt = sumP * sumP / (sumOwn + M * M * (sumT2 * sumT2 - sumT4));
    var seModel = Math.sqrt(M), seCR2 = Math.sqrt(cr2), seCR1 = Math.sqrt(cr1 * m / (m - 1));
    var a2 = (1 - level) / 2, zc = qnormUpper(a2);
    var tc2 = qtUpper(a2, dfSatt), tc1 = qtUpper(a2, m - 1), muOut = mu + D.offset;
    var line = function (se, crit, p) { return { se: se, stat: muOut / se, p: p, lower: muOut - crit * se, upper: muOut + crit * se }; };
    if (dfSatt < 4) notes.push('The Satterthwaite degrees of freedom are below 4 (' + dfSatt.toPrecision(3) + '): the robust test and interval are not trustworthy with so little independent information (Tipton 2015).');
    if (tau2 === 0 && E.g[0] <= 0) notes.push('The between-study variance is estimated at its boundary 0.');
    if (free[1] && omega2 === 0 && E.g[1] <= 0) notes.push('The within-study variance is estimated at its boundary 0.');
    if (rankLoss && m > 2) notes.push('A CR2 adjustment matrix lost rank beyond the one direction every intercept model loses; the generalised inverse was used.');
    return { model: model, method: method, rho: rho, level: level, k: D.k, studies: m, mu: muOut, tau2: tau2, omega2: omega2, logLik: E.ll,
      score: E.g.slice(), boundary: [tau2 === 0, free[1] ? omega2 === 0 : null], optima: found.length,
      modelBased: Object.assign(line(seModel, zc, pnorm2(muOut / seModel)), { test: 'z' }),
      cr2: Object.assign(line(seCR2, tc2, 2 * ptUpper(Math.abs(muOut / seCR2), dfSatt)), { df: dfSatt, test: 't' }),
      cr1: Object.assign(line(seCR1, tc1, 2 * ptUpper(Math.abs(muOut / seCR1), m - 1)), { df: m - 1, test: 't' }),
      notes: notes };
  }

  /* The same model over a range of assumed correlations: how much the answer depends on the guess. */
  function sensitivity(rows, rhos, opts) {
    return rhos.map(function (r) { try { return fit(rows, Object.assign({}, opts, { rho: r })); } catch (e) { if (!e.refusal) throw e; return { rho: r, error: e.message }; } });
  }

  // Upper tail of the chi-square distribution: regularised incomplete gamma Q(df/2, x/2) (series below a + 1, Lentz above).
  function pchisqUpper(x, df) {
    if (!(x > 0)) return 1;
    var a = df / 2, z = x / 2, lg = a * Math.log(z) - z - lgamma(a), i;
    if (z < a + 1) {
      var term = 1 / a, sum = term;
      for (i = 1; i < 5000; i++) { term *= z / (a + i); sum += term; if (term < sum * 1e-17) break; }
      return Math.max(0, 1 - Math.exp(lg) * sum);
    }
    var tiny = 1e-300, b = z + 1 - a, C = 1 / tiny, Dd = 1 / b, h = Dd;
    for (i = 1; i < 5000; i++) {
      var an = -i * (i - a); b += 2;
      Dd = an * Dd + b; if (Math.abs(Dd) < tiny) Dd = tiny;
      C = b + an / C; if (Math.abs(C) < tiny) C = tiny;
      Dd = 1 / Dd; var del = Dd * C; h *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return Math.exp(lg) * h;
  }

  /* Study-level case diagnostics, as metafor's cooks.distance / dfbetas / rstudent / rstandard / hatvalues for
   * rma.mv with cluster = study (reestimate = TRUE: the variances are estimated again without the study).
   *   cook      (mu - mu_(i))^2 / Var(mu)                                   cooks.distance.rma.mv
   *   dfbetas   (mu - mu_(i)) / SE of mu from all data at the variances estimated without the study   dfbetas.rma.mv
   *   deleted   r = y_i - mu_(i), Var = Sigma_i(variances without i) + Var(mu_(i)); X2 = r' Var^-1 r on n_i df   rstudent.rma.mv
   *   internal  e = y_i - mu, Var = Sigma_i - Var(mu) 11'; X2 on n_i df                                rstandard.rma.mv
   *   hat       sum over the study of the diagonal of the hat matrix (its share of the weight)         hatvalues.rma.mv
   * A study whose removal leaves a model that cannot be fitted (fewer than two studies or fewer than three effect
   * sizes) is returned with an error text instead of numbers. When it leaves no study with two effect sizes under
   * CHE, only what does not depend on the split of the variance is returned (see `partial`). */
  function diagnostics(rows, opts) {
    opts = Object.assign({ rho: 0, model: 'CHE', method: 'REML' }, opts || {});
    var full = fit(rows, opts), D = prepare(rows, opts.rho), reml = opts.method === 'REML';
    var E = evaluate(D, full.tau2, full.omega2, reml, true), vb = 1 / E.S, m = D.m;
    function quad(Mx, r, n) {                    // r' Mx^-1 r, NaN when Mx is not positive definite
      var L = cholesky(Mx, n); if (!L) return NaN;
      var z = new Float64Array(n), q = 0;
      for (var i = 0; i < n; i++) { var s2 = r[i]; for (var j = 0; j < i; j++) s2 -= L[i * n + j] * z[j]; z[i] = s2 / L[i * n + i]; q += z[i] * z[i]; }
      return q;
    }
    var studies = D.blocks.map(function (b, bi) {
      var n = b.n, p = E.per[bi], i, j, hat = 0, e = new Float64Array(n), Ve = new Float64Array(n * n), se = [], zs = [];
      for (i = 0; i < n; i++) { hat += vb * p.a[i]; e[i] = b.y[i] - E.mu; for (j = 0; j < n; j++) Ve[i * n + j] = p.Sig[i * n + j] - vb; }
      for (i = 0; i < n; i++) { var v = Ve[i * n + i]; se.push(v > 0 ? Math.sqrt(v) : NaN); zs.push(v > 0 ? e[i] / Math.sqrt(v) : NaN); }
      var x2 = quad(Ve, e, n);
      var out = { study: b.label, n: n, hat: hat, internal: { resid: Array.from(e), se: se, z: zs, X2: x2, df: n, p: finite(x2) ? pchisqUpper(x2, n) : NaN } };
      var rest = rows.filter(function (r) { return String(r.cluster) !== b.label; }), del;
      // Without this study every study may have one effect size. The two variances then enter only through their
      // sum, so the estimate without the study and Cook's distance are still determined (fitted as one variance),
      // but nothing that needs the split is: DFBETAS and the deleted-residual test are left out.
      var clusters = new Map(), repeated = false; rest.forEach(function (r) { var c = String(r.cluster); if (clusters.has(c)) repeated = true; clusters.set(c, 1); });
      if (opts.model === 'CHE' && !repeated && clusters.size >= 2 && rest.length >= 3) {
        try { del = fit(rest, Object.assign({}, opts, { model: 'CE' })); } catch (err2) { if (!err2.refusal) throw err2; out.error = err2.message; return out; }
        var dm = full.mu - del.mu;
        out.deleted = { mu: del.mu, se: del.modelBased.se, lower: del.modelBased.lower, upper: del.modelBased.upper, tau2: NaN, omega2: NaN, total: del.tau2, resid: [], seResid: [], z: [], X2: NaN, df: n, p: NaN };
        out.cook = dm * dm / vb; out.dfbetas = NaN; out.change = -dm;
        out.partial = 'Without this study every study has one effect size, so only the sum of the two variances is determined (' + del.tau2.toPrecision(4) + '). The estimate and Cook\u2019s distance do not depend on the split; DFBETAS and the outlier test do and are not given.';
        return out;
      }
      try { del = fit(rest, opts); } catch (err) { if (!err.refusal) throw err; out.error = err.message; return out; }
      // all data at the variances estimated without this study
      var A = evaluate(D, del.tau2, del.omega2, reml, true), pa = A.per[bi], Sdel = A.S - pa.s, vbDel = 1 / Sdel;
      var muDel = del.mu - D.offset, r = new Float64Array(n), Vr = new Float64Array(n * n), sed = [], zd = [];
      for (i = 0; i < n; i++) { r[i] = b.y[i] - muDel; for (j = 0; j < n; j++) Vr[i * n + j] = pa.Sig[i * n + j] + vbDel; }
      for (i = 0; i < n; i++) { sed.push(Math.sqrt(Vr[i * n + i])); zd.push(r[i] / Math.sqrt(Vr[i * n + i])); }
      var x2d = quad(Vr, r, n), dmu = E.mu - muDel;
      out.deleted = { mu: del.mu, se: del.modelBased.se, lower: del.modelBased.lower, upper: del.modelBased.upper, tau2: del.tau2, omega2: del.omega2,
        resid: Array.from(r), seResid: sed, z: zd, X2: x2d, df: n, p: finite(x2d) ? pchisqUpper(x2d, n) : NaN };
      out.cook = dmu * dmu / vb; out.dfbetas = dmu / Math.sqrt(1 / A.S); out.change = -dmu;
      return out;
    });
    var done = studies.filter(function (x) { return !x.error && !x.partial; }), alpha = 0.05 / Math.max(1, done.length);
    studies.forEach(function (x) {
      if (x.error) { x.flags = []; return; }
      x.flags = [];
      if (x.cook > 0.4549364231195725) x.flags.push('Cook');                 // qchisq(0.5, 1), the rule of influence.rma.uni
      if (Math.abs(x.dfbetas) > 1) x.flags.push('DFBETAS');
      if (x.deleted.p < alpha) x.flags.push('outlier');                      // Bonferroni over the studies
    });
    return { fit: full, studies: studies, bonferroni: alpha, m: m };
  }

  function rCallDiagnostics(rows, r) {
    var base = rCall(rows, r).split('\n'), cut = base.indexOf('res');
    return base.slice(0, cut + 1).filter(function (l) { return l !== 'library(clubSandwich)'; }).concat([
      '# study-level case diagnostics (each study left out in turn, variances estimated again)',
      'cooks.distance(res, cluster = study)', 'dfbetas(res, cluster = study)',
      'rstudent(res, cluster = study)$cluster    # X2 on k df for each study', 'rstandard(res, cluster = study)$cluster',
      'tapply(hatvalues(res), dat$study, sum)']).join('\n');
  }
  function csvDiagnostics(d) {
    var n = function (v) { return finite(v) ? String(v) : ''; }, q = function (t) { return '"' + String(t).replace(/"/g, '""') + '"'; };
    var L = ['study,effect_sizes,weight_share,estimate_without,se_without,ci_lower_without,ci_upper_without,tau2_without,omega2_without,cooks_distance,dfbetas,deleted_X2,deleted_df,deleted_p,internal_X2,internal_p,flags,note'];
    d.studies.forEach(function (x) {
      var o = x.deleted || {};
      L.push([q(x.study), x.n, n(x.hat), n(o.mu), n(o.se), n(o.lower), n(o.upper), n(o.tau2), n(o.omega2), n(x.cook), n(x.dfbetas), n(o.X2), x.error ? '' : x.n, n(o.p), n(x.internal.X2), n(x.internal.p), q(x.flags.join(' ')), q(x.error ? 'Not estimable without this study: ' + x.error : x.partial || '')].join(','));
    });
    return L.join('\r\n') + '\r\n';
  }

  function rCall(rows, r) {
    var num = function (a) { return 'c(' + a.join(', ') + ')'; }, esc = function (s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; };
    return ['library(metafor)', 'library(clubSandwich)',
      'dat <- data.frame(study = ' + num(rows.map(function (x) { return esc(x.cluster); })) + ',',
      '                  yi = ' + num(rows.map(function (x) { return String(x.y); })) + ',',
      '                  vi = ' + num(rows.map(function (x) { return String(x.v); })) + ')',
      'dat$esid <- ave(seq_along(dat$study), dat$study, FUN = seq_along)',
      'V <- vcalc(vi, cluster = study, obs = esid, data = dat, rho = ' + r.rho + ')',
      'res <- rma.mv(yi, V, random = ~ 1 | ' + (r.model === 'CHE' ? 'study/esid' : 'study') + ', data = dat' + (r.method === 'ML' ? ', method = "ML"' : '') + (r.level !== 0.95 ? ', level = ' + 100 * r.level : '') + ')',
      'res',
      '# cluster-robust (CR2) standard error with Satterthwaite degrees of freedom',
      'coef_test(res, vcov = "CR2", cluster = dat$study)',
      'conf_int(res, vcov = "CR2", cluster = dat$study' + (r.level !== 0.95 ? ', level = ' + r.level : '') + ')',
      "# metafor's own sandwich (df = studies - 1)", 'robust(res, cluster = study)'].join('\n');
  }
  function csv(r, sens) {
    var n = function (v) { return finite(v) ? String(v) : ''; };
    var L = ['rho,model,method,k,studies,mu,tau2,omega2,logLik,se_model,se_cr2,df_satterthwaite,t_cr2,p_cr2,ci_lower_cr2,ci_upper_cr2,se_cr1,df_cr1,p_cr1,note'];
    var row = function (x) { L.push(x.error ? [x.rho, '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '"Not fitted: ' + x.error.replace(/"/g, '""') + '"'].join(',')
      : [x.rho, x.model, x.method, x.k, x.studies, n(x.mu), n(x.tau2), n(x.omega2), n(x.logLik), n(x.modelBased.se), n(x.cr2.se), n(x.cr2.df), n(x.cr2.stat), n(x.cr2.p), n(x.cr2.lower), n(x.cr2.upper), n(x.cr1.se), n(x.cr1.df), n(x.cr1.p), '"' + x.notes.join(' ').replace(/"/g, '""') + '"'].join(',')); };
    row(r); (sens || []).forEach(function (x) { if (x.rho !== r.rho) row(x); });
    return L.join('\r\n') + '\r\n';
  }

  var api = { fit: fit, sensitivity: sensitivity, rCall: rCall, csv: csv, diagnostics: diagnostics, rCallDiagnostics: rCallDiagnostics, csvDiagnostics: csvDiagnostics, _pchisqUpper: pchisqUpper, _evaluate: function (rows, rho, tau2, omega2, method) { return evaluate(prepare(rows, rho), tau2, omega2, method !== 'ML'); }, _ptUpper: ptUpper, _qtUpper: qtUpper, _jacobi: jacobi };
  root.AlmCHE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
