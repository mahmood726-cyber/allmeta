/* pubbias-tests/clustered-selection.js -- one-step selection model for studies that contribute several effects.
 * Pustejovsky and colleagues 2026, Research Synthesis Methods, doi:10.1017/rsm.2026.10117 (R package metaselection):
 *   y_i ~ N(b, s_i^2 + tau^2) before selection; effects with one-sided p > 0.025 are reported lambda times as often.
 * Penalised marginal likelihood treats effects as independent for the estimate only; uncertainty allows for clusters:
 *   robust     sandwich covariance summed by cluster, normal quantiles
 *   bootstrap  two-stage: resample clusters, then effects within them; percentile interval
 * Penalties are metaselection's defaults (chosen for standardised mean differences):
 *   -b^4/16;  g/2 - 5 exp(g/2) with g = log tau^2;  -(z - log 0.5)^4/54 with z = log lambda.
 * Pure functions, no DOM. rows: [{ cluster, yi, vi }]. Positive effects are the favoured direction; opts.less flips it.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AlmClusteredSelection = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  var CRIT = 1.959963984540054, LH = Math.log(0.5);
  function dnorm(x) { return 0.3989422804014327 * Math.exp(-0.5 * x * x); }
  // Normal distribution function (Hart 1968 as given by West 2005; about 1e-15).
  function pnorm(x) {
    var z = Math.abs(x), e, b, c;
    if (z > 37) c = 0;
    else {
      e = Math.exp(-z * z / 2);
      if (z < 7.07106781186547) {
        b = ((((((3.52624965998911e-2 * z + 0.700383064443688) * z + 6.37396220353165) * z + 33.912866078383) * z + 112.079291497871) * z + 221.213596169931) * z + 220.206867912376);
        c = e * b / (((((((8.83883476483184e-2 * z + 1.75566716318264) * z + 16.064177579207) * z + 86.7807322029461) * z + 296.564248779674) * z + 637.333633378831) * z + 793.826512519948) * z + 440.413735824752);
      } else { b = z + 0.65; b = z + 4 / b; b = z + 3 / b; b = z + 2 / b; b = z + 1 / b; c = e / b / 2.506628274631; }
    }
    return x > 0 ? 1 - c : c;
  }
  function solve3(H, g) {                                                       // solves H x = g by elimination with pivoting
    var A = H.map(function (r, i) { return r.concat(g[i]); }), i, j, k, m, t;
    for (i = 0; i < 3; i++) {
      m = i; for (j = i + 1; j < 3; j++) if (Math.abs(A[j][i]) > Math.abs(A[m][i])) m = j;
      if (!(Math.abs(A[m][i]) > 1e-14)) return null;
      t = A[i]; A[i] = A[m]; A[m] = t;
      for (j = 0; j < 3; j++) if (j !== i) { t = A[j][i] / A[i][i]; for (k = i; k < 4; k++) A[j][k] -= t * A[i][k]; }
    }
    return [A[0][3] / A[0][0], A[1][3] / A[1][1], A[2][3] / A[2][2]];
  }
  // Penalised log-likelihood and gradient at th = [b, g, z]; w: weights. each(i, s) receives the score of effect i.
  function evalAt(d, w, th, grad, each) {
    var b = th[0], t2 = Math.exp(th[1]), lam = Math.exp(th[2]), ll = 0, g0 = 0, g1 = 0, g2 = 0, i;
    for (i = 0; i < d.y.length; i++) {
      if (!w[i]) continue;
      var eta = d.v[i] + t2, sd = Math.sqrt(eta), r = d.y[i] - b, u = (d.c[i] - b) / sd, B = pnorm(u), A = 1 + (lam - 1) * B;
      ll += w[i] * ((d.ns[i] ? th[2] : 0) - r * r / (2 * eta) - 0.5 * Math.log(eta) - Math.log(A));
      if (!grad) continue;
      var f = dnorm(u), s0 = r / eta + (lam - 1) * f / sd / A;
      var s1 = t2 * (r * r / (2 * eta * eta) - 1 / (2 * eta) + (lam - 1) * f * u / (2 * eta) / A), s2 = (d.ns[i] ? 1 : 0) - lam * B / A;
      g0 += w[i] * s0; g1 += w[i] * s1; g2 += w[i] * s2;
      if (each) each(i, s0, s1, s2);
    }
    var h = Math.exp(th[1] / 2), q = th[2] - LH;
    if (grad) { grad[0] = g0 - b * b * b / 4; grad[1] = g1 + 0.5 - 2.5 * h; grad[2] = g2 - 4 * q * q * q / 54; }
    return ll - b * b * b * b / 16 + th[1] / 2 - 5 * h - q * q * q * q / 54;
  }
  function hessian(d, w, th) {                                                  // central differences of the gradient
    var H = [[], [], []], j, k, h = 1e-4, a = [0, 0, 0], b = [0, 0, 0];
    for (j = 0; j < 3; j++) {
      var p = th.slice(), m = th.slice(); p[j] += h; m[j] -= h;
      evalAt(d, w, p, a); evalAt(d, w, m, b);
      for (k = 0; k < 3; k++) H[k][j] = (a[k] - b[k]) / (2 * h);
    }
    for (j = 0; j < 3; j++) for (k = 0; k < j; k++) H[j][k] = H[k][j] = (H[j][k] + H[k][j]) / 2;
    return H;
  }
  function climb(d, w, th) {
    var g = [0, 0, 0], ll = evalAt(d, w, th, g), it, mu = 1e-3, H, st, nx, l2, tries;
    for (it = 0; it < 100; it++) {
      if (Math.max(Math.abs(g[0]), Math.abs(g[1]), Math.abs(g[2])) < 1e-7) return { th: th, ll: ll, ok: true };
      H = hessian(d, w, th);
      for (tries = 0; tries < 25; tries++) {
        st = solve3(H.map(function (r, i) { return r.map(function (x, j) { return -x + (i === j ? mu * (Math.abs(H[i][i]) + 1) : 0); }); }), g);
        if (st) {
          var mx = Math.max(Math.abs(st[0]), Math.abs(st[1]), Math.abs(st[2])); if (mx > 1.5) st = st.map(function (x) { return x * 1.5 / mx; });
          nx = th.map(function (x, i) { return x + st[i]; }); l2 = evalAt(d, w, nx, null);
          if (l2 >= ll - 1e-12 * Math.abs(ll)) { mu = Math.max(mu / 10, 1e-12); break; }
        }
        mu = Math.max(mu * 10, 1e-6); nx = null;
      }
      if (!nx) break;
      var small = Math.max(Math.abs(nx[0] - th[0]), Math.abs(nx[1] - th[1]), Math.abs(nx[2] - th[2])) < 1e-9;
      th = nx; ll = evalAt(d, w, th, g);
      if (small) return { th: th, ll: ll, ok: true };
    }
    return { th: th, ll: ll, ok: Math.max(Math.abs(g[0]), Math.abs(g[1]), Math.abs(g[2])) < 1e-4 };
  }
  function maximise(d, w, starts) {
    var best = null;
    starts.forEach(function (s) { var f = climb(d, w, s); if (f.ok && (!best || f.ll > best.ll)) best = f; });
    return best;
  }
  function prepare(rows, opts) {
    var sg = opts && opts.less ? -1 : 1, ids = new Map();
    if (rows.some(function (r) { return !isFinite(r.yi) || !(r.vi > 0) || !isFinite(r.vi); })) throw new Error('Every effect needs a finite value and a positive variance.');
    rows.forEach(function (r, i) { if (!ids.has(r.cluster)) ids.set(r.cluster, []); ids.get(r.cluster).push(i); });
    if (ids.size < 5) throw new Error('At least 5 clusters are needed.');
    var d = { y: rows.map(function (r) { return sg * r.yi; }), v: rows.map(function (r) { return r.vi; }), cl: Array.from(ids.values()), sg: sg };
    d.c = d.v.map(function (v) { return CRIT * Math.sqrt(v); });
    d.ns = d.y.map(function (y, i) { return y <= d.c[i]; });
    var ns = d.ns.filter(Boolean).length;
    if (!ns || ns === rows.length) throw new Error('The model needs both significant and non-significant effects (one-sided p of 0.025); all are ' + (ns ? 'non-significant' : 'significant') + '.');
    return d;
  }
  function mean(a) { return a.reduce(function (s, x) { return s + x; }, 0) / a.length; }
  function fit(rows, opts) {
    var d = prepare(rows, opts), w = d.y.map(function () { return 1; }), m = mean(d.y);
    var f = maximise(d, w, [[m, -3, LH], [m / 2, -4, -1.5], [m, -1.5, 0.3], [0, -3, -2.5]]);
    if (!f) throw new Error('The selection model did not converge.');
    var S = d.cl.map(function () { return [0, 0, 0]; }), of = []; d.cl.forEach(function (c, j) { c.forEach(function (i) { of[i] = j; }); });
    evalAt(d, w, f.th, [0, 0, 0], function (i, a, b, c) { var s = S[of[i]]; s[0] += a; s[1] += b; s[2] += c; });
    var H = hessian(d, w, f.th), M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], cols = [0, 1, 2].map(function (j) { return solve3(H, [0, 1, 2].map(function (i) { return i === j ? 1 : 0; })); });
    if (cols.some(function (c) { return !c; })) throw new Error('The information matrix is singular.');
    S.forEach(function (s) { for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) M[i][j] += s[i] * s[j]; });
    var se = cols.map(function (c) { var q = 0; for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) q += c[i] * M[i][j] * c[j]; return Math.sqrt(q); });
    return { d: d, th: f.th, se: se, k: rows.length, m: d.cl.length, mean: d.sg * f.th[0], tau2: Math.exp(f.th[1]), lambda: Math.exp(f.th[2]),
      robust: { mean: [d.sg * f.th[0] - CRIT * se[0], d.sg * f.th[0] + CRIT * se[0]], lambda: [Math.exp(f.th[2] - CRIT * se[2]), Math.exp(f.th[2] + CRIT * se[2])] } };
  }
  function rng(seed) {
    var s = seed | 0;
    return function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function quantile(a, p) { var h = (a.length - 1) * p, i = Math.floor(h); return a[i] + (h - i) * ((i + 1 < a.length ? a[i + 1] : a[i]) - a[i]); }
  // Generator: yields the number of finished draws every 20 draws, returns the fit with percentile intervals.
  function* bootstrapSteps(rows, opts) {
    var f = fit(rows, opts), d = f.d, B = (opts && opts.draws) || 999, u = rng(opts && opts.seed !== undefined ? opts.seed : 1), b, est = [], lam = [], t2 = [], failed = 0, m = d.cl.length;
    for (b = 0; b < B; b++) {
      var w = d.y.map(function () { return 0; });
      for (var j = 0; j < m; j++) { var c = d.cl[Math.floor(u() * m)]; for (var i = 0; i < c.length; i++) w[c[Math.floor(u() * c.length)]]++; }
      var g = maximise(d, w, [f.th]) || maximise(d, w, [[f.th[0] / 2, -3, LH], [f.th[0], -5, -2]]);
      if (g) { est.push(d.sg * g.th[0]); t2.push(Math.exp(g.th[1])); lam.push(Math.exp(g.th[2])); } else failed++;
      if (b % 20 === 19) yield b + 1;
    }
    function ci(a) { a.sort(function (x, y) { return x - y; }); return [quantile(a, 0.025), quantile(a, 0.975)]; }
    f.bootstrap = { mean: ci(est), tau2: ci(t2), lambda: ci(lam), draws: B, failed: failed };
    return f;
  }
  return { fit: fit, bootstrapSteps: bootstrapSteps, pnorm: pnorm,
    bootstrap: function (rows, opts) { var g = bootstrapSteps(rows, opts), r; do { r = g.next(); } while (!r.done); return r.value; } };
});
