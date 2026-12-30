// Panel for shared/map-single-study.js on the mapriors page (B6). Independent of the page's other state; no MCMC.
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var open = $("ssm-open"); if (!open || !window.AlmMapSingle) return;
  var panel = $("ssm-panel"), last = null;
  open.addEventListener("click", function () { panel.hidden = !panel.hidden; open.setAttribute("aria-expanded", String(!panel.hidden)); });
  var ids = ["ssm-y1", "ssm-s1", "ssm-type", "ssm-scale", "ssm-sigma", "ssm-thr"];
  function clear() { last = null; $("ssm-dl").disabled = true; $("ssm-r").disabled = true; $("ssm-out").textContent = ""; $("ssm-status").textContent = "Inputs changed. Press Compute."; }
  ids.forEach(function (i) { $(i).addEventListener("input", clear); $(i).addEventListener("change", clear); });
  var f = function (v) { return isFinite(v) ? Number(v.toPrecision(5)).toString() : "n/a"; };
  function inputs() {
    var num = function (id) { var t = $(id).value.trim(); return t === "" ? NaN : Number(t); };
    var o = { y1: num("ssm-y1"), s1: num("ssm-s1"), tau: { type: $("ssm-type").value, scale: num("ssm-scale") } };
    var sg = num("ssm-sigma"); if (sg > 0) o.sigma = sg; return { o: o, thr: num("ssm-thr") };
  }
  function rscript(o) {
    var pr = { halfnormal: "2 * dnorm(t, 0, " + o.tau.scale + ")", exponential: "dexp(t, 1 / " + o.tau.scale + ")", halfcauchy: "2 * dcauchy(t, 0, " + o.tau.scale + ")" }[o.tau.type];
    return "# Independent base-R check of the single-study MAP prior (arXiv 2505.15502): theta2 | y1, tau ~ N(y1, s1^2 + 2 tau^2), tau ~ prior, flat mu.\n" +
      "y1 <- " + o.y1 + "; s1 <- " + o.s1 + "\npt <- function(t) " + pr + "\n" +
      "F <- function(x) integrate(function(t) pnorm((x - y1) / sqrt(s1^2 + 2 * t^2)) * pt(t), 0, Inf, rel.tol = 1e-9, stop.on.error = FALSE)$value\n" +
      "q <- function(p) uniroot(function(x) F(x) - p, c(y1 - 1e8, y1 + 1e8), tol = 1e-12)$root\n" +
      "c(lower = q(0.025), upper = q(0.975))\nF(0)  # P(theta2 < 0)\n" +
      "# bayesmeta alternative (not run for this page): bayesmeta(y = y1, sigma = s1, tau.prior = function(t) pt(t)) with predict = TRUE in $qposterior().\n";
  }
  $("ssm-run").addEventListener("click", function () {
    try {
      var I = inputs(), r = AlmMapSingle.summary(I.o), naive = 1.959963984540054 * I.o.s1;
      var lines = ["Predictive prior for the new study's effect: mean " + f(r.mean) + ", SD " + f(r.sd) + " (variance = s1^2 + 2 E[tau^2]" + (isFinite(r.variance) ? " = " + f(r.variance) : ", infinite for a half-Cauchy tau prior") + ").",
        "95% interval " + f(r.lower) + " to " + f(r.upper) + " (width " + f(r.upper - r.lower) + "), against " + f(I.o.y1 - naive) + " to " + f(I.o.y1 + naive) + " if the old study were taken at face value (width " + f(2 * naive) + ").",
        "Average weight of the old study (power-prior a0 over the tau prior): " + f(r.meanPowerPriorWeight) + "; median " + f(r.medianPowerPriorWeight) + "."];
      if (isFinite(I.thr)) lines.push("P(effect < " + I.thr + ") = " + f(r.pBelow(I.thr)) + ".");
      if (r.essElir != null) lines.push("Effective sample size (ELIR, unit SD " + I.o.sigma + "): " + f(r.essElir) + ".");
      $("ssm-out").textContent = lines.join("\n");
      $("ssm-status").textContent = "Closed form: a mixture of normals over the tau prior, no MCMC. One study carries no information on tau, so the result is only as good as the tau prior you chose.";
      last = { method: "single-study MAP prior, arXiv 2505.15502", input: I.o, result: { mean: r.mean, sd: r.sd, variance: r.variance, lower: r.lower, upper: r.upper, essElir: r.essElir, meanPowerPriorWeight: r.meanPowerPriorWeight } };
      $("ssm-dl").disabled = false; $("ssm-r").disabled = false; $("ssm-rcode").value = rscript(I.o);
    } catch (e) { $("ssm-out").textContent = ""; $("ssm-status").textContent = e.message; }
  });
  $("ssm-dl").addEventListener("click", function () {
    if (!last) return; var url = URL.createObjectURL(new Blob([JSON.stringify(last, null, 2) + "\n"], { type: "application/json" }));
    var a = document.createElement("a"); a.href = url; a.download = "map-single-study.json"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });
  $("ssm-r").addEventListener("click", function () {
    if (!last) return; var url = URL.createObjectURL(new Blob([$("ssm-rcode").value], { type: "text/plain" }));
    var a = document.createElement("a"); a.href = url; a.download = "map-single-study-check.R"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });
})();
