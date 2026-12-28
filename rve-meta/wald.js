/* rve-meta/wald.js — joint (multi-coefficient) robust Wald tests after an
 * RVE CORR fit (shared/rve.js): the HTZ small-sample test, a naive F test and
 * a chi-square test, as in clubSandwich::Wald_test(vcov = "CR2",
 * test = c("HTZ", "Naive-F", "chi-sq")).
 *
 * H0: C β = 0, C a q × p contrast matrix (constrain_zero() in clubSandwich is
 * the special case of rows of the identity).
 *
 *   Q = (Cβ̂)ᵀ (C Vᴿ Cᵀ)⁻¹ (Cβ̂),   Vᴿ = the fit's CR2 covariance.
 * Everything is computed on an internally centred and scaled design
 * (X* = X A, C* = C A, so Cβ and all statistics are unchanged) from the fit's
 * weights, so an uncentred moderator (e.g. a year) does not break the test.
 *
 * HTZ (Tipton & Pustejovsky 2015, J Educ Behav Stat 40(6):604-634; Pustejovsky
 * & Tipton 2018, J Bus Econ Stat 36(4):672-683): approximate the
 * standardised covariance D = Ω^{-1/2} C Vᴿ Cᵀ Ω^{-1/2} by a Wishart with η df
 * whose total variance Σ_{s,t} Var(d_st) matches D's under the working model
 * Φ = W⁻¹ (the inverse CORR weights), so
 *   η = q(q+1) / Σ_{s,t} Var(d_st),   F = (η − q + 1)/(η q) · Q ~ F(q, η − q + 1).
 * With z_j = Ω^{-1/2} G_j y (G_j = C M X_jᵀ W_j A_j (I − H)_j·, M = (XᵀWX)⁻¹,
 * A_j the CR2 adjustment), D = Σ_j z_j z_jᵀ and
 *   Var(d_st) = Σ_{j,h} B_jh[s,s] B_jh[t,t] + B_jh[s,t] B_jh[t,s],
 *   B_jh = Cov(z_j, z_h) = Ω^{-1/2} G_j Φ G_hᵀ Ω^{-1/2},  Ω = Σ_j G_j Φ G_jᵀ.
 * Because Φ = W⁻¹ and (I − H) annihilates X, G_j Φ G_hᵀ simplifies to
 *   δ_jh S_j Φ_j S_jᵀ − K_j M K_hᵀ,   S_j = C M X_jᵀ W_j A_j,  K_j = S_j X_j,
 * which is what is computed below (O(m² q² p), no k × k matrices).
 * For q = 1, η equals the per-coefficient Satterthwaite df of shared/rve.js
 * and F = t², so the HTZ test reproduces the coefficient table's p-value.
 *
 * Naive F: Q/q ~ F(q, m − 1); Naive Fp: F(q, m − p). Chi-square: Q ~ χ²(q). All ignore the small-
 * sample correction to the reference distribution and are shown for
 * comparison only; with few clusters they are anti-conservative.
 *
 * Checked against an independent base-R implementation
 * (rve-meta/tests/htz-wald-reference.R, fixtures in
 * rve-meta/tests/fixtures/htz-wald/) and, on a machine with the packages,
 * robumeta::robu + clubSandwich::Wald_test (rve-meta/tests/htz-wald-pc2-clubSandwich.R).
 */
