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
  // Reading-tolerance bound (km-envelope.js): what the difference in area under the PLOTTED curves can be, given the stated
  // reading error. Not a confidence interval; says nothing about sampling error.
  function envText(e, tolT, tolS) {
    if (!e.ok) return "Reading-tolerance bound not computed: " + e.error + ".";
    return "Reading-tolerance bound for the difference, arm 2 minus arm 1, at horizon " + f(e.tau) + ": " + f(e.lower) + " to " + f(e.upper) +
      " (every digitised point within \u00b1" + tolT + " in time and \u00b1" + tolS + " in survival of the true curve). " +
      (e.direction === "not fixed" ? "This range includes 0: reading error alone leaves the direction open." :
        "This range excludes 0 (" + e.direction + "): the direction does not depend on reading error if the tolerances are right.") +
      " It is not a confidence interval: it ignores sampling error (see the intervals above) and does not use the at-risk table.";
  }
  function rScript(arms, r) {
    var v = function (a, k) { return "c(" + a.map(function (x) { return String(x[k]); }).join(", ") + ")"; }, two = function (c) { return c ? "c(" + c.join(", ") + ")" : "c(NA, NA)"; };
    return ["# RMST difference of the two arms stored on the allmeta km-reconstructor page, recomputed in R. Needs survRM2.",
      "a1 <- data.frame(time = " + v(arms[0], "time") + ",", "  event = " + v(arms[0], "event") + ")",
      "a2 <- data.frame(time = " + v(arms[1], "time") + ",", "  event = " + v(arms[1], "event") + ")",
      "tau <- " + r.tau + "; page <- list(diff = " + r.diff + ", wald = " + two(r.wald) + ", small = " + two(r.ci) + ")",
      "d <- rbind(cbind(a1, arm = 0), cbind(a2, arm = 1)); z <- qnorm(.975); ok <- TRUE",
      "show <- function(what, page, r) { m <- isTRUE(all.equal(page, r, tolerance = 1e-8)); ok <<- ok && m; cat(sprintf('%-34s page %s   R %s   %s\\n', what, paste(signif(page, 8), collapse = ' '), paste(signif(r, 8), collapse = ' '), if (m) 'ok' else 'DIFFERENT')) }",
      "fit <- survRM2::rmst2(d$time, d$event, d$arm, tau = tau)",
      "u <- as.numeric(fit$unadjusted.result[1, 1:3]); show('difference', page$diff, u[1])",
      "if (!anyNA(page$wald)) {",
      "  show('usual 95% CI (survRM2)', page$wald, u[2:3])",
      "  arm <- function(x) { m <- x$rmst[1]; s <- x$rmst[2] / tau; q <- m / tau; k <- exp(z * s / (q * -log(q))); c(m, tau * q^k, tau * q^(1 / k)) }",
      "  x1 <- arm(fit$RMST.arm0); x2 <- arm(fit$RMST.arm1); dd <- unname(x2[1] - x1[1])",
      "  show('small-sample 95% CI', page$small, unname(c(dd - sqrt((x2[1] - x2[2])^2 + (x1[3] - x1[1])^2), dd + sqrt((x2[3] - x2[1])^2 + (x1[1] - x1[2])^2))))",
      "}", "cat(if (ok) 'MATCH' else 'MISMATCH', ' (survRM2 ', as.character(packageVersion('survRM2')), ')\\n', sep = '')", ""].join("\n");
  }
  function update(fresh) {
    var arms = window.__almKmArms(), out = $("rmst-out"); last = null; $("rmst-r").disabled = true;
    if (!arms[0] || !arms[1]) { out.textContent = "Store both arms first."; $("rmst-tau").value = ""; envelope(null); return; }
    if (fresh === true || $("rmst-tau").value.trim() === "") $("rmst-tau").value = String(window.AlmKmRmst.maxTau(arms[0], arms[1]));
    var r = window.AlmKmRmst.difference(arms[0], arms[1], num($("rmst-tau").value)); out.textContent = text(r);
    if (r.ok) { last = { arms: arms, r: r }; $("rmst-r").disabled = false; }
    envelope(r);
  }
  function envelope(r) {
    var out = $("rmst-env-out"); if (!out) return;
    var curves = window.__almKmArmCurves ? window.__almKmArmCurves() : [], tt = $("rmst-tolt").value.trim(), ts = $("rmst-tols").value.trim();
    if (!curves[0] || !curves[1]) { out.textContent = "Store both arms first."; return; }
    if (tt === "" || ts === "") { out.textContent = "Enter how closely you read the curve (both boxes) to see the bound."; return; }
    var a = num(tt), b = num(ts), tau = num($("rmst-tau").value);
    if (!isFinite(a) || !isFinite(b)) { out.textContent = "The tolerances must be numbers of 0 or more."; return; }
    out.textContent = envText(window.AlmKmEnvelope.difference(curves[0], curves[1], a, b, tau), a, b);
  }
  function mount() {
    var host = $("cmp-panel"); if (!host || !host.parentNode || $("rmst-panel")) return;
    var sec = document.createElement("section"); sec.className = "panel"; sec.id = "rmst-panel"; sec.setAttribute("aria-label", "RMST difference");
    sec.innerHTML = "<h2>Difference in restricted mean survival time</h2>" +
      '<div class="note" style="margin:0 0 .5rem">Average event-free time gained up to a chosen horizon, from the two stored arms. It needs no proportional-hazards assumption. The small-sample interval works on the complementary log-log scale of RMST / horizon (after Chen et al. 2025) and joins the two arms by the MOVER rule. In our simulations with 15 to 25 patients per arm and at least half having an event, it covered the true difference about 95% of the time against 93% to 94% for the usual interval. With 15 per arm and only 20% having an event it did worse, so treat such small data with caution. Intervals treat the reconstructed data as real patient data, so error from reading the curve is not included.</div>' +
      '<div style="display:flex;gap:.5rem;flex-wrap:wrap;align-items:center"><label for="rmst-tau" style="margin:0">Horizon</label><input id="rmst-tau" type="text" inputmode="decimal" autocomplete="off" style="width:9em"><button type="button" id="rmst-r" class="secondary" disabled>Download R script (RMST)</button></div>' +
      '<p id="rmst-out" role="status" aria-live="polite" style="margin:.5rem 0 0">Store both arms first.</p>' +
      '<h3 style="margin:.9rem 0 .3rem;font-size:1rem">Reading-tolerance bound (optional)</h3>' +
      '<div class="note" style="margin:0 0 .5rem">How far can digitising error alone move the difference? Say how closely you could read the plotted curve, and the page integrates the highest and lowest non-increasing curves that fit. Use the survival scale 0 to 1 (0.01 is one percentage point) and the time unit of the axis. If the range includes 0, a direction read from the reconstruction is not safe against reading error. This is not a confidence interval; it is not the RMST of the reconstructed patients; and it is right only if your tolerances are. Horizon must not pass the last point you digitised. (Idea from the km-rmst-uncertainty protocol, v0.1, untested beyond one data set.)</div>' +
      '<div style="display:flex;gap:.5rem;flex-wrap:wrap;align-items:center"><label for="rmst-tolt" style="margin:0">Time \u00b1</label><input id="rmst-tolt" type="text" inputmode="decimal" autocomplete="off" style="width:7em"><label for="rmst-tols" style="margin:0">Survival \u00b1</label><input id="rmst-tols" type="text" inputmode="decimal" autocomplete="off" style="width:7em"></div>' +
      '<p id="rmst-env-out" role="status" aria-live="polite" style="margin:.5rem 0 0">Store both arms first.</p>';
    host.parentNode.insertBefore(sec, host.nextSibling);
    // Registered after the page's own handlers, so the arms are already stored when these run.
    ["cmp-set1", "cmp-set2", "cmp-clear"].forEach(function (id) { $(id).addEventListener("click", function () { update(true); }); });
    $("rmst-tau").addEventListener("input", function () { if ($("rmst-tau").value.trim() === "") { last = null; $("rmst-r").disabled = true; $("rmst-out").textContent = "Enter a horizon."; $("rmst-env-out").textContent = "Enter a horizon."; } else update(); });
    ["rmst-tolt", "rmst-tols"].forEach(function (id) { $(id).addEventListener("input", function () { envelope(last && last.r); }); });
    $("rmst-r").addEventListener("click", function () {
      if (!last) return;
      var url = URL.createObjectURL(new Blob([rScript(last.arms, last.r)], { type: "text/plain;charset=utf-8" })), a = document.createElement("a");
      a.href = url; a.download = "rmst-difference.R"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
    });
    update(true);
  }
  var api = { text: text, rScript: rScript, envText: envText };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  window.AlmKmRmstPanel = api;
  if (document.readyState !== "loading") mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
