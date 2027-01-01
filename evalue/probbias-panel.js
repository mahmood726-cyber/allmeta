/* evalue/probbias-panel.js -- probabilistic (quantitative) bias analysis for a 2x2 table, beside the E-value calculators.
 *
 * An E-value says how strong an unmeasured confounder would have to be; it does not carry an assumed bias distribution through to an
 * interval. This panel does: selection bias, exposure misclassification and unmeasured confounding, bias parameters drawn from
 * constant / uniform / triangular / trapezoidal / truncated-normal / beta distributions (parameter order as episensr), systematic-error
 * and total-error (systematic + random) summaries (median, 2.5th and 97.5th percentiles), seeded so a run repeats exactly.
 * R: the corrected cell counts and ratios of each draw equal episensr probsens / probsens_sel / probsens_conf to 1e-9 on 9 examples; the
 * Monte Carlo summaries agree with episensr's own run-to-run spread (the two use different random generators, so the digits of a
 * simulated interval differ by design: use the same seed in the same program for exact repeats, not across R and this page). Engine:
 * shared/quantbias.js (hub/shared/tests/unit/quantbias.test.mjs). A bias analysis is only as good as the distributions entered: these are
 * assumptions, not estimates.
 */
(function (global) {
  "use strict";
  var DISTS = [["constant", "Constant (1 value)"], ["uniform", "Uniform (min, max)"], ["triangular", "Triangular (min, max, mode)"], ["trapezoidal", "Trapezoidal (min, lower mode, upper mode, max)"], ["normal", "Truncated normal (min, max, mean, sd)"], ["beta", "Beta (alpha, beta)"]];
  var KINDS = {
    selection: { label: "Selection bias", params: [["caseExp", "Selection probability: exposed cases", "uniform", "0.8, 1"], ["caseNexp", "Selection probability: unexposed cases", "uniform", "0.8, 1"], ["ncaseExp", "Selection probability: exposed non-cases", "uniform", "0.7, 0.9"], ["ncaseNexp", "Selection probability: unexposed non-cases", "uniform", "0.7, 0.9"]] },
    exposure: { label: "Exposure misclassification", params: [["seCase", "Sensitivity of exposure classification, cases", "trapezoidal", "0.75, 0.85, 0.95, 1"], ["spCase", "Specificity of exposure classification, cases", "trapezoidal", "0.75, 0.85, 0.95, 1"], ["seCtrl", "Sensitivity, non-cases (leave blank for non-differential)", "none", ""], ["spCtrl", "Specificity, non-cases (leave blank for non-differential)", "none", ""]] },
    confounding: { label: "Unmeasured confounding", params: [["p1", "Confounder prevalence among exposed", "triangular", "0.7, 0.9, 0.8"], ["p0", "Confounder prevalence among unexposed", "triangular", "0.1, 0.5, 0.15"], ["rrCD", "Confounder-outcome risk ratio", "triangular", "1.5, 2.5, 2"]] }
  };
  function mount() {
    var K = global.AlmPanelKit, Q = global.AlmQuantBias, host = global.document && document.getElementById("probbias-panel");
    if (!host || host.__almReady || !K || !Q || typeof host.replaceChildren !== "function" || typeof document.createTextNode !== "function") return;  // needs a real DOM (offline stub harnesses skip it)
    host.__almReady = true;
    var el = K.el;
    host.appendChild(el("summary", "Probabilistic bias analysis (selection, misclassification, confounding)"));
    var body = el("div", null, { style: "padding:.5rem 0" });
    host.appendChild(body);
    body.appendChild(el("p", "Carries assumed distributions of bias parameters through a 2×2 table to an interval. Cell convention as episensr: a = exposed cases, b = unexposed cases, c = exposed non-cases, d = unexposed non-cases. Each draw's corrected counts and ratios equal episensr (probsens, probsens_sel, probsens_conf) to 1e-9 on 9 examples; simulated intervals agree with episensr's own run-to-run spread but not digit-for-digit, because the random generators differ. The result is conditional on the distributions you enter. Nothing else on this page changes.", { "class": "hint" }));
    var cells = {}, grid = el("div", null, { style: "display:flex;flex-wrap:wrap;gap:.6rem" });
    [["a", "a: exposed cases", "118"], ["b", "b: unexposed cases", "639"], ["c", "c: exposed non-cases", "28"], ["d", "d: unexposed non-cases", "943"]].forEach(function (x) { var fl = K.field(x[1], "pb-" + x[0], x[2], { attrs: { inputmode: "numeric", size: "6" } }); cells[x[0]] = fl.input; grid.appendChild(fl.label); });
    var kind = K.field("Bias to model", "pb-kind", "exposure", { select: Object.keys(KINDS).map(function (k) { return [k, KINDS[k].label]; }) });
    var reps = K.field("Draws", "pb-reps", "10000", { attrs: { inputmode: "numeric", size: "7" } }), seed = K.field("Seed", "pb-seed", "1", { attrs: { inputmode: "numeric", size: "7" } });
    grid.appendChild(kind.label); grid.appendChild(reps.label); grid.appendChild(seed.label); body.appendChild(grid);
    var pwrap = el("div", null, { id: "pb-params", role: "group", "aria-label": "Bias parameter distributions" }); body.appendChild(pwrap);
    var rows = {};
    function buildParams() {
      pwrap.replaceChildren(); rows = {};
      KINDS[kind.input.value].params.forEach(function (pr) {
        var line = el("div", null, { style: "display:flex;flex-wrap:wrap;gap:.5rem;align-items:flex-end;margin:.3rem 0" });
        var opts = DISTS.slice(); if (pr[2] === "none") opts.unshift(["none", "Not used (non-differential)"]);
        var dsel = K.field(pr[1], "pb-d-" + pr[0], pr[2], { select: opts }), pin = K.field("Parameters", "pb-p-" + pr[0], pr[3], { attrs: { size: "24", inputmode: "decimal" } });
        pin.input.setAttribute("aria-label", pr[1] + ": distribution parameters (comma separated)");
        line.appendChild(dsel.label); line.appendChild(pin.label); pwrap.appendChild(line); rows[pr[0]] = { d: dsel.input, p: pin.input };
      });
    }
    buildParams();
    var go = el("button", "Run probabilistic bias analysis", { type: "button", id: "pb-run" }), rb = el("button", "Download R script", { type: "button", id: "pb-r" }), cb = el("button", "Download CSV", { type: "button", id: "pb-csv" });
    rb.disabled = true; cb.disabled = true;
    var status = el("p", "", { id: "pb-status", role: "status", "aria-live": "polite", "class": "hint" }), out = el("div", null, { id: "pb-out" });
    [go, document.createTextNode(" "), rb, document.createTextNode(" "), cb, status, out].forEach(function (n) { body.appendChild(n); });
    var last = null;
    function clear(msg) { last = null; out.replaceChildren(); rb.disabled = true; cb.disabled = true; status.textContent = msg || ""; }
    kind.input.addEventListener("change", function () { buildParams(); clear("Inputs changed: run the analysis again."); });
    body.addEventListener("input", function () { if (last) clear("Inputs changed: run the analysis again."); });
    body.addEventListener("change", function () { if (last) clear("Inputs changed: run the analysis again."); });
    function readSpecs(k) {
      var specs = {};
      KINDS[k].params.forEach(function (pr) {
        var r = rows[pr[0]]; if (r.d.value === "none") return;
        var parms = K.numList(r.p.value, pr[1]); specs[pr[0]] = { dist: r.d.value, parms: parms };
      });
      return specs;
    }
    function rDist(s) { return "c(" + s.parms.map(K.r17).join(", ") + ")"; }
    function rScript(L) {
      var t = L.t, k = L.kind, sp = L.specs, nm = { constant: "constant", uniform: "uniform", triangular: "triangular", trapezoidal: "trapezoidal", normal: "normal", beta: "beta" };
      var s = ["# Probabilistic bias analysis (allmeta E-value page) -- R check with episensr", "library(episensr)",
        "tab <- matrix(c(" + [t.a, t.b, t.c, t.d].join(", ") + "), 2, 2, byrow = TRUE, dimnames = list(c(\"Cases\", \"Controls\"), c(\"Exposed\", \"Unexposed\")))", "set.seed(" + L.seed + ")"];
      function arg(name, key) { return name + " = list(\"" + nm[sp[key].dist] + "\", " + rDist(sp[key]) + ")"; }
      if (k === "selection") s.push("r <- probsens_sel(tab, reps = " + L.reps + ", case_exp = list(\"" + nm[sp.caseExp.dist] + "\", " + rDist(sp.caseExp) + "), case_nexp = list(\"" + nm[sp.caseNexp.dist] + "\", " + rDist(sp.caseNexp) + "), ncase_exp = list(\"" + nm[sp.ncaseExp.dist] + "\", " + rDist(sp.ncaseExp) + "), ncase_nexp = list(\"" + nm[sp.ncaseNexp.dist] + "\", " + rDist(sp.ncaseNexp) + "))");
      else if (k === "exposure") s.push("r <- probsens(tab, type = \"exposure\", reps = " + L.reps + ", seca = list(\"" + nm[sp.seCase.dist] + "\", " + rDist(sp.seCase) + "), spca = list(\"" + nm[sp.spCase.dist] + "\", " + rDist(sp.spCase) + ")" + (sp.seCtrl ? ", seexp = list(\"" + nm[sp.seCtrl.dist] + "\", " + rDist(sp.seCtrl) + "), spexp = list(\"" + nm[sp.spCtrl.dist] + "\", " + rDist(sp.spCtrl) + ")" : "") + ")");
      else s.push("r <- probsens_conf(tab, reps = " + L.reps + ", prev_exp = list(\"" + nm[sp.p1.dist] + "\", " + rDist(sp.p1) + "), prev_nexp = list(\"" + nm[sp.p0.dist] + "\", " + rDist(sp.p0) + "), risk = list(\"" + nm[sp.rrCD.dist] + "\", " + rDist(sp.rrCD) + "))");
      s.push("print(r)", "# page (its own generator, seed " + L.seed + "): RR systematic median " + K.r17(L.res.rrSystematic.median) + " (" + K.r17(L.res.rrSystematic.lo) + ", " + K.r17(L.res.rrSystematic.hi) + "); total " + K.r17(L.res.rrTotal.median) + " (" + K.r17(L.res.rrTotal.lo) + ", " + K.r17(L.res.rrTotal.hi) + ")",
        "# the intervals agree within Monte Carlo error; the digits differ because R and this page use different random number generators");
      return s.join("\n") + "\n";
    }
    go.addEventListener("click", function () {
      var t, k = kind.input.value, specs, nrep, sd, res;
      try {
        t = { a: K.num(cells.a.value, "a"), b: K.num(cells.b.value, "b"), c: K.num(cells.c.value, "c"), d: K.num(cells.d.value, "d") };
        specs = readSpecs(k); nrep = K.num(reps.input.value, "Draws"); sd = K.num(seed.input.value, "Seed");
        if (!(nrep >= 100 && nrep <= 200000 && Math.floor(nrep) === nrep)) throw new Error("Draws must be a whole number from 100 to 200000.");
        if (!(Math.floor(sd) === sd && sd >= 0)) throw new Error("The seed must be a whole number, 0 or more.");
        res = Q.monteCarlo(k, t, specs, { reps: nrep, seed: sd });
        if (!(res.rrSystematic.n > 0)) throw new Error("none of the " + res.reps + " draws gave a valid correction (" + res.discarded + " discarded): check the bias parameters, e.g. sensitivity + specificity must exceed 1 and the corrected cells must stay positive.");
      } catch (e) { clear("Cannot compute: " + (e.message || e)); return; }
      last = { t: t, kind: k, specs: specs, reps: nrep, seed: sd, res: res };
      var o = res.observed, f = function (s) { return K.fmt(s.median, 4) + " (" + K.fmt(s.lo, 4) + " to " + K.fmt(s.hi, 4) + ")"; };
      out.replaceChildren(K.table("Bias-adjusted ratios: median and 95% simulation interval of " + res.reps + " draws" + (res.discarded ? " (" + res.discarded + " invalid draws discarded)" : ""), ["Measure", "Observed (95% CI)", "Systematic error only", "Systematic + random error"],
        [["Risk ratio", K.fmt(o.rr, 4) + " (" + K.fmt(o.rrLo, 4) + " to " + K.fmt(o.rrHi, 4) + ")", f(res.rrSystematic), f(res.rrTotal)], ["Odds ratio", K.fmt(o.or, 4) + " (" + K.fmt(o.orLo, 4) + " to " + K.fmt(o.orHi, 4) + ")", f(res.orSystematic), f(res.orTotal)]], { id: "pb-table" }),
        el("p", "Seed " + sd + ": the same inputs repeat exactly. The distributions are assumptions you entered; the interval is conditional on them.", { "class": "hint" }));
      rb.disabled = false; cb.disabled = false;
      status.textContent = "Done: " + res.reps + " draws; risk ratio " + K.fmt(res.rrSystematic.median, 4) + " after correction for " + KINDS[k].label.toLowerCase() + " (observed " + K.fmt(o.rr, 4) + ").";
    });
    rb.addEventListener("click", function () { if (last) K.download("probabilistic-bias-check.R", rScript(last), "text/plain"); });
    cb.addEventListener("click", function () {
      if (!last) return; var r = last.res, rows2 = [["measure", "error", "median", "lo95", "hi95"]];
      [["RR", "systematic", r.rrSystematic], ["RR", "total", r.rrTotal], ["OR", "systematic", r.orSystematic], ["OR", "total", r.orTotal]].forEach(function (x) { rows2.push([x[0], x[1], x[2].median, x[2].lo, x[2].hi]); });
      // every cell is a fixed label or a number; the guard keeps it that way (spreadsheet formula injection, as elsewhere in the suite)
      var cell = function (v) { return typeof v === "number" ? String(v) : String(v).replace(/^([=+@\t\r])/, "'$1"); };
      K.download("probabilistic-bias.csv", rows2.map(function (r2) { return r2.map(cell).join(","); }).join("\n") + "\n", "text/csv");
    });
    global.__almProbBiasLast = function () { return last; };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})(typeof window !== "undefined" ? window : globalThis);
