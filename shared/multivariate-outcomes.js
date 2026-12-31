/* shared/multivariate-outcomes.js - random-effects multivariate meta-analysis of p >= 2 correlated outcomes.
 *
 * Model (Jackson, Riley & White 2011, Stat Med 30:2481-2498):
 *   y_i (outcomes reported by study i) ~ N( A_i mu , S_i + A_i Sigma A_i' )
 * S_i: known within-study covariance of the reported outcomes; A_i: rows of the p x p identity for those outcomes
 * (studies may report any non-empty subset); mu: p pooled effects; Sigma: unstructured between-study covariance,
 * parameterised as Sigma = L L' with L lower triangular and unconstrained, so every candidate is positive
 * semi-definite and a rank-deficient (boundary) Sigma can be reached. Estimation by REML (default) or ML:
 *   -2 l_R = sum_i log|V_i| + log|sum_i A_i' W_i A_i| + sum_i r_i' W_i r_i  (+ constants), W_i = V_i^-1,
 * minimised by BFGS with the analytic gradient and a damped Newton polish, from several starts.
 * Log-likelihoods are reported with metafor's constants (rma.mv, REMLf = TRUE).
 *
 * Reported per outcome j: mu_j, SE, z CI, between-study SD tau_j, the t(k_j - 1) prediction interval
 * mu_j +/- qt(.975, k_j - 1) sqrt(tau_j^2 + SE_j^2) (k_j = studies reporting j), and the borrowing-of-strength
 * statistic BoS_j = 100 (1 - Var_mv(mu_j) / Var_uv(mu_j)) with Var_uv = 1 / sum_{i reports j} 1/(S_i,jj + Sigma_jj)
 * (Jackson, White, Price, Copas & Riley 2017, Stat Methods Med Res 26:2853-2868, eq. 5). Per pair: the
 * between-study correlation, or "not identified" when no study reports both outcomes or a between-study SD is ~0.
 *
 * Unknown within-study correlations:
 *   - fitRiley: the overall-correlation model of Riley, Thompson & Abrams 2008 (Biostatistics 9:172-186),
 *     extended to p outcomes: Cov(y_ij, y_il) = R_jl sqrt((s_ij^2 + psi_j^2)(s_il^2 + psi_l^2)), R a correlation
 *     matrix (unit-diagonal Cholesky rows), REML.
 *   - sensitivity: refit with a common within-study correlation over a user-supplied grid.
 *
 * Refusals (with a reason, never a number): p < 2; an outcome reported by fewer than 2 studies; a study whose
 * within-study covariance is not positive definite or has a missing entry; non-finite input.
 */
