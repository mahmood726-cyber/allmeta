/* mapriors/elicitation-panel.js -- turn an expert's stated quantiles (or a roulette histogram) into a parametric prior.
 *
 * The page builds meta-analytic-predictive priors from historical data; where there is no historical data an informative prior has to
 * come from an expert. This panel fits normal, Student-t, gamma, log-normal, log-t, beta and the mirrored long-left-tail families to
 * the elicited cumulative probabilities by least squares on the probability scale (the SHELF fitdist() criterion) and ranks them by the
 * residual sum of squares. R: SHELF 1.13.0 fitdist() on 14 elicitations and 3 histograms: the squared error here is never larger than
 * R's (R's Nelder-Mead stopping rule limits agreement, parameters agree to about 1e-3 relative); skew-normal, linear pooling of several
 * experts and bivariate elicitation are not provided. Nothing on the page changes; no number from this panel feeds the RBesT model above.
 * Engine: shared/prior-elicitation.js.
 */
(function (global) {
  "use strict";
  var LABEL = { normal: "Normal", t: "Student-t", gamma: "Gamma", lognormal: "Log-normal", logt: "Log-Student-t", beta: "Beta", mirrorgamma: "Mirrored gamma", mirrorlognormal: "Mirrored log-normal", mirrorlogt: "Mirrored log-t" };
  function mount() {
    var K = global.AlmPanelKit, P = global.AlmPriorElicitation, host = global.document && document.getElementById("elicit-mount");
    if (!host || host.__almReady || !K || !P || typeof host.replaceChildren !== "function" || typeof document.createTextNode !== "function") return;  // needs a real DOM (offline stub harnesses skip it)
    host.__almReady = true;
    var el = K.el;
    host.appendChild(el("h2", "Expert prior elicitation (quantiles or roulette)", { id: "el-title" }));
    host.setAttribute("aria-labelledby", "el-title");
    host.appendChild(el("p", "Fit a parametric prior to what an expert says: values x with P(X ≤ x) = p, or chips placed in bins. Each family is fitted by least squares on the probability scale, as SHELF fitdist() does (SHELF 1.13.0, 14 elicitations and 3 histograms: the residual here is never larger than R's, and parameters agree to about 1e-3 relative; R's optimiser stopping rule limits agreement). The best-fitting family is the one with the smallest residual; a small residual does not make the expert right. Nothing in the analysis above uses this panel.", { "class": "hint" }));
    var mode = K.field("Input", "el-mode", "quantiles", { select: [["quantiles", "Quantiles (value and cumulative probability)"], ["roulette", "Roulette (bin edges and chips)"]] });
    var lower = K.field("Lower limit (quantiles; blank = none; roulette uses the first bin edge)", "el-lower", "0"), upper = K.field("Upper limit (quantiles; blank = none; roulette uses the last bin edge)", "el-upper", "10");
    var vals = K.field("Values x (list, ascending)", "el-vals", "1.2, 1.8, 3.1"), probs = K.field("Cumulative probabilities P(X ≤ x)", "el-probs", "0.05, 0.5, 0.95");
    var edges = K.field("Bin edges (list)", "el-edges", "0, 10, 20, 30, 40, 50, 60"), chips = K.field("Chips per bin (list)", "el-chips", "1, 3, 6, 5, 3, 2");
    var tdf = K.field("Degrees of freedom for the t families", "el-tdf", "3");
    var box = el("div", null, { style: "display:flex;flex-wrap:wrap;gap:.6rem" });
    [mode, lower, upper, vals, probs, edges, chips, tdf].forEach(function (f) { box.appendChild(f.label); }); host.appendChild(box);
    function sync() { var q = mode.input.value === "quantiles"; lower.label.hidden = !q; upper.label.hidden = !q; vals.label.hidden = !q; probs.label.hidden = !q; edges.label.hidden = q; chips.label.hidden = q; }
    sync();
    var go = el("button", "Fit priors", { type: "button", id: "el-run" }), rb = el("button", "Download R script", { type: "button", id: "el-r" });
    rb.disabled = true;
    var status = el("p", "", { id: "el-status", role: "status", "aria-live": "polite", "class": "hint" }), out = el("div", null, { id: "el-out" });
    [go, document.createTextNode(" "), rb, status, out].forEach(function (n) { host.appendChild(n); });
    var last = null;
    function clear(msg) { last = null; out.replaceChildren(); rb.disabled = true; status.textContent = msg || ""; }
    box.addEventListener("input", function () { sync(); if (last) clear("Inputs changed: press Fit priors."); });
    box.addEventListener("change", function () { sync(); if (last) clear("Inputs changed: press Fit priors."); });
    function lim(f, d) { var t = f.input.value.trim(); return t === "" ? d : K.num(t, "Limit"); }
    function pstr(p) { return Object.keys(p).map(function (k) { return k + " = " + K.fmt(p[k], 5); }).join(", "); }
    function rScript(L) {
      return ["# Expert prior elicitation (allmeta mapriors page) -- R check with SHELF", "library(SHELF)", "v <- " + K.rvec(L.v), "p <- " + K.rvec(L.p),
        "f <- fitdist(vals = v, probs = p, lower = " + (isFinite(L.lo) ? K.r17(L.lo) : "-Inf") + ", upper = " + (isFinite(L.hi) ? K.r17(L.hi) : "Inf") + ", tdf = " + K.r17(L.tdf) + ")",
        "print(f$ssq)", "print(f$best.fitting)",
        "page_ssq <- c(" + L.order.map(function (k) { return k + " = " + K.r17(L.res.ssq[k]); }).join(", ") + ")",
        "print(page_ssq)", "# page residuals should be <= SHELF's (SHELF's optimiser stops early); parameter agreement about 1e-3 relative"].join("\n") + "\n";
    }
    go.addEventListener("click", function () {
      var v, p, lo, hi, df, res;
      try {
        if (mode.input.value === "quantiles") { lo = lim(lower, -Infinity); hi = lim(upper, Infinity); } df = K.num(tdf.input.value, "Degrees of freedom");
        if (!(df > 0)) throw new Error("Degrees of freedom must be positive.");
        if (mode.input.value === "quantiles") { v = K.numList(vals.input.value, "Values"); p = K.numList(probs.input.value, "Probabilities"); }
        else { var e = K.numList(edges.input.value, "Bin edges"), c = K.numList(chips.input.value, "Chips"), r = P.fromRoulette(e, c); v = r.vals; p = r.probs; lo = e[0]; hi = e[e.length - 1]; }
        if (v.length !== p.length) throw new Error("Give as many probabilities as values.");
        if (v.length < 2) throw new Error("At least two quantiles are needed.");
        res = P.fitdist({ vals: v, probs: p, lower: lo, upper: hi, tdf: df });
      } catch (e2) { clear("Cannot fit: " + (e2.message || e2)); return; }
      var order = Object.keys(res.fits).filter(function (k) { return res.fits[k]; }).sort(function (a, b) { return res.ssq[a] - res.ssq[b]; });
      last = { v: v, p: p, lo: lo, hi: hi, tdf: df, res: res, order: order };
      var qs = [0.025, 0.5, 0.975];
      out.replaceChildren(K.table((res.tied.length ? "Fitted priors, tied" : "Fitted priors, best first") + " (residual = sum of squared errors on the probability scale)", ["Family", "Parameters", "Residual", "2.5%", "Median", "97.5%"],
        order.map(function (k) { var f = res.fits[k]; return [LABEL[k] || k, pstr(f.params), res.ssq[k].toExponential(3)].concat(qs.map(function (q) { return K.fmt(f.quantile(q), 4); })); }), { id: "el-table" }));
      // two values fix two parameters: every family fits exactly and the order is rounding error, so none is called best
      if (res.tied.length) status.textContent = "No best fit: " + res.tied.length + " families fit these values equally well. Give a third value to compare them.";
      else status.textContent = "Best fit: " + (LABEL[res.best] || res.best) + " (" + pstr(res.fits[res.best].params) + "), residual " + res.ssq[res.best].toExponential(3) + ".";
      rb.disabled = false;
    });
    rb.addEventListener("click", function () { if (last) K.download("prior-elicitation-check.R", rScript(last), "text/plain"); });
    global.__almElicitLast = function () { return last; };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})(typeof window !== "undefined" ? window : globalThis);
