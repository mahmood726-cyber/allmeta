/* km-reconstructor/rmst-panel.js -- RMST difference of the two stored arms (engine: rmst-diff.js), shown below the two-arm
 * comparison. Reads the arms through window.__almKmArms(); changes none of the page's other results. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); }, last = null;
  function f(x) { return Math.abs(x) >= 100 ? x.toFixed(1) : x.toFixed(3); }
  function num(t) { return /^\s*(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(t) ? Number(t) : NaN; }

  function text(r) {
    if (!r.ok) return "RMST difference not computed: " + r.error + ".";
    var s = "Horizon " + f(r.tau) + ". RMST: arm 1 " + f(r.arm1.rmst) + " (SE " + f(r.arm1.se) + "), arm 2 " + f(r.arm2.rmst) + " (SE " + f(r.arm2.se) + "). Difference, arm 2 minus arm 1: " + f(r.diff);
    if (r.refused) return s + ". No interval: " + r.refused + ", so its uncertainty cannot be estimated from the curve.";
    return s + " (small-sample 95% CI " + f(r.ci[0]) + " to " + f(r.ci[1]) + "; usual 95% CI, as survRM2 prints, " + f(r.wald[0]) + " to " + f(r.wald[1]) + ").";
  }
  function rScript(arms, r) {
    var v = function (a, k) { return "c(" + a.map(function (x) { return String(x[k]); }).join(", ") + ")"; }, two = function (c) { return c ? "c(" + c.join(", ") + ")" : "c(NA, NA)"; };
    return ["# RMST difference of the two arms stored on allmeta, recomputed with survival (and survRM2 when installed).",
      "# Complementary log-log arm intervals combined by MOVER: the page's combination, not a difference interval from Chen et al.",
      "a1 <- data.frame(time = " + v(arms[0], "time") + ",", "  event = " + v(arms[0], "event") + ")",
      "a2 <- data.frame(time = " + v(arms[1], "time") + ",", "  event = " + v(arms[1], "event") + ")",
      "tau <- " + r.tau + "; page <- list(rmst = " + two([r.arm1.rmst, r.arm2.rmst]) + ", se = " + two([r.arm1.se, r.arm2.se]) + ", diff = " + r.diff + ", wald = " + two(r.wald) + ", small = " + two(r.ci) + ")",
      "d <- rbind(cbind(a1, arm = 0), cbind(a2, arm = 1)); z <- qnorm(.975); ok <- TRUE",
      "show <- function(what, page, r) { m <- isTRUE(all.equal(page, r, tolerance = 1e-8)); ok <<- ok && m; cat(sprintf('%-34s page %s   R %s   %s\\n', what, paste(signif(page, 8), collapse = ' '), paste(signif(r, 8), collapse = ' '), if (m) 'ok' else 'DIFFERENT')) }",
      "arm <- function(a) { fit <- survival::survfit(survival::Surv(time, event) ~ 1, data = a); unname(summary(fit, rmean = tau)$table[c('rmean', 'se(rmean)')]) }",
      "a <- arm(a1); b <- arm(a2); dd <- b[1] - a[1]; se <- sqrt(a[2]^2 + b[2]^2)",
      "show('arm RMSTs', page$rmst, c(a[1], b[1])); show('arm standard errors', page$se, c(a[2], b[2])); show('difference', page$diff, dd)",
      "if (!anyNA(page$wald)) {",
      "  show('usual 95% CI', page$wald, dd + c(-1, 1) * z * se)",
      "  interval <- function(x) { q <- x[1] / tau; y <- log(-log(q)); w <- z * x[2] / tau / abs(q * log(q)); c(x[1], tau * exp(-exp(y + w)), tau * exp(-exp(y - w))) }",
      "  x1 <- interval(a); x2 <- interval(b)",
      "  show('small-sample 95% CI', page$small, unname(c(dd - sqrt((x2[1] - x2[2])^2 + (x1[3] - x1[1])^2), dd + sqrt((x2[3] - x2[1])^2 + (x1[1] - x1[2])^2))))",
      "} else { stopifnot(any(c(a[2], b[2]) <= 0)); cat('No interval: an arm has no usable event before the horizon.\\n') }",
      "if (requireNamespace('survRM2', quietly = TRUE)) {",
      "  fit <- survRM2::rmst2(d$time, d$event, d$arm, tau = tau); u <- as.numeric(fit$unadjusted.result[1, 1:3])",
      "  show('survRM2 difference', page$diff, u[1]); if (!anyNA(page$wald)) show('survRM2 usual 95% CI', page$wald, u[2:3])",
      "} else cat('survRM2 not installed; checked with survival.\\n')",
      "cat(if (ok) 'MATCH' else 'MISMATCH', ' (survival ', as.character(packageVersion('survival')), ')\\n', sep = '')",
      "if (!ok) stop('Page and R differ')", ""].join("\n");
  }
  function update(fresh) {
    var arms = window.__almKmArms(), out = $("rmst-out"); last = null; $("rmst-r").disabled = true;
    if (!arms[0] || !arms[1]) { out.textContent = "Store both arms first."; $("rmst-tau").value = ""; return; }
    if (fresh === true || $("rmst-tau").value.trim() === "") $("rmst-tau").value = String(window.AlmKmRmst.maxTau(arms[0], arms[1]));
    var r = window.AlmKmRmst.difference(arms[0], arms[1], num($("rmst-tau").value)); out.textContent = text(r);
    if (r.ok) { last = { arms: arms, r: r }; $("rmst-r").disabled = false; }
  }
  function mount() {
    var host = $("cmp-panel"); if (!host || !host.parentNode || $("rmst-panel")) return;
    var sec = document.createElement("section"); sec.className = "panel"; sec.id = "rmst-panel"; sec.setAttribute("aria-label", "RMST difference");
    sec.innerHTML = "<h2>Difference in restricted mean survival time</h2>" +
      '<div class="note" style="margin:0 0 .5rem">Average event-free time gained up to a chosen horizon, from the two stored arms. It needs no proportional-hazards assumption. The small-sample interval uses the complementary log-log scale of RMST / horizon (after Chen et al. 2025, doi:10.1186/s12874-025-02563-9) and combines the arm intervals by the MOVER rule. The paper gives tests; the interval for the difference is our combination. It is not guaranteed to improve coverage, especially with few events. Neither interval includes error from reading or reconstructing the curve. No interval is reported when an arm has no usable event before the horizon.</div>' +
      '<div style="display:flex;gap:.5rem;flex-wrap:wrap;align-items:center"><label for="rmst-tau" style="margin:0">Horizon</label><input id="rmst-tau" type="text" inputmode="decimal" autocomplete="off" style="width:9em"><button type="button" id="rmst-r" class="secondary" disabled>Download R script (RMST)</button></div>' +
      '<p id="rmst-out" role="status" aria-live="polite" style="margin:.5rem 0 0">Store both arms first.</p>';
    host.parentNode.insertBefore(sec, host.nextSibling);
    // Registered after the page's own handlers, so the arms are already stored when these run.
    ["cmp-set1", "cmp-set2", "cmp-clear"].forEach(function (id) { $(id).addEventListener("click", function () { update(true); }); });
    $("rmst-tau").addEventListener("input", function () { if ($("rmst-tau").value.trim() === "") { last = null; $("rmst-r").disabled = true; $("rmst-out").textContent = "Enter a horizon."; } else update(); });
    $("rmst-r").addEventListener("click", function () {
      if (!last) return;
      var url = URL.createObjectURL(new Blob([rScript(last.arms, last.r)], { type: "text/plain;charset=utf-8" })), a = document.createElement("a");
      a.href = url; a.download = "rmst-difference.R"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
    });
    update(true);
  }
  var api = { text: text, rScript: rScript };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  window.AlmKmRmstPanel = api;
  if (document.readyState !== "loading") mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
