/* meta-regression/ls-boot.js -- small-sample inference for a scale coefficient of the location-scale model
 *   y_i ~ N(x_i'b, v_i + exp(z_i'a)),  maximum likelihood (Viechtbauer & Lopez-Lopez 2022, doi:10.1002/jrsm.1562).
 * Test of a_j = value: likelihood ratio statistic, referred to its parametric bootstrap distribution: data sets are
 * drawn from the model fitted under the null hypothesis, both models are refitted, p = (1 + #{LR* >= LR})/(1 + B).
 * Interval: profile likelihood with the chi-square cut-off replaced by the bootstrap quantile of LR at the estimate.
 * The first column of Z must be the intercept. Pure functions, no DOM.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AlmLsBoot = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  function solve(A, b) {                                                       // symmetric positive definite; null if not
    var n = b.length, L = [], x = b.slice(), i, j, k, s;
    for (i = 0; i < n; i++) { L.push(new Array(n)); for (j = 0; j <= i; j++) {
      s = A[i][j]; for (k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { if (!(s > 1e-12 * A[i][i])) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    } }
    for (i = 0; i < n; i++) { for (k = 0; k < i; k++) x[i] -= L[i][k] * x[k]; x[i] /= L[i][i]; }
    for (i = n - 1; i >= 0; i--) { for (k = i + 1; k < n; k++) x[i] -= L[k][i] * x[k]; x[i] /= L[i][i]; }
    return x;
  }
  function wls(y, X, w) {
    var p = X[0].length, A = [], b = new Array(p).fill(0), i, a, c;
    for (a = 0; a < p; a++) A.push(new Array(p).fill(0));
    for (i = 0; i < y.length; i++) for (a = 0; a < p; a++) { b[a] += w[i] * X[i][a] * y[i]; for (c = 0; c <= a; c++) A[a][c] += w[i] * X[i][a] * X[i][c]; }
    return solve(A, b);
  }
  // Profile log-likelihood (constants dropped) at scale coefficients a, with offset o on log tau^2.
  function evalAt(y, v, X, Z, o, a) {
    var k = y.length, w = [], t = [], i, j, e, ll = 0, eta;
    for (i = 0; i < k; i++) {
      eta = o ? o[i] : 0; for (j = 0; j < a.length; j++) eta += Z[i][j] * a[j];
      t[i] = Math.exp(Math.min(eta, 60)); w[i] = 1 / (v[i] + t[i]);
    }
    var b = wls(y, X, w); if (!b) return null;
    var r = [];
    for (i = 0; i < k; i++) { e = y[i]; for (j = 0; j < b.length; j++) e -= X[i][j] * b[j]; r[i] = e; ll += 0.5 * (Math.log(w[i]) - w[i] * e * e); }
    return { a: a, b: b, ll: ll, t: t, w: w, r: r };
  }
  // Fisher scoring with step halving from one start; gives up when it joins the path to a known better solution.
  function climb(y, v, X, Z, o, a, best) {
    var q = a.length, cur = evalAt(y, v, X, Z, o, a), it, i, j, c, g, H, u, step, f, nx;
    if (!cur) return null;
    for (it = 0; it < 200; it++) {
      g = new Array(q).fill(0); H = []; for (j = 0; j < q; j++) H.push(new Array(q).fill(0));
      for (i = 0; i < y.length; i++) {
        u = cur.t[i] * cur.w[i]; var s = 0.5 * u * (cur.w[i] * cur.r[i] * cur.r[i] - 1);
        for (j = 0; j < q; j++) { g[j] += s * Z[i][j]; for (c = 0; c <= j; c++) H[j][c] += 0.5 * u * u * Z[i][j] * Z[i][c]; }
      }
      for (j = 0; j < q; j++) H[j][j] = H[j][j] * (1 + 1e-6) + 1e-10;
      step = solve(H, g); if (!step) break;
      var m = Math.max.apply(null, step.map(Math.abs)); if (m > 3) step = step.map(function (x) { return x * 3 / m; });
      f = 1; nx = null;
      while (f > 1e-4) { nx = evalAt(y, v, X, Z, o, a.map(function (x, k) { return x + f * step[k]; })); if (nx && nx.ll >= cur.ll) break; nx = null; f /= 2; }
      if (!nx) break;
      var gain = nx.ll - cur.ll; cur = nx; a = nx.a;
      if (gain < 1e-8) break;
      if (best && cur.ll <= best.ll && best.a.every(function (x, k) { return Math.abs(x - a[k]) < 0.05; })) break;
    }
    return cur;
  }
  // Best of several starts: homogeneous tau^2, each slope at -1 and +1 (Z is standardised), and any given.
  function maximise(y, v, X, Z, o, extra) {
    var q = Z[0].length, k = y.length, mv = 0, i, j, best = null;
    for (i = 0; i < k; i++) mv += v[i] / k;
    var b0 = wls(y, X, v.map(function (x) { return 1 / (x + mv); })), rs = 0;
    if (!b0) throw new Error('The moderators are collinear.');
    for (i = 0; i < k; i++) { var e = y[i]; for (j = 0; j < b0.length; j++) e -= X[i][j] * b0[j]; rs += e * e / (k - b0.length); }
    var base = Math.log(Math.max(rs - mv, 0.05 * mv)), starts = [new Array(q).fill(0)];
    starts[0][0] = base;
    for (j = 1; j < q; j++) [-1, 1].forEach(function (d) { var s = new Array(q).fill(0); s[0] = base; s[j] = d; starts.push(s); });
    (extra || []).forEach(function (s) { starts.push(s); });
    starts.forEach(function (s) { var f = climb(y, v, X, Z, o, s, best); if (f && (!best || f.ll > best.ll)) best = f; });
    if (!best) throw new Error('The location-scale model could not be fitted.');
    return best;
  }
  function rng(seed) {
    var s = seed | 0, spare = null;
    function u() { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    return function () {
      if (spare !== null) { var z = spare; spare = null; return z; }
      var r = Math.sqrt(-2 * Math.log(1 - u())), a = 2 * Math.PI * u(); spare = r * Math.sin(a); return r * Math.cos(a);
    };
  }
  function prepare(y, v, X, Z) {
    var k = y.length, q = Z[0].length, m = [0], s = [1], j;
    if (Z.some(function (z) { return z[0] !== 1; })) throw new Error('The first scale column must be the intercept.');
    if (q < 2) throw new Error('The scale model needs a moderator.');
    if (k < X[0].length + q + 1) throw new Error('Too few studies: need at least ' + (X[0].length + q + 1) + '.');
    if (v.some(function (x) { return !(x > 0); }) || y.concat(v).some(function (x) { return !isFinite(x); })) throw new Error('Every study needs a finite effect and a positive variance.');
    for (j = 1; j < q; j++) {
      m[j] = Z.reduce(function (a, z) { return a + z[j]; }, 0) / k;
      s[j] = Math.sqrt(Z.reduce(function (a, z) { return a + (z[j] - m[j]) * (z[j] - m[j]); }, 0) / k);
      if (!(s[j] > 0)) throw new Error('A scale moderator does not vary.');
    }
    return { y: y, v: v, X: X, Z: Z.map(function (z) { return z.map(function (x, i) { return i ? (x - m[i]) / s[i] : 1; }); }), sd: s, mean: m };
  }
  function drop(Z, j) { return Z.map(function (z) { return z.filter(function (_, i) { return i !== j; }); }); }
  // 2 (max log-likelihood - max with coefficient j fixed at g), g on the standardised scale.
  function lr(D, y, j, g, full, gen) {              // gen: coefficients the data were drawn from
    var Z0 = drop(D.Z, j), o = g ? D.Z.map(function (z) { return g * z[j]; }) : null;
    var f0 = maximise(y, D.v, D.X, Z0, o, gen ? [gen.filter(function (_, i) { return i !== j; })] : null);
    var up = f0.a.slice(); up.splice(j, 0, g);
    var f1 = full || maximise(y, D.v, D.X, D.Z, null, gen ? [up, gen] : [up]);
    return { lr: Math.max(0, 2 * (f1.ll - f0.ll)), f0: f0, f1: f1 };
  }
  function draw(f, D, z) { return D.y.map(function (_, i) { var m = 0; for (var j = 0; j < f.b.length; j++) m += D.X[i][j] * f.b[j]; return m + Math.sqrt(D.v[i] + f.t[i]) * z(); }); }

  // Generators (one bootstrap fit per step) so that a page stays responsive.
  function* testSteps(y, v, X, Z, j, opts) {
    var D = prepare(y, v, X, Z), B = opts.B || 999, z = rng(opts.seed === undefined ? 1 : opts.seed), g = (opts.value || 0) * D.sd[j];
    var o = lr(D, y, j, g), gen = o.f0.a.slice(), hits = 0, b;
    gen.splice(j, 0, g);
    for (b = 0; b < B; b++) { if (lr(D, draw(o.f0, D, z), j, g, null, gen).lr >= o.lr - 1e-9) hits++; if (b % 20 === 19) yield b + 1; }
    return { estimate: o.f1.a[j] / D.sd[j], lr: o.lr, p: (1 + hits) / (1 + B), B: B };
  }
  function* intervalSteps(y, v, X, Z, j, opts) {
    var D = prepare(y, v, X, Z), B = opts.B || 999, z = rng(opts.seed === undefined ? 1 : opts.seed), f = maximise(y, v, X, D.Z, null), level = opts.level || 0.95;
    var est = f.a[j], d = [], b, ends = [], dir, lo, hi, i, mid;
    if (Math.abs(est) > 25) return { estimate: est / D.sd[j], lower: null, upper: null, cut: null, level: level };
    for (b = 0; b < B; b++) { d.push(lr(D, draw(f, D, z), j, est, null, f.a).lr); if (b % 20 === 19) yield b + 1; }
    d.sort(function (p, q) { return p - q; });
    var cut = d[Math.min(B - 1, Math.ceil(level * (B + 1)) - 1)];
    var above = function (g) { return lr(D, y, j, g, f).lr > cut; };
    for (dir = -1; dir <= 1; dir += 2) {
      lo = 0; hi = 0.5;
      while (!above(est + dir * hi) && hi < 60) { lo = hi; hi *= 1.6; }
      if (hi >= 60) { ends.push(null); continue; }
      for (i = 0; i < 30; i++) { mid = (lo + hi) / 2; if (above(est + dir * mid)) hi = mid; else lo = mid; }
      ends.push((est + dir * hi) / D.sd[j]);
    }
    return { estimate: est / D.sd[j], lower: ends[0], upper: ends[1], cut: cut, level: level };
  }
  function drain(g) { var r; do { r = g.next(); } while (!r.done); return r.value; }
  return {
    fit: function (y, v, X, Z) { var D = prepare(y, v, X, Z), f = maximise(y, v, X, D.Z, null); var al = f.a.map(function (a, j) { return a / D.sd[j]; }); for (var j = 1; j < al.length; j++) al[0] -= al[j] * D.mean[j]; return { alpha: al, beta: f.b, ll: f.ll }; },
    lr: function (y, v, X, Z, j, value) { var D = prepare(y, v, X, Z); return lr(D, y, j, (value || 0) * D.sd[j]).lr; },
    test: function (y, v, X, Z, j, opts) { return drain(testSteps(y, v, X, Z, j, opts || {})); },
    interval: function (y, v, X, Z, j, opts) { return drain(intervalSteps(y, v, X, Z, j, opts || {})); },
    testSteps: testSteps, intervalSteps: intervalSteps
  };
});
