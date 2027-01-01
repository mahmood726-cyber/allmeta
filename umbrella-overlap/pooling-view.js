/* Overlap-aware pooling panel: pure markup from AlmOverlapPooling.analyse(); text is escaped. */
(function (global) {
  "use strict";
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function f(x) { return isFinite(x) ? x.toFixed(3) : "n/a"; }
  function row(name, r, naive, ratio) {
    return "<tr><th scope=\"row\" style=\"text-align:left\">" + esc(name) + "</th><td>" + f(r.mu) + "</td><td>" + f(r.lo) + " to " + f(r.hi) + "</td><td>" +
      f(r.width) + "</td><td>" + (ratio == null ? "reference" : f(ratio)) + "</td></tr>";
  }
  function render(a, notes) {
    notes = notes || [];
    var nh = notes.length ? '<p class="hint" role="alert">' + notes.map(esc).join(" ") + "</p>" : "";
    if (!a) return nh + '<p class="hint">Give one pooled estimate and SE per review, or an effect and SE for every primary study, to compare naive and overlap-aware pooling.</p>';
    if (!a.ok) return nh + '<p class="hint" role="alert">' + esc(a.error) + "</p>";
    var rows = row("Naive (reviews as independent)", a.naive, a.naive, null);
    if (a.unique) rows += row("Unique studies pooled once", a.unique, a.naive, a.fpf.unique);
    if (a.glsExact) rows += row("GLS, exact shared-study covariance", a.glsExact, a.naive, a.fpf.glsExact);
    rows += row("GLS, equal-weight overlap approximation", a.glsApprox, a.naive, a.fpf.glsApprox);
    var best = a.fpf.unique != null ? a.fpf.unique : a.fpf.glsApprox, pct = Math.round((1 - best) * 100);
    var verdict = best >= 0.995 ? "No false precision detected: the reviews share (almost) no studies."
      : "The naive interval is " + f(best) + " times as wide as the overlap-adjusted one: it is about " + pct + "% too narrow (false precision).";
    return nh + '<div class="verdict">' + esc(verdict) + "</div>"
      + '<div class="scroll" tabindex="0" role="region" aria-label="Naive and overlap-adjusted pooled estimates"><table><caption>Pooled estimate, fixed-effect, 95% interval</caption>'
      + "<tr><th scope=\"col\">Method</th><th scope=\"col\">Estimate</th><th scope=\"col\">95% CI</th><th scope=\"col\">CI width</th><th scope=\"col\">Width ratio, naive ÷ adjusted</th></tr>" + rows + "</table></div>"
      + '<p class="hint">Width ratio below 1 means the naive interval is narrower than the adjusted one. Fixed-effect model: between-review heterogeneity is not modelled, so every interval here is too narrow if the reviews truly differ.</p>';
  }
  var api = { render: render };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmPoolingView = api;
})(typeof window !== "undefined" ? window : globalThis);
