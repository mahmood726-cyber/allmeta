/* nma/small-sample-panel.js
 * Kenward-Roger intervals for the random-effects network model, for networks with few trials.
 *
 * netmeta's default interval takes tau2 as known and uses the normal quantile; its "t-dist" option changes the quantile
 * only. Kenward and Roger (Biometrics 1997; for network meta-analysis Noma, Hamura, Gosho and Furukawa, Res Synth Methods
 * 2023, the default method "NH" of the CRAN package NMA) also widen the standard error for the estimation of tau2 and take the
 * degrees of freedom from the network. The NMA package needs arm-level data; here the page's contrasts are enough, with
 * multi-arm trials.
 *
 * With V = S + tau2 R (S within-trial covariance, R = 1 and 1/2 within a trial), Phi = (X'V^-1 X)^-1 and tau2 by REML:
 *   P = X'V^-1 R V^-1 X,  Q = X'V^-1 R V^-1 R V^-1 X,  I = expected REML information of tau2
 *   Phi_A = Phi + 2 Phi (Q - P Phi P) Phi / I,   df(l) = 2 (l'Phi l)^2 I / (l'Phi P Phi l)^2, at least 3 as in NMA.
 * Everything is a sum over trials, so no matrix larger than one trial is inverted besides X'V^-1 X.
 *
 * Browser: window.AlmNmaSmallSample; Node: module.exports (needs globalThis.AlmNmaMultiarm). Reads the page's data box
 * and changes nothing on the page.
 */
