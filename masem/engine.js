/*ENGINE-START*/
// Two-stage SEM meta-analysis (fixed effects), the metaSEM tssem1(method="FEM") + tssem2() path for a confirmatory factor model.
// Stage 1: ML pooled correlation matrix across studies (multigroup normal likelihood, n_i - 1 weights, common R, unit diagonal).
// Stage 2: WLS fit of a CFA to the pooled correlations, weight = inverse stage-1 asymptotic covariance. Error variances are
// 1 - sum(loading^2) (metaSEM diag.constraints = TRUE); factor variances fixed at 1; all factor correlations free.
var MASEM = (function () {
  "use strict";
  function chol(A) { var n = A.length, L = A.map(function (r) { return r.map(function () { return 0; }); });
    for (var i = 0; i < n; i++) for (var j = 0; j <= i; j++) { var s = A[i][j]; for (var k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { if (!(s > 0)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j]; } return L; }
  function logdetInv(A) { var L = chol(A); if (!L) return null; var n = A.length, ld = 0, i, j, k;
    for (i = 0; i < n; i++) ld += 2 * Math.log(L[i][i]);
    var Linv = A.map(function (r) { return r.map(function () { return 0; }); });
    for (j = 0; j < n; j++) { Linv[j][j] = 1 / L[j][j]; for (i = j + 1; i < n; i++) { var s = 0; for (k = j; k < i; k++) s -= L[i][k] * Linv[k][j]; Linv[i][j] = s / L[i][i]; } }
    var inv = A.map(function (r) { return r.map(function () { return 0; }); });
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) { var t = 0; for (k = Math.max(i, j); k < n; k++) t += Linv[k][i] * Linv[k][j]; inv[i][j] = t; }
    return { logdet: ld, inv: inv }; }
  function solve(A, b) { var n = b.length, M = A.map(function (r, i) { return r.concat([b[i]]); }), i, j, k;
    for (i = 0; i < n; i++) { var p = i; for (j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
      if (Math.abs(M[p][i]) < 1e-300) throw new Error("singular matrix"); var t = M[i]; M[i] = M[p]; M[p] = t;
      for (j = i + 1; j < n; j++) { var f = M[j][i] / M[i][i]; for (k = i; k <= n; k++) M[j][k] -= f * M[i][k]; } }
    var x = new Array(n); for (i = n - 1; i >= 0; i--) { var s = M[i][n]; for (j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; } return x; }
  function invert(A) { var n = A.length, cols = []; for (var j = 0; j < n; j++) { var e = new Array(n).fill(0); e[j] = 1; cols.push(solve(A, e)); }
    return A.map(function (_, i) { return cols.map(function (c) { return c[i]; }); }); }
  function pairs(p) { var out = []; for (var j = 0; j < p; j++) for (var i = j + 1; i < p; i++) out.push([i, j]); return out; } // column-wise lower triangle, as R's vechs
  function matFromVec(th, p, idx) { var R = []; for (var i = 0; i < p; i++) { R.push(new Array(p).fill(0)); R[i][i] = 1; }
    idx.forEach(function (ij, k) { R[ij[0]][ij[1]] = th[k]; R[ij[1]][ij[0]] = th[k]; }); return R; }
  // minimise f by BFGS with numerical gradient
  function bfgs(f, x0, opts) { opts = opts || {}; var n = x0.length, x = x0.slice(), H = [], i, j, it;
    for (i = 0; i < n; i++) { H.push(new Array(n).fill(0)); H[i][i] = 1; }
    function grad(x) { var g = new Array(n), h = 1e-6; for (var i = 0; i < n; i++) { var a = x.slice(), b = x.slice(); a[i] += h; b[i] -= h; var fa = f(a), fb = f(b); g[i] = (fa - fb) / (2 * h); } return g; }
    var fx = f(x), g = grad(x);
    for (it = 0; it < (opts.maxit || 500); it++) {
      var d = H.map(function (r) { var s = 0; for (var k = 0; k < n; k++) s -= r[k] * g[k]; return s; });
      var slope = 0; for (i = 0; i < n; i++) slope += d[i] * g[i]; if (slope >= 0) { for (i = 0; i < n; i++) { for (j = 0; j < n; j++) H[i][j] = i === j ? 1 : 0; d = g.map(function (v) { return -v; }); } }
      var t = 1, xn, fn; for (var ls = 0; ls < 60; ls++) { xn = x.map(function (v, k) { return v + t * d[k]; }); fn = f(xn); if (isFinite(fn) && fn <= fx + 1e-4 * t * slope) break; t /= 2; }
      if (!isFinite(fn) || fn > fx) break;
      var gn = grad(xn), s = xn.map(function (v, k) { return v - x[k]; }), y = gn.map(function (v, k) { return v - g[k]; }), sy = 0; for (i = 0; i < n; i++) sy += s[i] * y[i];
      var conv = Math.abs(fx - fn) < 1e-13 * (1 + Math.abs(fx)); x = xn; fx = fn; g = gn; if (conv) break;
      if (sy > 1e-14) { var Hy = H.map(function (r) { var q = 0; for (var k = 0; k < n; k++) q += r[k] * y[k]; return q; }), yHy = 0; for (i = 0; i < n; i++) yHy += y[i] * Hy[i];
        for (i = 0; i < n; i++) for (j = 0; j < n; j++) H[i][j] += (1 + yHy / sy) * s[i] * s[j] / sy - (Hy[i] * s[j] + s[i] * Hy[j]) / sy; } }
    return { x: x, f: fx, iterations: it }; }
  function numHessian(f, x) { var n = x.length, H = [], h = 1e-4, i, j; for (i = 0; i < n; i++) H.push(new Array(n).fill(0)); var f0 = f(x);
    for (i = 0; i < n; i++) for (j = i; j < n; j++) { var v; if (i === j) { var a = x.slice(), b = x.slice(); a[i] += h; b[i] -= h; v = (f(a) - 2 * f0 + f(b)) / (h * h); }
      else { var pp = x.slice(), pm = x.slice(), mp = x.slice(), mm = x.slice(); pp[i] += h; pp[j] += h; pm[i] += h; pm[j] -= h; mp[i] -= h; mp[j] += h; mm[i] -= h; mm[j] -= h; v = (f(pp) - f(pm) - f(mp) + f(mm)) / (4 * h * h); }
      H[i][j] = H[j][i] = v; } return H; }
  // Is x a minimum of f? Half the Newton decrement g'H^-1 g is how far f could still fall (in chi-square units); H must be positive definite.
  function atMinimum(f, x, H) { if (!chol(H)) return false; var g = x.map(function (_, i) { var h = 1e-5, a = x.slice(), b = x.slice(); a[i] += h; b[i] -= h; return (f(a) - f(b)) / (2 * h); });
    var s = solve(H, g), d = 0; g.forEach(function (v, i) { d += v * s[i]; }); return d / 2 < 1e-4; }
  function noFit(stage) { return new Error(stage + " did not converge, so no results are shown"); }
  // studies: [{n, R: p x p}]
  function stage1(studies, opts) { opts = opts || {}; var p = studies[0].R.length, idx = pairs(p); if (studies.length < 2) throw new Error("need at least two studies");
    var K = studies.length, obs = [], Ssub = [], ld = [], off = [], tot = idx.length;
    studies.forEach(function (s, i) { if (s.R.length !== p) throw new Error("study " + (i + 1) + " has a different number of variables"); if (!(s.n > 1)) throw new Error("study " + (i + 1) + " needs n > 1");
      var o = []; for (var a = 0; a < p; a++) if (Number.isFinite(s.R[a][a])) o.push(a); if (o.length < 2) throw new Error("study " + (i + 1) + " needs at least two observed variables");
      var S = o.map(function (a) { return o.map(function (c) { var v = s.R[a][c]; if (!Number.isFinite(v)) throw new Error("study " + (i + 1) + ": a variable is half missing"); return v; }); });
      var r = logdetInv(S); if (!r) throw new Error("study " + (i + 1) + " matrix is not positive definite");
      obs.push(o); Ssub.push(S); ld.push(r.logdet); off.push(tot); tot += o.length; });
    var cnt = idx.map(function () { return 0; }); idx.forEach(function (ij, k) { obs.forEach(function (o) { if (o.indexOf(ij[0]) >= 0 && o.indexOf(ij[1]) >= 0) cnt[k]++; }); });
    cnt.forEach(function (c, k) { if (c === 0) throw new Error("variables " + (idx[k][0] + 1) + " and " + (idx[k][1] + 1) + " are never observed together, so their correlation cannot be pooled"); });
    var dfData = 0; obs.forEach(function (o) { dfData += o.length * (o.length - 1) / 2; });
    // metaSEM tssem1 FEM on correlations: Sigma_i = D_i R D_i with free study-specific SDs D_i (starts at 1), common R.
    function m2ll(par) { var th = par.slice(0, idx.length), R = matFromVec(th, p, idx), F = 0;
      for (var k = 0; k < K; k++) { var o = obs[k], q = o.length, Rs = o.map(function (a) { return o.map(function (c) { return R[a][c]; }); }), c = logdetInv(Rs); if (!c) return 1e300;
        var d = o.map(function (_, j) { return Math.exp(par[off[k] + j]); }), l2 = 0, tr = 0, i, j;
        for (i = 0; i < q; i++) l2 += 2 * Math.log(d[i]);
        for (i = 0; i < q; i++) for (j = 0; j < q; j++) tr += Ssub[k][i][j] * c.inv[j][i] / (d[i] * d[j]);
        F += (studies[k].n - 1) * (c.logdet + l2 + tr - ld[k] - q); } return F; }
    var th0 = idx.map(function (ij) { var a = 0, w = 0; studies.forEach(function (s) { var v = s.R[ij[0]][ij[1]]; if (Number.isFinite(v)) { a += (s.n - 1) * v; w += s.n - 1; } }); return a / w; });
    var par0 = th0.concat(new Array(tot - idx.length).fill(0)), fit = bfgs(m2ll, par0, { maxit: opts.maxit || 3000 });
    for (var nt = 0; nt < (opts.polish === 0 ? 0 : 6); nt++) { // Newton polish: BFGS on a numerical gradient stops about 1e-4 short
      var Hn = numHessian(m2ll, fit.x), gn = fit.x.map(function (_, i) { var h = 1e-5, a = fit.x.slice(), b = fit.x.slice(); a[i] += h; b[i] -= h; return (m2ll(a) - m2ll(b)) / (2 * h); });
      var stp; try { stp = solve(Hn, gn); } catch (e) { break; } var xn = fit.x.map(function (v, i) { return v - stp[i]; }), fn = m2ll(xn); if (!(fn <= fit.f + 1e-9)) break; var mv = Math.max.apply(null, stp.map(Math.abs)); fit = { x: xn, f: fn, iterations: fit.iterations }; if (mv < 1e-9) break; }
    var H = numHessian(m2ll, fit.x); if (!atMinimum(m2ll, fit.x, H)) throw noFit("stage 1"); var Vfull = invert(H), m = idx.length, V = [];
    for (var i2 = 0; i2 < m; i2++) { V.push([]); for (var j2 = 0; j2 < m; j2++) V[i2].push(2 * Vfull[i2][j2]); }
    var rr = fit.x.slice(0, m);
    return { r: rr, acov: V, R: matFromVec(rr, p, idx), chisq: fit.f, df: dfData - idx.length, p: p, k: K, N: studies.reduce(function (a, s) { return a + s.n; }, 0), iterations: fit.iterations }; }
  // Random-effects stage 1 (metaSEM tssem1 REM, RE.type "Diag", acov "weighted"): y_i ~ N(mu, V_i + diag(tau2)), V_i the
  // Olkin-Siotani asymptotic covariance of study i's correlations computed at the n-weighted mean correlation matrix,
  // ML estimates of mu and tau2 by default, which is what tssem1 uses (opts.method = 'REML' gives REML); profile GLS for mu, tau2 = u^2.
  function olkinV(Rb, o, n) { var pr = []; for (var j = 0; j < o.length; j++) for (var i = j + 1; i < o.length; i++) pr.push([o[i], o[j]]);
    function r(a, b) { return Rb[a][b]; }
    return pr.map(function (A) { return pr.map(function (B) { var i = A[0], j = A[1], k = B[0], l = B[1];
      return (0.5 * r(i, j) * r(k, l) * (r(i, k) * r(i, k) + r(i, l) * r(i, l) + r(j, k) * r(j, k) + r(j, l) * r(j, l)) + r(i, k) * r(j, l) + r(i, l) * r(j, k)
        - (r(i, j) * r(i, k) * r(i, l) + r(j, i) * r(j, k) * r(j, l) + r(k, i) * r(k, j) * r(k, l) + r(l, i) * r(l, j) * r(l, k))) / n; }); }); }
  function stage1RE(studies, opts) { var reml = !!(opts && opts.method === 'REML'); var p = studies[0].R.length, idx = pairs(p), m = idx.length, K = studies.length; if (K < 3) throw new Error("random effects needs at least three studies");
    var wsum = [], wR = []; for (var a = 0; a < p; a++) { wsum.push(new Array(p).fill(0)); wR.push(new Array(p).fill(0)); }
    studies.forEach(function (s) { for (var a = 0; a < p; a++) for (var c = 0; c < p; c++) if (Number.isFinite(s.R[a][c])) { wR[a][c] += s.n * s.R[a][c]; wsum[a][c] += s.n; } });
    var Rb = wR.map(function (row, a) { return row.map(function (v, c) { return wsum[a][c] > 0 ? v / wsum[a][c] : NaN; }); });
    var data = studies.map(function (s) { var o = []; for (var a = 0; a < p; a++) if (Number.isFinite(s.R[a][a])) o.push(a); if (o.length < 2) throw new Error("a study needs at least two observed variables");
      var pos = [], y = []; idx.forEach(function (ij, t) { if (o.indexOf(ij[0]) >= 0 && o.indexOf(ij[1]) >= 0) { pos.push(t); y.push(s.R[ij[0]][ij[1]]); } });
      var V = olkinV(Rb, o, s.n); // pairs order: column-wise lower triangle within o, which is the order of pos
      return { pos: pos, y: y, V: V }; });
    function crit(u, wantFit) { var t2 = u.map(function (v) { return v * v; }), XtWX = []; for (var i = 0; i < m; i++) XtWX.push(new Array(m).fill(0)); var XtWy = new Array(m).fill(0), ldS = 0, parts = [];
      for (var k = 0; k < K; k++) { var d = data[k], q = d.pos.length, S = d.V.map(function (row, i) { return row.map(function (v, j) { return v + (i === j ? t2[d.pos[i]] : 0); }); }), c = logdetInv(S); if (!c) return 1e300; ldS += c.logdet; parts.push(c.inv);
        for (var i2 = 0; i2 < q; i2++) { for (var j2 = 0; j2 < q; j2++) { XtWX[d.pos[i2]][d.pos[j2]] += c.inv[i2][j2]; } var sy = 0; for (var j3 = 0; j3 < q; j3++) sy += c.inv[i2][j3] * d.y[j3]; XtWy[d.pos[i2]] += sy; } }
      var mu; try { mu = solve(XtWX, XtWy); } catch (e) { return 1e300; } var rss = 0;
      for (var k2 = 0; k2 < K; k2++) { var d2 = data[k2], q2 = d2.pos.length, e = d2.y.map(function (v, i) { return v - mu[d2.pos[i]]; }); for (var i4 = 0; i4 < q2; i4++) for (var j4 = 0; j4 < q2; j4++) rss += e[i4] * parts[k2][i4][j4] * e[j4]; }
      var ld2 = logdetInv(XtWX); if (!ld2) return 1e300; var val = ldS + (reml ? ld2.logdet : 0) + rss; return wantFit ? { val: val, mu: mu, cov: ld2.inv } : val; }
    var best = null; [0.05, 0.15].forEach(function (u0) { var f = bfgs(crit, new Array(m).fill(u0), { maxit: (opts && opts.maxit) || 800 }); if (!best || f.f < best.f) best = f; });
    for (var nt = 0; nt < (opts && opts.polish === 0 ? 0 : 4); nt++) { var Hn = numHessian(crit, best.x), gn = best.x.map(function (_, i) { var h = 1e-5, a = best.x.slice(), b = best.x.slice(); a[i] += h; b[i] -= h; return (crit(a) - crit(b)) / (2 * h); });
      var stp; try { stp = solve(Hn, gn); } catch (e) { break; } var xn = best.x.map(function (v, i) { return v - stp[i]; }), fn = crit(xn); if (!(fn <= best.f + 1e-9)) break; best = { x: xn, f: fn }; if (Math.max.apply(null, stp.map(Math.abs)) < 1e-8) break; }
    // A tau2 of 0 (u = 0) is a proper boundary solution; there the criterion can be flat in u, so only the other parameters are checked.
    var fr = []; best.x.forEach(function (v, i) { if (Math.abs(v) > 1e-3) fr.push(i); });
    var sub = function (z) { var u = best.x.slice(); fr.forEach(function (i, a) { u[i] = z[a]; }); return crit(u); }, zb = fr.map(function (i) { return best.x[i]; });
    if (!(best.f < 1e299) || (fr.length && !atMinimum(sub, zb, numHessian(sub, zb)))) throw noFit("stage 1");
    var fit = crit(best.x, true);
    return { r: fit.mu, acov: fit.cov, R: matFromVec(fit.mu, p, idx), tau2: best.x.map(function (v) { return v * v; }), p: p, k: K, N: studies.reduce(function (a, s) { return a + s.n; }, 0), criterion: best.f, method: reml ? 'REML' : 'ML', _olkinV: data.map(function (d) { return d.V; }) }; }
  // factors: [{name, vars:[indices]}] each variable on exactly one factor
  // Structural checks, before any fitting; returns which factor each variable belongs to.
  function checkModel(p, factors) { var owner = new Array(p).fill(-1), nf = factors.length;
    factors.forEach(function (f, a) { f.vars.forEach(function (v) { if (owner[v] >= 0) throw new Error("variable loads on two factors"); owner[v] = a; }); });
    if (owner.some(function (o) { return o < 0; })) throw new Error("every variable must load on a factor");
    factors.forEach(function (f) { if (!f.vars.length) throw new Error('factor "' + f.name + '" has no indicators');
      if (f.vars.length === 1) throw new Error('factor "' + f.name + '" has only one indicator, so its loading and its factor correlations cannot be told apart: the model is not identified. Give it at least two indicators (three is safer) or drop it'); });
    if (p * (p - 1) / 2 < p + nf * (nf - 1) / 2) throw new Error("model not identified: more parameters than correlations"); return owner; }
  // opts.names: variable names for messages. Refuses models it cannot estimate; result.warnings lists improper estimates.
  function stage2(s1, factors, opts) { opts = opts || {}; var p = s1.p, idx = pairs(p), nf = factors.length, owner = checkModel(p, factors);
    var nL = p, nPhi = nf * (nf - 1) / 2, ntheta = nL + nPhi, dfm = p * (p - 1) / 2 - ntheta;
    var phiIdx = pairs(nf);
    function implied(th) { var Phi = matFromVec(th.slice(nL), nf, phiIdx), R = []; for (var i = 0; i < p; i++) { R.push(new Array(p).fill(0)); }
      for (i = 0; i < p; i++) for (var j = 0; j < p; j++) R[i][j] = i === j ? 1 : th[i] * th[j] * Phi[owner[i]][owner[j]]; return R; }
    var W = invert(s1.acov);
    function F(th) { var R = implied(th), d = idx.map(function (ij, k) { return s1.r[k] - R[ij[0]][ij[1]]; }), v = 0; for (var i = 0; i < d.length; i++) for (var j = 0; j < d.length; j++) v += d[i] * W[i][j] * d[j]; return v; }
    var th0 = new Array(nL).fill(0.5).concat(new Array(nPhi).fill(0.3)), fit = bfgs(F, th0, { maxit: opts.maxit || 1000 });
    var vn = opts.names || owner.map(function (_, i) { return "variable " + (i + 1); });
    var label = vn.map(function (v, i) { return v + " on " + factors[owner[i]].name; }).concat(phiIdx.map(function (ab) { return factors[ab[1]].name + " with " + factors[ab[0]].name; }));
    // Every parameter is a standardised loading or a correlation, so an SE of 1 or more (or none) means the data do not determine it.
    function undetermined(which) { return new Error("this model cannot be estimated from these data: no usable standard error for " + which + ". A factor with two indicators needs a clearly non-zero correlation with another factor; add indicators or simplify the model"); }
    var H = numHessian(F, fit.x); if (!(fit.f < 1e299) || fit.iterations >= (opts.maxit || 1000)) throw noFit("stage 2"); if (!chol(H)) throw undetermined("one or more parameters (the information matrix is singular)");
    if (!atMinimum(F, fit.x, H)) throw noFit("stage 2");
    var V = invert(H).map(function (r) { return r.map(function (v) { return 2 * v; }); }), big = [], none = []; label.forEach(function (l, i) { var v = V[i][i]; if (v >= 1) big.push(l + " (SE " + Math.sqrt(v).toFixed(2) + ")"); else if (!(v > 0)) none.push(l); });
    if (big.length) throw new Error("refused because a standard error is >= 1 for " + big.concat(none).join(", ") + ", so the estimate carries no information (every parameter here is a standardised loading or correlation). This is a stricter rule than metaSEM, which would print the estimate anyway. A factor with two indicators needs a clearly non-zero correlation with another factor; add indicators or simplify the model");
    if (none.length) throw undetermined(none.join(", "));
    var warnings = []; fit.x.forEach(function (v, i) { if (Math.abs(v) <= 1) return;
      warnings.push(i < nL ? label[i] + ": loading " + v.toFixed(3) + " is beyond 1, which means a negative residual variance (" + (1 - v * v).toFixed(3) + ")" : label[i] + ": factor correlation " + v.toFixed(3) + " is outside -1 to 1"); });
    if (nf > 2 && !fit.x.slice(nL).some(function (v) { return Math.abs(v) > 1; }) && !chol(matFromVec(fit.x.slice(nL), nf, phiIdx))) warnings.push("the factor correlations together are impossible (their matrix is not positive definite)");
    return { theta: fit.x, se: fit.x.map(function (_, i) { return Math.sqrt(V[i][i]); }), chisq: fit.f, df: dfm, nLoadings: nL, owner: owner, implied: implied(fit.x), warnings: warnings }; }
  return { stage1: stage1, stage1RE: stage1RE, _olkinV: olkinV, checkModel: checkModel, stage2: stage2, _chol: chol, _bfgs: bfgs };
})();
/*ENGINE-END*/
