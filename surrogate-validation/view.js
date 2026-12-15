/* Page-local presentation and export helpers. No statistical transformations. */
(function (global) {
  "use strict";
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function value(x) { return x == null ? "undefined" : esc(String(x)); }
  function details(r) {
    return '<details><summary>Full precision result details</summary><dl><dt>Intercept</dt><dd>' + value(r.intercept)
      + '</dd><dt>Q (final)</dt><dd>' + value(r.Q) + '</dd><dt>df</dt><dd>' + value(r.df)
      + '</dd></dl><table><caption>Leave-one-out naive R²</caption><thead><tr><th scope="col">Trial omitted</th><th scope="col">R²</th></tr></thead><tbody>'
      + r.loo.map(function (l) { return '<tr><th scope="row">' + esc(l.left_out) + '</th><td>' + value(l.r2) + '</td></tr>'; }).join("")
      + '</tbody></table></details>';
  }
  function exportJSON(pairs, result, bivariate) {
    if (!result || !result.ok || !pairs) throw new Error("No current analysis to export.");
    var out = { schema: "surrogate-validation-result-v1", pairs: pairs, result: result };
    if (bivariate) out.bivariate = bivariate;   // only with 6-column rows; the 4-column export is unchanged
    return JSON.stringify(out, null, 2);
  }
  // Bivariate random-effects model panel (REML shown; ML and full precision in the details).
  function bivariate(reml, ml) {
    function fx(x, d) { return x == null ? "—" : x.toFixed(d); }
    function sig(x) { return x == null ? "—" : Number(x.toPrecision(3)).toString(); }
    function ci(c, d) { return c ? fx(c[0], d) + " to " + fx(c[1], d) : "not available"; }
    function stat(k, v) { return '<div class="stat"><span class="k">' + esc(k) + '</span><span class="bv" style="display:block;font-size:1.1rem;font-weight:700;font-variant-numeric:tabular-nums">' + esc(v) + "</span></div>"; }
    var h = "";
    if (reml.boundary) h += '<div class="verdict warn">' + esc(reml.boundary) + "</div>";
    h += '<div class="stats">'
      + stat("Trial-level R² (REML)", fx(reml.r2, 2))
      + stat("95% interval for R²", reml.ci ? ci(reml.ci.r2, 2) : "—")
      + stat("Between-trial correlation", fx(reml.rho, 2))
      + stat("95% interval", reml.ci ? ci(reml.ci.rho, 2) : "—")
      + stat("Slope (true effects)", sig(reml.slope))
      + stat("Intercept", sig(reml.intercept))
      + "</div>";
    h += '<p class="hint">Model: each trial’s pair of estimates is normal around the true pair with its own standard errors and within-trial correlation; the true pairs are bivariate normal across trials (van Houwelingen, Arends and Stijnen 2002). R² is the squared between-trial correlation of the true effects, so sampling error is removed from both sides. Intervals use an asymptotic profile-likelihood cutoff, including at boundaries; small-sample coverage is not guaranteed; a wide interval means the trials cannot tell a good surrogate from a poor one. In R: <code>mvmeta(cbind(s, f) ~ 1, S = cbind(seS^2, r*seS*seF, seF^2), method = "reml")</code> fits the same model, but optimisers can find different local solutions. A matching fit does not establish a global optimum. For correlation profile intervals R also offers <code>metafor::rma.mv</code> with <code>confint(fit, rho=1)</code>.</p>';
    if (reml.ci && reml.ci.note) h += '<p class="hint">' + esc(reml.ci.note) + '</p>';
    else if (ml && ml.ci && ml.ci.note) h += '<p class="hint">' + esc(ml.ci.note) + '</p>';
    function row(name, a, b) { return '<tr><th scope="row">' + esc(name) + "</th><td>" + value(a) + "</td><td>" + (b === undefined ? "" : value(b)) + "</td></tr>"; }
    var m = ml || {}, mm = m.mu || {}, mp = m.psi || {}, mc = m.ci || {};
    h += '<details><summary>Full precision: REML and ML</summary><div style="overflow-x:auto"><table><caption>Bivariate random-effects model</caption><thead><tr><th scope="col">Quantity</th><th scope="col">REML</th><th scope="col">ML</th></tr></thead><tbody>'
      + row("Mean surrogate effect", reml.mu.s, mm.s) + row("its SE", reml.mu.seS, mm.seS)
      + row("Mean final effect", reml.mu.f, mm.f) + row("its SE", reml.mu.seF, mm.seF)
      + row("Between-trial variance, surrogate", reml.psi.ss, mp.ss) + row("Between-trial variance, final", reml.psi.ff, mp.ff)
      + row("Between-trial covariance", reml.psi.sf, mp.sf)
      + row("Between-trial correlation", reml.rho, m.rho) + row("R²", reml.r2, m.r2)
      + row("R² interval, lower", reml.ci ? reml.ci.r2[0] : null, mc.r2 ? mc.r2[0] : null) + row("R² interval, upper", reml.ci ? reml.ci.r2[1] : null, mc.r2 ? mc.r2[1] : null)
      + row("Slope", reml.slope, m.slope) + row("Intercept", reml.intercept, m.intercept)
      + row("Conditional variance of the final effect", reml.condVar, m.condVar)
      + row("Log likelihood (restricted for REML)", reml.logLik, m.logLik)
      + "</tbody></table></div></details>";
    return h;
  }
    function drawScatter(pairs, r) {
      var W = 520, H = 300, m = { l: 48, r: 14, t: 12, b: 36 };
      var xs = pairs.map(function (p) { return p.s; }), ys = pairs.map(function (p) { return p.f; });
      var xmin = Math.min.apply(null, xs), xmax = Math.max.apply(null, xs), ymin = Math.min.apply(null, ys), ymax = Math.max.apply(null, ys);
      var px = (xmax - xmin) || 1, py = (ymax - ymin) || 1; xmin -= px * 0.08; xmax += px * 0.08; ymin -= py * 0.12; ymax += py * 0.12;
      if (ymin > 0) ymin = 0; if (ymax < 0) ymax = 0;
      function X(v) { return m.l + (v - xmin) / (xmax - xmin) * (W - m.l - m.r); }
      function Y(v) { return H - m.b - (v - ymin) / (ymax - ymin) * (H - m.t - m.b); }
      var svg = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Surrogate vs final-outcome effect with regression line">';
      svg += '<line x1="' + m.l + '" y1="' + Y(0) + '" x2="' + (W - m.r) + '" y2="' + Y(0) + '" stroke="var(--border-strong)" stroke-dasharray="3 3"/>';
      svg += '<line x1="' + m.l + '" y1="' + m.t + '" x2="' + m.l + '" y2="' + (H - m.b) + '" stroke="var(--border)"/>';
      svg += '<line x1="' + m.l + '" y1="' + (H - m.b) + '" x2="' + (W - m.r) + '" y2="' + (H - m.b) + '" stroke="var(--border)"/>';
      svg += '<defs><clipPath id="surrogate-plot-clip"><rect x="' + m.l + '" y="' + m.t + '" width="' + (W - m.l - m.r) + '" height="' + (H - m.t - m.b) + '"/></clipPath></defs>';
      [xmin, xmax].forEach(function (x) { svg += '<text class="axis-tick" x="' + X(x) + '" y="' + (H - m.b + 14) + '" text-anchor="middle" font-size="10" fill="var(--muted)">' + x.toPrecision(3) + '</text>'; });
      [ymin, ymax].forEach(function (y) { svg += '<text class="axis-tick" x="' + (m.l - 4) + '" y="' + Y(y) + '" text-anchor="end" font-size="10" fill="var(--muted)">' + y.toPrecision(3) + '</text>'; });
      if (r.slope != null) {
        var x1 = xmin, x2 = xmax, fy1 = r.intercept + r.slope * x1, fy2 = r.intercept + r.slope * x2;
        svg += '<line clip-path="url(#surrogate-plot-clip)" x1="' + X(x1) + '" y1="' + Y(fy1) + '" x2="' + X(x2) + '" y2="' + Y(fy2) + '" stroke="var(--accent)" stroke-width="2"/>';
      }
      pairs.forEach(function (p) {
        var rr = Math.max(3, Math.min(10, 1.0 / p.seF));
        svg += '<circle cx="' + X(p.s).toFixed(1) + '" cy="' + Y(p.f).toFixed(1) + '" r="' + rr.toFixed(1) + '" fill="var(--accent-soft)" stroke="var(--accent)"><title>' + esc(p.label) + ': surrogate ' + esc(p.s) + ', final ' + esc(p.f) + ', SE ' + esc(p.seF) + '</title></circle>';
      });
      svg += '<text x="' + (m.l) + '" y="' + (H - 6) + '" font-size="11" fill="var(--muted)">surrogate effect → ; final effect ↑</text></svg>';
      return svg + '<p class="hint">Point radius is bounded for visibility, not an exact weight scale.</p><div style="overflow-x:auto"><table><caption>Plotted trial values</caption><thead><tr><th scope="col">Trial</th><th scope="col">Surrogate</th><th scope="col">Final</th><th scope="col">SE(final)</th></tr></thead><tbody>'
        + pairs.map(function (p) { return '<tr><th scope="row">' + esc(p.label) + '</th><td>' + value(p.s) + '</td><td>' + value(p.f) + '</td><td>' + value(p.seF) + '</td></tr>'; }).join("")
        + '</tbody></table></div>';
    }

  var api = { drawScatter: drawScatter, details: details, exportJSON: exportJSON, bivariate: bivariate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmSurrogateView = api;
})(typeof window !== "undefined" ? window : globalThis);
