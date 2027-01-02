/* surrogate-validation/r2-panel.js -- calibrated 95% interval for the trial-level R2 (engine: r2-calibrated.js), run on request
 * for six-column trials. Shown inside the bivariate panel's section; changes none of the page's other results. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); }, run = 0, last = null;
  function n(x) { return x.toFixed(3); }

  function text(s) {
    if (!s.ok) return "Not computed: " + s.error + ".";
    return "Calibrated 95% interval for the trial-level R² of the true effects: " + n(s.r2[0]) + " to " + n(s.r2[1]) + " (correlation " + n(s.rho[0]) + " to " + n(s.rho[1]) + "), from " + s.k + " trials, " + s.B + " simulated datasets per tested correlation." +
      (s.r2[1] - s.r2[0] > 0.8 ? " These trials say almost nothing about the strength of the surrogate." : "");
  }
  function rScript(pairs, s) {
    var v = function (h) { return "c(" + pairs.map(h).map(String).join(", ") + ")"; }, at = function (r) { return s.points.filter(function (p) { return p.rho === r; })[0]; }, lo = at(s.rho[0]), hi = at(s.rho[1]);
    return ["# Calibrated interval for the trial-level R2 of the Ahmadmeta Surrogate validation page, checked in R. Needs metafor. Takes a few minutes.",
      "d <- data.frame(s = " + v(function (p) { return p.s; }) + ",", "  f = " + v(function (p) { return p.f; }) + ",", "  seS = " + v(function (p) { return p.seS; }) + ",", "  seF = " + v(function (p) { return p.seF; }) + ",", "  r = " + v(function (p) { return p.rho || 0; }) + ")",
      "# correlation tested, page's likelihood-ratio statistic, page's simulated p-value (" + s.B + " datasets)",
      "ends <- data.frame(rho = c(" + lo.rho + ", " + hi.rho + "), T = c(" + lo.T + ", " + hi.T + "), p = c(" + lo.p + ", " + hi.p + "))",
      "B <- 199; k <- nrow(d); set.seed(1); c1 <- sd(d$s); c2 <- sd(d$f); d$s <- d$s / c1; d$seS <- d$seS / c1; d$f <- d$f / c2; d$seF <- d$seF / c2",
      "V <- lapply(seq_len(k), function(i) matrix(c(d$seS[i]^2, d$r[i] * d$seS[i] * d$seF[i], d$r[i] * d$seS[i] * d$seF[i], d$seF[i]^2), 2))",
      "long <- data.frame(trial = rep(seq_len(k), each = 2), o = factor(rep(c('s', 'f'), k), c('s', 'f')))",
      "fit <- function(y, rho = NA) { best <- NULL",
      "  for (opt in c('nlminb', 'Nelder-Mead')) { m <- suppressWarnings(try(metafor::rma.mv(y, metafor::bldiag(V), mods = ~ o - 1, random = ~ o | trial, struct = 'UN', data = long, rho = rho, method = 'REML', control = list(optimizer = if (opt == 'nlminb') opt else 'optim', optmethod = 'Nelder-Mead')), silent = TRUE))",
      "    if (!inherits(m, 'try-error') && (is.null(best) || logLik(m) > logLik(best))) best <- m }; best }",
      "y <- as.vector(rbind(d$s, d$f)); full <- fit(y); ok <- TRUE",
      "for (i in 1:2) { r0 <- max(-.999999, min(.999999, ends$rho[i])); m0 <- fit(y, r0); T <- max(0, 2 * as.numeric(logLik(full) - logLik(m0)))",
      "  P <- diag(m0$tau2); P[1, 2] <- P[2, 1] <- r0 * sqrt(prod(m0$tau2)); L <- lapply(V, function(v) t(chol(v + P + diag(1e-12, 2))))",
      "  Ts <- replicate(B, { ys <- unlist(lapply(L, function(l) l %*% rnorm(2))); a <- fit(ys); b <- fit(ys, r0); if (is.null(a) || is.null(b)) Inf else 2 * as.numeric(logLik(a) - logLik(b)) })",
      "  p <- (1 + sum(Ts >= T - 1e-7)) / (B + 1); q <- (p + ends$p[i]) / 2; se <- sqrt(max(q * (1 - q), .01) * (1 / B + 1 / " + s.B + "))",
      "  m <- abs(T - ends$T[i]) < 1e-3 * max(1, T) && abs(p - ends$p[i]) < 3.5 * se; ok <- ok && m",
      "  cat(sprintf('correlation %.4f   statistic: page %.4f, metafor %.4f   p: page %.3f, R %.3f   %s\\n', ends$rho[i], ends$T[i], T, ends$p[i], p, if (m) 'ok' else 'DIFFERENT')) }",
      "cat(if (ok) 'MATCH' else 'MISMATCH', ' within simulation error (metafor ', as.character(packageVersion('metafor')), ')\\n', sep = '')", ""].join("\n");
  }
  function clear() { run++; last = null; $("r2c-r").disabled = true; $("r2c-go").disabled = false; $("r2c-stop").hidden = true; $("r2c-out").textContent = ""; }
  function start() {
    clear(); var id = run, pairs = window.__lastSurrogatePairs, six = pairs && pairs.length && typeof pairs[0].seS === "number";
    if (!six) { $("r2c-out").textContent = "Not computed: enter six-column trials first."; return; }
    var s = window.AlmSurrogateR2Calibrated.interval({ pairs: pairs }); if (!s.ok) { $("r2c-out").textContent = text(s); return; }
    $("r2c-go").disabled = true; $("r2c-stop").hidden = false;
    (function next() {
      if (id !== run) return;   // trials changed or Stop pressed
      s.step();
      if (s.done || !s.ok) { $("r2c-go").disabled = false; $("r2c-stop").hidden = true; $("r2c-out").textContent = text(s); if (s.ok) { last = { pairs: pairs, s: s }; $("r2c-r").disabled = false; } return; }
      if (s.evaluated % 5 === 1) $("r2c-out").textContent = "Working: " + s.evaluated + " of about 50 correlations tested.";
      setTimeout(next, 0);
    })();
  }
  function mount() {
    var host = $("biv-panel"); if (!host || !host.appendChild || $("r2c")) return;
    var box = document.createElement("div"); box.id = "r2c";
    box.innerHTML = '<h3 style="font-size:.95rem;margin:.9rem 0 .3rem">Interval for few trials</h3>' +
      '<p class="hint" style="margin:0 0 .5rem">The interval above uses a cut-off that is right with many trials. This one works out the cut-off for these trials by simulation from the fitted model. In our simulations with 5 to 20 trials it held the true value 93% to 98% of the time, against 93% to 100% for the interval above, so it is usually about as wide or a little narrower. It takes some seconds to a minute.</p>' +
      '<p style="margin:0"><button type="button" id="r2c-go">Compute calibrated interval</button> <button type="button" id="r2c-stop" hidden>Stop</button> <button type="button" id="r2c-r" disabled>Download R script (calibrated interval)</button></p>' +
      '<p id="r2c-out" role="status" aria-live="polite" style="margin:.5rem 0 0"></p>';
    host.appendChild(box);
    $("r2c-go").addEventListener("click", start);
    $("r2c-stop").addEventListener("click", function () { clear(); $("r2c-out").textContent = "Stopped."; });
    $("f-data").addEventListener("input", clear); $("f-format").addEventListener("change", clear);
    ["btn-run", "btn-example", "btn-example-biv"].forEach(function (id) { $(id).addEventListener("click", clear); });
    $("r2c-r").addEventListener("click", function () {
      if (!last) return;
      var url = URL.createObjectURL(new Blob([rScript(last.pairs, last.s)], { type: "text/plain;charset=utf-8" })), a = document.createElement("a");
      a.href = url; a.download = "surrogate-r2-interval.R"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
    });
  }
  var api = { text: text, rScript: rScript };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  window.AlmSurrogateR2Panel = api;
  if (document.readyState !== "loading") mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
