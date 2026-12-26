/* surrogate-validation/r2-calibrated.js -- a 95% interval for the trial-level R2 that holds with few trials.
 *
 * Model: the page's bivariate random-effects model, (s_i, f_i) ~ N((mu_s, mu_f), S_i + Psi), REML. The profile interval
 * (also metafor's confint(fit, rho = 1)) keeps every between-trial correlation rho0 whose restricted likelihood-ratio
 * statistic T(rho0) is below 3.84, the chi-square(1) value for many trials. With few trials, or an estimate near the edge
 * (rho = +-1, a variance near 0), T does not follow that distribution. Here T(rho0) is compared with its own distribution
 * instead: datasets are drawn from the model fitted under rho = rho0, with the trials' own standard errors and within-trial
 * correlations, and refitted. p(rho0) = (1 + #{T* >= T}) / (B + 1); the interval is every rho0 with p(rho0) > 0.05.
 * The same random numbers serve every rho0, so p is a stable function of rho0 and a repeat gives the same answer.
 *
 * Pure and dual mode. Browser global: window.AlmSurrogateR2Calibrated.
 */
(function (global) {
  "use strict";
  var LO = -25, ZMAX = 7;   // floor of the log variances (scaled units); tanh(7) = 1 - 1.7e-6

  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // Restricted -log likelihood (constants dropped) at a = var(s), b = var(f), correlation r; gradient in
  // (log a, log b, atanh r) written to g. d(nll) = tr(M dPsi) / 2.
  function nll(D, a, b, r, g) {
    var k = D.k, c = r * Math.sqrt(a * b), i, W1 = 0, W2 = 0, W3 = 0, z1 = 0, z2 = 0, ld = 0;
    for (i = 0; i < k; i++) {
      var v1 = D.v11[i] + a, v2 = D.v22[i] + b, v3 = D.v12[i] + c, det = v1 * v2 - v3 * v3;
      if (!(det > 0)) return Infinity;
      var p1 = v2 / det, p2 = v1 / det, p3 = -v3 / det;
      D.p1[i] = p1; D.p2[i] = p2; D.p3[i] = p3; W1 += p1; W2 += p2; W3 += p3;
      z1 += p1 * D.s[i] + p3 * D.f[i]; z2 += p3 * D.s[i] + p2 * D.f[i]; ld += Math.log(det);
    }
    var dW = W1 * W2 - W3 * W3; if (!(dW > 0)) return Infinity;
    var c1 = W2 / dW, c2 = W1 / dW, c3 = -W3 / dW, m1 = c1 * z1 + c3 * z2, m2 = c3 * z1 + c2 * z2, q = 0, M1 = 0, M2 = 0, M3 = 0;
    for (i = 0; i < k; i++) {
      var P = D.p1[i], Q = D.p2[i], R = D.p3[i], r1 = D.s[i] - m1, r2 = D.f[i] - m2, u = P * r1 + R * r2, w = R * r1 + Q * r2;
      q += r1 * u + r2 * w;
      var t11 = P * c1 + R * c3, t12 = P * c3 + R * c2, t21 = R * c1 + Q * c3, t22 = R * c3 + Q * c2;
      M1 += P - u * u - (t11 * P + t12 * R); M2 += Q - w * w - (t21 * R + t22 * Q); M3 += R - u * w - (t11 * R + t12 * Q);
    }
    g[0] = 0.5 * (M1 * a + M3 * c); g[1] = 0.5 * (M2 * b + M3 * c); g[2] = M3 * Math.sqrt(a * b) * (1 - r * r);
    return 0.5 * (ld + Math.log(dW) + q);
  }

  // BFGS over the first n of (log a, log b, atanh r); r stays at rFix when n = 2. Bounds are applied by clamping.
  function minimise(D, x0, n, rFix) {
    var x = [Math.max(x0[0], LO + 1), Math.max(x0[1], LO + 1), x0[2]], g = [0, 0, 0], gn = [0, 0, 0], y = [0, 0, 0], d = [0, 0, 0], H, i, j;
    var cl = function (z) { for (var q = 0; q < 2; q++) z[q] = Math.min(12, Math.max(LO, z[q])); z[2] = Math.min(ZMAX, Math.max(-ZMAX, z[2])); return z; };
    var f = function (z, gr) { return nll(D, Math.exp(z[0]), Math.exp(z[1]), n === 2 ? rFix : Math.tanh(z[2]), gr); };
    var I = function () { return [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; };
    var cur = f(x, g); H = I(); if (!isFinite(cur)) return null;
    for (var it = 0, calm = 0; it < 200; it++) {
      var gd = 0; for (i = 0; i < n; i++) { d[i] = 0; for (j = 0; j < n; j++) d[i] -= H[i][j] * g[j]; gd += d[i] * g[i]; }
      if (!(gd < 0)) { H = I(); gd = 0; for (i = 0; i < n; i++) { d[i] = -g[i]; gd -= g[i] * g[i]; } }
      if (gd > -1e-14) break;
      var big = 0; for (i = 0; i < n; i++) big = Math.max(big, Math.abs(d[i])); var t = big > 4 ? 4 / big : 1, nx, nf = Infinity;
      for (var ls = 0; ls < 40; ls++) { nx = cl([x[0] + t * d[0], x[1] + t * d[1], n === 3 ? x[2] + t * d[2] : x[2]]); nf = f(nx, gn); if (nf <= cur + 1e-4 * t * gd) break; t *= 0.4; }
      if (!(nf < cur)) break;
      var s = [nx[0] - x[0], nx[1] - x[1], nx[2] - x[2]], sy = 0, Hy = [0, 0, 0], yHy = 0;
      for (i = 0; i < n; i++) { y[i] = gn[i] - g[i]; sy += s[i] * y[i]; }
      if (sy > 1e-12) {
        for (i = 0; i < n; i++) for (j = 0; j < n; j++) Hy[i] += H[i][j] * y[j];
        for (i = 0; i < n; i++) yHy += y[i] * Hy[i];
        for (i = 0; i < n; i++) for (j = 0; j < n; j++) H[i][j] += (1 + yHy / sy) * s[i] * s[j] / sy - (Hy[i] * s[j] + s[i] * Hy[j]) / sy;
      } else H = I();
      calm = cur - nf < 1e-9 ? calm + 1 : 0; x = nx; cur = nf; for (i = 0; i < 3; i++) g[i] = gn[i];
      if (calm > 1) break;
    }
    return { f: cur, x: x };
  }

  function prep(pairs) {
    var k = pairs.length, a = function (h) { return Float64Array.from(pairs, h); }, D = { k: k };
    var mean = function (h) { return pairs.reduce(function (t, p) { return t + h(p); }, 0) / k; };
    var ms = mean(function (p) { return p.s; }), mf = mean(function (p) { return p.f; });
    var cs = Math.sqrt(mean(function (p) { return (p.s - ms) * (p.s - ms) + p.seS * p.seS; })), cf = Math.sqrt(mean(function (p) { return (p.f - mf) * (p.f - mf) + p.seF * p.seF; }));
    D.s = a(function (p) { return (p.s - ms) / cs; }); D.f = a(function (p) { return (p.f - mf) / cf; });
    D.v11 = a(function (p) { return p.seS * p.seS / cs / cs; }); D.v22 = a(function (p) { return p.seF * p.seF / cf / cf; }); D.v12 = a(function (p) { return (p.rho || 0) * p.seS * p.seF / cs / cf; });
    D.p1 = new Float64Array(k); D.p2 = new Float64Array(k); D.p3 = new Float64Array(k);
    return D;
  }
  function moments(D) {
    var k = D.k, ms = 0, mf = 0, i, vs = 0, vf = 0, c = 0, w1 = 0, w2 = 0, w3 = 0;
    for (i = 0; i < k; i++) { ms += D.s[i] / k; mf += D.f[i] / k; w1 += D.v11[i] / k; w2 += D.v22[i] / k; w3 += D.v12[i] / k; }
    for (i = 0; i < k; i++) { vs += (D.s[i] - ms) * (D.s[i] - ms); vf += (D.f[i] - mf) * (D.f[i] - mf); c += (D.s[i] - ms) * (D.f[i] - mf); }
    vs /= k - 1; vf /= k - 1; c /= k - 1;
    var a = Math.max(vs - w1, 0.05 * vs, 1e-6), b = Math.max(vf - w2, 0.05 * vf, 1e-6);
    return [Math.log(a), Math.log(b), Math.atanh(Math.max(-0.95, Math.min(0.95, (c - w3) / Math.sqrt(a * b))))];
  }
  function best(list) { return list.reduce(function (m, q) { return q && (!m || q.f < m.f) ? q : m; }, null); }
  // Minimum at fixed rho, and over all rho. "thorough" adds starts (used once, for the data).
  function atRho(D, r, m, thorough) {
    var st = [[m[0], m[1], 0], [m[0], -5, 0], [-5, m[1], 0]]; if (thorough) st.push([0, 0, 0], [-3, -3, 0], [-9, -9, 0], [-1, -7, 0], [-7, -1, 0]);
    return best(st.map(function (x) { return minimise(D, x, 2, r); }));
  }
  function overall(D, m, con, thorough) {
    var st = [[m[0], m[1], m[2]], [m[0], m[1], 2.5], [m[0], m[1], -2.5]];
    if (con) con.forEach(function (c) { st.push([c.x[0], c.x[1], Math.atanh(Math.max(-0.999, Math.min(0.999, c.r)))]); });
    if (thorough) [-1.5, 0, 1.5].forEach(function (z) { st.push([0, 0, z], [-3, -3, z], [-1, -6, z], [-6, -1, z]); });
    return best(st.map(function (x) { return minimise(D, x, 3, 0); }));
  }

  // Standard normal draws, shared by every rho0.
  function draws(B, k, seed) {
    var R = rng(seed), z = new Float64Array(2 * k * B); for (var i = 0; i < z.length; i++) z[i] = Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R()); return z;
  }
  // p-value of rho = r0 for data D whose overall minimum is fHat.
  function pvalue(D, r0, fHat, Z, B) {
    var r = Math.max(-0.999999, Math.min(0.999999, r0)), m = moments(D), c = atRho(D, r, m, true); if (!c) return null;
    var T = Math.max(0, 2 * (c.f - fHat)), k = D.k, a = Math.exp(c.x[0]), b = Math.exp(c.x[1]), cv = r * Math.sqrt(a * b), n = 0;
    var S = { k: k, s: new Float64Array(k), f: new Float64Array(k), v11: D.v11, v22: D.v22, v12: D.v12, p1: D.p1, p2: D.p2, p3: D.p3 };
    for (var j = 0; j < B; j++) {
      for (var i = 0; i < k; i++) {
        var l1 = Math.sqrt(D.v11[i] + a), l2 = (D.v12[i] + cv) / l1, l3 = Math.sqrt(Math.max(0, D.v22[i] + b - l2 * l2)), z1 = Z[2 * (j * k + i)], z2 = Z[2 * (j * k + i) + 1];
        S.s[i] = l1 * z1; S.f[i] = l2 * z1 + l3 * z2;
      }
      var ms = moments(S), cs = atRho(S, r, ms, false); if (!cs) { n++; continue; }   // a failed refit counts against rejection
      var o = overall(S, ms, [{ x: cs.x, r: r }], false);
      if (2 * (cs.f - Math.min(o ? o.f : cs.f, cs.f)) >= T - 1e-7) n++;
    }
    return { p: (1 + n) / (B + 1), T: T };
  }

  function check(pairs) {
    if (!Array.isArray(pairs) || pairs.length < 4) return "at least 4 trials are needed";
    for (var i = 0; i < pairs.length; i++) { var p = pairs[i]; if (!p || ![p.s, p.f, p.seS, p.seF, p.rho || 0].every(function (x) { return typeof x === "number" && isFinite(x); }) || !(p.seS > 0) || !(p.seF > 0) || !(Math.abs(p.rho || 0) < 1)) return "row " + (i + 1) + " needs both effects, both standard errors above 0 and a within-trial correlation between -1 and 1"; }
    return null;
  }
  // Interval by scanning rho0 = -1..1 and refining each crossing. step() does one p-value, so a page can stay responsive.
  function interval(input) {
    var err = check(input.pairs); if (err) return { ok: false, error: err };
    var B = input.B || 399, D = prep(input.pairs), hat = overall(D, moments(D), null, true); if (!hat) return { ok: false, error: "the likelihood could not be evaluated for these data" };
    var Z = draws(B, D.k, input.seed || 20261223), grid = [], pts = [], i, todo;
    for (i = -20; i <= 20; i++) grid.push(i / 20);
    todo = grid.slice(); var st = { ok: true, done: false, B: B, k: D.k, evaluated: 0, refine: 0 };
    st.step = function () {
      if (st.done) return st;
      var r = todo.shift(), q = pvalue(D, r, hat.f, Z, B); if (!q) { st.ok = false; st.done = true; st.error = "a fit under a fixed correlation failed"; return st; }
      pts.push({ rho: r, p: q.p, T: q.T }); st.evaluated++;
      if (!todo.length) {
        pts.sort(function (a, b) { return a.rho - b.rho; });
        if (st.refine < 4) { st.refine++; for (var j = 1; j < pts.length; j++) if ((pts[j].p > 0.05) !== (pts[j - 1].p > 0.05)) todo.push((pts[j].rho + pts[j - 1].rho) / 2); }
        if (!todo.length || st.refine > 4) finish();
      }
      return st;
    };
    function finish() {
      var inn = []; pts.forEach(function (p, j) { if (p.p > 0.05) inn.push(j); });
      st.done = true; st.points = pts; if (!inn.length) { st.ok = false; st.error = "no correlation is compatible with these data under the model"; return; }
      // outward: the first excluded value on each side, so rounding never shortens the interval
      var lo = pts[Math.max(0, inn[0] - 1)].rho, hi = pts[Math.min(pts.length - 1, inn[inn.length - 1] + 1)].rho;
      st.rho = [lo, hi]; st.r2 = [lo <= 0 && hi >= 0 ? 0 : Math.min(lo * lo, hi * hi), Math.max(lo * lo, hi * hi)];
    }
    return st;
  }
  function run(input) { var s = interval(input); while (s.ok && !s.done) s.step(); return s; }

  var api = { interval: interval, run: run, _prep: prep, _moments: moments, _overall: overall, _atRho: atRho, _pvalue: pvalue, _draws: draws, _nll: nll };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmSurrogateR2Calibrated = api;
})(typeof window !== "undefined" ? window : globalThis);
