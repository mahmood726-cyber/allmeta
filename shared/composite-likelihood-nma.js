/* Clean-room equal-tau contrast composite likelihood, Liu et al. (2025),
 * equations (2), Algorithm 1. Written from the paper alone, before the authors' repository was read.
 * y = effect(t2) - effect(t1). See validation/composite-likelihood-nma/README.md.
 * Study-cluster sandwich by default; legacy row scores are an explicit option.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else if (typeof define === 'function' && define.amd) define([], factory);
  else root.AlmCompositeLikelihoodNMA = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var Z95 = 1.959963984540054;
  function fail(s) { throw new RangeError(s); }
  function finite(x) { return typeof x === 'number' && isFinite(x); }
  function zeros(n, m) {
    var a = [], i, j;
    for (i = 0; i < n; i++) { a[i] = []; for (j = 0; j < m; j++) a[i][j] = 0; }
    return a;
  }
  function dot(a, b) { var v = 0, i; for (i = 0; i < a.length; i++) v += a[i] * b[i]; return v; }
  function mv(a, b) { return a.map(function (r) { return dot(r, b); }); }
  function chol(a, semidefinite) {
    var n = a.length, l = zeros(n, n), i, j, k, s, scale = 0;
    for (i = 0; i < n; i++) scale = Math.max(scale, Math.abs(a[i][i]));
    for (i = 0; i < n; i++) for (j = 0; j <= i; j++) {
      s = a[i][j]; for (k = 0; k < j; k++) s -= l[i][k] * l[j][k];
      if (i === j) {
        if (!finite(s) || (semidefinite ? s < -1e-12 * scale : s <= 0)) fail('Information or covariance matrix is numerically singular');
        l[i][j] = Math.sqrt(Math.max(0, s));
      } else if (l[j][j] > 0) l[i][j] = s / l[j][j];
      else if (Math.abs(s) > 1e-12 * scale) fail('Covariance matrix is not positive semidefinite');
    }
    return l;
  }
  function solve(l, b) {
    var n = b.length, y = [], x = [], i, j, s;
    for (i = 0; i < n; i++) { s = b[i]; for (j = 0; j < i; j++) s -= l[i][j] * y[j]; y[i] = s / l[i][i]; }
    for (i = n - 1; i >= 0; i--) { s = y[i]; for (j = i + 1; j < n; j++) s -= l[j][i] * x[j]; x[i] = s / l[i][i]; }
    return x;
  }
  function inverse(l) {
    var n = l.length, a = zeros(n, n), i, j, b, x;
    for (j = 0; j < n; j++) { b = []; for (i = 0; i < n; i++) b[i] = i === j ? 1 : 0; x = solve(l, b); for (i = 0; i < n; i++) a[i][j] = x[i]; }
    return a;
  }
  // Normal upper tail, avoiding subtraction from one in two-sided p-values.
  function tail(z) {
    var x = Math.abs(z) / Math.SQRT2, s, t, k, f;
    if (x < 2.5) {
      s = x; t = x;
      for (k = 1; k < 200; k++) { t *= -x * x / k; s += t / (2 * k + 1); if (Math.abs(t) < 1e-18) break; }
      return Math.max(0, (1 - 2 * s / Math.sqrt(Math.PI)) / 2);
    }
    f = 0; for (k = 80; k >= 1; k--) f = k / 2 / (x + f);
    return Math.exp(-x * x) / (2 * Math.sqrt(Math.PI) * (x + f));
  }
  function summary(estimate, variance) {
    var se = Math.sqrt(Math.max(0, variance)), z = se > 0 ? estimate / se : null;
    var ci = [estimate - Z95 * se, estimate + Z95 * se];
    return { estimate: estimate, se: se, ci: ci, ci95: ci,
      z: z !== null && finite(z) ? z : null, p: se === 0 ? (estimate === 0 ? 1 : 0) : 2 * tail(z) };
  }
  function contrast(result, t1, t2) {
    var a = result.treatments.indexOf(String(t1)), b = result.treatments.indexOf(String(t2)), out;
    if (a < 0 || b < 0) fail('Unknown treatment in contrast');
    out = summary(result.mu[t2] - result.mu[t1], result.V[a][a] + result.V[b][b] - 2 * result.V[a][b]);
    out.t1 = String(t1); out.t2 = String(t2); return out;
  }
  function label(x, what) {
    if ((typeof x !== 'string' && typeof x !== 'number') || String(x).length === 0 || (typeof x === 'number' && !finite(x))) fail('Invalid ' + what);
    return String(x);
  }
  function prepare(rows, opts) {
    if (!Array.isArray(rows) || !rows.length) fail('At least one contrast row is required');
    var names = Object.create(null), studies = Object.create(null), scale = 0;
    var rs = rows.map(function (r) {
      if (!r || !finite(r.se) || r.se <= 0) fail('Each standard error must be finite and positive');
      if (!finite(r.y)) fail('Each effect must be finite');
      var a = label(r.t1, 'treatment'), b = label(r.t2, 'treatment'), st = label(r.study, 'study');
      if (a === b) fail('A row cannot compare a treatment with itself');
      names[a] = names[b] = true; studies[st] = true;
      return { a: a < b ? a : b, b: a < b ? b : a, y: a < b ? r.y : -r.y, se: r.se, study: st };
    });
    var ts = Object.keys(names).sort(), order = ts.slice(), k = ts.length - 1, ref = opts.ref === undefined ? ts[0] : String(opts.ref);
    if (ts.indexOf(ref) < 0) fail('Unknown reference treatment');
    if (opts.treatments !== undefined) {
      if (!Array.isArray(opts.treatments)) fail('Treatments must list every observed treatment once');
      order = opts.treatments.map(function (x) { return label(x, 'treatment'); });
      if (order.length !== ts.length || order.some(function (x, i) { return !names[x] || order.indexOf(x) !== i; })) fail('Treatments must list every observed treatment once');
    }
    if (rs.length < k) fail('Fewer contrast rows than basic parameters');
    var reached = Object.create(null), changed = true; reached[ts[0]] = true;
    while (changed) { changed = false; rs.forEach(function (r) { if ((reached[r.a] || reached[r.b]) && !(reached[r.a] && reached[r.b])) { reached[r.a] = reached[r.b] = true; changed = true; } }); }
    if (Object.keys(reached).length !== ts.length) fail('Treatment network is disconnected');
    rs.sort(function (a, b) { return a.a < b.a ? -1 : a.a > b.a ? 1 : a.b < b.b ? -1 : a.b > b.b ? 1 : a.y - b.y || a.se - b.se || (a.study < b.study ? -1 : a.study > b.study ? 1 : 0); });
    // Subtract a deterministic spanning-tree treatment offset before scaling.
    // y - X offset has the same residual likelihood, but retains small residuals
    // when fitted effects are many orders of magnitude larger than their SEs.
    var offsets = Object.create(null); offsets[ts[0]] = 0;
    while (Object.keys(offsets).length < ts.length) rs.forEach(function (r) {
      if (offsets[r.a] !== undefined && offsets[r.b] === undefined) offsets[r.b] = offsets[r.a] + r.y;
      else if (offsets[r.b] !== undefined && offsets[r.a] === undefined) offsets[r.a] = offsets[r.b] - r.y;
    });
    scale = 0;
    rs.forEach(function (r) {
      r.y -= offsets[r.b] - offsets[r.a];
      if (!finite(r.y) || !finite(offsets[r.a]) || !finite(offsets[r.b])) fail('Effect range exceeds numerical precision');
      scale = Math.max(scale, Math.abs(r.y), r.se);
    });
    rs.forEach(function (r) {
      r.x = []; var j; for (j = 1; j < ts.length; j++) r.x.push((ts[j] === r.b ? 1 : 0) - (ts[j] === r.a ? 1 : 0));
      r.y /= scale; r.s2 = Math.pow(r.se / scale, 2);
      if (!(r.s2 > 0) || !finite(1 / r.s2)) fail('Standard error range exceeds numerical precision');
    });
    return { rows: rs, ts: ts, order: order, ref: ref, k: k, scale: scale, offsets: ts.map(function (t) { return offsets[t]; }), nStudies: Object.keys(studies).length };
  }
  function information(m, tau) {
    var h = zeros(m.k, m.k), v = [], j, k;
    for (j = 0; j < m.k; j++) v[j] = 0;
    m.rows.forEach(function (r) {
      var w = 1 / (r.s2 + tau);
      for (j = 0; j < m.k; j++) { v[j] += w * r.x[j] * r.y; for (k = 0; k < m.k; k++) h[j][k] += w * r.x[j] * r.x[k]; }
    });
    var l = chol(h, false); return { l: l, mu: solve(l, v) };
  }
  function objective(m, tau, reml) {
    // Profile the basic effects at every candidate variance. Holding the old
    // means fixed can trap coordinate descent at a suboptimal zero boundary.
    var val = 0, grad = 0, info = information(m, tau), mu = info.mu, inv, j;
    if (reml) { inv = inverse(info.l); for (j = 0; j < m.k; j++) val += Math.log(info.l[j][j]); }
    m.rows.forEach(function (r) {
      var v = r.s2 + tau, e = r.y - dot(r.x, mu);
      val += 0.5 * (Math.log(v) + e * e / v);
      grad += 0.5 * (1 / v - e * e / (v * v) - (reml ? dot(r.x, mv(inv, r.x)) / (v * v) : 0));
    });
    if (!finite(val) || !finite(grad)) fail('Likelihood exceeds numerical precision');
    return { value: val, gradient: grad };
  }
  // Enumerate stationary minima on a geometric grid, then bisect derivatives.
  // This avoids assuming that a heteroscedastic variance likelihood is unimodal.
  function varianceStep(m, mu, reml) {
    var minS = Infinity, maxE = 0, maxS = 0;
    m.rows.forEach(function (r) { minS = Math.min(minS, r.s2); maxS = Math.max(maxS, r.s2); maxE = Math.max(maxE, Math.pow(r.y - dot(r.x, mu), 2)); });
    var hi = Math.max(maxS, maxE, 1e-12) * (m.rows.length / (m.rows.length - (reml ? m.k : 0)) + 1) * 4;
    var best = 0, bestVal = objective(m, 0, reml).value, left = 0, gl = objective(m, 0, reml).gradient;
    var right = Math.min(minS * 0.0001, hi), gr, lo, up, mid, gm, val, it;
    for (it = 0; objective(m, hi, reml).gradient <= 0 && it < 60; it++) hi *= 2;
    if (it === 60 || !finite(hi)) fail('Could not bracket heterogeneity variance');
    while (left < hi) {
      right = Math.min(right, hi); gr = objective(m, right, reml).gradient;
      if (gl < 0 && gr >= 0) {
        lo = left; up = right;
        for (it = 0; it < 65; it++) { mid = (lo + up) / 2; gm = objective(m, mid, reml).gradient; if (gm < 0) lo = mid; else up = mid; }
        mid = (lo + up) / 2; val = objective(m, mid, reml).value;
        if (val < bestVal) { bestVal = val; best = mid; }
      }
      left = right; gl = gr; right *= 2;
    }
    return best;
  }
  function estimate(m, reml, maxIterations) {
    var tau = 0, next, info, i, converged = false, minS = Infinity;
    m.rows.forEach(function (r) { minS = Math.min(minS, r.s2); });
    if (m.rows.length === m.k) return { tau: 0, info: information(m, 0), converged: true, iterations: 0 };
    for (i = 0; i < maxIterations; i++) {
      info = information(m, tau); next = varianceStep(m, info.mu, reml);
      if (Math.abs(next - tau) <= 1e-12 * (minS + tau)) { converged = true; tau = next; break; }
      tau = next;
    }
    return { tau: tau, info: information(m, tau), converged: converged, iterations: Math.min(i + 1, maxIterations) };
  }
  // Apply a symmetric matrix's inverse power using cyclic Jacobi rotations.
  // B = I - sqrt(W) X H^-1 X' sqrt(W) is symmetric and similar to I - A.
  function inversePowerResidual(b, e, power) {
    var n = b.length, q = zeros(n, n), i, j, k, sweep, off, theta, t, c, s, u, v, value;
    for (i = 0; i < n; i++) q[i][i] = 1;
    for (sweep = 0; sweep < 60; sweep++) {
      off = 0;
      for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) off = Math.max(off, Math.abs(b[i][j]));
      if (off <= 1e-15) break;
      for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
        if (Math.abs(b[i][j]) <= 1e-16) continue;
        theta = (b[j][j] - b[i][i]) / (2 * b[i][j]);
        t = (theta < 0 ? -1 : 1) / (Math.abs(theta) + Math.sqrt(1 + theta * theta));
        c = 1 / Math.sqrt(1 + t * t); s = t * c;
        value = b[i][j]; b[i][i] -= t * value; b[j][j] += t * value;
        b[i][j] = b[j][i] = 0;
        for (k = 0; k < n; k++) {
          if (k !== i && k !== j) {
            u = b[k][i]; v = b[k][j];
            b[k][i] = b[i][k] = c * u - s * v;
            b[k][j] = b[j][k] = s * u + c * v;
          }
          u = q[k][i]; v = q[k][j]; q[k][i] = c * u - s * v; q[k][j] = s * u + c * v;
        }
      }
    }
    if (sweep === 60) fail('Cluster leverage eigensolve did not converge');
    var out = e.map(function () { return 0; });
    for (j = 0; j < n; j++) {
      if (!finite(b[j][j]) || b[j][j] <= 1e-12) fail('Small-sample correction is undefined at cluster leverage one');
      value = 0; for (i = 0; i < n; i++) value += q[i][j] * e[i];
      value *= Math.pow(b[j][j], -power);
      for (i = 0; i < n; i++) out[i] += q[i][j] * value;
    }
    return out;
  }
  function sandwich(m, fit, correct, mode) {
    var inv = inverse(fit.info.l), cov = zeros(m.k, m.k);
    if (mode === 'study') {
      var groups = Object.create(null);
      m.rows.forEach(function (r) { if (!groups[r.study]) groups[r.study] = []; groups[r.study].push(r); });
      Object.keys(groups).sort().forEach(function (id) {
        var rows = groups[id], n = rows.length, b = zeros(n, n), i, j, k;
        var rootW = rows.map(function (r) { return 1 / Math.sqrt(r.s2 + fit.tau); });
        var residual = rows.map(function (r, index) { return (r.y - dot(r.x, fit.info.mu)) * rootW[index]; });
        if (correct !== 'none') {
          var hx = rows.map(function (r) { return mv(inv, r.x); });
          for (i = 0; i < n; i++) for (j = i; j < n; j++) {
            b[i][j] = b[j][i] = (i === j ? 1 : 0) - dot(rows[i].x, hx[j]) * rootW[i] * rootW[j];
          }
          residual = inversePowerResidual(b, residual, correct === 'KC' ? 0.5 : 1);
        }
        // X' sqrt(W) B^-power sqrt(W) e = X' W e*.
        var score = []; for (j = 0; j < m.k; j++) score[j] = 0;
        for (i = 0; i < n; i++) for (j = 0; j < m.k; j++) score[j] += rows[i].x[j] * rootW[i] * residual[i];
        var influence = mv(inv, score);
        for (j = 0; j < m.k; j++) for (k = 0; k < m.k; k++) cov[j][k] += influence[j] * influence[k];
      });
      return cov;
    }
    m.rows.forEach(function (r) {
      var v = r.s2 + fit.tau, a = mv(inv, r.x), h = dot(r.x, a) / v, e = r.y - dot(r.x, fit.info.mu), fac = 1, j, k;
      if (correct !== 'none') {
        if (1 - h <= 1e-12) fail('Small-sample correction is undefined at leverage one');
        fac = Math.pow(1 - h, correct === 'KC' ? -0.5 : -1);
      }
      for (j = 0; j < m.k; j++) for (k = 0; k < m.k; k++) cov[j][k] += a[j] * a[k] * Math.pow(e * fac / v, 2);
    });
    return cov;
  }
  function random(seed) {
    var state = seed >>> 0;
    return function () { state = (1664525 * state + 1013904223) >>> 0; return (state + 0.5) / 4294967296; };
  }
  function ranking(m, fit, cov, opts) {
    var n = m.ts.length, values = [], i, j, d, diff, v, p, low = opts.lowerBetter !== false;
    for (i = 0; i < n; i++) values[i] = 0;
    var means = [0].concat(fit.info.mu).map(function (x, k) { return x + m.offsets[k] / m.scale; }), full = zeros(n, n);
    for (i = 1; i < n; i++) for (j = 1; j < n; j++) full[i][j] = cov[i - 1][j - 1];
    var method = opts.sucra === true ? 'draws' : opts.sucra, count = opts.draws === undefined ? 20000 : opts.draws, seed = opts.seed === undefined ? 2025 : opts.seed;
    if (method === 'analytic') {
      for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
        diff = (means[j] - means[i]) * (low ? 1 : -1); v = Math.max(0, full[i][i] + full[j][j] - 2 * full[i][j]);
        p = v === 0 ? (diff > 0 ? 1 : diff < 0 ? 0 : 0.5) : (diff >= 0 ? 1 - tail(diff / Math.sqrt(v)) : tail(diff / Math.sqrt(v)));
        values[i] += p / (n - 1); values[j] += (1 - p) / (n - 1);
      }
    } else {
      if (method !== 'draws') fail('SUCRA must be analytic or draws');
      if (!finite(count) || count < 1 || count % 1 !== 0 || count > 1000000) fail('Draw count must be an integer from 1 to 1000000');
      if (!finite(seed) || seed % 1 !== 0 || seed < 0 || seed > 4294967295) fail('Seed must be an unsigned 32-bit integer');
      var l = chol(cov, true), rand = random(seed), z, sample, u;
      for (d = 0; d < count; d++) {
        z = []; for (i = 0; i < m.k; i++) z[i] = Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());
        sample = [0].concat(mv(l, z).map(function (x, k) { return x + means[k + 1]; }));
        for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) { diff = (sample[j] - sample[i]) * (low ? 1 : -1); u = diff > 0 ? 1 : diff < 0 ? 0 : 0.5; values[i] += u; values[j] += 1 - u; }
      }
      for (i = 0; i < n; i++) values[i] /= count * (n - 1);
    }
    var result = Object.create(null); m.ts.forEach(function (t, k) { result[t] = values[k]; });
    return { values: result, method: method, seed: method === 'draws' ? seed : null, draws: method === 'draws' ? count : 0, lowerBetter: low };
  }
  function fit(rows, opts) {
    opts = opts || {};
    if (opts.reml !== undefined && typeof opts.reml !== 'boolean') fail('REML must be true or false');
    var correct = opts.correct === undefined ? 'none' : opts.correct, maxIterations = opts.maxIterations === undefined ? 500 : opts.maxIterations;
    var mode = opts.sandwich === undefined ? 'study' : opts.sandwich;
    if (['study', 'row'].indexOf(mode) < 0) fail('Sandwich must be study or row');
    if (['none', 'KC', 'MD'].indexOf(correct) < 0) fail('Correction must be none, KC or MD');
    if (!finite(maxIterations) || maxIterations < 1 || maxIterations % 1 !== 0 || maxIterations > 10000) fail('Maximum iterations must be an integer from 1 to 10000');
    var m = prepare(rows, opts), f = estimate(m, opts.reml !== false, maxIterations), cov = sandwich(m, f, correct, mode);
    var n = m.ts.length, full = zeros(n, n), means = [0].concat(f.info.mu), i, j;
    for (i = 1; i < n; i++) for (j = 1; j < n; j++) full[i][j] = cov[i - 1][j - 1];
    var ri = m.ts.indexOf(m.ref), idx = m.order.map(function (t) { return m.ts.indexOf(t); });
    var out = { treatments: m.order, ref: m.ref, mu: Object.create(null), tau2: f.tau * m.scale * m.scale, V: zeros(n, n), se: Object.create(null), ci95: Object.create(null), contrasts: [], converged: f.converged, iterations: f.iterations, nRows: rows.length, nStudies: m.nStudies, warnings: [] };
    idx.forEach(function (a, k) {
      var t = m.order[k]; out.mu[t] = (means[a] - means[ri]) * m.scale + (m.offsets[a] - m.offsets[ri]);
      idx.forEach(function (b, q) { out.V[k][q] = (full[a][b] - full[a][ri] - full[ri][b] + full[ri][ri]) * m.scale * m.scale; });
      var s = summary(out.mu[t], out.V[k][k]); out.se[t] = s.se; out.ci95[t] = s.ci95;
    });
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) out.contrasts.push(contrast(out, m.order[i], m.order[j]));
    out.sandwich = mode;
    if (mode === 'study' && m.nStudies <= m.k) out.warnings.push('Too few study clusters for reliable full-rank sandwich inference; covariance may be rank deficient.');
    if (mode === 'row' && rows.length > m.nStudies) out.warnings.push('All supplied rows contribute independently. The row-score sandwich omits within-study cross-products and does not ensure dependence-robust inference.');
    if (rows.length === m.k) out.warnings.push('Saturated network: REML heterogeneity is unidentified; tau2 is set to zero and residual sandwich uncertainty is degenerate.');
    if (!f.converged) out.warnings.push('Iteration limit reached; estimates have not converged.');
    if (m.order.some(function (t) { return t !== m.ref && out.se[t] === 0; })) out.warnings.push('Zero sandwich standard error: z is null for degenerate contrasts.');
    if (opts.sucra !== undefined && opts.sucra !== false) { var ranks = ranking(m, f, cov, opts); out.sucra = ranks.values; out.ranking = { method: ranks.method, seed: ranks.seed, draws: ranks.draws, lowerBetter: ranks.lowerBetter }; }
    function check(x) { if (typeof x === 'number' && !finite(x)) fail('Result exceeds numerical precision'); if (x && typeof x === 'object') Object.keys(x).forEach(function (k) { check(x[k]); }); }
    check(out); return out;
  }
  return { fit: fit, contrast: contrast };
}));
