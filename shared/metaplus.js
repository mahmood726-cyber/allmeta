/* shared/metaplus.js — robust random-effects meta-analysis and meta-regression: normal, t-distribution and
 * two-component normal-mixture random effects, fitted by maximum likelihood with profile-likelihood
 * confidence intervals and likelihood-ratio p-values for the location (and each moderator coefficient), the
 * posterior outlier probability of each study (mixture), and the parametric-bootstrap outlier test.
 * Same models as CRAN metaplus (Beath 2014, Res Synth Methods 5:12-24; Lee & Thompson 2008, Stat Med
 * 27:2705-2721 for the t model).
 *
 *   y_i = x_i'b + u_i + e_i,   e_i ~ N(0, se_i^2)
 *   normal   u ~ N(0, tau2)
 *   t-dist   u = sqrt(tau2) * T, T ~ t with df = 1/vinv (vinv = 0 is the normal model)
 *   mixture  u ~ (1-p) N(0, tau2) + p N(0, tau2out); p is the outlier probability
 *
 *   fit(y, se, { random, X })      X: optional array of moderator columns (an intercept is added)
 *   profileCI(model, j, level)     profile-likelihood interval for coefficient j (0 = location)
 *   lrtZero(model, j)              likelihood-ratio test of coefficient j = 0
 *   outlierProb(model)             posterior outlier probabilities, or null when components coincide
 *   testOutliers(model, R, seed)   parametric bootstrap of the LRT of the robust model against the normal one
 *
 * The likelihood search screens several starts and polishes selected candidates with BFGS (every start
 * for the normal and mixture models). Normal fits also compare the exact zero-variance WLS boundary, including in profiles.
 * CRAN metaplus starts once from the DL fit and can stop at a local maximum.
 * Browser: window.AlmMetaplus. Node: module.exports.
 */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var LOG2PI = Math.log(2 * Math.PI);

  // ---------- special functions ----------
  var LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    var a = LG[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += LG[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function erfc(x) { // Numerical Recipes erfccheb-grade (1.2e-16 rel) via continued fraction / series
    var z = Math.abs(x), r;
    if (z < 2.5) { // series for erf
      var s = z, term = z, n = 0;
      while (Math.abs(term) > 1e-17 * Math.abs(s)) { n++; term *= -z * z / n; s += term / (2 * n + 1); if (n > 200) break; }
      r = 1 - 2 / Math.sqrt(Math.PI) * s;
    } else { // continued fraction
      var f = 0;
      for (var k = 60; k >= 1; k--) f = k / 2 / (z + f);
      r = Math.exp(-z * z) / Math.sqrt(Math.PI) / (z + f);
    }
    return x >= 0 ? r : 2 - r;
  }
  function pnorm(x) { return 0.5 * erfc(-x / Math.SQRT2); }
  // chi-square(1) upper tail
  function pchisq1Upper(x) { return x <= 0 ? 1 : erfc(Math.sqrt(x / 2)); }
  function logdt(x, df) {
    return lgamma((df + 1) / 2) - lgamma(df / 2) - 0.5 * Math.log(df * Math.PI) - (df + 1) / 2 * Math.log1p(x * x / df);
  }

  // ---------- adaptive Gauss-Kronrod (7,15) ----------
  var XGK = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926,
    0.741531185599394439863864773280788, 0.586087235467691130294144838258730, 0.405845151377397166906606412076961,
    0.207784955007898467600689403773245, 0];
  var WGK = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518,
    0.140653259715525918745189590510238, 0.169004726639267902826583426598550, 0.190350578064785409913256402421014,
    0.204432940075298892414161999234649, 0.209482141084727828012999174891714];
  var WG = [0.129484966168869693270611432679082, 0.279705391489276667901467771423780, 0.381830050505118944950369775488975,
    0.417959183673469387755102040816327];
  function gk15(f, a, b) {
    var c = 0.5 * (a + b), h = 0.5 * (b - a), fc = f(c), rk = fc * WGK[7], rg = fc * WG[3];
    for (var j = 0; j < 7; j++) {
      var dx = h * XGK[j], f1 = f(c - dx), f2 = f(c + dx);
      rk += WGK[j] * (f1 + f2);
      if (j % 2 === 1) rg += WG[(j - 1) / 2] * (f1 + f2);
    }
    return { v: rk * h, e: Math.abs((rk - rg) * h) };
  }
  function integrate(f, a, b, tol) {
    var segs = [], total = 0, err = 0, i;
    var s0 = gk15(f, a, b); segs.push({ a: a, b: b, v: s0.v, e: s0.e }); total = s0.v; err = s0.e;
    var guard = 0;
    while (err > tol * Math.abs(total) && guard++ < 80) {
      var mi = 0; for (i = 1; i < segs.length; i++) if (segs[i].e > segs[mi].e) mi = i;
      var s = segs[mi], m = 0.5 * (s.a + s.b), l = gk15(f, s.a, m), r = gk15(f, m, s.b);
      segs.splice(mi, 1, { a: s.a, b: m, v: l.v, e: l.e }, { a: m, b: s.b, v: r.v, e: r.e });
      total = 0; err = 0; for (i = 0; i < segs.length; i++) { total += segs[i].v; err += segs[i].e; }
    }
    return total;
  }

  // ---------- per-study log-likelihoods ----------
  function logNormMix(r, v) { return -0.5 * (LOG2PI + Math.log(v) + r * r / v); }

  // log of  integral N(nu; m, se^2) * t_df(nu / sqrt(tau2)) / sqrt(tau2) dnu  (metaplus integrates nu over m +- 12 se).
  // Evaluated through the scale mixture t = N(0, tau2 / w), w ~ Gamma(df/2, rate df/2), integrated over u = log w:
  // a smooth integrand, so far fewer evaluations than integrating nu. logStudyTNu keeps the direct form for the tests.
  function logStudyT(m, se, tau2, vinv) {
    var a = vinv / 2 > 0 ? 1 / (2 * vinv) : 1, s2 = se * se, lga = a * Math.log(a) - lgamma(a);
    function lf(u) { var v = s2 + tau2 * Math.exp(-u); return lga + a * u - a * Math.exp(u) - 0.5 * (LOG2PI + Math.log(v) + m * m / v); }
    var uHi = Math.log((60 + 4 * a) / a) + 1, uLo = -60 / (a + 0.5) - 5, cuts = [uLo, uHi], cand = [0, Math.log(tau2 / s2), Math.log(a) * 0 - Math.log(a) * 0 + (Math.log(1 / a))];
    cand.forEach(function (c) { if (c > uLo && c < uHi) cuts.push(c); });
    cuts.sort(function (x, y) { return x - y; });
    var M = -Infinity, i, k;
    for (i = 0; i < cuts.length - 1; i++) for (k = 0; k <= 6; k++) { var v = lf(cuts[i] + (cuts[i + 1] - cuts[i]) * k / 6); if (v > M) M = v; }
    var tot = 0;
    for (i = 0; i < cuts.length - 1; i++) tot += integrate(function (u) { return Math.exp(lf(u) - M); }, cuts[i], cuts[i + 1], 1e-11);
    return M + Math.log(tot);
  }
  function logStudyTNu(m, se, tau2, vinv) {
    var sd = Math.sqrt(tau2), df = 1 / vinv, c0 = -0.5 * Math.log(tau2);
    var lo = m - 12 * se, hi = m + 12 * se;
    function lf(nu) { var z = (nu - m) / se; return -0.5 * (LOG2PI + 2 * Math.log(se) + z * z) + c0 + logdt(nu / sd, df); }
    var cuts = [lo, hi], cand = [0, m, -sd, sd, -4 * sd, 4 * sd];
    cand.forEach(function (c) { if (c > lo && c < hi) cuts.push(c); });
    cuts.sort(function (a, b) { return a - b; });
    var M = -Infinity, i, k;
    for (i = 0; i < cuts.length - 1; i++) for (k = 0; k <= 8; k++) { var v = lf(cuts[i] + (cuts[i + 1] - cuts[i]) * k / 8); if (v > M) M = v; }
    var tot = 0;
    for (i = 0; i < cuts.length - 1; i++) tot += integrate(function (nu) { return Math.exp(lf(nu) - M); }, cuts[i], cuts[i + 1], 1e-13);
    return M + Math.log(tot);
  }

  function meanVec(X, b) {
    var n = X.length, out = new Array(n);
    for (var i = 0; i < n; i++) { var s = 0; for (var j = 0; j < b.length; j++) s += X[i][j] * b[j]; out[i] = s; }
    return out;
  }
  // parameter layout (natural scale): normal [b..., tau2]; t [b..., tau2, vinv]; mixture [b..., tau2, tau2out, lpout]
  function nExtra(random) { return random === "normal" ? 1 : random === "t-dist" ? 2 : 3; }
  function loglik(random, d, par) {
    var p = d.p, b = par.slice(0, p), mu = meanVec(d.X, b), n = d.y.length, ll = 0, i;
    var tau2 = par[p];
    if (!(tau2 >= 0)) return -Infinity;
    if (random === "normal") {
      for (i = 0; i < n; i++) ll += logNormMix(d.y[i] - mu[i], tau2 + d.se[i] * d.se[i]);
    } else if (random === "t-dist") {
      var vinv = par[p + 1];
      if (!(vinv >= 0)) return -Infinity;
      for (i = 0; i < n; i++) {
        var r = d.y[i] - mu[i];
        ll += (vinv === 0 || tau2 === 0) ? logNormMix(r, tau2 + d.se[i] * d.se[i]) : logStudyT(r, d.se[i], tau2, vinv);
      }
    } else {
      var t2o = par[p + 1], lp = par[p + 2];
      if (!(t2o >= 0)) return -Infinity;
      var l1 = -Math.log1p(Math.exp(lp)), l2 = lp + l1; // log(1-pi), log(pi)
      for (i = 0; i < n; i++) {
        var rr = d.y[i] - mu[i], a = l1 + logNormMix(rr, tau2 + d.se[i] * d.se[i]), c = l2 + logNormMix(rr, t2o + d.se[i] * d.se[i]), mx = Math.max(a, c);
        ll += mx + Math.log(Math.exp(a - mx) + Math.exp(c - mx));
      }
    }
    return isFinite(ll) ? ll : -Infinity;
  }
  // unconstrained coordinates: variance-like parameters are squares of the coordinate
  function toNat(random, d, z) {
    var p = d.p, o = z.slice();
    o[p] = z[p] * z[p];
    if (random === "t-dist") o[p + 1] = z[p + 1] * z[p + 1];
    if (random === "mixture") o[p + 1] = z[p + 1] * z[p + 1];
    return o;
  }
  function toZ(random, d, par) {
    var p = d.p, o = par.slice();
    o[p] = Math.sqrt(Math.max(par[p], 0));
    if (random !== "normal") { if (random === "t-dist") o[p + 1] = Math.sqrt(Math.max(par[p + 1], 0)); else o[p + 1] = Math.sqrt(Math.max(par[p + 1], 0)); }
    return o;
  }

  // ---------- optimisers (minimise) ----------
  function nelderMead(f, x0, step, maxit, ftol) {
    var n = x0.length, sim = [x0.slice()], fv = [f(x0)], i, j;
    for (i = 0; i < n; i++) { var x = x0.slice(); x[i] += step[i]; sim.push(x); fv.push(f(x)); }
    for (var it = 0; it < maxit; it++) {
      var ord = sim.map(function (_, k) { return k; }).sort(function (a, b) { return fv[a] - fv[b]; });
      sim = ord.map(function (k) { return sim[k]; }); fv = ord.map(function (k) { return fv[k]; });
      if (Math.abs(fv[n] - fv[0]) < ftol * (1 + Math.abs(fv[0])) && it > 20) break;
      var cen = new Array(n).fill(0);
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) cen[j] += sim[i][j] / n;
      function pt(c) { return cen.map(function (v, k) { return v + c * (sim[n][k] - v); }); }
      var xr = pt(-1), fr = f(xr);
      if (fr < fv[0]) { var xe = pt(-2), fe = f(xe); if (fe < fr) { sim[n] = xe; fv[n] = fe; } else { sim[n] = xr; fv[n] = fr; } }
      else if (fr < fv[n - 1]) { sim[n] = xr; fv[n] = fr; }
      else {
        var xc = fr < fv[n] ? pt(-0.5) : pt(0.5), fc = f(xc);
        if (fc < Math.min(fr, fv[n])) { sim[n] = xc; fv[n] = fc; }
        else for (i = 1; i <= n; i++) { sim[i] = sim[i].map(function (v, k) { return sim[0][k] + 0.5 * (v - sim[0][k]); }); fv[i] = f(sim[i]); }
      }
    }
    var b = 0; for (i = 1; i <= n; i++) if (fv[i] < fv[b]) b = i;
    return { x: sim[b], f: fv[b] };
  }
  function grad(f, x) {
    var g = new Array(x.length);
    for (var i = 0; i < x.length; i++) {
      var h = 1e-6 * (1 + Math.abs(x[i])), a = x.slice(), b = x.slice(); a[i] += h; b[i] -= h;
      g[i] = (f(a) - f(b)) / (2 * h);
    }
    return g;
  }
  function bfgs(f, x0, maxit) {
    var n = x0.length, x = x0.slice(), fx = f(x), g = grad(f, x), H = [], i, j;
    for (i = 0; i < n; i++) { H.push(new Array(n).fill(0)); H[i][i] = 1; }
    for (var it = 0; it < maxit; it++) {
      var gn = Math.sqrt(g.reduce(function (s, v) { return s + v * v; }, 0));
      if (gn < 1e-9) break;
      var dir = new Array(n).fill(0);
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) dir[i] -= H[i][j] * g[j];
      var slope = 0; for (i = 0; i < n; i++) slope += dir[i] * g[i];
      if (slope >= 0) { for (i = 0; i < n; i++) { H[i].fill(0); H[i][i] = 1; dir[i] = -g[i]; } slope = -gn * gn; }
      var t = 1, xn, fn;
      for (var ls = 0; ls < 40; ls++) {
        xn = x.map(function (v, k) { return v + t * dir[k]; }); fn = f(xn);
        if (fn <= fx + 1e-4 * t * slope) break;
        t *= 0.5; fn = Infinity;
      }
      if (!(fn < fx) && !(fn <= fx)) break;
      var gnew = grad(f, xn), s = xn.map(function (v, k) { return v - x[k]; }), yv = gnew.map(function (v, k) { return v - g[k]; });
      var sy = 0; for (i = 0; i < n; i++) sy += s[i] * yv[i];
      var done = Math.abs(fx - fn) < 1e-15 * (1 + Math.abs(fx)) && gn < 1e-6;
      if (sy > 1e-14) {
        var Hy = new Array(n).fill(0), yHy = 0;
        for (i = 0; i < n; i++) for (j = 0; j < n; j++) Hy[i] += H[i][j] * yv[j];
        for (i = 0; i < n; i++) yHy += yv[i] * Hy[i];
        for (i = 0; i < n; i++) for (j = 0; j < n; j++)
          H[i][j] += (1 + yHy / sy) * s[i] * s[j] / sy - (Hy[i] * s[j] + s[i] * Hy[j]) / sy;
      }
      x = xn; fx = fn; g = gnew;
      if (done) break;
    }
    return { x: x, f: fx };
  }
  // minimise f from x0: NM then BFGS, repeated while it improves
  function descend(f, x0, step, fast) {
    var best = nelderMead(f, x0, step, fast ? 120 + 40 * x0.length : 600 + 200 * x0.length, fast ? 1e-10 : 1e-14);
    for (var r = 0; r < (fast ? 1 : 4); r++) {
      var b = bfgs(f, best.x, fast ? 40 : 120);
      var nm = fast ? b : nelderMead(f, b.x, step.map(function (s) { return s * 0.05; }), 400, 1e-15);
      var cand = nm.f < b.f ? nm : b;
      var imp = best.f - cand.f; if (cand.f < best.f) best = cand;
      if (imp < 1e-12) break;
    }
    return best;
  }

  // ---------- data ----------
  function design(y, se, mods) {
    var n = y.length, X = [], q = mods ? mods.length : 0;
    for (var i = 0; i < n; i++) { var row = [1]; for (var j = 0; j < q; j++) row.push(mods[j][i]); X.push(row); }
    return { y: y.slice(), se: se.slice(), X: X, p: 1 + q, n: n };
  }
  function wls(d, tau2, fixed) {
    var free = [], i, j, k;
    for (j = 0; j < d.p; j++) if (!fixed || j !== fixed.j) free.push(j);
    var A = [], r = new Array(free.length).fill(0);
    for (j = 0; j < free.length; j++) A.push(new Array(free.length).fill(0));
    for (i = 0; i < d.n; i++) {
      var w = 1 / (tau2 + d.se[i] * d.se[i]), y = d.y[i] - (fixed ? d.X[i][fixed.j] * fixed.value : 0);
      for (j = 0; j < free.length; j++) {
        r[j] += w * d.X[i][free[j]] * y;
        for (k = 0; k < free.length; k++) A[j][k] += w * d.X[i][free[j]] * d.X[i][free[k]];
      }
    }
    var b = free.length ? solve(A, r) : [];
    if (fixed) b.splice(fixed.j, 0, fixed.value);
    return b;
  }
  function olsStart(d) { // weighted least squares with DL tau2
    var p = d.p, n = d.n, i;
    var b0 = wls(d, 0), Q = 0, W = 0, W2 = 0;
    for (i = 0; i < n; i++) { var w0 = 1 / (d.se[i] * d.se[i]), res = d.y[i] - dot(d.X[i], b0); Q += w0 * res * res; W += w0; W2 += w0 * w0; }
    var tau2 = Math.max(0, (Q - (n - p)) / (W - W2 / W));
    return { b: wls(d, tau2), tau2: tau2 };
  }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function solve(A, r) { // Gaussian elimination, partial pivoting
    var n = r.length, M = A.map(function (row, i) { return row.concat([r[i]]); }), i, j, k;
    for (i = 0; i < n; i++) {
      var piv = i; for (j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[piv][i])) piv = j;
      var tmp = M[i]; M[i] = M[piv]; M[piv] = tmp;
      if (Math.abs(M[i][i]) < 1e-300) return new Array(n).fill(NaN);
      for (j = i + 1; j < n; j++) { var f = M[j][i] / M[i][i]; for (k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) { var s = M[i][n]; for (j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
    return x;
  }

  // ---------- seeded RNG (mulberry32 + Box-Muller) ----------
  function rng(seed) {
    var s = seed >>> 0;
    function u() { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    function nrm() { var a = u() || 1e-12, b = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b); }
    return { u: u, n: nrm };
  }

  // ---------- starts ----------
  function mixStarts(d, base, seedStr) {
    var p = d.p, n = d.n, starts = [], i, k;
    var z = d.y.map(function (v, i2) { return Math.abs(v - dot(d.X[i2], base.b)) / Math.sqrt(base.tau2 + d.se[i2] * d.se[i2]); });
    var order = z.map(function (_, i2) { return i2; }).sort(function (a, b) { return z[b] - z[a]; });
    function emStart(isOut) { // a few EM sweeps from a hard assignment
      var mu = base.b.slice(), t1 = Math.max(base.tau2 * 0.5, 1e-3), t2 = Math.max(base.tau2 * 3, 0.1), pi = Math.max(isOut.filter(Boolean).length / n, 0.5 / n);
      var resp = isOut.map(function (o) { return o ? 0.9 : 0.1; });
      for (var it = 0; it < 60; it++) {
        // M step (weights for the mean from the mixture of precisions)
        pi = Math.min(Math.max(resp.reduce(function (s, v) { return s + v; }, 0) / n, 0.5 / n), 1 - 0.5 / n);
        var A = [], r = new Array(p).fill(0), j, k2;
        for (j = 0; j < p; j++) A.push(new Array(p).fill(0));
        for (i = 0; i < n; i++) {
          var w = (1 - resp[i]) / (t1 + d.se[i] * d.se[i]) + resp[i] / (t2 + d.se[i] * d.se[i]);
          for (j = 0; j < p; j++) { r[j] += w * d.X[i][j] * d.y[i]; for (k2 = 0; k2 < p; k2++) A[j][k2] += w * d.X[i][j] * d.X[i][k2]; }
        }
        var nb = solve(A, r); if (nb.some(function (v) { return !isFinite(v); })) break; mu = nb;
        var s1 = 0, w1 = 0, s2 = 0, w2 = 0;
        for (i = 0; i < n; i++) {
          var e2 = Math.pow(d.y[i] - dot(d.X[i], mu), 2) - d.se[i] * d.se[i];
          s1 += (1 - resp[i]) * e2; w1 += 1 - resp[i]; s2 += resp[i] * e2; w2 += resp[i];
        }
        t1 = Math.max(s1 / Math.max(w1, 1e-9), 1e-4); t2 = Math.max(s2 / Math.max(w2, 1e-9), 1e-4);
        // E step
        for (i = 0; i < n; i++) {
          var rr = d.y[i] - dot(d.X[i], mu), a = Math.log(1 - pi) + logNormMix(rr, t1 + d.se[i] * d.se[i]), c = Math.log(pi) + logNormMix(rr, t2 + d.se[i] * d.se[i]);
          var mx = Math.max(a, c); resp[i] = Math.exp(c - mx) / (Math.exp(a - mx) + Math.exp(c - mx));
        }
      }
      return mu.concat([t1, t2, Math.log(pi / (1 - pi))]);
    }
    for (k = 1; k <= Math.max(1, Math.min(Math.floor(n / 2), 4)); k++) {
      var out = new Array(n).fill(false); for (i = 0; i < k; i++) out[order[i]] = true; starts.push(emStart(out));
    }
    var R = rng(seedStr || 20240607);
    for (k = 0; k < 8; k++) { var o2 = []; for (i = 0; i < n; i++) o2.push(R.u() < 0.2); starts.push(emStart(o2)); }
    starts.push(base.b.concat([base.tau2 * 0.5, Math.max(0.1, 1.5 * base.tau2), Math.log(0.05 / 0.95)]));
    starts.push(base.b.concat([Math.max(base.tau2, 0.01), Math.max(0.5, 5 * base.tau2), Math.log(0.1 / 0.9)]));
    [[0.5, 10, 0.05], [0.3, 40, 0.02], [1, 200, 0.01]].forEach(function (c) { // a few very wide, rare outliers
      var sc = Math.max(base.tau2, 0.02);
      starts.push(base.b.concat([sc * c[0], sc * c[1] + 0.5, Math.log(c[2] / (1 - c[2]))]));
    });
    return starts;
  }

  function sd0(d) { return Math.sqrt(d.p) * 0.1 + 0.05; }
  function addNarrowStarts(d, base, starts) {
    // EM starts can all collapse to the broad-component mode. Seed a narrow
    // component at each observation, projecting only the free coefficients.
    d.X.forEach(function (row, i) {
      var norm2 = dot(row, row); if (!norm2) return;
      var residual = d.y[i] - dot(row, base.b);
      var b = base.b.map(function (v, k) { return v + residual * row[k] / norm2; });
      var variance = d.y.reduce(function (sum, y, k) { return sum + Math.pow(y - dot(d.X[k], b), 2); }, 0) / d.n;
      starts.push(b.concat([0, Math.max(variance, 1e-3), 0]));
    });
  }
  function addTStarts(d, base, starts) {
    // A broad normal fit can hide a narrow, heavy-tailed mode. Seed scales from
    // sampling error as well as dispersion, at the base fit and each observation.
    // With a fixed coefficient, d is the reduced design so only free coefficients move.
    var narrow = d.se.reduce(function (v, se) { return Math.min(v, se * se); }, Infinity) * 0.1;
    [1, 4].forEach(function (v) { starts.push(base.b.concat([narrow, v])); });
    d.X.forEach(function (row, i) {
      var norm2 = dot(row, row); if (!norm2) return;
      var residual = d.y[i] - dot(row, base.b);
      var b = base.b.map(function (v, k) { return v + residual * row[k] / norm2; });
      starts.push(b.concat([narrow, 4]));
    });
  }
  function minimise(random, d, starts, fixed, fast) {
    // fixed: { j, value } holds coefficient j at value; the others are free
    var best = null, nat0 = starts[0].length, modes = [];
    function wrap(zfree) {
      var z = zfree.slice(); if (fixed) z.splice(fixed.j, 0, fixed.value);
      var nat = toNat(random, d, z), ll = loglik(random, d, nat);
      return isFinite(ll) ? -ll : 1e100;
    }
    var cands = [];
    starts.forEach(function (st) {
      var z0 = toZ(random, d, st); if (fixed) z0.splice(fixed.j, 1);
      var step = z0.map(function (v) { return 0.1 + 0.2 * Math.abs(v); });
      var r = starts.length > 3 ? nelderMead(wrap, z0, step, fast ? 120 : 250, 1e-9) : { x: z0, f: wrap(z0) };
      cands.push({ x: r.x, f: r.f, step: step });
    });
    cands.sort(function (a, b) { return a.f - b.f; });
    // Keep accepted t screening candidates as profile anchors even if they are
    // not among the two candidates selected for further polishing.
    if (random === "t-dist" && !fixed) modes = cands.map(function (c) { return { par: toNat(random, d, c.x), ll: -c.f }; });
    // Mixture likelihoods can switch modes: a short screening run is not enough
    // to rank their basins. Polish every start, including unconstrained/bootstrap fits.
    cands.slice(0, random === "mixture" ? starts.length : (starts.length > 3 ? 2 : starts.length)).forEach(function (c) {
      var r = descend(wrap, c.x, c.step, fast);
      if (random !== "normal" && !fixed) modes.push({ par: toNat(random, d, r.x), ll: -r.f });
      if (!best || r.f < best.f) best = r;
    });
    var z = best.x.slice(); if (fixed) z.splice(fixed.j, 0, fixed.value);
    // A distinct optimum can lie at tau2 = 0 even when the best interior mode is far from zero.
    // Refit the free coefficients there, also for constrained likelihoods and bootstrap comparisons.
    if (random === "normal") {
      var boundary = wls(d, 0, fixed).concat([0]), ll0 = loglik(random, d, boundary);
      if (ll0 >= -best.f) return { par: boundary, ll: ll0 };
    }
    return { par: toNat(random, d, z), ll: -best.f, modes: modes };
  }

  function candidateStarts(random, d, fast) {
    var base = olsStart(d), p = d.p, st = [];
    if (random === "normal") {
      st.push(base.b.concat([base.tau2 + 1e-3])); st.push(base.b.concat([base.tau2 * 2 + 0.05])); st.push(base.b.concat([0.001]));
    } else if (random === "t-dist") {
      var nf = minimise("normal", d, candidateStarts("normal", d));
      (fast ? [0.3, 2] : [0.05, 0.1, 0.3, 1, 3]).forEach(function (v) {
        st.push(nf.par.slice(0, p).concat([Math.max(nf.par[p] * (fast ? 0.2 : 1), 1e-3), v]));
        if (!fast) st.push(nf.par.slice(0, p).concat([Math.max(nf.par[p] * 0.4, 1e-3), v]));
      });
      if (!fast) st.push(base.b.concat([base.tau2 + 0.001, 0.1]));
      addTStarts(d, { b: nf.par.slice(0, p) }, st);
    } else {
      st = mixStarts(d, base);
      if (fast) st = st.slice(0, 2).concat(st.slice(-3));
      addNarrowStarts(d, base, st);
    }
    return st;
  }

  // Keep numerical floors, finite differences and search steps dimensionless.
  // All public data, parameters, modes and likelihoods remain in the input units.
  function outcomeScale(d) {
    return d.y.reduce(function (s, y, i) { return Math.max(s, Math.abs(y), d.se[i]); }, 0) || 1;
  }
  function scalePar(par, random, p, scale) {
    return par.map(function (v, j) {
      return j < p ? v * scale : (j === p || (random === "mixture" && j === p + 1)) ? v * scale * scale : v;
    });
  }
  function scaleFit(r, random, p, n, scale) {
    return { par: scalePar(r.par, random, p, scale), ll: r.ll - n * Math.log(scale),
      modes: r.modes && r.modes.map(function (m) { return scaleFit(m, random, p, n, scale); }) };
  }
  function scaleModel(model, scale) {
    var d = model.d, r = scaleFit(model, model.random, d.p, d.n, scale);
    return Object.assign({}, model, r, {
      d: Object.assign({}, d, { y: d.y.map(function (v) { return v * scale; }), se: d.se.map(function (v) { return v * scale; }) }),
      coef: r.par.slice(0, d.p), tau2: r.par[d.p], tau2out: model.random === "mixture" ? r.par[d.p + 1] : undefined,
      AIC: -2 * r.ll + 2 * model.npar, BIC: -2 * r.ll + Math.log(d.n) * model.npar
    });
  }
  function fit(y, se, opts) {
    var d = design(y, se, opts && opts.X), scale = outcomeScale(d);
    var m = fitScaled(y.map(function (v) { return v / scale; }), se.map(function (v) { return v / scale; }), opts);
    var result = scaleModel(m, scale);
    result.d = d; // Retain the supplied observations exactly, without round-trip rounding.
    return result;
  }
  function fitScaled(y, se, opts) {
    opts = opts || {};
    var random = opts.random || "normal", d = design(y, se, opts.X);
    if (["normal", "t-dist", "mixture"].indexOf(random) < 0) throw new Error("Unknown random effect type");
    var extra = nExtra(random), df = d.n - d.p - (extra - 1);
    if (df <= 1) { var e = new Error("Insufficient studies to fit model"); e.userMessage = e.message; throw e; }
    var best;
    if (random === "t-dist") {
      // Compare the normal boundary only after searching broad and narrow t modes.
      // Use the same search for observed fits and bootstrap replicates.
      var nf = minimise("normal", d, candidateStarts("normal", d));
      var asNorm = nf.par.concat([0]), llN = loglik("t-dist", d, asNorm);
      var quick = minimise(random, d, candidateStarts(random, d, true), null, true);
      if (quick.ll < llN + 1e-6) best = { par: asNorm, ll: llN, modes: quick.modes };
      else {
        var st = candidateStarts(random, d, false); st.unshift(quick.par);
        best = minimise(random, d, st);
        best.modes = best.modes.concat(quick.modes);
        if (llN >= best.ll - 1e-10) best = { par: asNorm, ll: llN, modes: best.modes };
      }
    } else {
      // Weak mixture modes can be lost by the shortened bootstrap search.
      // Use the same starts and polishing for observed and simulated mixtures.
      var fast = opts.fast && random !== "mixture";
      best = minimise(random, d, candidateStarts(random, d, fast), null, fast);
      if (random === "mixture") {
        // The normal fit is an exact submodel. Prefer its coincident-component
        // representation on numerical ties (an empty component is also unidentifiable).
        var normal = minimise("normal", d, candidateStarts("normal", d));
        if (best.ll <= normal.ll + 1e-10) best = { par: normal.par.concat([normal.par[d.p], 0]), ll: normal.ll, modes: best.modes };
      }
    }
    var par = best.par.slice(), p = d.p;
    if (par[p] < 1e-10) { var z0 = par.slice(); z0[p] = 0; var l0 = loglik(random, d, z0); if (l0 >= best.ll - 1e-12) { par = z0; best.ll = Math.max(best.ll, l0); } }
    if (random === "mixture" && par[p + 1] < par[p]) { // canonical labelling: component 2 is the wider one
      var tt = par[p]; par[p] = par[p + 1]; par[p + 1] = tt; par[p + 2] = -par[p + 2];
    }
    var npar = p + extra;
    return { random: random, d: d, par: par, ll: best.ll, npar: npar, k: d.n, AIC: -2 * best.ll + 2 * npar, BIC: -2 * best.ll + Math.log(d.n) * npar,
      coef: par.slice(0, p), tau2: par[p], vinv: random === "t-dist" ? par[p + 1] : undefined,
      tau2out: random === "mixture" ? par[p + 1] : undefined, pOutlier: random === "mixture" ? (componentsCoincide(d, par) ? null : 1 / (1 + Math.exp(-par[p + 2]))) : undefined,
      se: null, modes: best.modes };
  }

  // ---------- profile likelihood inference ----------
  function profileLL(model, j, value, warm) {
    var scale = outcomeScale(model.d), m = scaleModel(model, 1 / scale);
    var r = profileLLScaled(m, j, value / scale, warm && scalePar(warm, model.random, model.d.p, 1 / scale));
    return scaleFit(r, model.random, model.d.p, model.d.n, scale);
  }
  function profileLLScaled(model, j, value, warm) {
    var d = model.d, random = model.random, starts = [];
    var wp = (warm || model.par).slice(); wp[j] = value; starts.push(wp);
    var m = model.par.slice(); m[j] = value; starts.push(m);
    if (random !== "normal") {
      // Generate starts for the constrained problem itself. Replacing a coefficient in
      // unconstrained starts leaves the free coefficients far from their conditional fit
      // (and makes moderator profiles depend on the arbitrary intercept origin).
      var reduced = { y: d.y.map(function (y, i) { return y - d.X[i][j] * value; }),
        se: d.se, X: d.X.map(function (row) { return row.filter(function (_, k) { return k !== j; }); }),
        p: d.p - 1, n: d.n };
      var base = olsStart(reduced), z = [];
      if (random === "mixture") {
        z = mixStarts(reduced, base);
        addNarrowStarts(reduced, base, z);
      } else {
        addTStarts(reduced, base, z);
      }
      z.forEach(function (s) { var s2 = s.slice(); s2.splice(j, 0, value); starts.push(s2); });
      if (random === "mixture") return minimise(random, d, starts, { j: j, value: value });
    }
    if (random === "t-dist") {
      // the normal model (vinv = 0) at this value is a boundary candidate and a good start
      var np = [olsStart(d).b.concat([model.par[d.p]])]; np[0][j] = value;
      var nr = minimise("normal", d, np.concat([wp.slice(0, d.p).concat([wp[d.p]])]), { j: j, value: value }, true);
      var s3 = nr.par.concat([0.05]); starts.push(s3);
      var tr = minimise(random, d, starts, { j: j, value: value }, true);
      var nb = nr.par.concat([0]);
      return tr.ll > nr.ll + 1e-9 ? tr : { par: nb, ll: nr.ll };
    }
    return minimise(random, d, starts, { j: j, value: value });
  }
  function seStart(model, j) { // rough scale from the normal-model information
    var d = model.d, w = 0, i; for (i = 0; i < d.n; i++) w += 1 / (model.tau2 + d.se[i] * d.se[i]);
    return Math.sqrt(1 / w) * (model.d.p > 1 ? 2 : 1) + 1e-6;
  }
  function profileCI(model, j, level) {
    var scale = outcomeScale(model.d), ci = profileCIScaled(scaleModel(model, 1 / scale), j, level);
    return { lb: ci.lb * scale, ub: ci.ub * scale,
      intervals: ci.intervals.map(function (r) { return { lb: r.lb * scale, ub: r.ub * scale }; }) };
  }
  function profileCIScaled(model, j, level) {
    level = level || 0.95;
    var crit = level === 0.95 ? 3.841458820694124 : chisq1Quantile(level), est = model.par[j], ll0 = model.ll, step = seStart(model, j);
    function g(v, warm) { var r = profileLLScaled(model, j, v, warm); return { dev: 2 * (ll0 - r.ll), par: r.par }; }
    var barriers = [];
    function side(center, dir, initialStep) {
      var limit = barriers.reduce(function (nearest, v) { var distance = dir * (v - center); return distance > 0 ? Math.min(nearest, distance) : nearest; }, Infinity);
      var lo = 0, hi = Math.min(initialStep, limit), dlo = g(center), dhi = g(center + dir * hi, dlo.par), tries = 0;
      while (dhi.dev < crit && tries++ < 40 && hi < limit) { lo = hi; dlo = dhi; hi = Math.min(hi * 1.8, limit); dhi = g(center + dir * hi, dhi.par); }
      if (dhi.dev < crit) return NaN;
      var flo = dlo.dev - crit, fhi = dhi.dev - crit, side0 = 0, warm = dhi.par;
      for (var it = 0; it < 60; it++) { // Illinois (false position)
        var x = (lo * fhi - hi * flo) / (fhi - flo);
        if (!(x > lo && x < hi)) x = 0.5 * (lo + hi);
        var dm = g(center + dir * x, warm), fm = dm.dev - crit; warm = dm.par;
        if (Math.abs(fm) < 1e-9 || hi - lo < 1e-11 * (1 + Math.abs(est))) { lo = hi = x; break; }
        if (fm < 0) { lo = x; flo = fm; if (side0 === -1) fhi *= 0.5; side0 = -1; }
        else { hi = x; fhi = fm; if (side0 === 1) flo *= 0.5; side0 = 1; }
      }
      return center + dir * 0.5 * (lo + hi);
    }
    // Each accepted fit candidate can anchor a disconnected confidence region.
    // Do not discard those modes merely because one other fit is marginally better.
    // As with fitting, finite multistart searches cannot guarantee every mode.
    var centers = [{ value: est, step: step }], intervals = [];
    if (model.random !== "normal") (model.modes || []).forEach(function (m) {
      if (2 * (ll0 - m.ll) < crit) centers.push({ value: m.par[j],
        // A broad winning t mode must not set the step for a narrow secondary
        // mode: that step can jump across a rejected gap into another region.
        step: model.random === "t-dist" ? Math.min(step, seStart(Object.assign({}, model, { tau2: m.par[model.d.p] }), j)) : step });
    });
    if (model.random === "t-dist") {
      // Coalesce nearby screening anchors, then probe between distinct modes.
      // A geometric expansion alone can jump over a rejected valley and join
      // disconnected regions. Rejected probes bound the subsequent root searches.
      var distinct = [];
      centers.forEach(function (c) {
        if (!distinct.some(function (a) { return Math.abs(a.value - c.value) < Math.min(a.step, c.step); })) distinct.push(c);
      });
      centers = distinct.sort(function (a, b) { return a.value - b.value; });
      for (var k = 1; k < centers.length; k++) {
        var left = centers[k - 1].value, width = centers[k].value - left;
        [.5, .25, .75, .125, .375, .625, .875].some(function (fraction) {
          var value = left + fraction * width;
          if (g(value).dev > crit) { barriers.push(value); return true; }
          return false;
        });
      }
    }
    centers.forEach(function (c) {
      var center = c.value;
      if (intervals.some(function (r) { return r.lb <= center && center <= r.ub; })) return;
      intervals.push({ lb: side(center, -1, c.step), ub: side(center, 1, c.step) });
    });
    intervals.sort(function (a, b) { return a.lb - b.lb; });
    var merged = [];
    intervals.forEach(function (r) {
      var prev = merged[merged.length - 1];
      if (prev && r.lb <= prev.ub) prev.ub = Math.max(prev.ub, r.ub);
      else merged.push(r);
    });
    // lb/ub are the envelope for legacy consumers; intervals is the confidence set.
    return { lb: merged[0].lb, ub: merged[merged.length - 1].ub, intervals: merged };
  }
  function chisq1Quantile(level) { // solve pchisq1Upper(x) = 1 - level
    var lo = 0, hi = 60;
    for (var i = 0; i < 200; i++) { var m = 0.5 * (lo + hi); if (pchisq1Upper(m) > 1 - level) lo = m; else hi = m; }
    return 0.5 * (lo + hi);
  }
  function lrtZero(model, j) {
    var r = profileLL(model, j, 0), lr = Math.max(0, 2 * (model.ll - r.ll));
    return { chisq: lr, p: pchisq1Upper(lr), llNull: r.ll };
  }

  // ---------- outliers ----------
  function componentsCoincide(d, par) {
    // Numerical equality, relative to the component/marginal variance scale so
    // changing measurement units cannot change whether labels are identifiable.
    var minSE2 = d.se.reduce(function (s, se) { return Math.min(s, se * se); }, Infinity);
    return Math.abs(par[d.p + 1] - par[d.p]) <= 1e-6 * Math.max(par[d.p], par[d.p + 1], minSE2);
  }
  function outlierProb(model) {
    if (model.random !== "mixture") throw new Error("Outlier probabilities need the mixture model");
    if (componentsCoincide(model.d, model.par)) return null;
    var d = model.d, p = d.p, par = model.par, mu = meanVec(d.X, par.slice(0, p)), pi = model.pOutlier, out = [];
    for (var i = 0; i < d.n; i++) {
      var r = d.y[i] - mu[i], a = Math.log(1 - pi) + logNormMix(r, par[p] + d.se[i] * d.se[i]), c = Math.log(pi) + logNormMix(r, par[p + 1] + d.se[i] * d.se[i]), mx = Math.max(a, c);
      out.push(Math.exp(c - mx) / (Math.exp(a - mx) + Math.exp(c - mx)));
    }
    return out;
  }
  function lrtStat(random, y, se, X) {
    var n0 = fit(y, se, { random: "normal", X: X });
    var alt = fit(y, se, { random: random, X: X });
    var s = 2 * (alt.ll - n0.ll);
    return s < 0 ? 0 : s;
  }
  // Parametric bootstrap of the LRT of the robust model against the normal model (metaplus testOutliersMeta):
  // standard errors resampled with replacement, y = fitted + N(0, tau2 of the ML normal fit) + N(0, se^2).
  function outlierTester(model, seed) {
    var d = model.d, X = modsOf(d);
    var nfit = model.random === "normal" ? model : fit(d.y, d.se, { random: "normal", X: X });
    var s0 = 2 * (model.ll - nfit.ll);
    // LR is dimensionless; absolute log-likelihood changes with outcome units.
    var observed = s0 < 1e-8 ? 0 : s0;
    var G = rng(seed == null ? 1 : seed), mu = meanVec(d.X, nfit.coef);
    function simulate() {
      var se2 = [], y2 = [], i;
      for (i = 0; i < d.n; i++) se2.push(d.se[Math.floor(G.u() * d.n)]);
      for (i = 0; i < d.n; i++) y2.push(mu[i] + Math.sqrt(nfit.tau2) * G.n() + se2[i] * G.n());
      try {
        var nn = fit(y2, se2, { random: "normal", X: X, fast: true });
        var alt = fit(y2, se2, { random: model.random, X: X, fast: true }), s = 2 * (alt.ll - nn.ll);
        return s < 1e-8 ? 0 : s;
      } catch (e) { return NaN; }
    }
    return { observed: observed, simulate: simulate };
  }
  function outlierP(observed, sims) {
    var valid = 0, ge = 0;
    sims.forEach(function (v) { if (v === v) { valid++; if (v >= observed) ge++; } });
    return (ge + 1) / (1 + valid);
  }
  function testOutliers(model, R, seed, onProgress) {
    var t = outlierTester(model, seed), sims = [];
    for (var r = 0; r < R; r++) { sims.push(t.simulate()); if (onProgress) onProgress(r + 1, R); }
    return { observed: t.observed, p: outlierP(t.observed, sims), sims: sims };
  }
  function modsOf(d) { if (d.p === 1) return null; var m = []; for (var j = 1; j < d.p; j++) m.push(d.X.map(function (row) { return row[j]; })); return m; }

  // ---------- one-call summary for the page ----------
  function analyse(y, se, opts) {
    opts = opts || {};
    var m = fit(y, se, opts), p = m.d.p, rows = [];
    for (var j = 0; j < p; j++) {
      var ci = profileCI(m, j, 0.95), t = lrtZero(m, j);
      rows.push({ name: j === 0 ? (m.random === "t-dist" ? "location" : "mean") : (opts.names && opts.names[j - 1]) || "mod" + j, est: m.par[j], lb: ci.lb, ub: ci.ub, intervals: ci.intervals, chisq: t.chisq, p: t.p });
    }
    return { model: m, rows: rows, outlierProb: m.random === "mixture" ? outlierProb(m) : null };
  }

  var api = { _minimise: minimise, _mixStarts: mixStarts, _olsStart: olsStart, fit: fit, profileCI: profileCI, lrtZero: lrtZero, outlierProb: outlierProb, testOutliers: testOutliers, outlierTester: outlierTester, outlierP: outlierP, analyse: analyse,
    loglik: loglik, design: design, profileLL: profileLL, _lgamma: lgamma, _pchisq1Upper: pchisq1Upper, _pnorm: pnorm, _logStudyT: logStudyT, _logStudyTNu: logStudyTNu, _integrate: integrate, _rng: rng, _chisq1Quantile: chisq1Quantile };
  if (isNode) module.exports = api;
  global.AlmMetaplus = api;
})(typeof window !== "undefined" ? window : globalThis);
