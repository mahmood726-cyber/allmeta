/* shared/multilevel-reml.js — three-level (multilevel) meta-analysis by REML, matching
 * metafor::rma.mv(yi, vi, random = ~ 1 | cluster/unit, method="REML").
 *
 * Effect sizes (level 1, sampling variance v_i) are nested in units (level 2) nested in
 * clusters (level 3). The marginal covariance is block-diagonal by cluster c:
 *     Σ_c = σ²₃·1·1ᵀ + diag(σ²₂ + v_i),
 * i.e. a level-3 (between-cluster) variance σ²₃ shared by all rows in a cluster, plus a
 * level-2 (within-cluster, between-unit) variance σ²₂. μ is GLS; (σ²₂, σ²₃) by REML
 * (Nelder-Mead on √variance from several starts, boundaries included, then Newton steps on the
 * exact gradient with the bounds ≥ 0; boundary candidates are checked explicitly and accepted
 * components are exactly 0). This local optimisation does not guarantee the global optimum
 * for every dataset. Each cluster block is inverted in closed form via
 * Sherman-Morrison (the σ²₃ term is rank-1), so it scales to large clusters.
 *
 * fit(rows) — rows: [{ cluster, y, v }, …]. Returns
 *   { mu, se, sigma2Between (level 3), sigma2Within (level 2), logLik, k, nClusters }.
 * Verified vs metafor on dat.konstantopoulos2011 (multilevel-reml-parity.spec.mjs).
 * No external dependency; no network.
 */
