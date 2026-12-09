/* shared/rve-wald.js — joint (multi-coefficient) robust Wald tests after an
 * RVE CORR fit (shared/rve.js): the HTZ small-sample test, a naive F test and
 * a chi-square test, as in clubSandwich::Wald_test(vcov = "CR2",
 * test = c("HTZ", "Naive-F", "chi-sq")).
 *
 * H0: C β = 0, C a q × p contrast matrix (constrain_zero() in clubSandwich is
 * the special case of rows of the identity).
 *
 *   Q = (Cβ̂)ᵀ (C Vᴿ Cᵀ)⁻¹ (Cβ̂),   Vᴿ = the fit's CR2 covariance.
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
 * Naive F: Q/q ~ F(q, m − p). Chi-square: Q ~ χ²(q). Both ignore the small-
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
    if (typeof require === "function") return require("./rve.js");
    throw new Error("RVE Wald: shared/rve.js is required");
  }
  function getTail() {
    if (global.AlmTail) return global.AlmTail;
    if (typeof require === "function") return require("./upper-tail.js");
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
    var p = fit.p, k = rows.length, m = fit.m_clusters;
    if (k !== fit.k_total || fit.weights.length !== k) throw new Error("RVE Wald: rows do not match the fit");
    if (!Array.isArray(C) || !C.length || C.some(function (r) { return !Array.isArray(r) || r.length !== p || !r.every(Number.isFinite); }))
      throw new Error("RVE Wald: the constraint matrix must have " + p + " columns");
    var q = C.length;
    if (q > p) throw new Error("RVE Wald: more constraints than coefficients");

    // ---- Q from the fit's CR2 covariance --------------------------------
    var b = fit.beta, Cb = C.map(function (r) { return r.reduce(function (s, v, j) { return s + v * b[j]; }, 0); });
    if (!chol(mul(C, tr(C)))) throw new Error("RVE Wald: the constraints are linearly dependent; remove a redundant row");
    var CVC = mul(mul(C, fit.cov_robust), tr(C));
    // Positive-definiteness checked on the correlation scale (scale-free).
    var sd = CVC.map(function (r, i) { return Math.sqrt(r[i]); });
    var Lc = sd.every(function (x) { return x > 0 && Number.isFinite(x); }) && chol(CVC.map(function (r, i) { return r.map(function (v, j) { return v / (sd[i] * sd[j]); }); }));
    if (!Lc) throw new Error("RVE Wald: the CR2 covariance of the tested coefficients is singular (rank-deficient), so their joint test is not defined. This happens when the clusters carry too little independent information about these coefficients together (e.g. a moderator that varies in only one or two clusters); test fewer coefficients.");
    Lc = chol(CVC);
    if (!Lc) throw new Error("RVE Wald: the CR2 covariance of the tested coefficients is numerically singular");
    var sol = cholSolve(Lc, Cb), Qstat = Cb.reduce(function (s, v, i) { return s + v * sol[i]; }, 0);

    // ---- working-model pieces -------------------------------------------
    var w = fit.weights, X = rows.map(function (r) { return r.X; });
    var XtWX = zeros(p, p);
    for (var i = 0; i < k; i++) for (var a = 0; a < p; a++) for (var c = 0; c < p; c++) XtWX[a][c] += X[i][a] * w[i] * X[i][c];
    var Lx = chol(XtWX);
    if (!Lx) throw new Error("RVE Wald: XᵀWX is singular");
    var M = cholInverse(Lx), CM = mul(C, M);
    var groups = Object.create(null), order = [];
    rows.forEach(function (r, i) { var g = String(r.cluster); if (!groups[g]) { groups[g] = []; order.push(g); } groups[g].push(i); });
    if (order.length !== m) throw new Error("RVE Wald: cluster count does not match the fit");

    var K = [], Omega = zeros(q, q), SPS = [];
    order.forEach(function (g) {
      var idx = groups[g], kj = idx.length, wj = w[idx[0]];
      var Xj = idx.map(function (i2) { return X[i2]; });
      var ImHjj = zeros(kj, kj);
      for (var u = 0; u < kj; u++) for (var v = 0; v < kj; v++) {
        var s = 0; for (var a2 = 0; a2 < p; a2++) for (var c2 = 0; c2 < p; c2++) s += Xj[u][a2] * M[a2][c2] * Xj[v][c2];
        ImHjj[u][v] = (u === v ? 1 : 0) - wj * s;
      }
      var Aj = RVE._invSqrtSym(ImHjj);
      var Sj = mul(mul(CM, tr(Xj)).map(function (r) { return r.map(function (x) { return x * wj; }); }), Aj); // q × kj
      var Kj = mul(Sj, Xj); // q × p
      var SPSj = zeros(q, q); // S_j Φ_j S_jᵀ, Φ_j = I / w_j
      for (var s1 = 0; s1 < q; s1++) for (var t1 = 0; t1 < q; t1++) { var z = 0; for (var u2 = 0; u2 < kj; u2++) z += Sj[s1][u2] * Sj[t1][u2]; SPSj[s1][t1] = z / wj; }
      K.push(Kj); SPS.push(SPSj);
      // Ω = Σ_j G_j Φ G_jᵀ = Σ_j (S_j Φ_j S_jᵀ − K_j M K_jᵀ)
      var KMKj = mul(mul(Kj, M), tr(Kj));
      for (var s3 = 0; s3 < q; s3++) for (var t3 = 0; t3 < q; t3++) Omega[s3][t3] += SPSj[s3][t3] - KMKj[s3][t3];
    });
    for (var s5 = 0; s5 < q; s5++) for (var t5 = 0; t5 < s5; t5++) { var avg = (Omega[s5][t5] + Omega[t5][s5]) / 2; Omega[s5][t5] = Omega[t5][s5] = avg; }

    // Ω^{-1/2} (symmetric); Ω is positive definite whenever C Vᴿ Cᵀ is.
    var eig = RVE._symEig(Omega), vals = eig.values, V = eig.vectors;
    var maxv = Math.max.apply(null, vals.map(Math.abs));
    if (vals.some(function (l) { return !(l > 1e-12 * maxv); })) throw new Error("RVE Wald: the working-model covariance of Cβ̂ is singular");
    var On = zeros(q, q);
    for (var a6 = 0; a6 < q; a6++) for (var c6 = 0; c6 < q; c6++) { var z6 = 0; for (var e6 = 0; e6 < q; e6++) z6 += V[a6][e6] * V[c6][e6] / Math.sqrt(vals[e6]); On[a6][c6] = z6; }

    // Standardised pieces: B_jh = δ_jh P_j − R_j R_hᵀ with P_j = On S_jΦ_jS_jᵀ On
    // and R_j = On K_j Lm, where M = Lm Lmᵀ (Lm = chol(M)).
    var Lm = chol(M);
    var P = SPS.map(function (x) { return mul(mul(On, x), On); });
    var R = K.map(function (Kj) { return mul(mul(On, Kj), Lm); });
    var Rt = R.map(tr);
    var total = 0;
    for (var j = 0; j < m; j++) for (var h = 0; h < m; h++) {
      var B = mul(R[j], Rt[h]);
      for (var s7 = 0; s7 < q; s7++) for (var t7 = 0; t7 < q; t7++) B[s7][t7] = (j === h ? P[j][s7][t7] : 0) - B[s7][t7];
      for (var s8 = 0; s8 < q; s8++) for (var t8 = 0; t8 < q; t8++) total += B[s8][s8] * B[t8][t8] + B[s8][t8] * B[t8][s8];
    }
    var eta = q * (q + 1) / total, df2 = eta - q + 1;
    var warnings = [];
    var htz;
    if (!(df2 > 0) || !Number.isFinite(df2)) {
      htz = { F: null, df1: q, df2: Number.isFinite(df2) ? df2 : null, p: null };
      warnings.push("HTZ test unavailable: its denominator degrees of freedom (η − q + 1 = " + (Number.isFinite(df2) ? df2.toFixed(3) : "undefined") + ") are not positive. Test fewer coefficients or add clusters.");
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

  function clearPanel(el) { if (el) { el.innerHTML = ""; el.hidden = true; } }

  // opts: { rows, fit, coefNames }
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
    el.querySelector("#btn-wald").addEventListener("click", function () {
      var idx = Array.prototype.filter.call(el.querySelectorAll(".wald-coef"), function (b) { return b.checked; }).map(function (b) { return Number(b.value); });
      var out = el.querySelector("#wald-result");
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