(function (global) {
  "use strict";

  function getRVE() {
    if (global.AlmRVE) return global.AlmRVE;
    if (typeof require === "function") return require("../shared/rve.js");
    throw new Error("RVE Wald: shared/rve.js is required");
  }
  function getTail() {
    if (global.AlmTail) return global.AlmTail;
    if (typeof require === "function") return require("../shared/upper-tail.js");
    throw new Error("RVE Wald: shared/upper-tail.js is required");
  }

  function zeros(n, m) { var o = []; for (var i = 0; i < n; i++) { o.push(new Array(m).fill(0)); } return o; }
  function mul(A, B) {
    var n = A.length, k = B.length, m = B[0].length, C = zeros(n, m);
    for (var i = 0; i < n; i++) for (var t = 0; t < k; t++) { var a = A[i][t]; if (a === 0) continue; for (var j = 0; j < m; j++) C[i][j] += a * B[t][j]; }
    return C;
  }
  function tr(A) { return A[0].map(function (_, j) { return A.map(function (r) { return r[j]; }); }); }

  // Cholesky of a symmetric positive-definite matrix; null when not PD.
  function chol(A) {
    var n = A.length, L = zeros(n, n);
    var scale = 0; for (var d = 0; d < n; d++) scale = Math.max(scale, Math.abs(A[d][d]));
    for (var i = 0; i < n; i++) for (var j = 0; j <= i; j++) {
      var s = A[i][j];
      for (var t = 0; t < j; t++) s -= L[i][t] * L[j][t];
      if (i === j) { if (!(s > 1e-12 * scale)) return null; L[i][i] = Math.sqrt(s); }
      else L[i][j] = s / L[j][j];
    }
    return L;
  }
  function cholSolve(L, b) {
    var n = L.length, y = new Array(n), x = new Array(n);
    for (var i = 0; i < n; i++) { var s = b[i]; for (var t = 0; t < i; t++) s -= L[i][t] * y[t]; y[i] = s / L[i][i]; }
    for (var i2 = n - 1; i2 >= 0; i2--) { var s2 = y[i2]; for (var t2 = i2 + 1; t2 < n; t2++) s2 -= L[t2][i2] * x[t2]; x[i2] = s2 / L[i2][i2]; }
    return x;
  }
  function cholInverse(L) {
    var n = L.length, inv = zeros(n, n);
    for (var j = 0; j < n; j++) { var e = new Array(n).fill(0); e[j] = 1; var c = cholSolve(L, e); for (var i = 0; i < n; i++) inv[i][j] = c[i]; }
    return inv;
  }

  // Rows of the identity: H0 that the listed coefficients (0-based) are all 0.
  function zeroConstraints(p, indices) {
    if (!indices || !indices.length) throw new Error("RVE Wald: choose at least one coefficient to test");
    var seen = Object.create(null);
    return indices.map(function (j) {
      if (!(j >= 0 && j < p && j === Math.floor(j))) throw new Error("RVE Wald: coefficient index out of range");
      if (seen[j]) throw new Error("RVE Wald: coefficient listed twice");
      seen[j] = true;
      var r = new Array(p).fill(0); r[j] = 1; return r;
    });
  }

  // rows: the rows passed to AlmRVE.fitCORR (any order); fit: its CR2 result.
  function waldTest(rows, fit, C) {
    var RVE = getRVE(), Tail = getTail();
    if (!fit || fit.method !== "CR2") throw new Error("RVE Wald: needs a CR2 fit");
    if (fit.model && fit.model !== "CORR") throw new Error("RVE Wald: only the CORR working model is supported");
    var p = fit.p, k = rows.length, m = fit.m_clusters;
    if (k !== fit.k_total || fit.weights.length !== k) throw new Error("RVE Wald: rows do not match the fit");
    if (!Array.isArray(C) || !C.length || C.some(function (r) { return !Array.isArray(r) || r.length !== p || !r.every(Number.isFinite); }))
      throw new Error("RVE Wald: the constraint matrix must have " + p + " columns");
    var q = C.length;
    if (q > p) throw new Error("RVE Wald: more constraints than coefficients");

    // ---- well-conditioned working design --------------------------------
    // Every statistic is invariant under a reparameterisation X* = X A (A
    // nonsingular, β = A β*, so Cβ = C* β* with C* = C A), but the raw design
    // can be badly conditioned (an uncentred moderator such as a year, or one
    // on a very large or small scale), which made the computation below lose
    // all precision or fail. So the test is computed on a weighted centred and
    // scaled design: a constant (intercept) column becomes 1, every other column
    // (x − x̄_w)/s_w with x̄_w, s_w the CORR-weighted mean and SD (no centring
    // without an intercept column). Only the fit's weights are used; β̂, the
    // residuals and the CR2 covariance are recomputed on X*, which gives the
    // fit's values in exact arithmetic (and to ~1e-14 on well-conditioned data).
    var w = fit.weights, y = rows.map(function (r) { return r.yi; });
    var sw = w.reduce(function (s, v) { return s + v; }, 0);
    var c0 = -1;
    for (var cc0 = 0; cc0 < p && c0 < 0; cc0++) { var x0 = rows[0].X[cc0]; if (x0 !== 0 && Number.isFinite(x0) && rows.every(function (r) { return r.X[cc0] === x0; })) c0 = cc0; }
    var A = zeros(p, p), X = rows.map(function () { return new Array(p); });
    for (var col = 0; col < p; col++) {
      if (col === c0) {
        var x00 = rows[0].X[c0]; A[c0][c0] += 1 / x00;
        for (var i0 = 0; i0 < k; i0++) X[i0][col] = 1;
        continue;
      }
      var mu = 0;
      if (c0 >= 0) { for (var i1 = 0; i1 < k; i1++) mu += w[i1] * rows[i1].X[col]; mu /= sw; }
      var ss = 0;
      for (var i2 = 0; i2 < k; i2++) { var dv = rows[i2].X[col] - mu; ss += w[i2] * dv * dv; }
      var sc = Math.sqrt(ss / sw);
      if (!(sc > 0) || !Number.isFinite(sc)) throw new Error("RVE Wald: a predictor column has no variation");
      for (var i3 = 0; i3 < k; i3++) X[i3][col] = (rows[i3].X[col] - mu) / sc;
      A[col][col] += 1 / sc;
      if (c0 >= 0) A[c0][col] += -mu / (sc * rows[0].X[c0]);
    }
    var Cs = mul(C, A);

    var XtWX = zeros(p, p), XtWy = new Array(p).fill(0);
    for (var i = 0; i < k; i++) for (var a = 0; a < p; a++) {
      XtWy[a] += X[i][a] * w[i] * y[i];
      for (var c = 0; c < p; c++) XtWX[a][c] += X[i][a] * w[i] * X[i][c];
    }
    var Lx = chol(XtWX);
    if (!Lx) throw new Error("RVE Wald: XᵀWX is singular");
    var M = cholInverse(Lx);
    for (var a1 = 0; a1 < p; a1++) for (var c1 = 0; c1 < a1; c1++) { var av = (M[a1][c1] + M[c1][a1]) / 2; M[a1][c1] = M[c1][a1] = av; }
    var bs = cholSolve(Lx, XtWy);
    var resid = y.map(function (yi, i4) { var s = yi; for (var a4 = 0; a4 < p; a4++) s -= X[i4][a4] * bs[a4]; return s; });
    var Cb = Cs.map(function (r) { return r.reduce(function (s, v, j) { return s + v * bs[j]; }, 0); });

    var groups = Object.create(null), order = [];
    // Group exactly as the fit does (R's factor levels: numeric IDs via as.character of a double, 15 significant
    // digits), so long numeric IDs that the fit merged are merged here too.
    var lv = RVE._reductions.rFactorLevels(rows.map(function (r) { return r.cluster; }));
    rows.forEach(function (r, i5) { var g = lv[i5].group; if (!groups[g]) { groups[g] = []; order.push(g); } groups[g].push(i5); });
    if (order.length !== m) throw new Error("RVE Wald: cluster count does not match the fit");

    // Row-normalised constraints (Q, η and F are invariant to C → L C, L nonsingular).
    var Cn = Cs.map(function (r) { var nr = Math.sqrt(r.reduce(function (s, v) { return s + v * v; }, 0)); return r.map(function (v) { return v / nr; }); });
    if (!Cn.every(function (r) { return r.every(Number.isFinite); }) || !chol(mul(Cn, tr(Cn))))
      throw new Error("RVE Wald: the constraints are linearly dependent; remove a redundant row");
    var CnM = mul(Cn, M);

    // Per cluster: A_j = (I − H_jj)^{-1/2} (the fit's CR2 adjustment),
    // S_j = C M X_jᵀ W_j A_j, K_j = S_j X_j, CR2 meat piece u_j = S_j e_j.
    var K = [], Omega = zeros(q, q), SPS = [], CVC = zeros(q, q);
    order.forEach(function (g) {
      var idx = groups[g], kj = idx.length, wj = w[idx[0]];
      var Xj = idx.map(function (i6) { return X[i6]; });
      var ImHjj = zeros(kj, kj);
      for (var u = 0; u < kj; u++) for (var v = 0; v <= u; v++) {
        var s = 0; for (var a2 = 0; a2 < p; a2++) for (var c2 = 0; c2 < p; c2++) s += Xj[u][a2] * M[a2][c2] * Xj[v][c2];
        ImHjj[u][v] = ImHjj[v][u] = (u === v ? 1 : 0) - wj * s;
      }
      var Aj = RVE._invSqrtSym(ImHjj);
      var Sj = mul(mul(CnM, tr(Xj)).map(function (r) { return r.map(function (x) { return x * wj; }); }), Aj); // q × kj
      var uj = Sj.map(function (r) { return r.reduce(function (s9, v9, t9) { return s9 + v9 * resid[idx[t9]]; }, 0); });
      for (var s0 = 0; s0 < q; s0++) for (var t0 = 0; t0 < q; t0++) CVC[s0][t0] += uj[s0] * uj[t0];
      var Kj = mul(Sj, Xj); // q × p
      var SPSj = zeros(q, q); // S_j Φ_j S_jᵀ, Φ_j = I / w_j
      for (var s1 = 0; s1 < q; s1++) for (var t1 = 0; t1 < q; t1++) { var z = 0; for (var u2 = 0; u2 < kj; u2++) z += Sj[s1][u2] * Sj[t1][u2]; SPSj[s1][t1] = z / wj; }
      K.push(Kj); SPS.push(SPSj);
      // Ω = Σ_j G_j Φ G_jᵀ = Σ_j (S_j Φ_j S_jᵀ − K_j M K_jᵀ)
      var KMKj = mul(mul(Kj, M), tr(Kj));
      for (var s3 = 0; s3 < q; s3++) for (var t3 = 0; t3 < q; t3++) Omega[s3][t3] += SPSj[s3][t3] - KMKj[s3][t3];
    });
    function symmetrise(S) { for (var a8 = 0; a8 < q; a8++) for (var c8 = 0; c8 < a8; c8++) { var m8 = (S[a8][c8] + S[c8][a8]) / 2; S[a8][c8] = S[c8][a8] = m8; } }
    symmetrise(Omega); symmetrise(CVC);

    // ---- Q = (Cβ̂)ᵀ (C Vᴿ Cᵀ)⁻¹ (Cβ̂) -------------------------------------
    var Cbn = Cn.map(function (r) { return r.reduce(function (s, v, j) { return s + v * bs[j]; }, 0); });
    // Positive-definiteness checked on the correlation scale (scale-free).
    var sd = CVC.map(function (r, i7) { return Math.sqrt(r[i7]); });
    var Lc = sd.every(function (x) { return x > 0 && Number.isFinite(x); }) && chol(CVC.map(function (r, i8) { return r.map(function (v, j) { return v / (sd[i8] * sd[j]); }); }));
    if (!Lc) throw new Error("RVE Wald: the CR2 covariance of the tested coefficients is singular (rank-deficient), so their joint test is not defined. This happens when the clusters carry too little independent information about these coefficients together (e.g. a moderator that varies in only one or two clusters); test fewer coefficients.");
    var zc = cholSolve(Lc, Cbn.map(function (v, i9) { return v / sd[i9]; }));
    var Qstat = Cbn.reduce(function (s, v, i10) { return s + v / sd[i10] * zc[i10]; }, 0);

    // Ω^{-1/2} (symmetric); Ω is positive definite whenever C Vᴿ Cᵀ is.
    // Normalise before the shared eigensolver's absolute stopping threshold.
    // This keeps the Wald test invariant to outcome units without changing
    // the shared solver or the page's existing condition-number display.
    var omegaScale = Math.max.apply(null, Omega.map(function (r, j) { return Math.abs(r[j]); }));
    if (!(omegaScale > 0) || !Number.isFinite(omegaScale)) throw new Error("RVE Wald: the working-model covariance of Cβ̂ is singular");
    var eig = RVE._symEig(Omega.map(function (r) { return r.map(function (v) { return v / omegaScale; }); }));
    var vals = eig.values, V = eig.vectors;
    var maxv = Math.max.apply(null, vals.map(Math.abs));
    if (!(maxv > 0) || vals.some(function (l) { return !(l > 1e-12 * maxv); })) throw new Error("RVE Wald: the working-model covariance of Cβ̂ is singular");
    var On = zeros(q, q);
    for (var a6 = 0; a6 < q; a6++) for (var c6 = 0; c6 < q; c6++) { var z6 = 0; for (var e6 = 0; e6 < q; e6++) z6 += V[a6][e6] * V[c6][e6] / Math.sqrt(vals[e6]); On[a6][c6] = z6 / Math.sqrt(omegaScale); }

    // Standardised pieces: B_jh = δ_jh P_j − R_j M R_hᵀ with P_j = On S_jΦ_jS_jᵀ On
    // and R_j = On K_j.
    var P = SPS.map(function (x) { return mul(mul(On, x), On); });
    var R = K.map(function (Kj) { return mul(On, Kj); });
    var RM = R.map(function (Rj) { return mul(Rj, M); });
    var Rt = R.map(tr);
    var total = 0;
    for (var j = 0; j < m; j++) for (var h = 0; h < m; h++) {
      var B = mul(RM[j], Rt[h]);
      for (var s7 = 0; s7 < q; s7++) for (var t7 = 0; t7 < q; t7++) B[s7][t7] = (j === h ? P[j][s7][t7] : 0) - B[s7][t7];
      for (var s8 = 0; s8 < q; s8++) for (var t8 = 0; t8 < q; t8++) total += B[s8][s8] * B[t8][t8] + B[s8][t8] * B[t8][s8];
    }
    var eta = q * (q + 1) / total, df2 = eta - q + 1;
    var warnings = [];
    var htz;
    // df2 can be exactly 0 (q = 3 with m = p + 1 and study-level moderators), where rounding would otherwise
    // decide between "unavailable" and a meaningless F = 0, p = 1; so df2 must exceed the rounding error.
    if (!(df2 > 1e-6) || !Number.isFinite(df2)) {
      htz = { F: null, df1: q, df2: Number.isFinite(df2) ? df2 : null, p: null };
      warnings.push("HTZ test unavailable: its denominator degrees of freedom (η − q + 1 = " + (Number.isFinite(df2) ? (Math.abs(df2) < 5e-4 ? 0 : df2).toFixed(3) : "undefined") + ") are not above 0. Test fewer coefficients or add clusters.");
    } else {
      var F = df2 / (eta * q) * Qstat;
      htz = { F: F, df1: q, df2: df2, p: Tail.pfUpper(F, q, df2) };
      if (df2 < 4) warnings.push("HTZ denominator df = " + df2.toFixed(2) + " (< 4): very few effective clusters for this test, so it has little power and its p-value is approximate.");
    }
    // clubSandwich::Wald_test: "Naive-F" uses df2 = m - 1, "Naive-Fp" uses df2 = m - p (number of clusters m).
    var dfn = m - 1, dfp = m - p;
    return {
      q: q, C: C.map(function (r) { return r.slice(); }), estimate: Cb, Q: Qstat, eta: eta,
      HTZ: htz,
      naiveF: { F: Qstat / q, df1: q, df2: dfn, p: dfn > 0 ? Tail.pfUpper(Qstat / q, q, dfn) : null },
      naiveFp: { F: Qstat / q, df1: q, df2: dfp, p: dfp > 0 ? Tail.pfUpper(Qstat / q, q, dfp) : null },
      chisq: { stat: Qstat, df: q, p: Tail.pchisqUpper(Qstat, q) },
      warnings: warnings,
    };
  }

  // ---- small UI hook for rve-meta/index.html ------------------------------
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmt(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d) : "—"; }
  function fmtP(p) { return (typeof p === "number" && isFinite(p)) ? (p < 0.001 ? "&lt;0.001" : p.toFixed(3)) : "—"; }

  function clearPanel(el) { if (el) { el.innerHTML = ""; el.hidden = true; delete el.__almWald; } }

  // opts: { rows, fit, coefNames, isStale (optional: () => true when the inputs were edited after the fit) }
  function renderPanel(el, opts) {
    if (!el) return;
    var names = opts.coefNames, p = opts.fit.p;
    var boxes = names.map(function (n, j) {
      var checked = p === 1 ? j === 0 : j > 0;
      return '<label class="check" style="font-weight:400"><input type="checkbox" class="wald-coef" value="' + j + '"' + (checked ? " checked" : "") + "> " + esc(n) + "</label>";
    }).join("");
    el.innerHTML = '<h2 style="margin-top:1rem" id="h-wald">Joint test of several coefficients (robust Wald, HTZ)</h2>' +
      '<fieldset style="border:1px solid var(--border);border-radius:6px;padding:0.5rem 0.75rem"><legend style="font-size:0.85rem">H₀: all ticked coefficients are 0</legend>' + boxes + "</fieldset>" +
      '<p><button type="button" class="secondary" id="btn-wald">Run joint test</button></p>' +
      '<span class="help">HTZ is the small-sample Hotelling T² test of Tipton &amp; Pustejovsky (2015), <code>clubSandwich::Wald_test(test = "HTZ")</code>, using the CR2 covariance. It is the recommended test; the naive F tests (clubSandwich "Naive-F", df₂ = m − 1, and "Naive-Fp", df₂ = m − p) and the χ² test are shown for comparison and over-reject with few clusters.</span>' +
      '<div id="wald-result" role="status" aria-live="polite"></div>';
    el.hidden = false;
    delete el.__almWald;
    // A result describes the ticked hypothesis; drop it when the ticks change.
    Array.prototype.forEach.call(el.querySelectorAll(".wald-coef"), function (b) {
      b.addEventListener("change", function () { el.querySelector("#wald-result").innerHTML = ""; delete el.__almWald; });
    });
    el.querySelector("#btn-wald").addEventListener("click", function () {
      var idx = Array.prototype.filter.call(el.querySelectorAll(".wald-coef"), function (b) { return b.checked; }).map(function (b) { return Number(b.value); });
      var out = el.querySelector("#wald-result");
      delete el.__almWald;
      if (opts.isStale && opts.isStale()) { out.innerHTML = '<p class="err" role="alert">Inputs changed since the last fit. Press Fit first, then run the joint test.</p>'; return; }
      var res;
      try { res = waldTest(opts.rows, opts.fit, zeroConstraints(p, idx)); }
      catch (e) { out.innerHTML = '<p class="err" role="alert">' + esc(String(e.message || e).replace(/^RVE Wald: /, "")) + "</p>"; return; }
      var tested = idx.map(function (j) { return names[j]; }).join(", ");
      var h = '<div class="table-wrap" role="region" aria-label="Joint test results" tabindex="0"><table id="wald-table"><caption>H₀: ' + esc(tested) + " all equal 0 (q = " + res.q + ", Q = " + fmt(res.Q, 3) + ").</caption>" +
        '<thead><tr><th scope="col">Test</th><th scope="col">Statistic</th><th scope="col">df₁</th><th scope="col">df₂</th><th scope="col">p</th></tr></thead><tbody>' +
        '<tr class="current" data-test="HTZ"><th scope="row">HTZ (small-sample F)</th><td>' + fmt(res.HTZ.F, 3) + "</td><td>" + res.q + "</td><td>" + fmt(res.HTZ.df2, 2) + "</td><td>" + fmtP(res.HTZ.p) + "</td></tr>" +
        '<tr data-test="naive-F"><th scope="row">Naive F (df₂ = m − 1)</th><td>' + fmt(res.naiveF.F, 3) + "</td><td>" + res.q + "</td><td>" + res.naiveF.df2 + "</td><td>" + fmtP(res.naiveF.p) + "</td></tr>" +
        '<tr data-test="naive-Fp"><th scope="row">Naive Fp (df₂ = m − p)</th><td>' + fmt(res.naiveFp.F, 3) + "</td><td>" + res.q + "</td><td>" + res.naiveFp.df2 + "</td><td>" + fmtP(res.naiveFp.p) + "</td></tr>" +
        '<tr data-test="chisq"><th scope="row">χ² (large-sample)</th><td>' + fmt(res.chisq.stat, 3) + "</td><td>" + res.q + "</td><td>—</td><td>" + fmtP(res.chisq.p) + "</td></tr>" +
        "</tbody></table></div>";
      if (res.warnings.length) h += '<p class="note" id="wald-warning">' + res.warnings.map(esc).join("<br>") + "</p>";
      out.innerHTML = h;
      el.__almWald = res;
    });
  }

  var api = { waldTest: waldTest, zeroConstraints: zeroConstraints, renderPanel: renderPanel, clearPanel: clearPanel };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmRVEWald = api;
})(typeof window !== "undefined" ? window : globalThis);