(function (global) {
  "use strict";

  var Stats = (typeof module !== "undefined" && module.exports && typeof require === "function")
    ? require("./stats-qt.js") : global.AlmStats;
  var Z975 = 1.959963984540054;
  var LOG2PI = Math.log(2 * Math.PI);

  // ---------------- small dense linear algebra ----------------
  function zeros(n, m) { var A = []; for (var i = 0; i < n; i++) { A.push(new Array(m === undefined ? n : m).fill(0)); } return A; }
  function chol(M) {                       // lower Cholesky; null if not PD
    var n = M.length, L = zeros(n), i, j, k, s;
    for (j = 0; j < n; j++) {
      s = M[j][j]; for (k = 0; k < j; k++) s -= L[j][k] * L[j][k];
      if (!(s > 0) || !Number.isFinite(s)) return null;
      L[j][j] = Math.sqrt(s);
      for (i = j + 1; i < n; i++) { s = M[i][j]; for (k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = s / L[j][j]; }
    }
    return L;
  }
  function cholInv(L) {                    // (L L')^-1
    var n = L.length, Li = zeros(n), i, j, k, s, R = zeros(n);
    for (i = 0; i < n; i++) {
      Li[i][i] = 1 / L[i][i];
      for (j = 0; j < i; j++) { s = 0; for (k = j; k < i; k++) s -= L[i][k] * Li[k][j]; Li[i][j] = s / L[i][i]; }
    }
    for (i = 0; i < n; i++) for (j = 0; j <= i; j++) { s = 0; for (k = i; k < n; k++) s += Li[k][i] * Li[k][j]; R[i][j] = s; R[j][i] = s; }
    return R;
  }
  function logdetChol(L) { var s = 0; for (var i = 0; i < L.length; i++) s += 2 * Math.log(L[i][i]); return s; }
  function jacobiEigen(M) {                // symmetric eigenvalues (descending) and vectors (columns)
    var n = M.length, A = M.map(function (r) { return r.slice(); }), V = zeros(n), i, j, p, q, it;
    for (i = 0; i < n; i++) V[i][i] = 1;
    for (it = 0; it < 100; it++) {
      var off = 0; for (p = 0; p < n; p++) for (q = p + 1; q < n; q++) off += A[p][q] * A[p][q];
      if (off < 1e-30) break;
      for (p = 0; p < n; p++) for (q = p + 1; q < n; q++) {
        if (Math.abs(A[p][q]) < 1e-300) continue;
        var th = (A[q][q] - A[p][p]) / (2 * A[p][q]);
        var t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (i = 0; i < n; i++) { var aip = A[i][p], aiq = A[i][q]; A[i][p] = c * aip - s * aiq; A[i][q] = s * aip + c * aiq; }
        for (i = 0; i < n; i++) { var api_ = A[p][i], aqi = A[q][i]; A[p][i] = c * api_ - s * aqi; A[q][i] = s * api_ + c * aqi; }
        for (i = 0; i < n; i++) { var vip = V[i][p], viq = V[i][q]; V[i][p] = c * vip - s * viq; V[i][q] = s * vip + c * viq; }
      }
    }
    var idx = []; for (i = 0; i < n; i++) idx.push(i);
    idx.sort(function (a, b) { return A[b][b] - A[a][a]; });
    return { values: idx.map(function (k) { return A[k][k]; }), vectors: V.map(function (row) { return idx.map(function (k) { return row[k]; }); }) };
  }

  // ---------------- data validation ----------------
  function prepare(data) {
    if (!data || !Array.isArray(data.studies)) return { error: "No studies supplied." };
    var p = Array.isArray(data.outcomes) ? data.outcomes.length : 0;
    var names = p ? data.outcomes.map(String) : [];
    if (p < 2) return { error: "At least 2 outcomes are needed for a multivariate meta-analysis (use a univariate meta-analysis for one outcome)." };
    var studies = [], kj = new Array(p).fill(0), co = zeros(p), N = 0;
    for (var i = 0; i < data.studies.length; i++) {
      var s = data.studies[i], label = s.label != null ? String(s.label) : "study " + (i + 1);
      if (!Array.isArray(s.y) || s.y.length !== p) return { error: "Study \"" + label + "\" does not give " + p + " outcome entries." };
      var obs = [];
      for (var j = 0; j < p; j++) {
        var v = s.y[j];
        if (v === null || v === undefined || (typeof v === "number" && Number.isNaN(v))) continue;
        if (typeof v !== "number" || !Number.isFinite(v)) return { error: "Study \"" + label + "\", outcome " + names[j] + ": the effect is not a finite number." };
        obs.push(j);
      }
      if (!obs.length) continue;                       // a study reporting nothing contributes nothing
      if (!Array.isArray(s.S) || s.S.length !== p) return { error: "Study \"" + label + "\": the within-study covariance must be " + p + " x " + p + "." };
      var Sobs = obs.map(function (a) { return obs.map(function (b) { var row = s.S[a]; return Array.isArray(row) ? row[b] : NaN; }); });
      for (var a = 0; a < obs.length; a++) for (var b = 0; b < obs.length; b++) {
        if (typeof Sobs[a][b] !== "number" || !Number.isFinite(Sobs[a][b])) return { error: "Study \"" + label + "\": the within-study covariance between " + names[obs[a]] + " and " + names[obs[b]] + " is missing; supply it or use an unknown-correlation mode." };
      }
      for (a = 0; a < obs.length; a++) for (b = 0; b < a; b++) {
        if (Math.abs(Sobs[a][b] - Sobs[b][a]) > 1e-10 * Math.max(1, Math.abs(Sobs[a][b]))) return { error: "Study \"" + label + "\": the within-study covariance is not symmetric." };
        Sobs[a][b] = Sobs[b][a] = 0.5 * (Sobs[a][b] + Sobs[b][a]);
      }
      if (!chol(Sobs)) return { error: "Study \"" + label + "\": the within-study covariance of its reported outcomes is not positive definite (check the variances and correlations)." };
      obs.forEach(function (x) { kj[x]++; obs.forEach(function (z) { co[x][z]++; }); });
      N += obs.length;
      studies.push({ label: label, obs: obs, y: obs.map(function (x) { return s.y[x]; }), S: Sobs });
    }
    for (j = 0; j < p; j++) if (kj[j] < 2) {
      return { error: "Outcome " + names[j] + " is reported by " + kj[j] + " stud" + (kj[j] === 1 ? "y" : "ies") + "; at least 2 are needed to estimate its between-study variance and its prediction interval. Remove the outcome or add studies.", refused: "outcome_k_lt_2", outcome: names[j] };
    }
    return { p: p, names: names, studies: studies, k: studies.length, kj: kj, co: co, N: N };
  }

  // ---------------- likelihood ----------------
  // Evaluate -2 l (without constants) for Sigma, plus GLS quantities. reml: boolean. wantGrad: dF/dSigma.
  function evaluate(P, Sigma, reml, wantGrad) {
    var p = P.p, M = zeros(p), bvec = new Array(p).fill(0), F = 0, cache = [];
    for (var i = 0; i < P.studies.length; i++) {
      var s = P.studies[i], o = s.obs, m = o.length;
      var V = o.map(function (a, x) { return o.map(function (b, y) { return s.S[x][y] + Sigma[a][b]; }); });
      var L = chol(V); if (!L) return null;
      var W = cholInv(L); F += logdetChol(L);
      for (var x = 0; x < m; x++) for (var y = 0; y < m; y++) { M[o[x]][o[y]] += W[x][y]; bvec[o[x]] += W[x][y] * s.y[y]; }
      cache.push(W);
    }
    var LM = chol(M); if (!LM) return null;
    var C = cholInv(LM), mu = C.map(function (row) { return row.reduce(function (t, v, j) { return t + v * bvec[j]; }, 0); });
    if (reml) F += logdetChol(LM);
    var G = wantGrad ? zeros(p) : null;
    for (i = 0; i < P.studies.length; i++) {
      s = P.studies[i]; o = s.obs; m = o.length; W = cache[i];
      var r = o.map(function (a, x) { return s.y[x] - mu[a]; });
      var u = W.map(function (row) { return row.reduce(function (t, v, j) { return t + v * r[j]; }, 0); });
      F += r.reduce(function (t, v, j) { return t + v * u[j]; }, 0);
      if (wantGrad) {
        var WAC = null;
        if (reml) {   // W_i A_i C A_i' W_i restricted to observed block
          var CW = o.map(function (a) { return o.map(function (_, y) { var t = 0; for (var z = 0; z < m; z++) t += C[a][o[z]] * W[z][y]; return t; }); });
          WAC = W.map(function (row) { return o.map(function (_, y) { var t = 0; for (var z = 0; z < m; z++) t += row[z] * CW[z][y]; return t; }); });
        }
        for (x = 0; x < m; x++) for (y = 0; y < m; y++) G[o[x]][o[y]] += W[x][y] - (WAC ? WAC[x][y] : 0) - u[x] * u[y];
      }
    }
    return { F: F, mu: mu, C: C, G: G };
  }
  function logLikOf(P, F, reml) {
    if (!reml) return -0.5 * (P.N * LOG2PI + F);
    var ldXX = P.kj.reduce(function (t, k) { return t + Math.log(k); }, 0);
    return -0.5 * ((P.N - P.p) * LOG2PI - ldXX + F);
  }

  // ---------------- optimiser over the Cholesky factor ----------------
  function thetaToL(th, p) { var L = zeros(p), c = 0; for (var i = 0; i < p; i++) for (var j = 0; j <= i; j++) L[i][j] = th[c++]; return L; }
  function LToTheta(L) { var th = []; for (var i = 0; i < L.length; i++) for (var j = 0; j <= i; j++) th.push(L[i][j]); return th; }
  function LLt(L) { var p = L.length, S = zeros(p); for (var i = 0; i < p; i++) for (var j = 0; j <= i; j++) { var t = 0; for (var k = 0; k <= j; k++) t += L[i][k] * L[j][k]; S[i][j] = S[j][i] = t; } return S; }
  function objGrad(P, reml) {
    return function (th, wantGrad) {
      var L = thetaToL(th, P.p), ev = evaluate(P, LLt(L), reml, wantGrad);
      if (!ev) return { f: Infinity };
      if (!wantGrad) return { f: ev.F };
      var p = P.p, g = [];
      for (var i = 0; i < p; i++) for (var j = 0; j <= i; j++) { var t = 0; for (var k = 0; k < p; k++) t += ev.G[i][k] * L[k][j]; g.push(2 * t); }
      return { f: ev.F, g: g };
    };
  }
  function bfgs(fg, x0, maxit, gtol) {
    var n = x0.length, x = x0.slice(), cur = fg(x, true);
    if (!Number.isFinite(cur.f)) return { x: x, f: Infinity, it: 0 };
    var H = zeros(n); for (var i = 0; i < n; i++) H[i][i] = 1;
    var scale0 = Math.max(1e-8, Math.sqrt(cur.g.reduce(function (t, v) { return t + v * v; }, 0)));
    for (i = 0; i < n; i++) H[i][i] = 1 / scale0;
    for (var it = 0; it < maxit; it++) {
      var gn = Math.sqrt(cur.g.reduce(function (t, v) { return t + v * v; }, 0));
      if (gn < gtol) return { x: x, f: cur.f, it: it, g: cur.g };
      var d = H.map(function (row) { return -row.reduce(function (t, v, j) { return t + v * cur.g[j]; }, 0); });
      var slope = d.reduce(function (t, v, j) { return t + v * cur.g[j]; }, 0);
      if (!(slope < 0)) { for (i = 0; i < n; i++) { H[i].fill(0); H[i][i] = 1 / Math.max(gn, 1e-8); } d = cur.g.map(function (v) { return -v / Math.max(gn, 1e-8); }); slope = -gn; }
      var step = 1, nx, nf, tries = 0;
      while (true) {
        nx = x.map(function (v, j) { return v + step * d[j]; }); nf = fg(nx, false).f;
        if (Number.isFinite(nf) && nf <= cur.f + 1e-4 * step * slope) break;
        step *= 0.5; if (++tries > 60) return { x: x, f: cur.f, it: it, g: cur.g, stalled: true };
      }
      var nxt = fg(nx, true), sv = nx.map(function (v, j) { return v - x[j]; }), yv = nxt.g.map(function (v, j) { return v - cur.g[j]; });
      var sy = sv.reduce(function (t, v, j) { return t + v * yv[j]; }, 0);
      if (sy > 1e-14) {
        var Hy = H.map(function (row) { return row.reduce(function (t, v, j) { return t + v * yv[j]; }, 0); });
        var yHy = yv.reduce(function (t, v, j) { return t + v * Hy[j]; }, 0), rho = 1 / sy;
        for (i = 0; i < n; i++) for (var j = 0; j < n; j++) H[i][j] += -rho * (Hy[i] * sv[j] + sv[i] * Hy[j]) + (rho * rho * yHy + rho) * sv[i] * sv[j];
      }
      x = nx; cur = nxt;
      if (Math.abs(sv.reduce(function (t, v) { return Math.max(t, Math.abs(v)); }, 0)) < 1e-14) return { x: x, f: cur.f, it: it, g: cur.g };
    }
    return { x: x, f: cur.f, it: maxit, g: cur.g, maxit: true };
  }
  function solveSym(A, b) {               // A x = b via eigen-regularised solve (A symmetric)
    var e = jacobiEigen(A), n = b.length, x = new Array(n).fill(0), lmax = Math.max.apply(null, e.values.map(Math.abs));
    for (var k = 0; k < n; k++) {
      var lam = e.values[k]; if (!(lam > 1e-10 * lmax)) continue;
      var c = 0; for (var i = 0; i < n; i++) c += e.vectors[i][k] * b[i];
      for (i = 0; i < n; i++) x[i] += e.vectors[i][k] * c / lam;
    }
    return x;
  }
  function newtonPolish(fg, x0, iters) {
    var x = x0.slice(), cur = fg(x, true), n = x.length;
    for (var it = 0; it < iters; it++) {
      var H = zeros(n), h;
      for (var j = 0; j < n; j++) {
        h = 1e-5 * Math.max(1, Math.abs(x[j]));
        var xp = x.slice(), xm = x.slice(); xp[j] += h; xm[j] -= h;
        var gp = fg(xp, true).g, gm = fg(xm, true).g;
        if (!gp || !gm) return { x: x, f: cur.f };
        for (var i = 0; i < n; i++) H[i][j] = (gp[i] - gm[i]) / (2 * h);
      }
      for (i = 0; i < n; i++) for (j = 0; j < i; j++) H[i][j] = H[j][i] = 0.5 * (H[i][j] + H[j][i]);
      var d = solveSym(H, cur.g.map(function (v) { return -v; })), step = 1, ok = false;
      for (var t = 0; t < 30; t++) {
        var nx = x.map(function (v, k) { return v + step * d[k]; }), nf = fg(nx, true);
        if (Number.isFinite(nf.f) && nf.f <= cur.f + 1e-13 * Math.max(1, Math.abs(cur.f))) { x = nx; cur = nf; ok = true; break; }
        step *= 0.5;
      }
      if (!ok) break;
    }
    return { x: x, f: cur.f, g: cur.g };
  }

  function startSigmas(P) {
    var p = P.p, tau2 = [], msd = [];
    for (var j = 0; j < p; j++) {
      var ys = [], vs = [];
      P.studies.forEach(function (s) { var x = s.obs.indexOf(j); if (x >= 0) { ys.push(s.y[x]); vs.push(s.S[x][x]); } });
      var mean = ys.reduce(function (t, v) { return t + v; }, 0) / ys.length;
      var vy = ys.reduce(function (t, v) { return t + (v - mean) * (v - mean); }, 0) / Math.max(1, ys.length - 1);
      var mv = vs.reduce(function (t, v) { return t + v; }, 0) / vs.length;
      msd.push(Math.sqrt(mv)); tau2.push(Math.max(vy - mv, 0.05 * mv));
    }
    var out = [];
    [1, 0.1, 4].forEach(function (f) { out.push(tau2.map(function (t, a) { return tau2.map(function (_, b) { return a === b ? f * t : 0; }); })); });
    [0.5, -0.5].forEach(function (r) { out.push(tau2.map(function (t, a) { return tau2.map(function (t2, b) { return a === b ? t : r * Math.sqrt(t * t2); }); })); });
    // Strongly correlated starts with every sign pattern (first 8): the starts above give every pair the same sign, and
    // with few or incomplete studies the likelihood can have a lower maximum they all run into.
    for (var m = 0; m < Math.min(1 << (p - 1), 8); m++) {
      var sg = tau2.map(function (_, a) { return a > 0 && ((m >> (a - 1)) & 1) ? -1 : 1; });
      out.push(tau2.map(function (t, a) { return tau2.map(function (t2, b) { return a === b ? t : 0.95 * sg[a] * sg[b] * Math.sqrt(t * t2); }); }));
    }
    return { list: out, msd: msd };
  }

  function fitSigma(P, reml) {
    var fg = objGrad(P, reml), st = startSigmas(P), best = null, runs = [];
    st.list.forEach(function (S0) {
      var L0 = chol(S0) || chol(S0.map(function (r, a) { return r.map(function (v, b) { return a === b ? v + 1e-6 : v; }); }));
      if (!L0) return;
      var r = bfgs(fg, LToTheta(L0), 800, 1e-9);
      runs.push(r.f);
      if (Number.isFinite(r.f) && (!best || r.f < best.f)) best = r;
    });
    if (!best) return null;
    var pol = newtonPolish(fg, best.x, 8);
    if (pol.f <= best.f) best = { x: pol.x, f: pol.f, g: pol.g };
    // second BFGS pass from the polished point (handles boundary directions the Newton step skipped)
    var r2 = bfgs(fg, best.x, 400, 1e-11); if (r2.f < best.f) best = r2;
    return { Sigma: LLt(thetaToL(best.x, P.p)), F: best.f, starts: runs.length, msd: st.msd,
      gradNorm: best.g ? Math.sqrt(best.g.reduce(function (t, v) { return t + v * v; }, 0)) : NaN };
  }

  function qt975(df) { return Stats.qt(0.975, df); }

  function summarise(P, Sigma, F, reml, level, extra) {
    var ev = evaluate(P, Sigma, reml, false);
    var p = P.p, z = Stats.qnorm(1 - (1 - level) / 2);
    var se = ev.C.map(function (r, j) { return Math.sqrt(r[j]); });
    var tau2 = Sigma.map(function (r, j) { return Math.max(r[j], 0); }), tau = tau2.map(Math.sqrt);
    // rank and tiny-SD checks in standardised units, so they do not depend on the outcomes' units
    var cs = extra.scales || P.names.map(function () { return 1; });
    var eig = jacobiEigen(Sigma).values, eigS = jacobiEigen(Sigma.map(function (r, a) { return r.map(function (v, b) { return v / (cs[a] * cs[b]); }); })).values;
    var scale = Math.max.apply(null, P.studies.map(function (s) { return Math.max.apply(null, s.S.map(function (r, x) { return r[x] / (cs[s.obs[x]] * cs[s.obs[x]]); })); }));
    var tol = 1e-8 * Math.max(eigS[0], scale);
    var rank = eigS.filter(function (v) { return v > tol; }).length;
    var tiny = tau.map(function (t, j) { return t <= 1e-3 * (extra.msd ? extra.msd[j] : Math.sqrt(scale)); });
    var rho = zeros(p), rhoStatus = zeros(p);
    for (var a = 0; a < p; a++) for (var b = 0; b < p; b++) {
      if (a === b) { rho[a][b] = 1; rhoStatus[a][b] = "diagonal"; continue; }
      if (P.co[a][b] === 0) { rho[a][b] = null; rhoStatus[a][b] = "not identified: no study reports both outcomes"; continue; }
      if (tiny[a] || tiny[b]) { rho[a][b] = null; rhoStatus[a][b] = "not identified: a between-study SD is ~0"; continue; }
      rho[a][b] = Math.max(-1, Math.min(1, Sigma[a][b] / (tau[a] * tau[b]))); rhoStatus[a][b] = "estimated";
    }
    var outcomes = P.names.map(function (nm, j) {
      var df = P.kj[j] - 1, q = qt975(df), half = q * Math.sqrt(tau2[j] + se[j] * se[j]);
      var vuv = 0; P.studies.forEach(function (s) { var x = s.obs.indexOf(j); if (x >= 0) vuv += 1 / (s.S[x][x] + tau2[j]); });
      vuv = 1 / vuv;
      return { name: nm, k: P.kj[j], mu: ev.mu[j], se: se[j], ci_lb: ev.mu[j] - z * se[j], ci_ub: ev.mu[j] + z * se[j],
        z: ev.mu[j] / se[j], pval: pNorm2(ev.mu[j] / se[j]), tau: tau[j], tau2: tau2[j],
        pi_lb: ev.mu[j] - half, pi_ub: ev.mu[j] + half, pi_df: df, pi_q: q,
        bos: 100 * (1 - se[j] * se[j] / vuv), var_uv: vuv };
    });
    return { ok: true, method: reml ? "REML" : "ML", p: p, k: P.k, N: P.N, outcomes: outcomes, mu: ev.mu, vcov: ev.C,
      Sigma: Sigma, rho: rho, rhoStatus: rhoStatus, eigenSigma: eig, rankSigma: rank, boundary: rank < p,
      logLik: logLikOf(P, F, reml), kj: P.kj.slice(), coReported: P.co, level: level,
      notIdentifiedPairs: pairsWhere(rhoStatus, p, /^not identified/), starts: extra.starts, gradNorm: extra.gradNorm };
  }
  function pairsWhere(st, p, re) { var out = []; for (var a = 0; a < p; a++) for (var b = a + 1; b < p; b++) if (re.test(st[a][b])) out.push([a, b]); return out; }
  // Two-sided normal p-value 2 * pnorm(-|z|) = erfc(|z| / sqrt 2): Numerical Recipes erfcc (Chebyshev fit, relative
  // error < 1.2e-7 in the tail itself). Not 2 * (1 - Phi(|z|)): that difference cancels to 0 once |z| > ~8.3, and the
  // page then printed p = 0.0000 where R gives 8e-21.
  function pNorm2(z) {
    var a = Math.abs(z), t = 1 / (1 + 0.5 * a / Math.SQRT2);
    return Math.min(1, t * Math.exp(-a * a / 2 - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))));
  }

  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), n = s.length; return n % 2 ? s[(n - 1) / 2] : 0.5 * (s[n / 2 - 1] + s[n / 2]); }
  function outcomeScales(P) {
    return P.names.map(function (_, j) {
      var v = []; P.studies.forEach(function (s) { var x = s.obs.indexOf(j); if (x >= 0) v.push(s.S[x][x]); });
      var m = Math.sqrt(median(v));
      return m > 0 && Number.isFinite(m) ? m : 1;
    });
  }
  function scaleP(P, c) {
    var out = Object.assign({}, P);
    out.studies = P.studies.map(function (s) {
      return { label: s.label, obs: s.obs, y: s.y.map(function (v, x) { return v / c[s.obs[x]]; }),
        S: s.S.map(function (r, x) { return r.map(function (v, z) { return v / (c[s.obs[x]] * c[s.obs[z]]); }); }) };
    });
    return out;
  }
  function fit(data, opts) {
    opts = opts || {};
    var reml = (opts.method || "REML").toUpperCase() !== "ML", level = opts.level ?? 0.95;
    var P = prepare(data);
    if (P.error) return { ok: false, error: P.error, refused: P.refused || "invalid_input", outcome: P.outcome };
    if (P.N - P.p <= 0) return { ok: false, error: "Too few observations to estimate the model.", refused: "too_few" };
    // Optimise in standardised units (each outcome divided by the median within-study SD), then map back: the
    // optimiser's tolerances are absolute, so fitting in raw units returned unconverged fits at 1e9 scale (Codex #797).
    var c = outcomeScales(P), Ps = scaleP(P, c);
    var fsS = fitSigma(Ps, reml);
    if (!fsS) return { ok: false, error: "The likelihood could not be evaluated at any starting value (check the within-study covariances).", refused: "no_start" };
    var SigO = fsS.Sigma.map(function (r, a) { return r.map(function (v, b) { return v * c[a] * c[b]; }); });
    var evO = evaluate(P, SigO, reml, false);
    if (!evO) return { ok: false, error: "The likelihood could not be evaluated at the estimate.", refused: "no_start" };
    var fs = { Sigma: SigO, F: evO.F, starts: fsS.starts, msd: fsS.msd.map(function (m, j) { return m * c[j]; }), gradNorm: fsS.gradNorm, scales: c };
    if (!(fsS.gradNorm <= 1e-3)) return { ok: false, error: "The " + (reml ? "REML" : "ML") + " fit did not converge (gradient norm " + (Number.isFinite(fsS.gradNorm) ? fsS.gradNorm.toExponential(2) : "not finite") + " in standardised units), so no estimates are reported.", refused: "not_converged" };
    var res = summarise(P, fs.Sigma, fs.F, reml, level, fs);
    var nPar = P.p + P.p * (P.p + 1) / 2;
    res.warnings = [];
    if (P.N < nPar) res.warnings.push("Fewer observations (" + P.N + ") than parameters (" + nPar + "): the between-study covariance is weakly identified.");
    if (res.boundary) res.warnings.push("The estimated between-study covariance is rank " + res.rankSigma + " of " + P.p + " (boundary): some between-study correlations are +/-1 or some between-study SDs are 0.");
    if (res.notIdentifiedPairs.length) res.warnings.push("Between-study correlation not identified for: " + res.notIdentifiedPairs.map(function (pr) { return P.names[pr[0]] + "-" + P.names[pr[1]]; }).join(", ") + ".");
    return res;
  }

  // ---------------- profile-likelihood CIs (protocol Amendment A7) ----------------
  // A bound is the x where 2 (l(hat) - max l | parameter = x) = qchisq(.95, 1), every other between-study parameter
  // re-optimised at each x (mu profiled out by GLS). The target is fixed through a constrained Cholesky factor of the
  // permuted Sigma (target outcome(s) first): tau_j = t -> row 1 of L is (t, 0, ...); rho_jl = r -> rows 1, 2 are
  // (|a|), (|b| r, |b| sqrt(1 - r^2)). Every PSD Sigma with that property has such a factor, so the constrained
  // maximum is over the whole PSD cone, boundary included. A bound whose limit (tau = 0, rho = -1 / +1) is still
  // inside the cut-off is reported as a boundary, not as a number.
  var PROFILE_CUT = 3.841458820694124;     // qchisq(0.95, 1) on the deviance scale (log-likelihood drop 1.9207)
  function permuteP(P, ord) {
    var inv = []; ord.forEach(function (o, k) { inv[o] = k; });
    return { p: P.p, studies: P.studies.map(function (s) { return { obs: s.obs.map(function (o) { return inv[o]; }), y: s.y, S: s.S }; }) };
  }
  function cholPSD(S) {                    // lower factor of a PSD matrix, zero pivots allowed
    var n = S.length, L = zeros(n), i, j, k, v;
    for (j = 0; j < n; j++) {
      v = S[j][j]; for (k = 0; k < j; k++) v -= L[j][k] * L[j][k];
      L[j][j] = v > 1e-14 * Math.max(1, Math.abs(S[j][j])) ? Math.sqrt(v) : 0;
      for (i = j + 1; i < n; i++) {
        if (!(L[j][j] > 0)) { L[i][j] = 0; continue; }
        v = S[i][j]; for (k = 0; k < j; k++) v -= L[i][k] * L[j][k]; L[i][j] = v / L[j][j];
      }
    }
    return L;
  }
  function psdProject(S) {
    var e = jacobiEigen(S), n = S.length, top = Math.max(1, e.values[0]), R = zeros(n);
    for (var k = 0; k < n; k++) { var lam = Math.max(e.values[k], 1e-10 * top);
      for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) R[i][j] += lam * e.vectors[i][k] * e.vectors[j][k]; }
    return R;
  }
  function profBuildL(th, p, mode, x) {
    var L = zeros(p), c = 0, from = 1;
    if (mode === "tau") { L[0][0] = x; }
    else { L[0][0] = Math.abs(th[0]); var b = Math.abs(th[1]); L[1][0] = b * x; L[1][1] = b * Math.sqrt(Math.max(0, 1 - x * x)); c = 2; from = 2; }
    for (var i = from; i < p; i++) for (var j = 0; j <= i; j++) L[i][j] = th[c++];
    return L;
  }
  function profTheta(L, mode) {
    var p = L.length, th = [], from = 1;
    if (mode === "rho") { th.push(L[0][0], Math.sqrt(L[1][0] * L[1][0] + L[1][1] * L[1][1])); from = 2; }
    for (var i = from; i < p; i++) for (var j = 0; j <= i; j++) th.push(L[i][j]);
    return th;
  }
  function profObj(Pp, reml, mode, x) {
    var p = Pp.p;
    return function (th, wantGrad) {
      var L = profBuildL(th, p, mode, x), ev = evaluate(Pp, LLt(L), reml, wantGrad);
      if (!ev) return { f: Infinity };
      if (!wantGrad) return { f: ev.F };
      var GL = zeros(p);
      for (var i = 0; i < p; i++) for (var j = 0; j < p; j++) { var t = 0; for (var k = 0; k < p; k++) t += ev.G[i][k] * L[k][j]; GL[i][j] = 2 * t; }
      var g = [], from = 1;
      if (mode === "rho") {
        g.push((th[0] >= 0 ? 1 : -1) * GL[0][0]);
        g.push((th[1] >= 0 ? 1 : -1) * (GL[1][0] * x + GL[1][1] * Math.sqrt(Math.max(0, 1 - x * x))));
        from = 2;
      }
      for (i = from; i < p; i++) for (j = 0; j <= i; j++) g.push(GL[i][j]);
      return { f: ev.F, g: g };
    };
  }
  // starting factors for the constrained problem at x, from the full estimate Sh (already permuted)
  function profStarts(Sh, mode, x, extra) {
    var p = Sh.length, s1 = Sh.map(function (r) { return r.slice(); }), s2 = zeros(p), j;
    for (j = 0; j < p; j++) s2[j][j] = Math.max(Sh[j][j], 1e-6 * Math.max(1e-12, Sh.reduce(function (t, r, k) { return Math.max(t, r[k]); }, 0)));
    if (mode === "tau") {
      var t0 = Math.sqrt(Math.max(Sh[0][0], 0)), sc = t0 > 0 ? x / t0 : 0;
      for (j = 0; j < p; j++) { s1[0][j] *= sc; s1[j][0] *= sc; }
      if (!(t0 > 0)) s1[0][0] = x * x;
      s2[0][0] = x * x;
      var outT = [profTheta(cholPSD(psdProject(s1)), "tau"), profTheta(cholPSD(s2), "tau")];
      // As for correlations below: starts with the correlations near +/-1 (one-factor pattern anchored on each outcome),
      // as the two above can stop at an inferior constrained optimum with a nuisance correlation on the boundary
      // (Codex #816: B's SD upper bound 3.471, where the deviance is 3.506; correct 3.690). Used to verify bounds.
      if (extra && p > 2) for (var an = 0; an < p; an++) [0.95, -0.95].forEach(function (r) {
        var sd = Sh.map(function (row, k) { return k === 0 ? x : Math.sqrt(Math.max(row[k], 1e-12)); }), C = zeros(p), a, b;
        for (a = 0; a < p; a++) for (b = 0; b < p; b++) C[a][b] = (a === b ? 1 : (a === an ? 1 : r) * (b === an ? 1 : r)) * sd[a] * sd[b];
        outT.push(profTheta(cholPSD(psdProject(C)), "tau"));
      });
      return outT;
    }
    var ta = Math.sqrt(Math.max(Sh[0][0], 1e-12)), tb = Math.sqrt(Math.max(Sh[1][1], 1e-12));
    s1[0][1] = s1[1][0] = x * ta * tb;
    var th1 = profTheta(cholPSD(psdProject(s1)), "rho"); th1[0] = ta; th1[1] = tb;
    var out = [th1, profTheta(cholPSD(s2), "rho")];
    // Starts with the other correlations near +/-1 and consistent with x (one-factor pattern anchored on either outcome
    // of the pair): from the two starts above the search can stop at an inferior constrained optimum when the better
    // one has a nuisance correlation on the boundary, which made a CI too narrow (Codex #816: A-B lower bound -0.70
    // where the deviance at -1 is 3.24, below the cut-off). Used where a wrong deviance changes the answer: at -1, +1
    // and the estimate (boundary or not), and to verify each bound found (they cost about three times as much).
    if (extra && p > 2) [0, 1].forEach(function (anchor) { [0.95, -0.95].forEach(function (r) {
      var sd = Sh.map(function (row, k) { return Math.sqrt(Math.max(row[k], 1e-12)); }), C = zeros(p), a, b;
      var load = sd.map(function (_, k) { return k === anchor ? 1 : k === 1 - anchor ? x : r; });
      for (a = 0; a < p; a++) for (b = 0; b < p; b++) C[a][b] = (a === b ? 1 : load[a] * load[b]) * sd[a] * sd[b];
      var th = profTheta(cholPSD(psdProject(C)), "rho"); th[0] = ta; th[1] = tb; out.push(th);
    }); });
    return out;
  }
  function profileMin(Pp, reml, mode, x, Sh, warm, reoptimise, extra) {
    var fg = profObj(Pp, reml, mode, x), starts = profStarts(Sh, mode, x, extra), best = null;
    if (warm) starts.push(warm);
    if (!reoptimise) { var f0 = fg(starts[0], false).f; return { f: f0, x: starts[0] }; }
    starts.forEach(function (s0) {
      var r = bfgs(fg, s0, 1000, 1e-10);
      if (Number.isFinite(r.f) && (!best || r.f < best.f)) best = r;
    });
    if (!best) return { f: Infinity, x: starts[0] };
    var r2 = bfgs(fg, best.x, 400, 1e-12); if (r2.f < best.f) best = r2;
    // the constrained fit must have reached a stationary point, or its deviance (and any bound from it) is wrong
    var g = fg(best.x, true).g, gn = g ? Math.sqrt(g.reduce(function (t, v) { return t + v * v; }, 0)) : Infinity;
    return { f: best.f, x: best.x, gradNorm: gn };
  }
  function brent(g, a, b, fa, fb, tol) {   // zeroin; fa, fb of opposite sign
    var c = a, fc = fa, d = b - a, e = d;
    for (var it = 0; it < 100; it++) {
      if ((fb > 0) === (fc > 0)) { c = a; fc = fa; d = e = b - a; }
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
      var tol1 = 2 * 1e-16 * Math.abs(b) + 0.5 * tol, xm = 0.5 * (c - b);
      if (Math.abs(xm) <= tol1 || fb === 0) return b;
      if (Math.abs(e) >= tol1 && Math.abs(fa) > Math.abs(fb)) {
        var s = fb / fa, pp, q, r;
        if (a === c) { pp = 2 * xm * s; q = 1 - s; }
        else { q = fa / fc; r = fb / fc; pp = s * (2 * xm * q * (q - r) - (b - a) * (r - 1)); q = (q - 1) * (r - 1) * (s - 1); }
        if (pp > 0) q = -q; pp = Math.abs(pp);
        if (2 * pp < Math.min(3 * xm * q - Math.abs(tol1 * q), Math.abs(e * q))) { e = d; d = pp / q; } else { d = xm; e = d; }
      } else { d = xm; e = d; }
      a = b; fa = fb;
      b += Math.abs(d) > tol1 ? d : (xm > 0 ? tol1 : -tol1);
      fb = g(b);
    }
    return b;
  }
  function profileCI(data, opts) {
    opts = opts || {};
    var fitRes = opts.fit || fit(data, opts);
    if (!fitRes || !fitRes.ok) return { ok: false, error: (fitRes && fitRes.error) || "The model could not be fitted, so no profile CI." };
    var remlP = fitRes.method === "REML";
    var reopt = opts._reoptimise !== false;
    var P = prepare(data); if (P.error) return { ok: false, error: P.error };
    // As in fit(): the optimiser's tolerances are absolute, so profile in standardised units and map the SDs back.
    var scl = outcomeScales(P);
    P = scaleP(P, scl);
    var p = P.p, cut = PROFILE_CUT, Sig = fitRes.Sigma.map(function (r, x) { return r.map(function (v, y) { return v / (scl[x] * scl[y]); }); });
    var F0 = evaluate(P, Sig, remlP, false); if (!F0) return { ok: false, error: "The likelihood could not be evaluated at the estimate." };
    var Fhat = F0.F;
    function solveSide(Pp, mode, Sh, lo, hi, Dlo, Dhi, warmRef) {
      var g = function (x) { var z = profileMin(Pp, remlP, mode, x, Sh, warmRef.th, reopt); warmRef.th = z.x; return z.f - Fhat - cut; };
      var span = Math.abs(hi - lo);
      // relative tolerance only: an absolute floor made bounds inaccurate for outcomes on a small scale (Codex #816)
      var x = brent(g, lo, hi, Dlo - cut, Dhi - cut, 1e-10 * span);
      var gx = g(x);   // the reported bound must sit on the cut-off; otherwise say so instead of reporting it
      // verified with the extra starts: a lower constrained deviance there means the bound is not the cut-off crossing
      var zx = profileMin(Pp, remlP, mode, x, Sh, warmRef.th, reopt, true);
      if (reopt && zx.f < gx + Fhat + cut - 1e-8) {
        // the extra starts found a lower constrained deviance: search again with them at every point (slower, rare)
        var gE = function (y) { var z = profileMin(Pp, remlP, mode, y, Sh, null, reopt, true); return z.f - Fhat - cut; };
        var fl = gE(lo), fh = gE(hi);
        if ((fl < 0) !== (fh < 0)) {
          x = brent(gE, lo, hi, fl, fh, 1e-10 * span);
          zx = profileMin(Pp, remlP, mode, x, Sh, null, reopt, true);
          gx = zx.f - Fhat - cut;
        } else gx = zx.f - Fhat - cut;
      } else if (zx.f < gx + Fhat + cut) gx = zx.f - Fhat - cut;
      if (!(Math.abs(gx) <= 0.01) || (reopt && !(zx.gradNorm <= 1e-2))) return { value: null, boundary: false, devAtLimit: gx + cut, note: "the profile search did not converge to the cut-off" };
      return { value: x, boundary: false };
    }
    function permSigma(ord) { return ord.map(function (a) { return ord.map(function (b) { return Sig[a][b]; }); }); }
    var tauOut = [], rhoOut = [], j;
    for (j = 0; j < p; j++) {
      var ord = [j]; for (var q = 0; q < p; q++) if (q !== j) ord.push(q);
      var Pp = permuteP(P, ord), Sh = permSigma(ord), th = Math.sqrt(Math.max(Sig[j][j], 0));
      var msd = Math.sqrt(median(P.studies.filter(function (s) { return s.obs.indexOf(j) >= 0; }).map(function (s) { var x = s.obs.indexOf(j); return s.S[x][x]; })));
      var dAt = function (x) { return profileMin(Pp, remlP, "tau", x, Sh, null, reopt).f - Fhat; };
      var D0 = dAt(0), lb, ub;
      if (D0 < cut) lb = { value: 0, boundary: true, devAtLimit: D0 };
      else lb = solveSide(Pp, "tau", Sh, 0, th, D0, Math.min(0, dAt(th)), { th: null });
      var hi = th + Math.max(th, msd), Dh = dAt(hi), it = 0;
      while (Dh < cut && it < 40) { hi *= 2; Dh = dAt(hi); it++; }
      if (Dh < cut) ub = { value: null, boundary: false, note: "upper bound beyond the search range" };
      else ub = solveSide(Pp, "tau", Sh, th, hi, Math.min(0, dAt(th)), Dh, { th: null });
      [lb, ub].forEach(function (q_) { if (q_.value !== null) q_.value *= scl[j]; });
      tauOut.push({ j: j, name: P.names[j], est: th * scl[j], lb: lb, ub: ub, status: "estimated" });
    }
    for (var a = 0; a < p; a++) for (var b = a + 1; b < p; b++) {
      var st = fitRes.rhoStatus[a][b];
      if (!/^estimated/.test(st)) { rhoOut.push({ a: a, b: b, names: [P.names[a], P.names[b]], est: null, lb: null, ub: null, status: st }); continue; }
      var ordr = [a, b]; for (q = 0; q < p; q++) if (q !== a && q !== b) ordr.push(q);
      var Pr = permuteP(P, ordr), Sr = permSigma(ordr), est = fitRes.rho[a][b];
      var dR = function (x) { return profileMin(Pr, remlP, "rho", x, Sr, null, reopt, true).f - Fhat; };
      var Dm = dR(-1), Dp = dR(1), De = Math.min(0, dR(est)), rlb, rub;
      rlb = Dm < cut ? { value: -1, boundary: true, devAtLimit: Dm } : solveSide(Pr, "rho", Sr, -1, est, Dm, De, { th: null });
      rub = Dp < cut ? { value: 1, boundary: true, devAtLimit: Dp } : solveSide(Pr, "rho", Sr, est, 1, De, Dp, { th: null });
      rhoOut.push({ a: a, b: b, names: [P.names[a], P.names[b]], est: est, lb: rlb, ub: rub, status: "estimated" });
    }
    return { ok: true, method: fitRes.method, level: 0.95, cut: cut, tau: tauOut, rho: rhoOut,
      note: "95% profile-likelihood CIs (chi-square(1) cut-off 3.841 on the deviance scale), every other between-study parameter re-optimised at each value." };
  }

  // ---------------- Riley (2008) overall-correlation model, p outcomes ----------------
  function fitRiley(data, opts) {
    opts = opts || {};
    var level = opts.level ?? 0.95;
    // variances only are used; build a dummy diagonal S so prepare() can validate.
    var d2 = { outcomes: data.outcomes, studies: data.studies.map(function (s) {
      var p = s.y.length, S = zeros(p);
      for (var j = 0; j < p; j++) S[j][j] = Array.isArray(s.S) && Array.isArray(s.S[j]) ? s.S[j][j] : (s.v ? s.v[j] : NaN);
      return { label: s.label, y: s.y, S: S }; }) };
    var P = prepare(d2);
    if (P.error) return { ok: false, error: P.error, refused: P.refused || "invalid_input" };
    // As in fit(): the optimiser's steps and tolerances are absolute, so optimise in standardised units and map back.
    var Praw = P, scl = outcomeScales(P);
    P = scaleP(P, scl);
    var p = P.p, nOff = p * (p - 1) / 2;
    function build(th) {
      var psi2 = th.slice(0, p).map(function (v) { return v * v; });
      var K = zeros(p), c = p; for (var i = 0; i < p; i++) { K[i][i] = 1; for (var j = 0; j < i; j++) K[i][j] = th[c++]; }
      var nr = K.map(function (row) { return Math.sqrt(row.reduce(function (t, v) { return t + v * v; }, 0)); });
      var R = zeros(p); for (i = 0; i < p; i++) for (j = 0; j < p; j++) { var t = 0; for (var k = 0; k < p; k++) t += K[i][k] * K[j][k]; R[i][j] = t / (nr[i] * nr[j]); }
      return { psi2: psi2, R: R };
    }
    function Fof(th, PP) {
      var P_ = PP || P;
      var b = build(th), M = zeros(p), bv = new Array(p).fill(0), F = 0, cache = [];
      for (var i = 0; i < P_.studies.length; i++) {
        var s = P_.studies[i], o = s.obs;
        var V = o.map(function (a, x) { return o.map(function (c, y) { return b.R[a][c] * Math.sqrt((s.S[x][x] + b.psi2[a]) * (s.S[y][y] + b.psi2[c])); }); });
        var L = chol(V); if (!L) return { f: Infinity };
        var W = cholInv(L); F += logdetChol(L); cache.push(W);
        for (var x = 0; x < o.length; x++) for (var y = 0; y < o.length; y++) { M[o[x]][o[y]] += W[x][y]; bv[o[x]] += W[x][y] * s.y[y]; }
      }
      var LM = chol(M); if (!LM) return { f: Infinity };
      var C = cholInv(LM), mu = C.map(function (row) { return row.reduce(function (t, v, j) { return t + v * bv[j]; }, 0); });
      F += logdetChol(LM);
      P_.studies.forEach(function (s, ii) { var W = cache[ii], r = s.obs.map(function (a, x) { return s.y[x] - mu[a]; });
        for (var x = 0; x < r.length; x++) for (var y = 0; y < r.length; y++) F += r[x] * W[x][y] * r[y]; });
      return { f: F, mu: mu, C: C, b: b };
    }
    var fg = function (th, wantGrad) {
      var f0 = Fof(th).f; if (!wantGrad || !Number.isFinite(f0)) return { f: f0 };
      var g = th.map(function (v, j) { var h = 1e-6 * Math.max(1, Math.abs(v)), a = th.slice(), c = th.slice(); a[j] += h; c[j] -= h; return (Fof(a).f - Fof(c).f) / (2 * h); });
      return { f: f0, g: g };
    };
    var st = startSigmas(P), best = null;
    [[1, 0], [1, 0.5], [1, -0.5], [0.1, 0], [4, 0]].forEach(function (fr) {
      var th = st.list[0].map(function (row, j) { return Math.sqrt(fr[0] * row[j]); });
      for (var i = 0; i < nOff; i++) th.push(fr[1]);
      var r = bfgs(fg, th, 600, 1e-7); if (Number.isFinite(r.f) && (!best || r.f < best.f)) best = r; });
    if (!best) return { ok: false, error: "The Riley model could not be evaluated.", refused: "no_start" };
    var pol = newtonPolish(fg, best.x, 6); if (pol.f <= best.f) best = pol;
    var gr = fg(best.x, true).g, gn = gr ? Math.sqrt(gr.reduce(function (t, v) { return t + v * v; }, 0)) : NaN;
    // Where the likelihood rises towards a singular R (a correlation of +/-1, or a linear combination) the maximum is
    // only approached. Such a fit used to be accepted with a gradient up to 0.1, but its estimates, SEs and CIs then
    // depended on where the search stopped (e.g. on the order of the outcome columns; Codex #797), so it is refused.
    var ev = jacobiEigen(build(best.x).R).values, boundary = !(ev[p - 1] > 1e-6);
    // A boundary fit is refused even when the gradient is small: along the boundary the likelihood can still rise while
    // the SEs collapse, so its SEs and CIs depend on where the search stopped (row order; Codex #797, review of e9e6dc09).
    if (!(gn <= 1e-3) || boundary) return { ok: false, boundary: boundary, refused: boundary ? "boundary" : "not_converged", error: boundary
      ? "The Riley fit is at a singular correlation matrix (boundary; gradient norm " + gn.toExponential(2) + " in standardised units): the likelihood can still rise along the boundary while the SEs shrink, so the estimates, SEs and CIs depend on where the search stops, and none are reported. Use the full multivariate model."
      : "The Riley model did not converge (gradient norm " + (Number.isFinite(gn) ? gn.toExponential(2) : "not finite") + " in standardised units), so no estimates are reported." };
    var e = Fof(best.x.map(function (v, j) { return j < p ? v * scl[j] : v; }), Praw), z = Stats.qnorm(1 - (1 - level) / 2);
    var ldXX = P.kj.reduce(function (t, k) { return t + Math.log(k); }, 0);
    var notId = [], R = e.b.R.map(function (row, a) { return row.map(function (v, c) {   // never reported together: not in the likelihood
      if (a !== c && Praw.co[a][c] === 0) { if (a < c) notId.push([a, c]); return null; } return v; }); });
    return { ok: true, method: "Riley2008-REML", p: p, k: P.k, N: P.N,
      outcomes: P.names.map(function (nm, j) { var se = Math.sqrt(e.C[j][j]);
        return { name: nm, k: P.kj[j], mu: e.mu[j], se: se, ci_lb: e.mu[j] - z * se, ci_ub: e.mu[j] + z * se, psi: Math.sqrt(e.b.psi2[j]) }; }),
      R: R, notIdentifiedPairs: notId, gradNorm: gn, boundary: boundary, logLik: -0.5 * ((P.N - p) * LOG2PI - ldXX + e.f), vcov: e.C,
      note: "Riley 2008 overall-correlation model: R mixes within- and between-study correlation; psi is the between-study SD only approximately." };
  }

  // ---------------- data builders and sensitivity ----------------
  // rows: [{label, y:[..], v:[..] (variances), r: p x p within-study correlations or null}]; rhoCommon used when r missing.
  function buildData(outcomes, rows, rhoCommon) {
    var p = outcomes.length;
    return { outcomes: outcomes.slice(), studies: rows.map(function (row) {
      var S = zeros(p);
      for (var a = 0; a < p; a++) for (var b = 0; b < p; b++) {
        var va = row.v[a], vb = row.v[b];
        if (a === b) { S[a][b] = va; continue; }
        var r = row.r && row.r[a] && row.r[a][b] != null && Number.isFinite(row.r[a][b]) ? row.r[a][b] : (rhoCommon ?? NaN);
        S[a][b] = r * Math.sqrt(va * vb);
      }
      return { label: row.label, y: row.y.slice(), S: S }; }) };
  }
  function sensitivity(outcomes, rows, grid, opts) {
    return grid.map(function (rho) {
      var f = fit(buildData(outcomes, rows.map(function (r) { return { label: r.label, y: r.y, v: r.v, r: null }; }), rho), opts);
      return { rho: rho, fit: f };
    });
  }

  // ---------------- text input ----------------
  // Lines: "label, y1, v1, y2, v2, ..., yp, vp[, r12, r13, ..., r(p-1)p]"; NA or empty = missing. Optional first
  // line "outcomes: A, B, C" names the outcomes (else O1..Op inferred from the first data row's width).
  // A decimal comma (1,5 for 1.5) in a table that otherwise uses decimal points splits into two whole numbers, which changes the row width, so the
  // table can still be valid at a width the user did not intend (3 outcomes read as 4). The value cannot tell the two apart; two adjacent whole
  // numbers on a row of a table that has decimal points elsewhere is the only sign, so that is named. A notice: no result changes.
  function parseText(text, pHint) {
    var r = parseTextCore(text, pHint);
    if (r && !r.error && !pHint && r.rows) {
      var lines = String(text || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l && l.charAt(0) !== "#" && !/^outcomes\s*:/i.test(l); });
      var anyPoint = lines.some(function (l) { return /\d\.\d|\.\d/.test(l.split(",").slice(1).join(",")); }), hits = [];
      if (anyPoint) lines.forEach(function (l, i) {
        var f = l.split(",").map(function (c) { return c.trim(); }).slice(1);
        for (var k = 0; k + 1 < f.length; k++) if (/^-?\d{1,3}$/.test(f[k]) && /^\d{1,3}$/.test(f[k + 1]) && !/^0\d/.test(f[k + 1])) { hits.push("Row " + (i + 1) + ": \"" + f[k] + "\" and \"" + f[k + 1] + "\""); break; }
      });
      if (hits.length) r.warnings = (r.warnings || []).concat(["Two whole numbers side by side in a table that otherwise uses decimal points (" + hits.slice(0, 3).join("; ") + "). If one of these was a decimal comma (1,5 for 1.5), the row has an extra value and was read as " + r.p + " outcomes. Use a decimal point, or add a first line \"outcomes: A, B, ...\" so a wrong width is refused."]);
    }
    return r;
  }
  function parseTextCore(text, pHint) {
    var lines = String(text || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l && l.charAt(0) !== "#"; });
    if (!lines.length) return { error: "No data rows." };
    var names = null;
    if (/^outcomes\s*:/i.test(lines[0])) { names = lines.shift().replace(/^outcomes\s*:/i, "").split(",").map(function (s) { return s.trim(); }).filter(Boolean); }
    if (names) for (var d1 = 0; d1 < names.length; d1++) for (var d2 = 0; d2 < d1; d2++) {
      if (names[d1] === names[d2]) return { error: "The outcomes line names \"" + names[d1] + "\" more than once; give each outcome its own name." };
    }
    var rows = [], p = names ? names.length : pHint, sawPoint = false;
    for (var i = 0; i < lines.length; i++) {
      var f = lines[i].split(",").map(function (s) { return s.trim(); });
      var label = f.shift(), nums = f.map(function (s) { if (s === "" || /^na$/i.test(s)) return null; var x = Number(s); return Number.isFinite(x) ? x : "bad:" + s; });
      // "0,01" splits into "0" and "01": a redundant leading zero is the mark of a decimal comma, and such rows were read
      // as twice the outcomes (effect 0, variance 1) and fitted in the unknown-correlation modes.
      for (var lz = 0; lz < f.length; lz++) {
        if (/^[-+]?0\d/.test(f[lz])) return { error: "Row " + (i + 1) + " (\"" + label + "\"): \"" + f[lz] + "\" is not written as a number. If the data use decimal commas (0,01), write a decimal point instead (0.01): commas separate the values." };
        if (/[.eE]/.test(f[lz]) && typeof nums[lz] === "number") sawPoint = true;
      }
      if (!p) {
        // infer p: 2p + p(p-1)/2 or 2p columns. Some widths fit two layouts (14 = 7 outcomes, or 4 outcomes + 6
        // correlations; 20 = 10, or 5 + 10). Keep the first reading unless the data rule it out, and warn (Codex #797).
        var cand = [];
        for (var q = 2; q <= 12; q++) if (nums.length === 2 * q || nums.length === 2 * q + q * (q - 1) / 2) cand.push(q);
        if (!cand.length) return { error: "Row " + (i + 1) + " (\"" + label + "\"): cannot infer the number of outcomes from " + nums.length + " values; add an \"outcomes:\" line." };
        if (cand.length > 1) {
          var okc = cand.filter(function (q) { return !parseText(text, q).error; });
          var pick = okc.length ? okc[0] : cand[0];
          var desc = function (q) { return nums.length === 2 * q ? q + " outcomes (effect, variance each)" : q + " outcomes plus " + (q * (q - 1) / 2) + " within-study correlations"; };
          var res = parseText(text, pick);
          if (res.error) return res;
          res.inferred = true;
          res.warnings = (res.warnings || []).concat([okc.length > 1
            ? "Each row has " + nums.length + " values, which fits " + cand.map(desc).join(" or ") + ". Read as " + desc(pick) + ". If that is wrong, add a first line \"outcomes: A, B, ...\" naming the outcomes."
            : "Each row has " + nums.length + " values, which could be " + cand.map(desc).join(" or ") + "; only " + desc(pick) + " is valid for these data, so it was used. Add an \"outcomes:\" line to state it."]);
          return res;
        }
        p = cand[0];
      }
      var nc = p * (p - 1) / 2;
      if (nums.length !== 2 * p && nums.length !== 2 * p + nc) return { error: "Row " + (i + 1) + " (\"" + label + "\"): expected " + (2 * p) + " values (effect, variance per outcome) or " + (2 * p + nc) + " with within-study correlations; found " + nums.length + "." };
      for (var b = 0; b < nums.length; b++) if (typeof nums[b] === "string") return { error: "Row " + (i + 1) + " (\"" + label + "\"): \"" + nums[b].slice(4) + "\" is not a number." };
      var y = [], v = [];
      for (var j = 0; j < p; j++) {
        var yy = nums[2 * j], vv = nums[2 * j + 1];
        if ((yy === null) !== (vv === null)) return { error: "Row " + (i + 1) + " (\"" + label + "\"), outcome " + (j + 1) + ": give both the effect and its variance, or NA for both." };
        if (vv !== null && !(vv > 0)) return { error: "Row " + (i + 1) + " (\"" + label + "\"), outcome " + (j + 1) + ": the variance must be positive." };
        y.push(yy); v.push(vv);
      }
      var r = null;
      if (nums.length > 2 * p) {
        r = zeros(p); var c = 2 * p;
        for (var a = 0; a < p; a++) { r[a][a] = 1; }
        for (a = 0; a < p; a++) for (var bb = a + 1; bb < p; bb++) {
          var rv = nums[c++];
          if (rv !== null && !(rv > -1 && rv < 1)) return { error: "Row " + (i + 1) + " (\"" + label + "\"): within-study correlations must lie strictly between -1 and 1." };
          r[a][bb] = r[bb][a] = rv;
        }
      }
      rows.push({ label: label, y: y, v: v, r: r });
    }
    if (!names) { names = []; for (j = 0; j < p; j++) names.push("O" + (j + 1)); }
    return { outcomes: names, rows: rows, p: p, warnings: sawPoint ? [] : ["No value has a decimal point. If the data were written with decimal commas (0,3), replace them with points (0.3): commas separate the values here, so each such number was read as two."] };
  }

  // ---------------- R script export ----------------
  function rScript(data, method) {
    var lines = ["# Check in R: metafor rma.mv with an unstructured between-study covariance", "library(metafor); library(Matrix)",
      "dat <- data.frame(study = integer(0), outcome = character(0), yi = numeric(0))", "Vb <- list()"];
    data.studies.forEach(function (s, i) {
      var o = []; s.y.forEach(function (v, j) { if (v !== null && v !== undefined && Number.isFinite(v)) o.push(j); });
      if (!o.length) return;
      lines.push("dat <- rbind(dat, data.frame(study = " + (i + 1) + ", outcome = c(" + o.map(function (j) { return JSON.stringify(data.outcomes[j]); }).join(", ") + "), yi = c(" + o.map(function (j) { return s.y[j]; }).join(", ") + ")))");
      lines.push("Vb[[length(Vb) + 1]] <- matrix(c(" + o.map(function (a) { return o.map(function (b) { return s.S[a][b]; }).join(", "); }).join(", ") + "), " + o.length + ", " + o.length + ")");
    });
    lines.push("dat$outcome <- factor(dat$outcome, levels = c(" + data.outcomes.map(function (n) { return JSON.stringify(n); }).join(", ") + "))");
    lines.push("V <- as.matrix(bdiag(Vb))");
    lines.push("res <- rma.mv(yi, V, mods = ~ 0 + outcome, random = ~ outcome | study, struct = \"UN\", method = \"" + (method || "REML") + "\", data = dat)");
    lines.push("print(res); print(res$G); logLik(res)");
    return lines.join("\n") + "\n";
  }

  var api = { fit: fit, fitRiley: fitRiley, sensitivity: sensitivity, buildData: buildData, parseText: parseText,
    rScript: rScript, prepare: prepare, profileCI: profileCI, PROFILE_CUT: PROFILE_CUT, _pNorm2: pNorm2, _evaluate: evaluate, _logLikOf: logLikOf, _jacobiEigen: jacobiEigen, _chol: chol };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmMultivariateOutcomes = api;
})(typeof window !== "undefined" ? window : globalThis);
