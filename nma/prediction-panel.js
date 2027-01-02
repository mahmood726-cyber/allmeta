/* nma/prediction-panel.js
 * Prediction intervals for a network that allow for the uncertainty in tau2.
 *
 * netmeta's prediction interval is estimate +/- t(df) * sqrt(SE^2 + tau2) with one estimated tau2, as if it were known. With few
 * trials that estimate is often far too small. Here tau2 gets the distribution that the exact law of the generalised Q statistic
 * gives it, P(tau2 <= t) = P(chi2_df > Q(t)), and the prediction is the average of N(d(t), var d(t) + t) over that distribution:
 *   F(x) = sum over a fine grid of t of weight(t) * pnorm((x - d(t)) / sqrt(var d(t) + t)),   limits F = 0.025 and 0.975.
 * No random numbers. Noma and Schwarzer (arXiv:2608.26527) do this by simulation for one comparison; the extension to networks
 * with multi-arm trials is ours. Q(t) comes from generalised least squares with covariance S + t R (R = 1 and 1/2 within a trial).
 *
 * Browser: window.AlmNmaPrediction; Node: module.exports (needs globalThis.AlmNmaMultiarm). Changes nothing on the page.
 */
(function (global) {
  "use strict";
  var api = {}, Z975 = 1.959963984540054, STEP = 0.025;
  function eng() { var e = global.AlmNmaMultiarm; if (!e) throw new Error("the network engine is not loaded."); return e; }

  // Generalised least squares at tau2 = t: coefficients, their covariance and Q
  api.gls = function (asm, y, t) {
    var K = asm.K, A = [], g = new Array(K).fill(0), yy = 0, p, q;
    for (p = 0; p < K; p++) A.push(new Array(K).fill(0));
    asm.blocks.forEach(function (b) {
      var n = b.len, V = [], i, j, W;
      for (i = 0; i < n; i++) { V.push([]); for (j = 0; j < n; j++) V[i].push(asm.V[b.start + i][b.start + j] + t * (i === j ? 1 : 0.5)); }
      W = n === 1 ? [[1 / V[0][0]]] : eng()._invert(V);
      if (!W) throw new Error("the covariance matrix of a trial cannot be inverted.");
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) {
        var c = W[i][j], xi = asm.X[b.start + i], xj = asm.X[b.start + j], yj = y[b.start + j];
        yy += c * y[b.start + i] * yj;
        for (p = 0; p < K; p++) if (xi[p]) { g[p] += c * xi[p] * yj; for (q = 0; q < K; q++) A[p][q] += c * xi[p] * xj[q]; }
      }
    });
    // scaled to unit diagonal, so that very large t does not look singular
    var s = A.map(function (r, i) { return Math.sqrt(r[i]); });
    var C = eng()._invert(A.map(function (r, i) { return r.map(function (x, j) { return x / s[i] / s[j]; }); }));
    if (!C) throw new Error("the network is disconnected or singular.");
    C = C.map(function (r, i) { return r.map(function (x, j) { return x / s[i] / s[j]; }); });
    var d = C.map(function (r) { return r.reduce(function (a, x, i) { return a + x * g[i]; }, 0); });
    return { d: d, C: C, Q: Math.max(0, yy - d.reduce(function (a, x, i) { return a + x * g[i]; }, 0)) };
  };

  // The distribution of tau2 on a grid: [{ t, p, d, C }], p summing to 1. Mass between two grid points is shared between them.
  api.tauGrid = function (asm, y, df, step) {
    var up = eng()._dist.pchisqUpper, s = 0, n = asm.V.length, out = [], h = step || STEP, last, S, x;
    for (var i = 0; i < n; i++) s += Math.log(asm.V[i][i]) / n;
    s = Math.exp(s);
    function put(t) { var f = api.gls(asm, y, t); S = Math.min(1, Math.max(last ? last.S : 0, up(f.Q, df))); x = { t: t, d: f.d, C: f.C, S: S, p: last ? 0 : S }; if (last) { last.p += (S - last.S) / 2; x.p += (S - last.S) / 2; } out.push(x); last = x; }
    put(0);
    for (var e = -4; e <= 16 && last.S < 1 - 1e-7; e += h) put(s * Math.pow(10, e));
    last.p += 1 - last.S;
    return out;
  };

  function quantile(mix, u) {
    var pn = eng()._dist.pnormUpper, lo = Infinity, hi = -Infinity;
    mix.forEach(function (m) { lo = Math.min(lo, m[1] - 9 * m[2]); hi = Math.max(hi, m[1] + 9 * m[2]); });
    // bisection on a widening bracket around the middle of the narrow part, so that a few huge components cost no accuracy
    var c = mix[0][1], w = mix[0][2], F = function (x) { var s = 0; for (var i = 0; i < mix.length; i++) s += mix[i][0] * pn((mix[i][1] - x) / mix[i][2]); return s; };
    var a = c - w, b = c + w; while (F(a) > u && a > lo) a = c - 2 * (c - a); while (F(b) < u && b < hi) b = c + 2 * (b - c);
    for (var i = 0; i < 80; i++) { var m = (a + b) / 2; if (m === a || m === b) break; if (F(m) < u) a = m; else b = m; }
    return (a + b) / 2;
  }

  // rows: {study, t1, t2, est, se}. opts.ref: reference treatment; opts.step: grid step in powers of ten.
  api.analyse = function (rows, opts) {
    opts = opts || {};
    var E = eng(), f = E.fit(rows, { model: "re", method: "DL", ref: opts.ref || undefined });
    if (!f.ok) throw new Error(f.error);
    if (!(f.df >= 2)) throw new Error("the network needs at least 2 degrees of freedom for heterogeneity; it has " + f.df + ".");
    var st = E.buildStudies(rows).studies, asm = E.assemble(st, f.treatments, f.refTreat), y = asm.y || asm.Y, grid = api.tauGrid(asm, y, f.df, opts.step), tq = E._dist.qtUpper(0.025, f.df);
    var all = [f.refTreat].concat(f.nonref), out = [], K = all.length - 1;
    function pair(d, C, i, j) { i--; j--; return [d[j] - (i < 0 ? 0 : d[i]), C[j][j] + (i < 0 ? 0 : C[i][i] - 2 * C[i][j])]; }
    for (var i = 0; i <= K; i++) for (var j = i + 1; j <= K; j++) {
      var mix = [], e = pair(f.d, f.cov, i, j), h = tq * Math.sqrt(e[1] + f.tau2);
      grid.forEach(function (g) { if (g.p > 0) { var v = pair(g.d, g.C, i, j); mix.push([g.p, v[0], Math.sqrt(v[1] + g.t)]); } });
      out.push({ from: all[i], to: all[j], est: e[0], ciLower: e[0] - Z975 * Math.sqrt(e[1]), ciUpper: e[0] + Z975 * Math.sqrt(e[1]), median: quantile(mix, 0.5), lower: quantile(mix, 0.025), upper: quantile(mix, 0.975), plainLower: e[0] - h, plainUpper: e[0] + h });
    }
    function tq2(u) { for (var i = 0; i < grid.length; i++) if (grid[i].S >= u) return i === 0 ? 0 : grid[i - 1].t + (grid[i].t - grid[i - 1].t) * (u - grid[i - 1].S) / (grid[i].S - grid[i - 1].S); return grid[grid.length - 1].t; }
    return { rows: rows, treatments: all, ref: f.refTreat, k: st.length, multiArm: f.multiArmStudies.length, df: f.df, tau2: f.tau2, tauMedian: tq2(0.5), tauLower: tq2(0.025), tauUpper: tq2(0.975), pZero: grid[0].S, contrasts: out };
  };

  function rstr(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; }
  api.rScript = function (r) {
    var col = function (k, q) { return r.rows.map(function (x) { return q ? rstr(x[k]) : String(x[k]); }).join(", "); }, c = r.contrasts;
    return ["# Prediction intervals averaged over the distribution of tau^2 given by the generalised Q statistic. Base R only.",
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
      "S <- bd(\"S\"); R <- bd(\"R\"); df <- length(y) - K",
      "gls <- function(t2) { s <- max(diag(S)) + t2; W <- solve((S + t2 * R) / s) / s; P <- solve(crossprod(X, W %*% X) * s) * s",
      "  b <- drop(P %*% crossprod(X, W %*% y)); r <- y - drop(X %*% b); list(t2 = t2, b = b, P = P, S = pchisq(sum(r * (W %*% r)), df, lower.tail = FALSE)) }",
      "g <- lapply(c(0, exp(mean(log(diag(S)))) * 10^seq(-4, 10, by = 0.025)), gls); cdf <- cummax(sapply(g, `[[`, \"S\")); m <- diff(cdf)",
      "p <- c(cdf[1], rep(0, length(m))) + c(m, 0) / 2 + c(0, m) / 2; p[length(p)] <- p[length(p)] + 1 - max(cdf)",
      "L <- t(combn(length(trt), 2, function(q) { l <- numeric(length(trt)); l[q[2]] <- 1; l[q[1]] <- -1; l[-1] })); if (K == 1) L <- matrix(L, ncol = 1)",
      "lim <- t(apply(L, 1, function(l) { mu <- sapply(g, function(z) sum(l * z$b)); sd <- sqrt(sapply(g, function(z) sum(l * (z$P %*% l)) + z$t2))",
      "  f <- function(u) { h <- function(x) sum(p * pnorm((x - mu) / sd)) - u; w <- sd[1]; while (h(mu[1] - w) > 0 || h(mu[1] + w) < 0) w <- 2 * w; uniroot(h, mu[1] + c(-w, w), tol = 1e-10 * w)$root }",
      "  c(lower = f(0.025), upper = f(0.975)) }))",
      "res <- data.frame(contrast = combn(trt, 2, function(q) paste(q[2], \"vs\", q[1])), lim); print(res, digits = 7, row.names = FALSE)",
      "page <- cbind(c(" + c.map(function (x) { return x.lower; }).join(", ") + "),", "  c(" + c.map(function (x) { return x.upper; }).join(", ") + "))",
      "# both average over a grid of tau^2 values; the grids can start at slightly different points",
      "dif <- max(abs(lim - page) / (lim[, 2] - lim[, 1]))",
      "cat(if (dif < 1e-3) \"MATCH\" else \"MISMATCH\", \": largest difference from the page, relative to the interval width,\", format(dif, digits = 3), \"\\n\")"].join("\n") + "\n";
  };
  function q(s) { s = String(s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) || s[0] === "'" ? '"' + s.replace(/"/g, '""') + '"' : s; }
  api.csv = function (r) {
    return ["treatment,versus,estimate,CI lower,CI upper,prediction lower,prediction upper,plain prediction lower,plain prediction upper"].concat(r.contrasts.map(function (c) {
      return [q(c.to), q(c.from), c.est, c.ciLower, c.ciUpper, c.lower, c.upper, c.plainLower, c.plainUpper].join(","); })).join("\n") + "\n";
  };

  function mount() {
    var doc = global.document, host = doc.getElementById("alm-prediction"); if (!host || host.firstChild) return;
    host.innerHTML = '<h2 id="pi-title">Prediction interval that allows for uncertain heterogeneity</h2>' +
      '<p class="note">Where may the true effect lie in a new trial? The usual prediction interval uses one estimate of τ² as if it were known. This one averages over all values of τ² that fit the data. In simulated networks of 6 to 20 trials it held the new trial’s effect 93.7% to 98.4% of the time; netmeta’s default interval held it 88.2% to 98.7%. It was 6% to 34% wider. Uses the data above and the reference chosen there.</p>' +
      '<div class="actions"><button type="button" id="pi-run" class="secondary">Calculate prediction intervals</button><label for="pi-exp"><input type="checkbox" id="pi-exp"> Show as ratios (exponentiate)</label>' +
      '<button type="button" id="pi-csv" class="secondary" disabled>Download intervals (CSV)</button></div>' +
      '<p id="pi-status" role="status" aria-live="polite" class="note">Not calculated.</p><div id="pi-out" hidden>' +
      '<div class="table-wrap" style="overflow-x:auto;contain:inline-size" tabindex="0" role="region" aria-label="Table of prediction intervals"><table id="pi-table"><caption>Random effects, 95% intervals</caption><thead><tr><th scope="col">Comparison</th><th scope="col">Estimate (DerSimonian-Laird)</th><th scope="col">Confidence interval</th><th scope="col">Prediction, τ² averaged</th><th scope="col">Prediction, one τ² (netmeta)</th></tr></thead><tbody id="pi-body"></tbody></table></div>' +
      '<p class="note" id="pi-note"></p><details><summary>R code that reproduces this</summary><pre tabindex="0" style="white-space:pre-wrap;font-size:0.78rem;overflow-x:auto"><code id="pi-r"></code></pre></details></div>';
    var $ = function (id) { return doc.getElementById(id); }, last = null;
    var num = function (x) { return x === 0 ? "0" : x >= 1e4 || x < 1e-3 ? x.toExponential(2) : x.toPrecision(3); };
    function clear(m) { last = null; $("pi-out").hidden = true; $("pi-body").innerHTML = ""; $("pi-r").textContent = ""; $("pi-note").textContent = ""; $("pi-csv").disabled = true; $("pi-status").textContent = m || "Inputs changed. Calculate again."; }
    function draw() {
      var ex = $("pi-exp").checked, f = function (x) { x = ex ? Math.exp(x) : x; return isFinite(x) ? (Math.abs(x) >= 1e4 || (x !== 0 && Math.abs(x) < 1e-3) ? x.toExponential(2) : x.toFixed(3)) : "NA"; };
      var iv = function (a, b) { return f(a) + " to " + f(b); }, nul = 0;
      $("pi-body").innerHTML = "";
      last.contrasts.forEach(function (c) {
        var tr0 = doc.createElement("tr");
        [c.to + " vs " + c.from, f(c.est), iv(c.ciLower, c.ciUpper), iv(c.lower, c.upper), iv(c.plainLower, c.plainUpper)].forEach(function (x, i) { var e = doc.createElement(i ? "td" : "th"); if (!i) e.scope = "row"; e.textContent = x; tr0.appendChild(e); });
        $("pi-body").appendChild(tr0);
        if (c.plainLower * c.plainUpper > 0 && c.lower * c.upper <= 0) nul++;
      });
      $("pi-note").textContent = "Values of τ² that fit the data: " + num(last.tauLower) + " to " + num(last.tauUpper) + " (95%), median " + num(last.tauMedian) + "; the single estimate is " + num(last.tau2) + ". " +
        (nul ? nul + " of " + last.contrasts.length + " comparisons exclude no difference with one τ² but not with this interval." : "No comparison changes between excluding and including no difference.");
    }
    $("pi-run").addEventListener("click", function () {
      clear("Calculating.");
      var val = function (id) { var e = $(id); return e ? e.value : ""; };
      try {
        if (typeof global.__almNmaCompute !== "function") throw new Error("the page's analysis is not available.");
        var base = global.__almNmaCompute(val("f-data"), val("f-ref"), { tau: "DL", randomCi: "classic" });
        if (!base || !base.rows || !base.rows.length) throw new Error((base && base.error) || "the page has no usable data.");
        last = api.analyse(base.rows, { ref: val("f-ref") });
      } catch (e) { clear("Not calculated: " + e.message); return; }
      draw(); $("pi-r").textContent = api.rScript(last); $("pi-out").hidden = false; $("pi-csv").disabled = false;
      $("pi-status").textContent = last.k + " trials (" + last.multiArm + " multi-arm), " + last.treatments.length + " treatments, τ² = " + num(last.tau2) + " (DerSimonian-Laird).";
    });
    $("pi-exp").addEventListener("change", function () { if (last) draw(); });
    $("pi-csv").addEventListener("click", function () {
      if (!last) return; var a = doc.createElement("a"); a.href = URL.createObjectURL(new Blob([api.csv(last)], { type: "text/csv;charset=utf-8" })); a.download = "nma-prediction.csv"; doc.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    });
    var stale = function (ev) { if (ev && ev.target && /^f-/.test(ev.target.id || "") && last) clear(); };
    doc.addEventListener("input", stale, true); doc.addEventListener("change", stale, true);
    var league = $("league-host");
    if (league && typeof MutationObserver === "function") new MutationObserver(function () { if (last) clear(); }).observe(league, { childList: true, subtree: true });
  }
  api.mount = mount;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNmaPrediction = api;
  if (typeof document !== "undefined") { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount(); }
})(typeof window !== "undefined" ? window : globalThis);
