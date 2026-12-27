/* surrogate-validation/ste-panel.js -- the "How large must the surrogate effect be?" panel (engine: ste-cutoff.js).
 * Reads the trials the page has just analysed; changes none of the page's other results. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); }, last = null, lastPairs = null;
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function n(x, d) { return x == null ? "—" : isFinite(x) ? x.toFixed(d == null ? 3 : d) : "none of the observed effects"; }
  function pc(x) { return x == null ? "—" : (100 * x).toFixed(0) + "%"; }

  // The cut-off the panel shows when several thresholds tie: the strictest one (fewest false "benefit" calls).
  function strictest(best, sign) { return best.reduce(function (a, b) { return a == null || sign * b.cut > sign * a.cut ? b : a; }, null); }

  function html(r) {
    var dir = r.surrogateBenefit === "lower" ? "at or below" : "at or above", b = r.roc && strictest(r.roc.best, r.sign);
    var row = function (name, cut, sens, spec, note) { return "<tr><th scope=\"row\" style=\"text-align:left;font-weight:600\">" + name + "</th><td>" + cut + "</td><td>" + sens + "</td><td>" + spec + "</td><td>" + note + "</td></tr>"; };
    var h = '<p class="hint" style="margin:0 0 .5rem">' + r.nBenefit + " of " + r.k + " trials show a statistically significant final-outcome benefit (two-sided 5%, from the final effect and its SE).</p>";
    h += r.roc ? '<p style="margin:0 0 .5rem;font-size:.88rem">AUC of the surrogate effect for that status: <strong>' + n(r.roc.auc, 2) + "</strong>" + (r.roc.ci ? " (95% CI " + n(r.roc.ci[0], 2) + " to " + n(r.roc.ci[1], 2) + ", DeLong)" : " (no interval: only one trial in a group)") + ".</p>"
      : '<p class="hint" style="color:var(--warn)">All trials have the same status, so there is no ROC curve or ROC cut-off.</p>';
    h += '<div style="overflow-x:auto" tabindex="0" role="region" aria-label="Cut-offs"><table style="width:100%;border-collapse:collapse;font-size:.82rem"><thead><tr>' +
      ["Method", "Surrogate effect " + dir, "Sensitivity", "Specificity", "Aim"].map(function (x) { return '<th scope="col" style="text-align:left">' + x + "</th>"; }).join("") + "</tr></thead><tbody>";
    h += row("Model cut-off", r.model.cut == null ? "refused" : n(r.model.cut), pc(r.model.sens), pc(r.model.spec), r.model.cut == null ? "The fitted slope is not in the direction of benefit" : "Best balance of sensitivity and specificity, from the meta-regression");
    if (b) h += row("ROC cut-off", n(b.cut) + (r.roc.best.length > 1 ? " (strictest of " + r.roc.best.length + " tied)" : ""), pc(b.sens) + "*", pc(b.spec) + "*", "Same aim, from the ROC curve (Zhu et al. 2026)");
    h += row("Prediction limit", r.limit.cut == null ? "none" : n(r.limit.cut), "—", "—", r.limit.cut == null ? "The slope is too uncertain for the 95% limit to clear no effect" : "Different question: from here on, the 95% prediction interval for a new trial’s <em>true</em> final effect excludes no effect");
    h += "</tbody></table></div>";
    h += '<p class="hint" style="margin:.5rem 0 0">* Counted in the same trials that chose the cut-off, so too good: in our simulation the claimed Youden index was higher than in new trials, most with 10 trials. The model values are the ones expected from the fitted regression.</p>';
    h += '<p class="hint" style="margin:.4rem 0 0">The first two cut-offs predict whether a trial will be <em>significant</em>, which depends on trial size as well as benefit; “not significant” is not “no benefit”. They balance missed benefits against false “benefit” calls and do not hold either at a fixed level. The prediction limit asks only for some true benefit, so it is strict when the surrogate is weak or trials are few and can be lenient when the surrogate is strong. In simulations with 10 to 80 trials the model cut-off separated new trials better than the ROC cut-off; it assumes a straight-line relation, and with a threshold-shaped relation it made more false “benefit” calls.</p>';
    return h;
  }

  function rScript(pairs, r) {
    var num = function (x) { return x == null ? "NA" : x === Infinity ? "Inf" : x === -Infinity ? "-Inf" : String(x); }, v = function (a) { return "c(" + a.map(num).join(", ") + ")"; };
    return ["# Surrogate cut-offs of the allmeta Surrogate validation page, recomputed in R. Needs metafor and pROC.",
      "d <- data.frame(s = " + v(pairs.map(function (p) { return p.s; })) + ",", "  f = " + v(pairs.map(function (p) { return p.f; })) + ",", "  se = " + v(pairs.map(function (p) { return p.seF; })) + ")",
      "sS <- " + r.sign + "; sF <- " + (r.finalBenefit === "lower" ? -1 : 1) + "   # -1 when lower effects mean benefit",
      "page <- list(auc = " + num(r.roc ? r.roc.auc : null) + ", auc_ci = " + (r.roc && r.roc.ci ? v(r.roc.ci) : "NA") + ", roc_cuts = " + (r.roc ? v(r.roc.best.map(function (b) { return b.cut; })) : "NA") + ", model_cut = " + num(r.model.cut) + ", limit_cut = " + num(r.limit.cut) + ")",
      "y <- sS * d$s; f <- sF * d$f; D <- as.integer(f / d$se > qnorm(.975)); ok <- TRUE",
      "show <- function(what, mine, r, tol = 1e-6) { m <- length(mine) == length(r) && all(is.na(mine) == is.na(r)) && all(mine == r | abs(mine - r) <= tol * pmax(1, abs(r)), na.rm = TRUE); ok <<- ok && m",
      "  cat(sprintf('%-18s page %s   R %s   %s\\n', what, paste(signif(mine, 8), collapse = ' '), paste(signif(r, 8), collapse = ' '), if (m) 'ok' else 'DIFFERENT')) }",
      "if (length(unique(D)) == 2) {",
      "  roc <- pROC::roc(D, y, direction = '<', levels = c(0, 1), quiet = TRUE)",
      "  show('AUC', page$auc, as.numeric(roc$auc)); if (!anyNA(page$auc_ci)) show('AUC 95% CI', page$auc_ci, as.numeric(pROC::ci.auc(roc))[c(1, 3)])",
      "  b <- pROC::coords(roc, 'best', best.method = 'youden', ret = 'threshold', transpose = FALSE)$threshold",
      "  show('ROC cut-off(s)', sort(page$roc_cuts), sort(sS * b))",
      "}",
      "fit <- metafor::rma(f, sei = d$se, mods = ~ y, method = 'REML', control = list(threshold = 1e-12, maxiter = 1000, stepadj = .5))",
      "a <- fit$beta[1]; b <- fit$beta[2]; t2 <- fit$tau2",
      "p <- function(x) sapply(x, function(x) mean(pnorm((a + b * x - qnorm(.975) * d$se) / sqrt(t2 + d$se^2))))",
      "cut <- if (b > 0) sS * uniroot(function(x) p(x) - mean(p(y)), range(y), tol = 1e-13)$root else NA",
      "show('Model cut-off', page$model_cut, cut, 1e-5)",
      "low <- function(x) a + b * x - qt(.975, nrow(d) - 2) * sqrt(t2 + vcov(fit)[1, 1] + 2 * x * vcov(fit)[1, 2] + x^2 * vcov(fit)[2, 2])",
      "lim <- NA; if (b > 0 && b^2 > qt(.975, nrow(d) - 2)^2 * vcov(fit)[2, 2]) { lo <- min(y) - 1e3 * diff(range(y)); hi <- max(y) + 1; while (low(hi) < 0) hi <- hi + (hi - min(y)); lo <- weighted.mean(y, 1 / (t2 + d$se^2)); while (low(lo) > 0) lo <- lo - diff(range(y)); lim <- sS * uniroot(low, c(lo, hi), tol = 1e-13)$root }",
      "show('Prediction limit', page$limit_cut, lim, 1e-5)",
      "cat(if (ok) 'MATCH' else 'MISMATCH', ' (metafor ', as.character(packageVersion('metafor')), ', pROC ', as.character(packageVersion('pROC')), ')\\n', sep = '')", ""].join("\n");
  }

  function update() {
    var host = $("ste-result"); if (!host) return;
    last = null; lastPairs = null; $("ste-r").disabled = true;
    var pairs = window.__lastSurrogatePairs;
    if (!pairs) { host.innerHTML = '<p class="hint">Enter trials first.</p>'; return; }
    var r = window.AlmSteCutoff.analyze({ pairs: pairs, surrogateBenefit: $("ste-s").value, finalBenefit: $("ste-f").value });
    if (!r.ok) { host.innerHTML = '<p class="hint">Not computed: ' + esc(r.error) + ".</p>"; return; }
    last = r; lastPairs = pairs; $("ste-r").disabled = false; host.innerHTML = html(r);
  }
  function mount() {
    var plot = $("plot") && $("plot").closest("section.panel"); if (!plot || $("ste-panel")) return;
    var sec = document.createElement("section"); sec.className = "panel"; sec.id = "ste-panel";
    var opt = '<option value="lower" selected>lower is better</option><option value="higher">higher is better</option>', st = ' style="font:inherit;font-size:.8rem;padding:.2rem;border:1px solid var(--border-strong);border-radius:6px;background:var(--input-bg);color:var(--ink)"';
    sec.innerHTML = "<h2>How large must the surrogate effect be?</h2>" +
      '<p class="hint" style="margin:0 0 .5rem"><label for="ste-s">Surrogate effect:</label> <select id="ste-s"' + st + ">" + opt + '</select> <label for="ste-f">Final effect:</label> <select id="ste-f"' + st + ">" + opt + "</select></p>" +
      '<div id="ste-result" role="status" aria-live="polite"></div><p style="margin:.6rem 0 0"><button type="button" id="ste-r" disabled>Download R script (cut-offs)</button></p>';
    plot.parentNode.insertBefore(sec, plot.nextSibling);
    // Registered after the page's own handlers, so the page has already re-analysed when these run.
    $("f-data").addEventListener("input", update);
    ["btn-run", "btn-example", "btn-example-biv"].forEach(function (id) { $(id).addEventListener("click", update); });
    ["f-format", "ste-s", "ste-f"].forEach(function (id) { $(id).addEventListener("change", update); });
    $("ste-r").addEventListener("click", function () {
      if (!last) return;
      var url = URL.createObjectURL(new Blob([rScript(lastPairs, last)], { type: "text/plain;charset=utf-8" })), a = document.createElement("a");
      a.href = url; a.download = "surrogate-cutoffs.R"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
    });
    update();
  }
  var api = { html: html, rScript: rScript };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  window.AlmStePanel = api;
  if (document.readyState !== "loading") mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
