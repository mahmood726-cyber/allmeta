/* "How uncertain is the converted mean?" panel (B8). Reads the page's current inputs; nothing is recalculated until the
 * button is pressed; any input change clears the result. Uses uncertainty.js (seeded parametric bootstrap). */
(function (root) {
  "use strict";
  function wire(doc, U) {
    var $ = function (id) { return doc.getElementById(id); }, host = $("bc-parity");
    if (!host || !U || $("un-parity")) return;
    var sec = doc.createElement("section"); sec.id = "un-parity"; sec.setAttribute("aria-label", "Uncertainty of the converted mean"); sec.style.margin = "1rem clamp(1rem,3vw,3rem)";
    sec.innerHTML = '<button type="button" id="un-open" aria-expanded="false" aria-controls="un-panel">How uncertain is the converted mean?</button>' +
      '<div id="un-panel" class="panel" hidden><h2>Uncertainty of the converted mean</h2>' +
      '<p>A converter gives a point estimate; pooling then treats SD/sqrt(n) as its standard error, as if the study had reported a sample mean. This panel fits the Box-Cox power-normal model to your quantiles, redraws many samples of size n from it, converts each summary again and reports the spread of those converted means. It also reports the bias of the converter under that model and the bias-corrected mean. Seeded, so the same inputs give the same numbers. It is conditional on the fitted shape: it cannot detect a wrong shape. In the simulation under <code>benchmark/beyond-r/median-to-mean/</code> (lognormal, exponential and gamma data, n 15 to 200, 36 settings, 300 datasets each) a 95% interval from the Box-Cox mean and this standard error had a median coverage of the true mean of 92% across settings (worst setting 74%), against 77% (worst 1%) for the Luo mean with SD/sqrt(n). In R, <code>estmeansd::get_SE()</code> gives a bootstrap standard error for the Box-Cox mean; this panel has not been compared with it. The data there are close to the fitted model by construction; real data may not be.</p>' +
      '<label>Converter <select id="un-est"><option value="bc">Box-Cox (McGrath 2020) - recommended</option><option value="luo">Luo mean, Wan SD</option></select></label> ' +
      '<label>Bootstrap summaries <input id="un-b" type="number" min="100" max="2000" step="100" value="400"></label> ' +
      '<button type="button" id="un-run">Estimate uncertainty</button> <button type="button" id="un-dl" disabled>Download JSON</button>' +
      '<pre id="un-out" role="status" aria-live="polite" style="white-space:pre-wrap;overflow-wrap:anywhere"></pre></div>';
    host.parentNode.insertBefore(sec, host.nextSibling);
    var panel = $("un-panel"), out = $("un-out"), dl = $("un-dl"), last = null;
    $("un-open").addEventListener("click", function () { panel.hidden = !panel.hidden; $("un-open").setAttribute("aria-expanded", String(!panel.hidden)); });
    function inputs() {
      var sc = $("scenario").value, v = function (id) { var t = $(id).value.trim(); return t === "" || isNaN(Number(t)) ? NaN : Number(t); }, s = { n: v("n"), median: v("m") };
      if (sc === "C1" || sc === "C2") { s.min = v("a"); s.max = v("b"); }
      if (sc === "C1" || sc === "C3") { s.q1 = v("q1"); s.q3 = v("q3"); }
      return s;
    }
    function clear() { last = null; dl.disabled = true; out.textContent = "Inputs changed. Press Estimate uncertainty to update."; }
    ["scenario", "n", "a", "q1", "m", "q3", "b", "un-est", "un-b"].forEach(function (id) { var e = $(id); if (e) { e.addEventListener("input", clear); e.addEventListener("change", clear); } });
    $("un-run").addEventListener("click", function () {
      last = null; dl.disabled = true; var s = inputs(), est = $("un-est").value, B = Math.round(Number($("un-b").value));
      try {
        Object.keys(s).forEach(function (k) { if (!isFinite(s[k])) throw new Error("Fill in every field for this scenario with a number before estimating."); });
        if (!(B >= 100 && B <= 2000)) throw new Error("Bootstrap summaries must be between 100 and 2000.");
        if (Math.min.apply(null, Object.keys(s).filter(function (k) { return k !== "n"; }).map(function (k) { return s[k]; })) <= 0) throw new Error("The Box-Cox model needs positive values.");
        var r = U.propagate(s, { B: B, seed: 1, estimator: est });
        last = { method: "seeded parametric bootstrap on the Box-Cox power-normal fit", seed: 1, B: B, estimator: est, input: s, result: r };
        var f = function (x) { return Number(x).toPrecision(6); };
        out.textContent = r.audit + "\n\nEstimate: " + f(r.mean) + (r.sd !== undefined ? "   Wan SD: " + f(r.sd) : "") + "\nStandard error of the converted mean: " + f(r.seConverted) + " (Monte Carlo error +/-" + Number(r.seMCError).toPrecision(2) + "; raise the number of bootstrap summaries to shrink it)" + (r.seNaive !== undefined ? "   (SD/sqrt(n): " + f(r.seNaive) + ")" : "") +
          "\n95% interval: " + f(r.ci[0]) + " to " + f(r.ci[1]) + "\nBootstrap bias: " + f(r.bootBias) + "   bias-corrected mean: " + f(r.meanCorrected) + "   interval: " + f(r.ciCorrected[0]) + " to " + f(r.ciCorrected[1]) +
          "\nUse the standard error as the mean's SE when pooling; it is shape-conditional (see above).";
        dl.disabled = false;
      } catch (e) { out.textContent = e.message; }
    });
    dl.addEventListener("click", function () {
      if (!last) return; var url = URL.createObjectURL(new Blob([JSON.stringify(last, null, 2) + "\n"], { type: "application/json" })), a = doc.createElement("a");
      a.href = url; a.download = "median-to-mean-uncertainty.json"; doc.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
  }
  if (typeof module === "object" && module.exports) module.exports = { wire: wire };
  else if (root.document) wire(root.document, root.M2MUncertainty);
})(typeof window !== "undefined" ? window : this);