(function (global) {
  "use strict";
  var api = {}, Z975 = 1.959963984540054;
  function eng() { var e = global.AlmNmaMultiarm; if (!e) throw new Error("the network engine is not loaded."); return e; }
  function zeros(n, m) { var a = []; for (var i = 0; i < n; i++) a.push(new Array(m).fill(0)); return a; }
  function mul(A, B) { return A.map(function (r) { return B[0].map(function (_, j) { var s = 0; for (var k = 0; k < r.length; k++) s += r[k] * B[k][j]; return s; }); }); }
  function t(A) { return A[0].map(function (_, j) { return A.map(function (r) { return r[j]; }); }); }
  function tr(A) { var s = 0; for (var i = 0; i < A.length; i++) s += A[i][i]; return s; }
  function add(A, B) { for (var i = 0; i < A.length; i++) for (var j = 0; j < A[0].length; j++) A[i][j] += B[i][j]; }
  function quad(l, A) { var s = 0; for (var i = 0; i < l.length; i++) if (l[i]) for (var j = 0; j < l.length; j++) if (l[j]) s += l[i] * A[i][j] * l[j]; return s; }

  // Kenward-Roger pieces at tau2. asm = AlmNmaMultiarm.assemble(...), Phi = covariance of the basic parameters at tau2.
  api.pieces = function (asm, tau2, Phi) {
    var K = asm.K, P = zeros(K, K), Q = zeros(K, K), tr2 = 0;
    asm.blocks.forEach(function (b) {
      var n = b.len, R = zeros(n, n), V = zeros(n, n), X = asm.X.slice(b.start, b.start + n), i, j;
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) { R[i][j] = i === j ? 1 : 0.5; V[i][j] = asm.V[b.start + i][b.start + j] + tau2 * R[i][j]; }
      var W = n === 1 ? [[1 / V[0][0]]] : eng()._invert(V);
      if (!W) throw new Error("the covariance matrix of a trial cannot be inverted.");
      var WR = mul(W, R), WRW = mul(WR, W), WRWRW = mul(WR, WRW), Xt = t(X);
      add(P, mul(mul(Xt, WRW), X)); add(Q, mul(mul(Xt, WRWRW), X)); tr2 += tr(mul(WR, WR));
    });
    var FP = mul(Phi, P), I = 0.5 * (tr2 - 2 * tr(mul(Phi, Q)) + tr(mul(FP, FP)));   // expected REML information of tau2
    if (!(I > 0) || !isFinite(I)) throw new Error("the data hold no information on tau2.");
    var PFP = mul(mul(P, Phi), P), D = Q.map(function (r, a) { return r.map(function (x, c) { return x - PFP[a][c]; }); });
    var A = mul(mul(Phi, D), Phi), FPF = mul(FP, Phi);
    return { info: I, PhiA: Phi.map(function (r, a) { return r.map(function (x, c) { return x + 2 * A[a][c] / I; }); }), FPF: FPF };
  };

  // rows: {study, t1, t2, est, se} as the page passes them to its engine. opts.ref: reference treatment.
  api.analyse = function (rows, opts) {
    opts = opts || {};
    var E = eng(), f = E.fit(rows, { model: "re", method: "REML", ref: opts.ref || undefined });
    if (!f.ok) throw new Error(f.error);
    if (!(f.df > 0)) throw new Error("the network has no degrees of freedom left for tau2 (as many comparisons as treatments minus 1), so no small-sample correction is possible.");
    var built = E.buildStudies(rows), asm = E.assemble(built.studies, f.treatments, f.refTreat), p = api.pieces(asm, f.tau2, f.cov), K = asm.K;
    var tdf = E._dist.qtUpper(0.025, f.df), out = [], all = [f.refTreat].concat(f.nonref);
    for (var i = 0; i < all.length; i++) for (var j = i + 1; j < all.length; j++) {
      var l = new Array(K).fill(0); if (i > 0) l[i - 1] = -1; l[j - 1] = 1;
      var est = l.reduce(function (s, x, k) { return s + x * f.d[k]; }, 0), v = quad(l, f.cov), se = Math.sqrt(v), seA = Math.sqrt(quad(l, p.PhiA));
      var raw = 2 * v * v * p.info / Math.pow(quad(l, p.FPF), 2), df = Math.max(3, raw), q = df > 1e6 ? Z975 : E._dist.qtUpper(0.025, df);
      out.push({ from: all[i], to: all[j], est: est, se: se, seKR: seA, df: df, dfRaw: raw, q: q, lower: est - q * seA, upper: est + q * seA,
        zLower: est - Z975 * se, zUpper: est + Z975 * se, tLower: est - tdf * se, tUpper: est + tdf * se });
    }
    return { rows: rows, ref: f.refTreat, treatments: all, k: built.studies.length, tau2: f.tau2, Q: f.Q, df: f.df, multiArm: f.multiArmStudies.length, contrasts: out };
  };

  // ---- R code and CSV ----
  function rstr(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; }
  api.rScript = function (r) {
    var col = function (k, q) { return r.rows.map(function (x) { return q ? rstr(x[k]) : String(x[k]); }).join(", "); };
    var c = r.contrasts;
    return ["# Kenward-Roger intervals for the random-effects network model (REML). Needs netmeta for the check of the plain model.",
      "library(netmeta)",
      "d <- data.frame(study = c(" + col("study", 1) + "),", "  t1 = c(" + col("t1", 1) + "),", "  t2 = c(" + col("t2", 1) + "),", "  est = c(" + col("est") + "),   # t2 versus t1", "  se = c(" + col("se") + "))",
      "trt <- c(" + r.treatments.map(rstr).join(", ") + ")   # the first one is the reference",
      "K <- length(trt) - 1; blocks <- lapply(split(d, factor(d$study, unique(d$study))), function(s) {",
      "  a <- unique(c(s$t1, s$t2)); m <- length(a); b <- a[1]; e <- v <- matrix(0, m, m, dimnames = list(a, a))",
      "  for (i in seq_len(nrow(s))) { e[s$t1[i], s$t2[i]] <- s$est[i]; e[s$t2[i], s$t1[i]] <- -s$est[i]; v[s$t1[i], s$t2[i]] <- v[s$t2[i], s$t1[i]] <- s$se[i]^2 }",
      "  o <- a[-1]; S <- outer(o, o, Vectorize(function(p, q) (v[b, p] + v[b, q] - v[p, q]) / 2))",
      "  X <- t(sapply(o, function(p) (trt[-1] == p) - (trt[-1] == b))); if (K == 1) X <- matrix(X, ncol = 1)",
      "  list(y = e[b, o], S = matrix(S, m - 1), X = X, R = 0.5 * (diag(m - 1) + 1)) })",
      "X <- do.call(rbind, lapply(blocks, `[[`, \"X\")); y <- unlist(lapply(blocks, `[[`, \"y\"))",
      "bd <- function(k) { n <- sapply(blocks, function(b) length(b$y)); M <- matrix(0, sum(n), sum(n)); e <- cumsum(n)",
      "  for (i in seq_along(n)) { j <- (e[i] - n[i] + 1):e[i]; M[j, j] <- blocks[[i]][[k]] }; M }",
      "S <- bd(\"S\"); R <- bd(\"R\")",
      "reml <- function(t2) { W <- solve(S + t2 * R); C <- crossprod(X, W %*% X); b <- solve(C, crossprod(X, W %*% y)); r <- y - X %*% b",
      "  -0.5 * (determinant(S + t2 * R)$modulus + determinant(C)$modulus + sum(r * (W %*% r))) }",
      "g <- mean(diag(S)) * 2^seq(-30, 12, by = 0.25); l <- sapply(g, reml); u <- log(g[which.max(l)])",
      "o <- optimize(function(x) reml(exp(x)), u + c(-0.4, 0.4), maximum = TRUE, tol = 1e-10)",
      "tau2 <- if (reml(0) >= o$objective) 0 else exp(o$maximum)",
      "W <- solve(S + tau2 * R); Phi <- solve(crossprod(X, W %*% X)); b <- drop(Phi %*% crossprod(X, W %*% y))",
      "P <- t(X) %*% W %*% R %*% W %*% X; Q <- t(X) %*% W %*% R %*% W %*% R %*% W %*% X; tr <- function(M) sum(diag(M))",
      "I <- 0.5 * (tr(W %*% R %*% W %*% R) - 2 * tr(Phi %*% Q) + tr(Phi %*% P %*% Phi %*% P))",
      "PhiA <- Phi + 2 * Phi %*% (Q - P %*% Phi %*% P) %*% Phi / I",
      "L <- t(combn(length(trt), 2, function(p) { l <- numeric(length(trt)); l[p[2]] <- 1; l[p[1]] <- -1; l[-1] })); if (K == 1) L <- matrix(L, ncol = 1)",
      "est <- drop(L %*% b); seKR <- sqrt(rowSums((L %*% PhiA) * L))",
      "df <- pmax(3, 2 * rowSums((L %*% Phi) * L)^2 * I / rowSums((L %*% Phi %*% P %*% Phi) * L)^2)",
      "res <- data.frame(contrast = combn(trt, 2, function(p) paste(p[2], \"vs\", p[1])), est, seKR, df, lower = est - qt(0.975, df) * seKR, upper = est + qt(0.975, df) * seKR)",
      "print(res, digits = 7, row.names = FALSE); cat(\"tau^2 (REML):\", format(tau2, digits = 8), \"\\n\")",
      "page <- cbind(est = c(" + c.map(function (x) { return x.est; }).join(", ") + "),", "  lower = c(" + c.map(function (x) { return x.lower; }).join(", ") + "),", "  upper = c(" + c.map(function (x) { return x.upper; }).join(", ") + "))",
      "dif <- max(abs(as.matrix(res[, c(\"est\", \"lower\", \"upper\")]) - page)) / max(abs(page))",
      "cat(if (dif < 1e-5) \"MATCH\" else \"MISMATCH\", \": largest difference from the page, relative to the largest value,\", format(dif, digits = 3), \"\\n\")",
      "# netmeta's own intervals for comparison:",
      "# netmeta(est, se, t2, t1, study, data = d, common = FALSE, method.tau = \"REML\", method.random.ci = \"t-dist\")"].join("\n") + "\n";
  };
  function q(s) { s = String(s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) || s[0] === "'" ? '"' + s.replace(/"/g, '""') + '"' : s; }
  api.csv = function (r) {
    return ["treatment,versus,estimate,KR SE,KR df,KR lower,KR upper,REML SE,z lower,z upper,t lower,t upper"].concat(r.contrasts.map(function (c) {
      return [q(c.to), q(c.from), c.est, c.seKR, c.df, c.lower, c.upper, c.se, c.zLower, c.zUpper, c.tLower, c.tUpper].join(","); })).join("\n") + "\n";
  };

  function mount() {
    var doc = global.document, host = doc.getElementById("alm-smallsample"); if (!host || host.firstChild) return;
    host.innerHTML = '<h2 id="ks-title">Few trials: Kenward-Roger intervals</h2>' +
      '<p class="note">With few trials the usual random-effects interval is too narrow, because it treats τ² as known. The Kenward-Roger interval allows for that. In simulations with 6 to 20 trials and heterogeneity it covered the true effect in 95 to 99% of networks; the default interval of netmeta covered it in 87 to 93%. It is wider, and too cautious when there is no heterogeneity. Uses the data above, REML and the reference chosen there.</p>' +
      '<div class="actions"><button type="button" id="ks-run" class="secondary">Calculate Kenward-Roger intervals</button><label for="ks-exp"><input type="checkbox" id="ks-exp"> Show as ratios (exponentiate)</label>' +
      '<button type="button" id="ks-csv" class="secondary" disabled>Download intervals (CSV)</button></div>' +
      '<p id="ks-status" role="status" aria-live="polite" class="note">Not calculated.</p><div id="ks-out" hidden>' +
      '<div class="table-wrap" style="overflow-x:auto;contain:inline-size" tabindex="0" role="region" aria-label="Table of Kenward-Roger intervals"><table id="ks-table"><caption>Random effects (REML), 95% intervals</caption><thead><tr><th scope="col">Comparison</th><th scope="col">Estimate</th><th scope="col">Kenward-Roger</th><th scope="col">df</th><th scope="col">Normal quantile</th><th scope="col">t, df of Q</th></tr></thead><tbody id="ks-body"></tbody></table></div>' +
      '<p class="note" id="ks-note"></p><details><summary>R code that reproduces this</summary><pre tabindex="0" style="white-space:pre-wrap;font-size:0.78rem;overflow-x:auto"><code id="ks-r"></code></pre></details></div>';
    var $ = function (id) { return doc.getElementById(id); }, last = null;
    function clear(m) { last = null; $("ks-out").hidden = true; $("ks-body").innerHTML = ""; $("ks-r").textContent = ""; $("ks-note").textContent = ""; $("ks-csv").disabled = true; $("ks-status").textContent = m || "Inputs changed. Calculate again."; }
    function draw() {
      var ex = $("ks-exp").checked, f = function (x) { x = ex ? Math.exp(x) : x; return isFinite(x) ? (Math.abs(x) >= 1e4 || (x !== 0 && Math.abs(x) < 1e-3) ? x.toExponential(2) : x.toFixed(3)) : "NA"; };
      var iv = function (a, b) { return f(a) + " to " + f(b); }, nul = 0;
      $("ks-body").innerHTML = "";
      last.contrasts.forEach(function (c) {
        var tr0 = doc.createElement("tr");
        [c.to + " vs " + c.from, f(c.est), iv(c.lower, c.upper), c.df > 1e4 ? ">10000" : c.df.toFixed(1), iv(c.zLower, c.zUpper), iv(c.tLower, c.tUpper)].forEach(function (x, i) { var e = doc.createElement(i ? "td" : "th"); if (!i) e.scope = "row"; e.textContent = x; tr0.appendChild(e); });
        $("ks-body").appendChild(tr0);
        if (c.zLower * c.zUpper > 0 && c.lower * c.upper <= 0) nul++;
      });
      $("ks-note").textContent = (nul ? nul + " of " + last.contrasts.length + " comparisons exclude no difference with the normal quantile but not with Kenward-Roger. " : "No comparison changes between excluding and including no difference. ") +
        (last.contrasts.some(function (c) { return c.dfRaw < 3; }) ? "Degrees of freedom below 3 are raised to 3, as in the NMA package. " : "") +
        (last.tau2 === 0 ? "The estimated τ² is 0; the interval still allows for heterogeneity that few trials cannot show. " : "") + "No method corrects small-study effects.";
    }
    $("ks-run").addEventListener("click", function () {
      clear("Calculating.");
      var val = function (id) { var e = $(id); return e ? e.value : ""; };
      try {
        if (typeof global.__almNmaCompute !== "function") throw new Error("the page's analysis is not available.");
        var base = global.__almNmaCompute(val("f-data"), val("f-ref"), { tau: "REML", randomCi: "classic" });
        if (!base || !base.rows || !base.rows.length) throw new Error((base && base.error) || "the page has no usable data.");
        last = api.analyse(base.rows, { ref: val("f-ref") });
      } catch (e) { clear("Not calculated: " + e.message); return; }
      draw(); $("ks-r").textContent = api.rScript(last); $("ks-out").hidden = false; $("ks-csv").disabled = false;
      $("ks-status").textContent = last.k + " trials (" + last.multiArm + " multi-arm), " + last.treatments.length + " treatments, τ² = " + last.tau2.toPrecision(4) + " (REML).";
    });
    $("ks-exp").addEventListener("change", function () { if (last) draw(); });
    $("ks-csv").addEventListener("click", function () {
      if (!last) return; var a = doc.createElement("a"); a.href = URL.createObjectURL(new Blob([api.csv(last)], { type: "text/csv;charset=utf-8" })); a.download = "nma-kenward-roger.csv"; doc.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    });
    var stale = function (ev) { if (ev && ev.target && /^f-/.test(ev.target.id || "") && last) clear(); };
    doc.addEventListener("input", stale, true); doc.addEventListener("change", stale, true);
    var league = $("league-host");
    if (league && typeof MutationObserver === "function") new MutationObserver(function () { if (last) clear(); }).observe(league, { childList: true, subtree: true });
  }
  api.mount = mount;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNmaSmallSample = api;
  if (typeof document !== "undefined") { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount(); }
})(typeof window !== "undefined" ? window : globalThis);
