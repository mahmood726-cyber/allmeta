/* shared/crossed-ma.js — meta-analysis with several random-intercept terms, nested and crossed.
 *
 *   y_i = x_i' beta + sum_j u_j[g_j(i)] + e_i,   u_j[l] ~ N(0, sigma2_j),   e_i ~ N(0, v_i)
 *
 * Each term j is a grouping of the rows (a column, or a combination of columns). "a/b" stands for
 * the two nested terms a and a:b; terms on different columns are crossed. This is
 * metafor::rma.mv(yi, vi, random = list(~ 1 | a, ~ 1 | b, ...)) with any number of terms, so it
 * covers three-level, four-level and crossed (cross-classified) models.
 *
 * Estimation: REML or ML. Fisher scoring on the variance components with the exact matrix-form
 * gradient, an active set for components on the zero boundary, and step halving; iterated until
 * the gradient of every free component is below 1e-10 (relative). Profile-likelihood intervals
 * for each variance component are solved to 1e-10.
 *
 * Checked against metafor 4.8-0 in crossed-ma/validate/ (R script and saved results).
 * Browser: window.AlmCrossedMa. Node: module.exports.
 */
(function (global) {
  "use strict";

  // ---- Distribution functions (self-contained; checked against R to 1e-12) ----
  // lgamma: Lanczos (g = 7, 9 terms). Incomplete gamma and beta by series / Lentz continued fraction.
  var _LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1; var a = _LG[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += _LG[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // Regularised upper incomplete gamma Q(a, x).
  function gammq(a, x) {
    if (!(x > 0)) return 1;
    if (x === Infinity) return 0;
    var gln = lgamma(a), i;
    if (x < a + 1) {
      var ap = a, sum = 1 / a, del = sum;
      for (i = 0; i < 100000; i++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-17) break; }
      return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
    }
    var b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (i = 1; i < 100000; i++) {
      var an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; var dl = d * c; h *= dl; if (Math.abs(dl - 1) < 1e-16) break;
    }
    return Math.exp(-x + a * Math.log(x) - gln) * h;
  }
  function pchisqUpper(x, df) { return x <= 0 ? 1 : gammq(df / 2, x / 2); }
  function pnorm(z) {
    if (z !== z) return NaN;
    if (z === 0) return 0.5;
    var q = 0.5 * gammq(0.5, 0.5 * z * z);       // upper tail of |z|
    return z > 0 ? 1 - q : q;
  }
  function pnormUpper(z) { return z > 0 ? 0.5 * gammq(0.5, 0.5 * z * z) : 1 - 0.5 * gammq(0.5, 0.5 * z * z); }
  function qnorm0(p) {
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    var q = p - 0.5;
    if (Math.abs(q) <= 0.425) {
      var r = 0.180625 - q * q;
      return q * (((((((2509.0809287301226727 * r + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608)
        / (((((((5226.495278852854561 * r + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
    }
    var rr = q < 0 ? p : 1 - p;
    var u = Math.sqrt(-Math.log(rr));
    var z;
    if (u <= 5) {
      u -= 1.6;
      z = (((((((0.00077454501427834140764 * u + 0.0227238449892691845833) * u + 0.24178072517745061177) * u + 1.27045825245236838258) * u + 3.64784832476320460504) * u + 5.7694972214606914055) * u + 4.6303378461565452959) * u + 1.42343711074968357734)
        / (((((((1.05075007164441684324e-9 * u + 0.0005475938084995344946) * u + 0.0151986665636164571966) * u + 0.14810397642748007459) * u + 0.68976733498510000455) * u + 1.6763848301838038494) * u + 2.05319162663775882187) * u + 1);
    } else {
      u -= 5;
      z = (((((((2.01033439929228813265e-7 * u + 0.0000271155556874348757815) * u + 0.0012426609473880784386) * u + 0.026532189526576123093) * u + 0.29656057182850489123) * u + 1.7848265399172913358) * u + 5.4637849111641143699) * u + 6.6579046435011037772)
        / (((((((2.04426310338993978564e-15 * u + 1.4215117583164458887e-7) * u + 1.8463183175100546818e-5) * u + 0.0007868691311456132591) * u + 0.0148753612908506148525) * u + 0.13692988092273580531) * u + 0.59983220655588793769) * u + 1);
    }
    return q < 0 ? -z : z;
  }

  // AS241 start, then one Newton step on the exact tail probability.
  function qnorm(p) {
    if (!(p > 0)) return p === 0 ? -Infinity : NaN;
    if (!(p < 1)) return p === 1 ? Infinity : NaN;
    var z = qnorm0(p);
    var e = p < 0.5 ? pnorm(z) - p : (1 - p) - pnormUpper(z);
    var dens = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
    if (dens > 0 && isFinite(e)) z -= (p < 0.5 ? e : -e) / dens;
    return z;
  }
  function betacf(a, b, x) {
    var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap, FP = 1e-300;
    if (Math.abs(d) < FP) d = FP; d = 1 / d; var h = d;
    for (var m = 1; m <= 100000; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d;
      var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  function betai(a, b, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  // Two-sided tail of Student t: P(|T| > |t|).
  function ptTwo(t, df) { if (df === Infinity) return 2 * pnormUpper(Math.abs(t)); return betai(df / 2, 0.5, df / (df + t * t)); }
  function qt(p, df) {
    if (df === Infinity) return qnorm(p);
    if (p === 0.5) return 0;
    var up = p > 0.5, tail = up ? 1 - p : p;                 // tail probability, one-sided
    var z = -qnorm(tail), t = z + (z * z * z + z) / (4 * df) + (5 * Math.pow(z, 5) + 16 * z * z * z + 3 * z) / (96 * df * df);
    if (!(t > 0) || !isFinite(t)) t = 1;
    var lc = lgamma((df + 1) / 2) - lgamma(df / 2) - 0.5 * Math.log(df * Math.PI);
    var lo = 0, hi = Infinity;
    for (var i = 0; i < 200; i++) {
      var f = 0.5 * ptTwo(t, df) - tail;                     // decreasing in t
      if (f > 0) lo = t; else hi = t;
      var dens = Math.exp(lc - (df + 1) / 2 * Math.log(1 + t * t / df));
      var tn = t + f / dens;
      if (!(tn > lo) || !(tn < hi) || !isFinite(tn)) tn = hi === Infinity ? 2 * t : 0.5 * (lo + hi);
      if (Math.abs(tn - t) <= 1e-15 * Math.abs(t)) { t = tn; break; }
      t = tn;
    }
    return up ? t : -t;
  }
  function qchisq(p, df) {                                    // lower-tail quantile
    if (p <= 0) return 0; if (p >= 1) return Infinity;
    var z = qnorm(p), x = df * Math.pow(1 - 2 / (9 * df) + z * Math.sqrt(2 / (9 * df)), 3);
    if (!(x > 0)) x = 1e-3;
    var lo = 0, hi = Infinity, lg = lgamma(df / 2);
    for (var i = 0; i < 300; i++) {
      var f = (1 - p) - pchisqUpper(x, df);                   // >0 means x too large
      if (f > 0) hi = x; else lo = x;
      var dens = Math.exp((df / 2 - 1) * Math.log(x) - x / 2 - (df / 2) * Math.log(2) - lg);
      var xn = x - f / dens;
      if (!(xn > lo) || !(xn < hi) || !isFinite(xn)) xn = hi === Infinity ? 2 * x : 0.5 * (lo + hi);
      if (Math.abs(xn - x) <= 1e-15 * x) { x = xn; break; }
      x = xn;
    }
    return x;
  }

  function fail(msg) { var e = new Error(msg); e.userMessage = msg; throw e; }
  // The key of one level of a term. A term on one column is keyed by the label itself (a known matrix is matched
  // on it). A combination of columns is keyed by the JSON text of its labels, which no choice of labels can make
  // equal for two different combinations (pasting them with a separator can: "a" + "b|x" and "a|b" + "x").
  function levelKey(vals) { return vals.length === 1 ? vals[0] : JSON.stringify(vals); }
  function pfUpper(f, d1, d2) { return f <= 0 ? 1 : betai(d2 / 2, d1 / 2, d2 / (d2 + d1 * f)); }

  /* "a/b" -> terms a and a/b (columns a, and a with b); "a:b" -> one term on both columns. */
  function expandTerms(terms) {
    var out = [], seen = {};
    (terms || []).forEach(function (raw) {
      var parts = String(raw).split("/").map(function (s) { return s.trim(); });
      if (parts.some(function (s) { return s === ""; })) fail('Random-effects term "' + raw + '" is not complete.');
      for (var i = 0; i < parts.length; i++) {
        var name = parts.slice(0, i + 1).join("/"), cols = [];
        parts.slice(0, i + 1).forEach(function (pp) { pp.split(":").forEach(function (c) { c = c.trim(); if (c === "") fail('Random-effects term "' + raw + '" is not complete.'); if (cols.indexOf(c) < 0) cols.push(c); }); });
        var key = cols.slice().sort().join("\u0000");
        if (seen[key]) { if (i === parts.length - 1) fail('Random-effects term "' + name + '" repeats the term "' + seen[key] + '".'); continue; }
        seen[key] = name; out.push({ name: name, cols: cols });
      }
    });
    return out;
  }

  // Symmetric positive-definite inverse and log-determinant by Cholesky. Returns null if not positive definite.
  function cholInverse(A, n) {
    var L = new Float64Array(n * n), i, j, k, s, logdet = 0;
    for (j = 0; j < n; j++) {
      s = A[j * n + j]; for (k = 0; k < j; k++) s -= L[j * n + k] * L[j * n + k];
      if (!(s > 0) || !isFinite(s)) return null;
      var d = Math.sqrt(s); L[j * n + j] = d; logdet += 2 * Math.log(d);
      for (i = j + 1; i < n; i++) { s = A[i * n + j]; for (k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k]; L[i * n + j] = s / d; }
    }
    // inverse of L (lower), then A^-1 = L^-T L^-1
    var Li = new Float64Array(n * n);
    for (j = 0; j < n; j++) {
      Li[j * n + j] = 1 / L[j * n + j];
      for (i = j + 1; i < n; i++) { s = 0; for (k = j; k < i; k++) s -= L[i * n + k] * Li[k * n + j]; Li[i * n + j] = s / L[i * n + i]; }
    }
    var inv = new Float64Array(n * n);
    for (i = 0; i < n; i++) for (j = 0; j <= i; j++) { s = 0; for (k = i; k < n; k++) s += Li[k * n + i] * Li[k * n + j]; inv[i * n + j] = s; inv[j * n + i] = s; }
    return { inv: inv, logdet: logdet };
  }
  function smallInverse(A, p) { var r = cholInverse(Float64Array.from(A), p); return r; }
  // Solve a small dense symmetric system by Gaussian elimination with pivoting; null if singular.
  function solveSmall(Ain, bin, m) {
    var A = Ain.map(function (r) { return r.slice(); }), b = bin.slice(), i, j, k;
    for (i = 0; i < m; i++) {
      var piv = i; for (j = i + 1; j < m; j++) if (Math.abs(A[j][i]) > Math.abs(A[piv][i])) piv = j;
      if (!(Math.abs(A[piv][i]) > 1e-300)) return null;
      var t = A[i]; A[i] = A[piv]; A[piv] = t; var tb = b[i]; b[i] = b[piv]; b[piv] = tb;
      for (j = i + 1; j < m; j++) { var f = A[j][i] / A[i][i]; for (k = i; k < m; k++) A[j][k] -= f * A[i][k]; b[j] -= f * b[i]; }
    }
    for (i = m - 1; i >= 0; i--) { for (j = i + 1; j < m; j++) b[i] -= A[i][j] * b[j]; b[i] /= A[i][i]; }
    return b;
  }

  /* evaluate() works on y - X b0 and on an orthonormal basis Q of the columns of X (X = Q R). With P X = 0,
   * y'Py is the same for y - X b0 whatever b0 is, the coefficients of y are b0 + those of y - X b0, and the
   * restricted likelihood written with Q needs no log|X'X|. This keeps the digits when the outcomes, or a
   * moderator such as a calendar year, are far from zero. */
  /* Only when the data are far from zero; otherwise y and X are used as they are (the same arithmetic). */
  function farFromZero(y, v, X) {
    var sd = Math.sqrt(v.slice().sort(function (a, b) { return a - b; })[v.length >> 1]);
    if (y.some(function (yi) { return Math.abs(yi) > 1e3 * sd; })) return true;
    return X[0].some(function (_, a) {
      var lo = Infinity, hi = -Infinity;
      X.forEach(function (row) { lo = Math.min(lo, row[a]); hi = Math.max(hi, row[a]); });
      return hi > lo && Math.max(Math.abs(lo), Math.abs(hi)) > 100 * (hi - lo);
    });
  }
  function orthoDesign(y, v, X, logdetXtX) {
    if (!farFromZero(y, v, X)) return { Q: X, y: y, logdet: logdetXtX, beta: function (bq) { return Array.from(bq); }, vcov: function (Vq) { return Vq; } };
    var n = y.length, p = X[0].length, Q = [], R = [], Ri = [], c = [], res = y.slice(), i, a, b, k, t;
    for (i = 0; i < n; i++) Q.push(new Array(p));
    for (a = 0; a < p; a++) { R.push(new Array(p).fill(0)); Ri.push(new Array(p).fill(0)); }
    for (a = 0; a < p; a++) {                  // modified Gram-Schmidt
      var col = X.map(function (row) { return row[a]; });
      for (k = 0; k < a; k++) { t = 0; for (i = 0; i < n; i++) t += Q[i][k] * col[i]; R[k][a] = t; for (i = 0; i < n; i++) col[i] -= t * Q[i][k]; }
      t = 0; for (i = 0; i < n; i++) t += col[i] * col[i];
      R[a][a] = Math.sqrt(t);
      for (i = 0; i < n; i++) Q[i][a] = col[i] / R[a][a];
      t = 0; for (i = 0; i < n; i++) t += Q[i][a] * res[i]; c.push(t);
      for (i = 0; i < n; i++) res[i] -= t * Q[i][a];
    }
    for (a = 0; a < p; a++) {                  // R^-1
      Ri[a][a] = 1 / R[a][a];
      for (b = a - 1; b >= 0; b--) { t = 0; for (k = b + 1; k <= a; k++) t += R[b][k] * Ri[k][a]; Ri[b][a] = -t / R[b][b]; }
    }
    var b0 = Ri.map(function (row) { var s = 0; for (var k2 = 0; k2 < p; k2++) s += row[k2] * c[k2]; return s; });
    var yc = y.map(function (yi, r) { var f = 0; for (var k3 = 0; k3 < p; k3++) f += X[r][k3] * b0[k3]; return yi - f; });
    return {
      Q: Q, y: yc, logdet: 0,
      beta: function (bq) { return Ri.map(function (row, r) { var s = b0[r]; for (var k4 = 0; k4 < p; k4++) s += row[k4] * bq[k4]; return s; }); },
      vcov: function (Vq) {                   // R^-1 Vq R^-T
        var V = new Float64Array(p * p), r, c2, k5, l;
        for (r = 0; r < p; r++) for (c2 = 0; c2 < p; c2++) { var s = 0; for (k5 = 0; k5 < p; k5++) for (l = 0; l < p; l++) s += Ri[r][k5] * Vq[k5 * p + l] * Ri[c2][l]; V[r * p + c2] = s; }
        return V;
      }
    };
  }

  /* The model object: precomputed data and the likelihood with its derivatives. */
  function makeModel(y, v, X, groups, method) {
    var n = y.length, p = X[0].length, q = groups.length, i, j, a, b;
    var unit = 0; for (i = 0; i < n; i++) unit += v[i] / n;      // mean sampling variance: floors below are relative to it, so results do not depend on the unit of the outcome
    var XtX = new Float64Array(p * p);
    for (i = 0; i < n; i++) for (a = 0; a < p; a++) for (b = 0; b < p; b++) XtX[a * p + b] += X[i][a] * X[i][b];
    var cx = cholInverse(XtX, p);
    if (cx) for (a = 0; a < p; a++) if (!(cx.inv[a * p + a] * XtX[a * p + a] < 1e10)) { cx = null; break; }   // variance inflation: numerically rank deficient
    if (!cx) fail("The moderators are collinear (or constant): the model matrix is not of full rank.");
    var logdetXtX = cx.logdet, reml = method === "REML", hasK = groups.some(function (g0) { return !!g0.K; });
    var design = orthoDesign(y, v, X, logdetXtX);
    function Dmat(j) {                          // n x n matrix of d M / d sigma2_j
      var g = groups[j].index, Kj = groups[j].K, rl = groups[j].levels, Dm = new Float64Array(n * n), r, c;
      for (r = 0; r < n; r++) for (c = 0; c < n; c++) Dm[r * n + c] = Kj ? Kj[g[r] * rl + g[c]] : (g[r] === g[c] ? 1 : 0);
      return Dm;
    }
    function checkIdentifiable() {
      if (!hasK) return;
      // ML identifies the D_j themselves; REML only sees their residual contrasts
      // H D_j H, H = I - X (X'X)^-1 X'. A nonidentity K need not distinguish terms.
      var vecs = [], tol = 1e-10, B = reml ? basis() : null;   // the same orthonormal basis of X as checkTerms
      function norm(d) { var ss = 0; for (var k = 0; k < d.length; k++) ss += d[k] * d[k]; return Math.sqrt(ss); }
      function reject() {
        fail('The variance components are not identifiable under ' + method +
          (reml ? ' after removing the fixed effects' : '') +
          ': their covariance matrices are linearly dependent. Drop a redundant random-effects term or use a distinguishable known matrix.');
      }
      for (var term = 0; term < q; term++) {
        var d = Dmat(term), scale = 0, k, r, c, a, pass;
        for (k = 0; k < d.length; k++) scale = Math.max(scale, Math.abs(d[k]));
        for (k = 0; k < d.length; k++) d[k] /= scale;
        var originalNorm = norm(d);
        // Residualize each row and transpose, twice, to project both matrix axes.
        if (reml) for (pass = 0; pass < 2; pass++) {
          var projected = new Float64Array(n * n);
          for (r = 0; r < n; r++) {
            var coef = new Float64Array(p);
            for (c = 0; c < n; c++) for (a = 0; a < p; a++) coef[a] += d[r * n + c] * B[a][c];
            for (c = 0; c < n; c++) {
              var value = d[r * n + c];
              for (a = 0; a < p; a++) value -= coef[a] * B[a][c];
              projected[c * n + r] = value;
            }
          }
          d = projected;
        }
        var length = norm(d);
        if (!(length > tol * originalNorm)) reject();
        for (k = 0; k < d.length; k++) d[k] /= length;
        // Reorthogonalized Gram-Schmidt on normalized covariance vectors keeps
        // this rank check invariant to the units of each supplied matrix.
        for (pass = 0; pass < 2; pass++) vecs.forEach(function (v0) {
          var dot = 0; for (k = 0; k < d.length; k++) dot += d[k] * v0[k];
          for (k = 0; k < d.length; k++) d[k] -= dot * v0[k];
        });
        length = norm(d);
        if (!(length > tol)) reject();
        for (k = 0; k < d.length; k++) d[k] /= length;
        vecs.push(d);
      }
    }
    /* Terms without a known matrix: D_j = Z_j Z_j'. REML sees them only through H D_j H (H removes the fixed
     * effects); ML through D_j. The Gram matrix of those matrices, tr(H D_j H D_l) = ||Z_j' H Z_l||^2, is built
     * from the level-by-level tables, never an n x n matrix. A zero diagonal entry is a variance that the
     * fixed effects absorb completely; a singular Gram matrix means the variances cannot be told apart. In
     * both cases the likelihood is flat in some direction and an optimiser returns a starting-value artefact.
     * Returns null when every variance is identified, otherwise { terms, absorbed, fixedAffected, contrasts }. */
    function basis() {                          // orthonormal columns spanning the model matrix
      var cols = [], c, r;
      for (c = 0; c < p; c++) cols.push(X.map(function (x) { return x[c]; }));
      var isConst = cols.map(function (v) { return v[0] !== 0 && v.every(function (x) { return x === v[0]; }); });
      if (isConst.indexOf(true) >= 0) cols = cols.map(function (v, k) {
        if (isConst[k]) return v;
        var m = v.reduce(function (s, x) { return s + x; }, 0) / v.length;
        return v.map(function (x) { return x - m; });
      });
      var Qc = [];
      cols.forEach(function (v) {
        var w = v.slice(), pass, k, d;
        for (pass = 0; pass < 2; pass++) for (k = 0; k < Qc.length; k++) { d = 0; for (r = 0; r < n; r++) d += Qc[k][r] * w[r]; for (r = 0; r < n; r++) w[r] -= d * Qc[k][r]; }
        d = 0; for (r = 0; r < n; r++) d += w[r] * w[r]; d = Math.sqrt(d);
        Qc.push(w.map(function (x) { return d > 0 ? x / d : 0; }));   // full rank was checked above
      });
      return Qc;
    }
    function checkTerms() {
      if (hasK) return null;
      var ZX = [], gram = [], raw = [], rawGram = [], l, t;
      // REML projects the moderators out. Only their column space matters, so work from an orthonormal basis of it
      // (centred first when there is an intercept): with uncentred polynomial moderators the normal equations
      // left cancellation noise that hid an unidentified term.
      var B = reml ? basis() : null;
      for (j = 0; j < q; j++) {
        var zx = new Float64Array(groups[j].levels * p), g0 = groups[j].index;
        for (i = 0; i < n; i++) for (a = 0; a < p; a++) zx[g0[i] * p + a] += B ? B[a][i] : X[i][a];
        ZX.push(zx); gram.push(new Array(q).fill(0)); rawGram.push(new Array(q).fill(0));
      }
      for (j = 0; j < q; j++) for (l = j; l < q; l++) {
        var rj = groups[j].levels, rl = groups[l].levels, C = new Float64Array(rj * rl), gj = groups[j].index, gl = groups[l].index, ss = 0, s0 = 0, k;
        for (i = 0; i < n; i++) C[gj[i] * rl + gl[i]] += 1;
        for (k = 0; k < rj * rl; k++) s0 += C[k] * C[k];
        if (reml) {
          for (i = 0; i < rj; i++) for (k = 0; k < rl; k++) { t = 0; for (a = 0; a < p; a++) t += ZX[j][i * p + a] * ZX[l][k * p + a]; C[i * rl + k] -= t; }
        }
        for (k = 0; k < rj * rl; k++) ss += C[k] * C[k];
        gram[j][l] = gram[l][j] = ss; rawGram[j][l] = rawGram[l][j] = s0; if (j === l) raw.push(s0);
      }
      /* Decision (24 Dec 2026, second): do not refuse. Report what cannot be identified; fit() fits as before
       * and attaches the report, and the page shows it as a warning.
       * Null pivots of the Gram matrix scaled to a unit diagonal (Cholesky in a given order, skipping null pivots):
       * the pivot of the LAST term in the order is the part of H D_j H outside the span of all the others. */
      var absorbed = [], live = [];
      for (j = 0; j < q; j++) { if (gram[j][j] > 1e-20 * raw[j]) live.push(j); else absorbed.push(j); }
      function nullPivots(gm, order) {            // returns the positions in `order` whose pivot vanishes
        var Lc = [], nul = [], kept = [];
        order.forEach(function (jj) {
          var row = [], t2 = 1, c;
          for (c = 0; c < kept.length; c++) {
            var e0 = gm[jj][kept[c]] / Math.sqrt(gm[jj][jj] * gm[kept[c]][kept[c]]);
            for (var k2 = 0; k2 < c; k2++) e0 -= row[k2] * Lc[c][k2];
            row.push(e0 / Lc[c][c]); t2 -= row[c] * row[c];
          }
          if (!(t2 > 1e-10)) { nul.push(jj); return; }
          row.push(Math.sqrt(t2)); Lc.push(row); kept.push(jj);
        });
        return nul;
      }
      var deficient = nullPivots(gram, live).length;
      if (!absorbed.length && !deficient) return null;
      // which variances are not identified: the terms that lie in the span of the others
      var unid = absorbed.slice();
      live.forEach(function (jj) { var order = live.filter(function (x) { return x !== jj; }); order.push(jj); if (nullPivots(gram, order).indexOf(jj) >= 0) unid.push(jj); });
      unid.sort(function (x, y2) { return x - y2; });
      // Under REML the flat direction can still change V (by a matrix that H removes). Then the standard errors of
      // the coefficients, and sometimes the coefficients, change along it. It leaves V unchanged only when the
      // unprojected matrices D_j are dependent in the same number of directions.
      var fixedAffected = false;
      if (reml) {
        var rawLive = []; for (j = 0; j < q; j++) rawLive.push(j);
        fixedAffected = absorbed.length > 0 || nullPivots(rawGram, rawLive).length < deficient;
      }
      return { terms: unid, absorbed: absorbed, fixedAffected: fixedAffected, contrasts: n - p };
    }
    function evaluate(s, wantDeriv) {
      var X = design.Q, y = design.y;
      var M = new Float64Array(n * n), r, c;
      for (r = 0; r < n; r++) M[r * n + r] = v[r];
      for (j = 0; j < q; j++) if (s[j] !== 0) {
        var g = groups[j].index, sj = s[j], Kj = groups[j].K, rl = groups[j].levels;
        if (Kj) { for (r = 0; r < n; r++) for (c = 0; c < n; c++) M[r * n + c] += sj * Kj[g[r] * rl + g[c]]; }
        else for (r = 0; r < n; r++) for (c = 0; c < n; c++) if (g[r] === g[c]) M[r * n + c] += sj;
      }
      var ch = cholInverse(M, n); if (!ch) return null;
      var Mi = ch.inv, MiX = new Float64Array(n * p), XtMiX = new Float64Array(p * p);
      for (r = 0; r < n; r++) for (a = 0; a < p; a++) { var t = 0; for (c = 0; c < n; c++) t += Mi[r * n + c] * X[c][a]; MiX[r * p + a] = t; }
      for (r = 0; r < n; r++) for (a = 0; a < p; a++) for (b = 0; b < p; b++) XtMiX[a * p + b] += X[r][a] * MiX[r * p + b];
      var cb = cholInverse(XtMiX, p); if (!cb) return null;
      var Vb = cb.inv, Miy = new Float64Array(n), XtMiy = new Float64Array(p), beta = new Float64Array(p);
      for (r = 0; r < n; r++) { var u = 0; for (c = 0; c < n; c++) u += Mi[r * n + c] * y[c]; Miy[r] = u; }
      for (r = 0; r < n; r++) for (a = 0; a < p; a++) XtMiy[a] += X[r][a] * Miy[r];
      for (a = 0; a < p; a++) for (b = 0; b < p; b++) beta[a] += Vb[a * p + b] * XtMiy[b];
      var Py = new Float64Array(n), yPy = 0;
      for (r = 0; r < n; r++) { var w = Miy[r]; for (a = 0; a < p; a++) w -= MiX[r * p + a] * beta[a]; Py[r] = w; yPy += y[r] * w; }
      var ll = -0.5 * (ch.logdet + yPy);
      ll += reml ? -0.5 * (n - p) * Math.log(2 * Math.PI) + 0.5 * design.logdet - 0.5 * cb.logdet : -0.5 * n * Math.log(2 * Math.PI);
      var out = { ll: ll, beta: design.beta(beta), Vb: design.vcov(Vb), yPy: yPy };
      if (!wantDeriv) return out;
      // A = P (REML) or M^-1 (ML). Z_j' A Z_l for all j, l gives every trace needed.
      var A = Mi;
      if (reml) { A = new Float64Array(n * n); var MiXVb = new Float64Array(n * p);
        for (r = 0; r < n; r++) for (a = 0; a < p; a++) { var q1 = 0; for (b = 0; b < p; b++) q1 += MiX[r * p + b] * Vb[b * p + a]; MiXVb[r * p + a] = q1; }
        for (r = 0; r < n; r++) for (c = 0; c < n; c++) { var q2 = Mi[r * n + c]; for (a = 0; a < p; a++) q2 -= MiXVb[r * p + a] * MiX[c * p + a]; A[r * n + c] = q2; } }
      if (hasK) {                              // a known correlation matrix in a term: dense D_j = Z_j K_j Z_j'
        var grad2 = new Array(q), info2 = [], obs2 = [], ADs = [], wv2 = [], Pw2 = [];
        for (j = 0; j < q; j++) {
          var D = Dmat(j), AD = new Float64Array(n * n), wj2 = new Float64Array(n), pw2 = new Float64Array(n), xm2 = new Float64Array(p), tr2 = 0, qd2 = 0;
          for (r = 0; r < n; r++) for (c = 0; c < n; c++) { var dv = D[r * n + c]; if (dv === 0) continue; wj2[r] += dv * Py[c]; for (var e2 = 0; e2 < n; e2++) AD[e2 * n + c] += A[e2 * n + r] * dv; }
          for (r = 0; r < n; r++) { tr2 += AD[r * n + r]; qd2 += Py[r] * wj2[r]; }
          grad2[j] = -0.5 * tr2 + 0.5 * qd2; ADs.push(AD); wv2.push(wj2);
          for (r = 0; r < n; r++) { var acc2 = 0; for (c = 0; c < n; c++) acc2 += Mi[r * n + c] * wj2[c]; pw2[r] = acc2; }
          for (r = 0; r < n; r++) for (a = 0; a < p; a++) xm2[a] += MiX[r * p + a] * wj2[r];
          for (r = 0; r < n; r++) for (a = 0; a < p; a++) { var vb2 = 0; for (b = 0; b < p; b++) vb2 += Vb[a * p + b] * xm2[b]; pw2[r] -= MiX[r * p + a] * vb2; }
          Pw2.push(pw2); info2.push(new Array(q).fill(0)); obs2.push(new Array(q).fill(0));
        }
        for (j = 0; j < q; j++) for (var l2 = j; l2 < q; l2++) {
          var ss2 = 0; for (r = 0; r < n; r++) for (c = 0; c < n; c++) ss2 += ADs[j][r * n + c] * ADs[l2][c * n + r];
          var wp2 = 0; for (r = 0; r < n; r++) wp2 += wv2[j][r] * Pw2[l2][r];
          info2[j][l2] = info2[l2][j] = 0.5 * ss2; obs2[j][l2] = obs2[l2][j] = wp2 - 0.5 * ss2;
        }
        out.grad = grad2; out.info = info2; out.observed = obs2;
        return out;
      }
      var grad = new Array(q), info = [], AZ = [];
      for (j = 0; j < q; j++) {                // AZ[j] : n x r_j
        var gj = groups[j].index, rj = groups[j].levels, m = new Float64Array(n * rj);
        for (r = 0; r < n; r++) for (c = 0; c < n; c++) m[r * rj + gj[c]] += A[r * n + c];
        AZ.push(m);
      }
      for (j = 0; j < q; j++) {
        var gJ = groups[j].index, rJ = groups[j].levels, zp = new Float64Array(rJ), tr = 0, quad = 0;
        for (r = 0; r < n; r++) { zp[gJ[r]] += Py[r]; tr += AZ[j][r * rJ + gJ[r]]; }
        for (a = 0; a < rJ; a++) quad += zp[a] * zp[a];
        grad[j] = -0.5 * tr + 0.5 * quad; info.push(new Array(q).fill(0));
      }
      // Observed information: -d2 ll = -(1/2) tr(A D_j A D_l) + (D_j Py)' P (D_l Py)
      var Pw = [], wv = [], obs = [];
      for (j = 0; j < q; j++) {
        var gW = groups[j].index, zs = new Float64Array(groups[j].levels), wj = new Float64Array(n), pw = new Float64Array(n), xm = new Float64Array(p);
        for (r = 0; r < n; r++) zs[gW[r]] += Py[r];
        for (r = 0; r < n; r++) wj[r] = zs[gW[r]];
        for (r = 0; r < n; r++) { var acc = 0; for (c = 0; c < n; c++) acc += Mi[r * n + c] * wj[c]; pw[r] = acc; }
        for (r = 0; r < n; r++) for (a = 0; a < p; a++) xm[a] += MiX[r * p + a] * wj[r];
        for (r = 0; r < n; r++) for (a = 0; a < p; a++) { var vb = 0; for (b = 0; b < p; b++) vb += Vb[a * p + b] * xm[b]; pw[r] -= MiX[r * p + a] * vb; }
        wv.push(wj); Pw.push(pw); obs.push(new Array(q).fill(0));
      }
      for (j = 0; j < q; j++) for (var l = j; l < q; l++) {
        var gA = groups[j].index, rA = groups[j].levels, rL = groups[l].levels, ZAZ = new Float64Array(rA * rL), ss = 0;
        for (r = 0; r < n; r++) { var base = gA[r] * rL, row = r * rL; for (c = 0; c < rL; c++) ZAZ[base + c] += AZ[l][row + c]; }
        for (a = 0; a < rA * rL; a++) ss += ZAZ[a] * ZAZ[a];
        info[j][l] = info[l][j] = 0.5 * ss;
        var wpw = 0; for (r = 0; r < n; r++) wpw += wv[j][r] * Pw[l][r];
        obs[j][l] = obs[l][j] = wpw - 0.5 * ss;
      }
      out.grad = grad; out.info = info; out.observed = obs;
      return out;
    }
    /* Maximise over the variance components; fixed[j] (a number) holds component j at that value. */
    function maximise(start, fixed) {
      fixed = fixed || [];
      var s = start.map(function (x, k) { return fixed[k] != null ? fixed[k] : Math.max(x, 0); }), cur = evaluate(s, true), it = 0, converged = false;
      if (!cur) fail("The marginal covariance matrix is not positive definite at the start values.");
      for (it = 0; it < 500; it++) {
        var free = []; for (j = 0; j < q; j++) if (fixed[j] == null && !(s[j] <= 0 && cur.grad[j] <= 0)) free.push(j);
        var gmax = 0; free.forEach(function (k) { gmax = Math.max(gmax, Math.abs(cur.grad[k]) * Math.max(s[k], 1e-8 * unit)); });
        if (!free.length || gmax < 1e-11) { converged = true; break; }
        var gfree = free.map(function (k) { return cur.grad[k]; });
        var sub = function (mat) { return free.map(function (k) { return free.map(function (l) { return mat[k][l]; }); }); };
        var fisher = solveSmall(sub(cur.info), gfree, free.length) || free.map(function (k) { return cur.grad[k] / cur.info[k][k]; });
        // Newton step on the observed information when it is positive definite and points uphill; else Fisher scoring
        var newton = it > 1 ? solveSmall(sub(cur.observed), gfree, free.length) : null, uphill = 0;
        if (newton) { newton.forEach(function (d, idx) { uphill += d * gfree[idx]; }); if (!(uphill > 0) || newton.some(function (d) { return !isFinite(d); })) newton = null; }
        var f = 1, next = null, s2 = null, step = newton || fisher;
        for (var h = 0; h < 60; h++) {
          s2 = s.slice(); free.forEach(function (k, idx) { s2[k] = Math.max(s[k] + f * step[idx], 0); });
          next = evaluate(s2, true);
          if (next && isFinite(next.ll) && next.ll >= cur.ll - 1e-13 * Math.abs(cur.ll)) break;
          next = null;
          if (step === newton && h === 1) { step = fisher; f = 1; } else f /= 2;
        }
        if (!next) { converged = gmax < 1e-7; break; }
        var moved = 0; for (j = 0; j < q; j++) moved = Math.max(moved, Math.abs(s2[j] - s[j]));
        s = s2; cur = next;
        if (moved === 0) { converged = gmax < 1e-7; break; }
      }
      return { sigma2: s, fit: cur, iterations: it, converged: converged };
    }
    return { evaluate: evaluate, maximise: maximise, checkIdentifiable: checkIdentifiable, checkTerms: checkTerms, design: design, n: n, p: p, q: q };
  }

  /* Root of f on [a, b] where f(a) and f(b) have opposite signs (bisection with secant steps). */
  function root(f, a, b, fa, fb) {
    for (var i = 0; i < 200; i++) {
      var m = 0.5 * (a + b), sx = a - fa * (b - a) / (fb - fa);
      var x = (sx > Math.min(a, b) + 0.05 * Math.abs(b - a) && sx < Math.max(a, b) - 0.05 * Math.abs(b - a)) ? sx : m, fx = f(x);
      if (!isFinite(fx)) return NaN;
      if (fx === 0) return x;
      if ((fx < 0) === (fa < 0)) { a = x; fa = fx; } else { b = x; fb = fx; }
      // A supplied matrix can put variance roots far below 1e-14. An absolute
      // tolerance floor would change the interval when only matrix units change.
      if (Math.abs(b - a) <= 1e-11 * Math.max(Math.abs(a), Math.abs(b))) break;
    }
    return 0.5 * (a + b);
  }

  function validateKnownNames(R, terms) {
    Object.keys(R || {}).forEach(function (name) {
      if (!terms.some(function (t) { return t.name === name; })) fail('Known correlation matrix for "' + name + '": no matching random-effects term.');
    });
  }

  /* A known correlation matrix for a term (metafor's R = list(term = matrix)): { labels: [...], matrix: [[...]] }.
   * The levels of the term are matched to the labels; labels the data never use are dropped (as metafor does).
   * The returned K is levels x levels, row-major, in the order of the term's levels. */
  function knownMatrix(name, spec, keys, ncols) {
    if (ncols !== 1) fail('Known correlation matrix for "' + name + '": only a term on one column can have one.');
    var labels = spec && spec.labels, M = spec && spec.matrix, m = labels ? labels.length : 0, i, j;
    if (!m || !M || M.length !== m) fail('Known correlation matrix for "' + name + '": the labels and the matrix must have the same size.');
    var pos = Object.create(null);
    labels.forEach(function (l, k) { var key = String(l).trim(); if (key in pos) fail('Known correlation matrix for "' + name + '": the label "' + key + '" appears twice.'); pos[key] = k; });
    for (i = 0; i < m; i++) {
      if (!M[i] || M[i].length !== m) fail('Known correlation matrix for "' + name + '" is not square.');
      for (j = 0; j < m; j++) {
        if (typeof M[i][j] !== "number" || !isFinite(M[i][j])) fail('Known correlation matrix for "' + name + '": entry (' + (i + 1) + ", " + (j + 1) + ") is not a number.");
      }
    }
    // No unrelated entry (observed or unused) may inflate a pair's tolerance.
    // Check the supplied matrix before dropping unused levels, as for its shape
    // and numeric entries, so exported matrices satisfy the same input contract.
    for (i = 0; i < m; i++) for (j = 0; j < i; j++) {
      var a = M[i][j], b = M[j][i], scale = Math.max(Math.abs(a), Math.abs(b));
      if (scale > 0 && Math.abs(a / scale - b / scale) > 1e-10) fail('Known correlation matrix for "' + name + '" is not symmetric (' + labels[i] + " and " + labels[j] + ").");
    }
    var r = keys.length, K = new Float64Array(r * r), idx = keys.map(function (k) {
      var key = String(k).trim(); if (!(key in pos)) fail('Known correlation matrix for "' + name + '": the level "' + key + '" of the data is not in the matrix (labels: ' + labels.slice(0, 8).join(", ") + (m > 8 ? ", …" : "") + ").");
      return pos[key];
    });
    for (i = 0; i < r; i++) for (j = 0; j < r; j++) K[i * r + j] = M[idx[i]][idx[j]];
    for (i = 0; i < r; i++) if (!(K[i * r + i] > 0)) fail('Known correlation matrix for "' + name + '": the diagonal entry of "' + keys[i] + '" must be greater than 0.');
    var chk = cholInverse(Float64Array.from(K), r);
    if (!chk) fail('Known correlation matrix for "' + name + '" is not positive definite on the levels in the data (two levels may be identical, or the matrix is not a correlation matrix).');
    return K;
  }

  /* fit({ yi, vi, columns: { name: [labels] }, terms: ["a/b", "c"], mods: { name: [numbers] },
   *       method: "REML"|"ML", test: "z"|"t", level: 0.95, profile: true }) */
  /* Text of the warning for variance components that the data do not identify (see checkTerms). */
  function describeUnidentified(rep, groups, method, n, p) {
    var q = function (j) { return '"' + groups[j].name + '"'; }, list = function (idx) { var a = idx.map(q); return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; };
    var shared = rep.terms.filter(function (j) { return rep.absorbed.indexOf(j) < 0; }), parts = [];
    if (rep.absorbed.length) parts.push("The variance of " + list(rep.absorbed) + " cannot be estimated under REML: the fixed effects (the intercept and the moderators) already account for every difference between its levels, so the restricted likelihood does not depend on it.");
    if (shared.length) parts.push("The variances of " + list(shared) + " cannot be told apart from these data under " + method +
      (method === "REML" ? ": " + n + " rows leave " + (n - p) + " independent contrast" + (n - p === 1 ? "" : "s") + " after the " + p + " fixed effect" + (p === 1 ? "" : "s") + ", which do not distinguish these random-effects terms." : ": the terms group the rows in ways that are linear combinations of each other."));
    parts.push("The likelihood is the same along a whole line of values, so the " + (shared.length ? "split" : "value") + " shown is not an estimate: it is where the search stopped, and it depends on the starting value. R's metafor returns a different " + (shared.length ? "split" : "value") + " from each starting value, with the same log-likelihood" + (rep.absorbed.length && !shared.length ? " (it returns the starting value itself)" : "") + ".");
    parts.push(shared.length ? "Only the log-likelihood and the combination of these variances that the data determine are fixed; no standard error or interval can be given for the separate variances." : "No standard error or interval can be given for it.");
    parts.push(rep.fixedAffected ? (shared.length ? "The standard errors, intervals and p-values of the coefficients also change with it, and the coefficients themselves can, so read those with the same caution." : "The coefficients do not change with it, but their standard errors, intervals and p-values do, so those are not determined either.") + " Use fewer random-effects terms or fewer moderators for a model that the data identify."
      : "The coefficients and their standard errors do not depend on the split. Use fewer random-effects terms for a model that the data identify.");
    return { terms: rep.terms.map(function (j) { return groups[j].name; }), absorbed: rep.absorbed.map(function (j) { return groups[j].name; }), indices: rep.terms.slice(), fixedAffected: rep.fixedAffected, method: method, message: parts.join(" ") };
  }

  /* fit(): the fit is the one the engine always made. When the data do not identify some variance components the
   * result carries `unidentified` (names and a message) and the terms are marked; nothing is refused that was
   * fitted before. Where the fit itself fails on such data, the error says that the terms are not identified. */
  function fit(input) {
    var box = { unidentified: null }, out;
    try { out = fitCore(input, box); }
    catch (e) {
      if (!box.unidentified || !e || typeof e.message !== "string") throw e;
      // nothing is shown, so the message must not speak of a "value shown"
      var why = box.unidentified.message.replace(/so the (split|value) shown is not an estimate: it is where the search stopped, and it depends/, "so a $1 from one search is not an estimate: it depends");
      fail(why + " On these data the fit itself also failed (" + (e.userMessage || "internal error: " + e.message) + ").");
    }
    if (box.unidentified) {
      out.unidentified = box.unidentified;
      box.unidentified.indices.forEach(function (j) { out.terms[j].unidentified = true; });
    }
    return out;
  }
  function fitCore(input, box) {
    var y = input.yi, v = input.vi, n = y ? y.length : 0, i, j;
    var method = input.method || "REML", test = input.test || "z", level = input.level == null ? 0.95 : input.level;
    if (method !== "REML" && method !== "ML") fail("Unknown method: " + method);
    if (!n) fail("No effect sizes.");
    if (!v || v.length !== n) fail("yi and vi must have the same length.");
    for (i = 0; i < n; i++) {
      if (typeof y[i] !== "number" || !isFinite(y[i])) fail("Row " + (i + 1) + ": the effect size is not a number.");
      if (typeof v[i] !== "number" || !isFinite(v[i]) || !(v[i] > 0)) fail("Row " + (i + 1) + ": the sampling variance must be greater than 0.");
    }
    var terms = expandTerms(input.terms);
    if (!terms.length) fail("Name at least one random-effects term.");
    validateKnownNames(input.R, terms);
    var groups = terms.map(function (t) {
      t.cols.forEach(function (c) { if (!input.columns || !input.columns[c]) fail('Random-effects term "' + t.name + '": there is no column "' + c + '".'); if (input.columns[c].length !== n) fail('Column "' + c + '" has ' + input.columns[c].length + " values for " + n + " rows."); });
      var map = Object.create(null), index = new Int32Array(n), labels = [], shown = [];
      for (var r = 0; r < n; r++) {
        var vals = t.cols.map(function (c) { var val = input.columns[c][r]; if (val == null || String(val) === "") fail('Row ' + (r + 1) + ': column "' + c + '" is empty.'); return String(val); });
        var key = levelKey(vals);
        if (map[key] == null) { map[key] = labels.length; labels.push(key); shown.push(vals.join(" : ")); }
        index[r] = map[key];
      }
      var grp = { name: t.name, cols: t.cols, index: index, levels: labels.length, labels: shown };
      if (input.R && input.R[t.name] != null) grp.K = knownMatrix(t.name, input.R[t.name], labels, t.cols.length);
      return grp;
    });
    var notes = [];
    for (i = 0; i < groups.length; i++) {
      if (groups[i].levels < 2) fail('Random-effects term "' + groups[i].name + '" has one level only: its variance cannot be estimated.');
      for (j = 0; j < i; j++) {
        if (groups[i].levels !== groups[j].levels) continue;
        var same = true, mp = {};
        for (var r2 = 0; r2 < n && same; r2++) { var a2 = groups[i].index[r2], b2 = groups[j].index[r2]; if (mp[a2] == null) mp[a2] = b2; else if (mp[a2] !== b2) same = false; }
        if (same && !!groups[i].K !== !!groups[j].K) {
          // Fast rejection of scaled identities; the covariance rank check below also accounts for fixed effects.
          var kk = groups[i].K || groups[j].K, nm = groups[i].K ? groups[i].name : groups[j].name, rr = groups[i].levels, ident = true, q;
          for (q = 0; q < rr * rr && ident; q++) { var di = Math.floor(q / rr) === q % rr; if (di ? Math.abs(kk[q] - kk[0]) > 1e-10 * Math.abs(kk[0]) : Math.abs(kk[q]) > 1e-10 * Math.abs(kk[0])) ident = false; }
          if (ident) fail('The known matrix of "' + nm + '" is an identity matrix (up to scale) and the other term "' + (groups[i].K ? groups[j].name : groups[i].name) + '" groups the rows in the same way: the two variances cannot be told apart. Drop one of the terms, or use a distinguishable matrix.');
          continue;
        }
        if (!!groups[i].K !== !!groups[j].K) continue;
        if (same) fail('Random-effects terms "' + groups[j].name + '" and "' + groups[i].name + '" group the rows in the same way: their variances cannot be told apart.');
      }
    }
    var modNames = input.mods ? Object.keys(input.mods) : [], X = [], names = ["intercept"].concat(modNames);
    for (i = 0; i < n; i++) { var row = [1]; modNames.forEach(function (m) { var val = input.mods[m][i]; if (typeof val !== "number" || !isFinite(val)) fail('Row ' + (i + 1) + ': moderator "' + m + '" is not a number.'); row.push(val); }); X.push(row); }
    var p = X[0].length, q = groups.length;
    if (n <= p) fail("Too few rows (" + n + ") for " + p + " coefficient" + (p === 1 ? "" : "s") + ".");
    var model = makeModel(y, v, X, groups, method);
    model.checkIdentifiable();
    var notIdentified = model.checkTerms();
    if (notIdentified) box.unidentified = describeUnidentified(notIdentified, groups, method, n, p);

    // start: the total excess variance of a weighted fixed-effects fit, shared between the terms
    var W = 0, Wy = 0; for (i = 0; i < n; i++) { W += 1 / v[i]; Wy += y[i] / v[i]; }
    var mu0 = Wy / W, tot = 0, vbar = 0; for (i = 0; i < n; i++) { tot += (y[i] - mu0) * (y[i] - mu0) / (n - 1); vbar += v[i] / n; }
    var s0 = Math.max(tot - vbar, 0.1 * tot, 1e-6 * vbar) / q, start = new Array(q).fill(s0);
    var hasKnown = groups.some(function (g) { return !!g.K; });
    var scales = groups.map(function (g) {
      var diagonal = 1;
      if (g.K) { diagonal = 0; for (var r = 0; r < n; r++) diagonal += g.K[g.index[r] * g.levels + g.index[r]] / n; }
      return s0 / diagonal;
    });
    function maximise(st, fixed, quick) {
      fixed = fixed || [];
      var best = model.maximise(st, fixed);
      if (quick || (!hasKnown && (q < 2 || fixed.length))) return best;
      function tryStart(seed, face) {
        var candidate = model.maximise(seed, face || fixed);
        // Release artificial boundary constraints before checking joint convergence.
        if (face) candidate = model.maximise(candidate.sigma2, fixed);
        var gain = candidate.fit.ll - best.fit.ll, tol = 1e-12 * Math.max(1, Math.abs(best.fit.ll));
        if (gain > tol || (Math.abs(gain) <= tol && candidate.converged && !best.converged)) best = candidate;
      }
      // Without a known matrix the restricted likelihood of two or more terms can still have a second, lower maximum
      // with one variance stuck at zero. Restarting with each other variance at zero finds it. Each restart is a whole
      // fit, so above 200 rows it is done only when the first answer has a variance at zero.
      if (!hasKnown) {
        if (n > 200 && best.sigma2.every(function (x) { return x > 0; })) return best;
        var first = best.sigma2.slice();
        for (var z = 0; z < q; z++) if (first[z] > 0) { var zero = []; zero[z] = 0; tryStart(scales, zero); }
        return best;
      }
      // Known matrices can create separated maxima. Deterministic scales and boundary
      // faces are also used for nuisance fits, so profiles use the same search policy.
      [0.01, 1, 100].forEach(function (factor) { tryStart(scales.map(function (x) { return x * factor; })); });
      tryStart(new Array(q).fill(0));
      for (var idx = 0; idx < q; idx++) {
        if (fixed[idx] != null) continue;
        var face = fixed.slice(); face[idx] = 0;
        tryStart(scales, face);
        var axis = fixed.slice();
        for (var other = 0; other < q; other++) if (other !== idx && axis[other] == null) axis[other] = 0;
        tryStart(scales.map(function (x) { return x * q; }), axis);
      }
      return best;
    }
    var best = maximise(start);
    var cur = best.fit, s = best.sigma2, Vb = cur.Vb, k;
    var ddf = test === "t" ? n - p : Infinity, alpha = 1 - level, crit = test === "t" ? qt(1 - alpha / 2, ddf) : qnorm(1 - alpha / 2);
    var out = { method: method, test: test, level: level, k: n, p: p, names: names, converged: best.converged, iterations: best.iterations, notes: notes };
    out.beta = cur.beta; out.se = []; out.statistic = []; out.pval = []; out.lower = []; out.upper = [];
    for (k = 0; k < p; k++) {
      var se = Math.sqrt(Vb[k * p + k]), z = cur.beta[k] / se;
      out.se.push(se); out.statistic.push(z); out.pval.push(test === "t" ? ptTwo(z, ddf) : 2 * pnormUpper(Math.abs(z)));
      out.lower.push(cur.beta[k] - crit * se); out.upper.push(cur.beta[k] + crit * se);
    }
    out.vcov = []; for (k = 0; k < p; k++) out.vcov.push(Array.from(Vb.slice(k * p, k * p + p)));
    out.ddf = test === "t" ? ddf : null;
    out.sigma2 = s.slice(); out.gradient = cur.grad.slice(); out.logLik = cur.ll;
    // with a known correlation matrix the variance of a random effect is sigma2 * K[l,l]; use its average over the rows
    var eff = groups.map(function (g0, idx) { if (!g0.K) return s[idx]; var t0 = 0; for (var r3 = 0; r3 < n; r3++) t0 += g0.K[g0.index[r3] * g0.levels + g0.index[r3]]; return s[idx] * t0 / n; });
    var sumS = eff.reduce(function (a3, b3) { return a3 + b3; }, 0);
    // Fit statistics as metafor: parameters = coefficients + variance components
    var parms = p + q, kk = method === "REML" ? n - p : n;
    out.AIC = -2 * cur.ll + 2 * parms; out.BIC = -2 * cur.ll + parms * Math.log(kk);
    out.AICc = -2 * cur.ll + 2 * parms * Math.max(kk, parms + 2) / (Math.max(kk, parms + 2) - parms - 1);
    // Q test of residual heterogeneity (weights 1 / v only) and the typical sampling variance
    var yc = model.design.y, XtWX = new Float64Array(p * p), XtWy = new Float64Array(p), a, b;
    for (i = 0; i < n; i++) for (a = 0; a < p; a++) { XtWy[a] += X[i][a] * yc[i] / v[i]; for (b = 0; b < p; b++) XtWX[a * p + b] += X[i][a] * X[i][b] / v[i]; }
    var iw = smallInverse(XtWX, p).inv, bw = new Array(p).fill(0), QE = 0, trP = 0;
    for (a = 0; a < p; a++) for (b = 0; b < p; b++) bw[a] += iw[a * p + b] * XtWy[b];
    for (i = 0; i < n; i++) { var fitv = 0, h = 0; for (a = 0; a < p; a++) { fitv += X[i][a] * bw[a]; for (b = 0; b < p; b++) h += X[i][a] * iw[a * p + b] * X[i][b]; } QE += (yc[i] - fitv) * (yc[i] - fitv) / v[i]; trP += 1 / v[i] - h / (v[i] * v[i]); }
    out.QE = { statistic: QE, df: n - p, p: pchisqUpper(QE, n - p) };
    var typ = (n - p) / trP;
    out.typicalVariance = typ; out.I2total = 100 * sumS / (sumS + typ);
    out.terms = groups.map(function (g, idx) { return { name: g.name, columns: g.cols, levels: g.levels, sigma2: s[idx], sigma: Math.sqrt(s[idx]), effectiveVariance: eff[idx], I2: 100 * eff[idx] / (sumS + typ), onBoundary: s[idx] <= 0, knownCorrelation: !!g.K }; });
    // Wald test of the moderators
    if (p > 1) {
      var m = p - 1, sub = new Float64Array(m * m); for (a = 1; a < p; a++) for (b = 1; b < p; b++) sub[(a - 1) * m + (b - 1)] = Vb[a * p + b];
      var si = smallInverse(sub, m).inv, QM = 0; for (a = 0; a < m; a++) for (b = 0; b < m; b++) QM += cur.beta[a + 1] * si[a * m + b] * cur.beta[b + 1];
      out.QM = test === "t" ? { statistic: QM / m, df: m, df2: ddf, p: pfUpper(QM / m, m, ddf) } : { statistic: QM, df: m, p: pchisqUpper(QM, m) };
    } else {
      out.QM = null;
      var pse = Math.sqrt(out.se[0] * out.se[0] + sumS);
      out.prediction = { lower: cur.beta[0] - crit * pse, upper: cur.beta[0] + crit * pse };
    }
    // Profile-likelihood intervals of the variance components.
    // Each interval is found with one warm-started fit per step (the multi-start search is for the main fit and for
    // checking the answer); the two limits are then re-checked with the full search, and the whole interval is redone
    // with the full search at every step only if a limit does not hold up. Same answer, a fraction of the fits.
    if (input.profile !== false) {
      var cut = qchisq(level, 1) / 2, llmax = cur.ll;
      out.terms.forEach(function (t, idx) {
        function interval(quick) {
          var warm = s.slice();
          var drop = function (val) { var fx = []; fx[idx] = val; var st = warm.map(function (x) { return Math.max(x, 1e-8 * typ); }); st[idx] = val; var r = maximise(st, fx, quick); if (quick) warm = r.sigma2.slice(); return llmax - r.fit.ll - cut; };
          var lo, hi, f0 = s[idx] > 0 ? drop(0) : -cut;
          if (s[idx] <= 0 || f0 < 0) lo = 0; else lo = root(drop, 0, s[idx], f0, -cut);
          var up = Math.max(s[idx] * 2, typ * 0.5 * scales[idx] / s0), fu = drop(up), tries = 0;
          while (fu < 0 && tries < 60) { up *= 2; fu = drop(up); tries++; }
          hi = fu < 0 ? Infinity : root(drop, Math.max(s[idx], 0), up, -cut, fu);
          return { lo: lo, hi: hi };
        }
        function holdsUp(iv) {
          var chk = function (val) { var fx = []; fx[idx] = val; var st = s.map(function (x) { return Math.max(x, 1e-8 * typ); }); st[idx] = val; var r = maximise(st, fx); return r.converged ? llmax - r.fit.ll - cut : NaN; };
          var tol = 1e-7 * Math.max(1, cut);
          if (!isFinite(iv.lo) || isNaN(iv.hi)) return false;
          var lowerDrop = chk(iv.lo), upperDrop = isFinite(iv.hi) ? chk(iv.hi) : 0;
          if (!isFinite(lowerDrop) || (iv.lo > 0 ? Math.abs(lowerDrop) > tol : lowerDrop > tol)) return false;
          if (!isFinite(upperDrop) || Math.abs(upperDrop) > tol) return false;
          return true;
        }
        var iv = interval(true);
        if (!holdsUp(iv)) iv = interval(false);
        if (!holdsUp(iv)) fail('Profile-likelihood interval for "' + t.name + '" failed validation after retry; no reliable interval can be reported. Disable profile intervals to inspect the point estimates.');
        t.lower = iv.lo; t.upper = iv.hi; t.lowerAtBoundary = iv.lo === 0;
      });
    }
    // 2 * (maximum log-likelihood - profile log-likelihood with component idx held at val); for checks
    Object.defineProperty(out, "profileDeviance", { enumerable: false, value: function (idx, val) {
      var fx = []; fx[idx] = val; var st = s.map(function (x) { return Math.max(x, 1e-8 * typ); }); st[idx] = val;
      return 2 * (cur.ll - maximise(st, fx).fit.ll);
    } });
    return out;
  }

  /* Log-likelihood and gradient at given variance components (used by the tests). */
  function logLikAt(input, sigma2) {
    var terms = expandTerms(input.terms), n = input.yi.length;
    validateKnownNames(input.R, terms);
    var groups = terms.map(function (t) {
      var map = Object.create(null), index = new Int32Array(n), labels = [];
      for (var r = 0; r < n; r++) {
        var key = levelKey(t.cols.map(function (cl) { return String(input.columns[cl][r]); }));
        if (map[key] == null) { map[key] = labels.length; labels.push(key); }
        index[r] = map[key];
      }
      var grp = { index: index, levels: labels.length };
      if (input.R && input.R[t.name] != null) grp.K = knownMatrix(t.name, input.R[t.name], labels, t.cols.length);
      return grp;
    });
    var modNames = input.mods ? Object.keys(input.mods) : [], X = input.yi.map(function (_, i) { return [1].concat(modNames.map(function (m) { return input.mods[m][i]; })); });
    var e = makeModel(input.yi, input.vi, X, groups, input.method || "REML").evaluate(sigma2, true);
    return { logLik: e.ll, gradient: e.grad };
  }

  /* A text moderator as treatment-coded 0/1 columns, the first level in sort order being the reference. */
  function factorColumns(name, raw) {
    var values = raw.map(function (v) { return String(v).normalize("NFC"); });   // one accented word, however it was typed
    var levels = values.filter(function (v, i) { return values.indexOf(v) === i; }).sort();
    if (levels.length < 2) fail('Moderator "' + name + '" has one value only ("' + levels[0] + '"): it cannot be a moderator.');
    var columns = {};
    levels.slice(1).forEach(function (l) { columns[name + ": " + l] = values.map(function (v) { return v === l ? 1 : 0; }); });
    return { factor: { name: name, levels: levels, values: values.slice() }, columns: columns };
  }

  /* One estimate per level of each text moderator: the model's value at that level, with every other moderator
   * held at its mean over the rows. Also a Wald test of each factor's own coefficients. */
  function levelEstimates(input, f) {
    var modNames = Object.keys(input.mods || {}), p = f.p;
    var crit = f.test === "t" ? qt(1 - (1 - f.level) / 2, f.ddf) : qnorm(1 - (1 - f.level) / 2);
    var mean = modNames.map(function (m) { return input.mods[m].reduce(function (a, b) { return a + b; }, 0) / input.mods[m].length; });
    return (input.factors || []).map(function (fac) {
      var own = fac.levels.slice(1).map(function (l) { return fac.name + ": " + l; });
      var levels = fac.levels.map(function (level) {
        var c = [1].concat(modNames.map(function (m, k) { return own.indexOf(m) >= 0 ? (m === fac.name + ": " + level ? 1 : 0) : mean[k]; }));
        var est = 0, v = 0, a, b;
        for (a = 0; a < p; a++) { est += c[a] * f.beta[a]; for (b = 0; b < p; b++) v += c[a] * f.vcov[a][b] * c[b]; }
        var se = Math.sqrt(v);
        return { level: level, rows: fac.values.filter(function (x) { return x === level; }).length, estimate: est, se: se, lower: est - crit * se, upper: est + crit * se };
      });
      var idx = own.map(function (m) { return 1 + modNames.indexOf(m); }), m = idx.length;
      var x = solveSmall(idx.map(function (i) { return idx.map(function (j) { return f.vcov[i][j]; }); }), idx.map(function (i) { return f.beta[i]; }), m);
      var test = null;
      if (x) {
        var w = idx.reduce(function (t, i, k) { return t + f.beta[i] * x[k]; }, 0);
        test = f.test === "t" ? { statistic: w / m, df: m, df2: f.ddf, p: pfUpper(w / m, m, f.ddf) } : { statistic: w, df: m, p: pchisqUpper(w, m) };
      }
      return { name: fac.name, levels: levels, test: test };
    });
  }

  /* The same model without the rows where by[i] === left. */
  function leaveOut(input, by, left) {
    var keep = [];
    by.forEach(function (v, i) { if (v !== left) keep.push(i); });
    var take = function (a) { return keep.map(function (i) { return a[i]; }); };
    var takeAll = function (o) { if (!o) return o; var out = {}; Object.keys(o).forEach(function (k) { out[k] = take(o[k]); }); return out; };
    var lost = [];
    (input.factors || []).forEach(function (fac) {
      var now = take(fac.values);
      fac.levels.forEach(function (l) { if (now.indexOf(l) < 0) lost.push('"' + fac.name + ": " + l + '"'); });
    });
    var out = { left: left, rows: by.length - keep.length };
    if (lost.length) { out.error = "Not fitted: without it no row has " + lost.join(", ") + "."; return out; }
    var sub = {}; Object.keys(input).forEach(function (k) { sub[k] = input[k]; });
    sub.yi = take(input.yi); sub.vi = take(input.vi); sub.columns = takeAll(input.columns); sub.mods = takeAll(input.mods); sub.profile = false; sub.factors = null;
    try { out.fit = fit(sub); } catch (e) { out.error = "Not fitted: " + (e.userMessage || e.message); }
    return out;
  }

  var api = { factorColumns: factorColumns, levelEstimates: levelEstimates, leaveOut: leaveOut, fit: fit, expandTerms: expandTerms, logLikAt: logLikAt, _dist: { qchisq: qchisq, qnorm: qnorm, qt: qt, ptTwo: ptTwo, pnormUpper: pnormUpper, pchisqUpper: pchisqUpper, pfUpper: pfUpper } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmCrossedMa = api;
})(typeof window !== "undefined" ? window : globalThis);