(function (global) {
  "use strict";
  var LOG2PI = Math.log(2 * Math.PI);

  function _byCluster(rows) {
    var map = Object.create(null), order = [];
    rows.forEach(function (r) { var c = String(r.cluster); if (!map[c]) { map[c] = []; order.push(c); } map[c].push({ y: +r.y, v: +r.v }); });
    return order.map(function (c) { return map[c]; });
  }

  // For a cluster block with D_i = σ²₂ + v_i and σ²₃ on the rank-1 term, returns the
  // Sherman-Morrison pieces: S1=Σ1/D, Sy=Σy/D, Syy=Σy²/D, logdetD=ΣlogD, denom=1+σ²₃·S1.
  function _block(grp, s2w, s2b) {
    var S1 = 0, Sy = 0, Syy = 0, logdetD = 0, i;
    for (i = 0; i < grp.length; i++) { var D = s2w + grp[i].v; if (D <= 0) D = 1e-12; var d = 1 / D; S1 += d; Sy += grp[i].y * d; Syy += grp[i].y * grp[i].y * d; logdetD += Math.log(D); }
    var denom = 1 + s2b * S1;
    var mean = Sy / S1, scatter = 0;
    for (i = 0; i < grp.length; i++) { var residual = grp[i].y - mean; scatter += residual * residual / (s2w + grp[i].v); }
    return { S1: S1, Sy: Sy, Syy: Syy, mean: mean, scatter: scatter, logdetD: logdetD, denom: denom, logdet: logdetD + Math.log(denom) };
  }

  // GLS μ across clusters given (σ²₂, σ²₃).
  function _mu(blocks, s2b) {
    var num = 0, den = 0;
    blocks.forEach(function (b) { num += b.Sy / b.denom; den += b.S1 / b.denom; });
    return { mu: num / den, infoMu: den }; // 1'V⁻¹1 summed = den
  }

  // Split the residual into within-block scatter and the block mean offset.
  // Both terms are nonnegative; the expanded Sherman-Morrison subtraction can
  // cancel an entire singleton block when one sampling variance is tiny.
  function _quad(b, mu, s2b) {
    var delta = b.mean - mu;
    return b.scatter + delta * delta * (b.S1 / b.denom);
  }

  function _nelderMead(f, x0, step, maxit) {
    var n = x0.length, simplex = [x0.slice()], fv = [f(x0)], i, j;
    for (i = 0; i < n; i++) { var pt = x0.slice(); pt[i] += step; simplex.push(pt); fv.push(f(pt)); }
    function order() { var idx = fv.map(function (v, k) { return k; }).sort(function (a, b) { return fv[a] - fv[b]; }); simplex = idx.map(function (k) { return simplex[k]; }); fv = idx.map(function (k) { return fv[k]; }); }
    for (var it = 0; it < (maxit || 1200); it++) {
      order();
      var c = new Array(n).fill(0); for (i = 0; i < n; i++) for (j = 0; j < n; j++) c[j] += simplex[i][j] / n;
      var xr = c.map(function (cc, k) { return cc + (cc - simplex[n][k]); }), fr = f(xr);
      if (fr < fv[0]) { var xe = c.map(function (cc, k) { return cc + 2 * (xr[k] - cc); }), fe = f(xe); if (fe < fr) { simplex[n] = xe; fv[n] = fe; } else { simplex[n] = xr; fv[n] = fr; } }
      else if (fr < fv[n - 1]) { simplex[n] = xr; fv[n] = fr; }
      else { var xc = c.map(function (cc, k) { return cc + 0.5 * (simplex[n][k] - cc); }), fc = f(xc);
        if (fc < fv[n]) { simplex[n] = xc; fv[n] = fc; }
        else { for (var s2 = 1; s2 <= n; s2++) { simplex[s2] = simplex[0].map(function (x0v, k) { return x0v + 0.5 * (simplex[s2][k] - x0v); }); fv[s2] = f(simplex[s2]); } } }
    }
    order(); return { x: simplex[0], f: fv[0] };
  }

  function _negLL(clusters, s2w, s2b) {
    var blocks = clusters.map(function (g) { return _block(g, s2w, s2b); });
    var g = _mu(blocks, s2b), mu = g.mu, ll = 0;
    blocks.forEach(function (b) { ll += b.logdet + _quad(b, mu, s2b); });
    ll += Math.log(g.infoMu); // log|X'V⁻¹X| with X=1 ⇒ log(Σ 1'V⁻¹1)
    return { negLL: 0.5 * ll, mu: mu, infoMu: g.infoMu };
  }

  // Exact gradient of 2 x (profiled REML negative log-likelihood) in (s2w, s2b). With
  // d_i = 1/(s2w + v_i), per block S1 = sum d, S2 = sum d^2, r1 = sum (y-mu) d,
  // R2 = sum (y-mu) d^2, RSS2 = sum (y-mu)^2 d^2, denom = 1 + s2b S1:
  //   d/ds2w = sum[S1 - s2b S2/denom - RSS2 + 2 s2b r1 R2/denom - s2b^2 r1^2 S2/denom^2] - (sum S2/denom^2)/info
  //   d/ds2b = sum[S1/denom - r1^2/denom^2] - (sum S1^2/denom^2)/info,   info = sum S1/denom.
  // mu is the GLS mean, whose own derivative drops out (envelope).
  function _gradient(clusters, s2w, s2b) {
    var stats = clusters.map(function (grp) {
      var S1 = 0, S2 = 0, Sy = 0, Sy2 = 0, Syy2 = 0, i;
      for (i = 0; i < grp.length; i++) { var d = 1 / (s2w + grp[i].v); S1 += d; S2 += d * d; Sy += grp[i].y * d; Sy2 += grp[i].y * d * d; Syy2 += grp[i].y * grp[i].y * d * d; }
      return { S1: S1, S2: S2, Sy: Sy, Sy2: Sy2, Syy2: Syy2, denom: 1 + s2b * S1 };
    });
    var num = 0, info = 0;
    stats.forEach(function (b) { num += b.Sy / b.denom; info += b.S1 / b.denom; });
    var mu = num / info, gw = 0, gb = 0, iw = 0, ib = 0;
    stats.forEach(function (b) {
      var r1 = b.Sy - mu * b.S1, R2 = b.Sy2 - mu * b.S2, RSS2 = b.Syy2 - 2 * mu * b.Sy2 + mu * mu * b.S2, dn = b.denom;
      gw += b.S1 - s2b * b.S2 / dn - RSS2 + 2 * s2b * r1 * R2 / dn - s2b * s2b * r1 * r1 * b.S2 / (dn * dn);
      gb += b.S1 / dn - r1 * r1 / (dn * dn);
      iw += b.S2 / (dn * dn); ib += b.S1 * b.S1 / (dn * dn);
    });
    return [gw - iw / info, gb - ib / info];
  }

  // Newton polish on the exact gradient with the bounds s2w >= 0, s2b >= 0 (active set):
  // a component sits at exactly 0 when the likelihood still falls as it leaves 0, as in
  // metafor. `fixed[j]` holds component j at 0 throughout (unidentifiable component).
  function _polish(clusters, x, fixed) {
    var f = function (p) { return _negLL(clusters, p[0], p[1]).negLL; };
    var scale = Math.max(x[0] + x[1], 1e-8), fx, it, j;
    x = x.map(function (v, i) { return fixed[i] ? 0 : Math.max(0, v); });
    // Check each boundary regardless of estimated heterogeneity: large sampling
    // variances can flatten the objective before Nelder-Mead gets near zero, and
    // the Newton Hessian may then be non-positive or numerically unresolved.
    for (j = 0; j < 2; j++) if (!fixed[j]) {
      var x0 = x.slice(); x0[j] = 0;
      if (_gradient(clusters, x0[0], x0[1])[j] >= 0 && f(x0) <= f(x) + 1e-12) x = x0;
    }
    fx = f(x);
    for (it = 0; it < 100; it++) {
      var g = _gradient(clusters, x[0], x[1]);
      var free = [0, 1].filter(function (i) { return !fixed[i] && !(x[i] === 0 && g[i] >= 0); });
      if (!free.length) break;
      // Hessian of the free block by central differences of the exact gradient
      var H = free.map(function (a) {
        var h = Math.max(1e-7 * scale, 1e-5 * x[a]), lo = x.slice(), hi = x.slice();
        hi[a] += h; lo[a] = Math.max(0, lo[a] - h);
        var gh = _gradient(clusters, hi[0], hi[1]), gl = _gradient(clusters, lo[0], lo[1]);
        return free.map(function (b) { return (gh[b] - gl[b]) / (hi[a] - lo[a]); });
      });
      var step;
      if (free.length === 1) step = H[0][0] > 0 ? [g[free[0]] / H[0][0]] : null;
      else {
        var det = H[0][0] * H[1][1] - H[0][1] * H[1][0];
        step = (det > 0 && H[0][0] > 0) ? [(H[1][1] * g[0] - H[0][1] * g[1]) / det, (H[0][0] * g[1] - H[1][0] * g[0]) / det] : null;
      }
      if (!step || !step.every(Number.isFinite)) break;
      var t = 1, moved = false;
      for (var half = 0; half < 50; half++) {
        var xn = x.slice();
        free.forEach(function (a, i) { xn[a] = Math.max(0, x[a] - t * step[i]); });
        var fn = f(xn);
        if (fn <= fx + 1e-14 * (1 + Math.abs(fx))) {
          moved = xn.some(function (v, i) { return Math.abs(v - x[i]) > 1e-15 * (scale + Math.abs(x[i])); });
          x = xn; fx = fn; break;
        }
        t /= 2;
      }
      if (!moved) break;
    }
    return x;
  }

  function fit(rows, opts) {
    opts = opts || {};
    // Remove the common effect location before squared block sums and the warm
    // start; otherwise the residual quadratic subtracts large, nearly equal terms.
    // The unary + turns null, "", " " and true into 0 or 1: a missing effect was fitted as an effect of 0.
    function num(v) { return typeof v === "number" ? v : (typeof v === "string" && v.trim() !== "" ? Number(v) : NaN); }
    for (var q0 = 0; q0 < rows.length; q0++) {
      if (!isFinite(num(rows[q0].y)) || !isFinite(num(rows[q0].v)))
        throw new RangeError("multilevel row " + (q0 + 1) + ": the effect and its sampling variance must be numbers (missing or non-numeric value)");
    }
    var offset = rows.length ? num(rows[0].y) : 0;
    rows = rows.map(function (r) { return { cluster: r.cluster, y: num(r.y) - offset, v: num(r.v) }; });
    var clusters = _byCluster(rows), k = rows.length, nC = clusters.length;
    // warm start: total heterogeneity ~ DL, split half/half between levels.
    var sw = 0, swy = 0, i; for (i = 0; i < k; i++) { var w = 1 / rows[i].v; sw += w; swy += w * rows[i].y; }
    var mu0 = swy / sw, Q = 0; for (i = 0; i < k; i++) Q += (1 / rows[i].v) * (rows[i].y - mu0) * (rows[i].y - mu0);
    var t0 = Math.max(0.01, (Q - (k - 1)) / sw);
    // parameterise by sqrt(variance) to keep ≥ 0.
    var obj = function (p) { return _negLL(clusters, p[0] * p[0], p[1] * p[1]).negLL; };
    var start = [Math.sqrt(t0 / 2), Math.sqrt(t0 / 2)];
    var opt = _nelderMead(obj, start, Math.sqrt(t0) / 2 || 0.1, 1500);
    // The restricted likelihood can have several maxima (a very imprecise outlying effect makes the DL start tiny):
    // also start from the spread of the raw effects, all at one level or split, and keep the best.
    var ym = 0, vy = 0; for (i = 0; i < k; i++) ym += rows[i].y / k; for (i = 0; i < k; i++) vy += (rows[i].y - ym) * (rows[i].y - ym) / Math.max(1, k - 1);
    var sy = Math.sqrt(vy);
    if (sy > 0) [[sy, sy / 10], [sy / 10, sy], [sy, sy]].forEach(function (st) {
      var alt = _nelderMead(obj, st, sy / 4, 300);
      if (alt.f < opt.f - 1e-6) opt = alt;
    });
    opt = _nelderMead(obj, opt.x, 0.01, 1000);
    // A single interior start can miss a better boundary (even with one repeated
    // cluster). Fit both axes explicitly, include the origin, then restart the
    // unrestricted fit from each boundary to check competing interior basins.
    var candidates = [{ x: [0, 0], f: obj([0, 0]) }], starts = [opt];
    [0, 1].forEach(function (axis) {
      var point = function (x) { var p = [0, 0]; p[axis] = x[0]; return p; };
      var edge = _nelderMead(function (x) { return obj(point(x)); }, [Math.sqrt(t0)], Math.sqrt(t0) / 2, 1500);
      var p = point(edge.x);
      candidates.push({ x: p, f: edge.f });
      starts.push(_nelderMead(obj, p, Math.sqrt(t0) / 2, 1500));
    });
    candidates = candidates.concat(starts);
    opt = candidates[0];
    candidates.forEach(function (candidate) {
      // Prefer an exact zero boundary over roundoff-equivalent interior fits.
      if (candidate.f < opt.f - 1e-12) opt = candidate;
    });
    // One cluster: the between-cluster variance adds the same constant to every covariance,
    // which REML cannot separate from the mean, so it is fixed at 0 (as metafor: "Single-level
    // factor(s) found in 'random' argument. Corresponding 'sigma2' value(s) fixed to 0.").
    var betweenFixed = nC === 1;
    if (betweenFixed) {
      var one = _nelderMead(function (q) { return _negLL(clusters, q[0] * q[0], 0).negLL; }, [Math.sqrt(t0)], Math.sqrt(t0) / 2 || 0.1, 600);
      opt = { x: [one.x[0], 0] };
    }
    var polished = _polish(clusters, [opt.x[0] * opt.x[0], opt.x[1] * opt.x[1]], [false, betweenFixed]);
    var s2w = polished[0], s2b = polished[1];
    var fin = _negLL(clusters, s2w, s2b);
    var se = Math.sqrt(1 / fin.infoMu);
    var N = k, p = 1;
    // REML logLik: −½[(N−p)log2π + log|V| + RSS + log|X'V⁻¹X|] + ½log|X'X|, X=1 ⇒ |X'X|=N.
    var logLik = -fin.negLL - 0.5 * (N - p) * LOG2PI + 0.5 * Math.log(N);
    var mu = fin.mu + offset;
    return { mu: mu, se: se, sigma2Between: s2b, sigma2Within: s2w, logLik: logLik, k: k, nClusters: nC, betweenFixed: betweenFixed,
      ciLo: mu - 1.959963984540054 * se, ciHi: mu + 1.959963984540054 * se };
  }

  var api = { fit: fit };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmMultilevelREML = api;
})(typeof window !== "undefined" ? window : globalThis);
