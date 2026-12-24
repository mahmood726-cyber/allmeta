/* multivariate-ma/kept-fit.js — size of what complete-case analysis leaves out. No DOM.
 *
 * The page fits only studies that report both outcomes. mvmeta and mixmeta keep a study that reports one outcome and
 * use that outcome. This file fits that "study kept" model (same bivariate random-effects model, unstructured
 * between-study covariance, REML) for ONE purpose: the note under the list of omitted rows states how far the
 * pooled estimates would move on the user's own data. Nothing here feeds the page's results.
 *
 * Model: y_i (the reported outcomes of study i) ~ N(X_i mu, S_i + G restricted to those outcomes).
 * Restricted deviance: sum log|Sigma_i| + log|sum X_i' Sigma_i^-1 X_i| + residual sum of squares.
 * G = L L' with L lower triangular (3 free values), maximised by Nelder-Mead from several starts.
 * Safeguards: the result is reported only if (1) the two best starts agree, and (2) the same routine, run on the
 * complete rows alone, reproduces the page's own pooled estimates (`check`). Otherwise status is "unstable".
 * Checked against mvmeta 1.0.3 and mixmeta 1.2.2 (R 4.5.1 under webR): see tests/rbug-mixmeta-...-note.cjs.
 */
(function (g) {
  'use strict';
  // rows: [{ y: [y1, y2], v: [v1, v2], cov }] complete; partial: [{ j: 0 | 1, y, v }] one reported outcome
  function deviance(th, rows, partial) {
    var a = th[0], b = th[1], c = th[2], g11 = a * a, g12 = a * b, g22 = b * b + c * c;
    var A11 = 0, A12 = 0, A22 = 0, b1 = 0, b2 = 0, yy = 0, ld = 0, i, r;
    for (i = 0; i < rows.length; i++) {
      r = rows[i];
      var s11 = r.v[0] + g11, s12 = r.cov + g12, s22 = r.v[1] + g22, det = s11 * s22 - s12 * s12;
      if (!(det > 0) || !(s11 > 0)) return Infinity;
      var w11 = s22 / det, w12 = -s12 / det, w22 = s11 / det, y1 = r.y[0], y2 = r.y[1];
      ld += Math.log(det); A11 += w11; A12 += w12; A22 += w22;
      b1 += w11 * y1 + w12 * y2; b2 += w12 * y1 + w22 * y2; yy += w11 * y1 * y1 + 2 * w12 * y1 * y2 + w22 * y2 * y2;
    }
    for (i = 0; i < partial.length; i++) {
      r = partial[i];
      var s = r.v + (r.j === 0 ? g11 : g22);
      if (!(s > 0)) return Infinity;
      ld += Math.log(s); yy += r.y * r.y / s;
      if (r.j === 0) { A11 += 1 / s; b1 += r.y / s; } else { A22 += 1 / s; b2 += r.y / s; }
    }
    var dA = A11 * A22 - A12 * A12;
    if (!(dA > 0)) return Infinity;
    var m1 = (A22 * b1 - A12 * b2) / dA, m2 = (A11 * b2 - A12 * b1) / dA;
    return { dev: ld + Math.log(dA) + yy - (b1 * m1 + b2 * m2), mu: [m1, m2], se: [Math.sqrt(A22 / dA), Math.sqrt(A11 / dA)], G: [[g11, g12], [g12, g22]] };
  }
  function nelderMead(f, x0, step) {
    var n = x0.length, pts = [x0.slice()], vals, i, j, it;
    for (i = 0; i < n; i++) { var p = x0.slice(); p[i] += step; pts.push(p); }
    vals = pts.map(f);
    for (it = 0; it < 4000; it++) {
      var ord = vals.map(function (v, k) { return k; }).sort(function (p1, p2) { return vals[p1] - vals[p2]; });
      pts = ord.map(function (k) { return pts[k]; }); vals = ord.map(function (k) { return vals[k]; });
      if (Math.abs(vals[n] - vals[0]) <= 1e-14 * (1 + Math.abs(vals[0]))) { var spread = 0; for (j = 0; j < n; j++) spread = Math.max(spread, Math.abs(pts[n][j] - pts[0][j])); if (spread <= 1e-10 * step) break; }
      var cen = new Array(n).fill(0); for (i = 0; i < n; i++) for (j = 0; j < n; j++) cen[j] += pts[i][j] / n;
      var at = function (t) { return cen.map(function (cv, k) { return cv + t * (pts[n][k] - cv); }); };
      var xr = at(-1), fr = f(xr);
      if (fr < vals[0]) { var xe = at(-2), fe = f(xe); if (fe < fr) { pts[n] = xe; vals[n] = fe; } else { pts[n] = xr; vals[n] = fr; } }
      else if (fr < vals[n - 1]) { pts[n] = xr; vals[n] = fr; }
      else {
        var xc = at(fr < vals[n] ? -0.5 : 0.5), fc = f(xc);
        if (fc < Math.min(fr, vals[n])) { pts[n] = xc; vals[n] = fc; }
        else for (i = 1; i <= n; i++) { pts[i] = pts[i].map(function (v, k) { return pts[0][k] + 0.5 * (v - pts[0][k]); }); vals[i] = f(pts[i]); }
      }
    }
    return { x: pts[0], value: vals[0] };
  }
  function maximise(rows, partial) {
    var ys = [[], []], vs = [];
    rows.forEach(function (r) { ys[0].push(r.y[0]); ys[1].push(r.y[1]); vs.push(r.v[0], r.v[1]); });
    partial.forEach(function (r) { ys[r.j].push(r.y); vs.push(r.v); });
    var sd = ys.map(function (a) { var m = 0, s = 0; a.forEach(function (x) { m += x / a.length; }); a.forEach(function (x) { s += (x - m) * (x - m); }); return Math.sqrt(s / Math.max(a.length - 1, 1)); });
    var typ = Math.sqrt(vs.reduce(function (a, x) { return a + x; }, 0) / vs.length), sc = [Math.max(sd[0], typ, 1e-12), Math.max(sd[1], typ, 1e-12)];
    var f = function (th) { var d = deviance(th, rows, partial); return d === Infinity || !isFinite(d.dev) ? Infinity : d.dev; };
    var fits = [];
    [[1, 0], [1, 0.7], [1, -0.7], [0.3, 0], [3, 0.4], [0.05, 0]].forEach(function (st) {
      var m = st[0], rho = st[1], x0 = [m * sc[0], m * sc[1] * rho, m * sc[1] * Math.sqrt(1 - rho * rho)], step = 0.5 * Math.max(sc[0], sc[1]), r = nelderMead(f, x0, step), k;
      for (k = 0; k < 6; k++) { var r2 = nelderMead(f, r.x, step * Math.pow(0.3, k + 1)); if (!(r2.value < r.value - 1e-13 * (1 + Math.abs(r.value)))) { r = r2.value <= r.value ? r2 : r; break; } r = r2; }
      if (isFinite(r.value)) fits.push(r);
    });
    fits.sort(function (p1, p2) { return p1.value - p2.value; });
    return fits;
  }
  /* fit(rows, partial, check): check = { mu: [..], muSE: [..] } is the page's own fit of the complete rows. */
  function fit(rows, partial, check) {
    try {
      if (!partial || !partial.length || !rows || rows.length < 2) return { status: 'not applicable' };
      var fits = maximise(rows, partial);
      if (fits.length < 2) return { status: 'unstable', reason: 'the likelihood could not be evaluated' };
      var best = deviance(fits[0].x, rows, partial), second = deviance(fits[1].x, rows, partial), j;
      var tolDev = 1e-7 * (1 + Math.abs(best.dev));
      if (Math.abs(second.dev - best.dev) > tolDev) return { status: 'unstable', reason: 'the two best starting points do not agree' };
      for (j = 0; j < 2; j++) if (Math.abs(second.mu[j] - best.mu[j]) > 1e-4 * best.se[j]) return { status: 'unstable', reason: 'the pooled estimates are not determined to four digits' };
      if (check) {
        var cc = maximise(rows, []), own = cc.length ? deviance(cc[0].x, rows, []) : null;
        if (!own) return { status: 'unstable', reason: 'the complete-case check could not be run' };
        for (j = 0; j < 2; j++) if (Math.abs(own.mu[j] - check.mu[j]) > 1e-4 * check.muSE[j] || Math.abs(own.se[j] - check.muSE[j]) > 1e-3 * check.muSE[j])
          return { status: 'unstable', reason: 'the routine does not reproduce the page fit on the complete rows' };
      }
      return { status: 'ok', mu: best.mu, muSE: best.se, G: best.G, deviance: best.dev, k: rows.length + partial.length, kept: partial.length };
    } catch (e) { return { status: 'unstable', reason: e.message }; }
  }
  var api = { fit: fit, _deviance: deviance };
  g.AlmMvKept = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
