/* forest-plot/viz-forests.js: three forest-plot variants of the studies above, additions only (nothing else changes).
 *   rain        rainforest (metaviz::viz_rainforest idea): for each study and the pooled estimate, the normal confidence
 *               density N(est, se^2) drawn as a half violin, with the point and its confidence interval. As in metaviz, the
 *               height of a study's drop is scaled by its weight, so an imprecise study does not stand out most.
 *   thick       thick forest (metaviz::viz_thickforest idea): the interval bar of each study is as thick as its weight (proportional).
 *   caterpillar studies ordered by effect size, interval only, with the pooled interval as a band.
 * Numbers: weights are the random-effects weights of pooling-options.js (percent, as metafor weights()), densities are
 * dnorm(x, est, se), intervals are est -/+ qnorm(1 - alpha/2) * se. The module draws what these numbers say; pictures
 * are not compared with metaviz.
 * Browser: window.AlmVizForests. Node: module.exports (needs globalThis.AlmMaCore, AlmHetCI, AlmForestPooling).
 */
(function (global) {
  "use strict";
  var TYPES = ["rain", "thick", "caterpillar"];
  var Z975 = 1.959963984540054;
  function pdf(x, mu, sd) { var z = (x - mu) / sd; return Math.exp(-0.5 * z * z) / (sd * Math.sqrt(2 * Math.PI)); }
  function pool() { var P = global.AlmForestPooling || (typeof require === "function" ? require("./pooling-options.js") : null); if (!P) throw new Error("pooling-options.js is not loaded"); return P; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]; }); }
  function build(studies, opts) {
    opts = opts || {};
    var type = opts.type || "rain";
    if (TYPES.indexOf(type) < 0) throw new RangeError("Unknown plot type " + type + ".");
    if (!Array.isArray(studies) || studies.length < 2) throw new RangeError("needs at least 2 valid study rows.");
    var z = opts.z || Z975;
    var r = pool().analyze(studies, { method: opts.method || "REML", ci: "classic", pi: "none" });
    var rows = r.weights.map(function (w, i) {
      return { id: i + 1, label: w.label, est: w.est, se: w.se, lo: w.est - z * w.se, hi: w.est + z * w.se, weight: w.w_random };
    });
    if (type === "caterpillar") rows.sort(function (a, b) { return a.est - b.est; });
    var pooled = { label: "Random effects model", est: r.random.est, se: r.random.se, lo: r.random.est - z * r.random.se, hi: r.random.est + z * r.random.se };
    var lo = Math.min.apply(null, rows.map(function (s) { return s.est - 4 * s.se; }).concat([pooled.est - 4 * pooled.se]));
    var hi = Math.max.apply(null, rows.map(function (s) { return s.est + 4 * s.se; }).concat([pooled.est + 4 * pooled.se]));
    return { type: type, rows: rows, pooled: pooled, xlim: [lo, hi], result: r };
  }
  /* density curve of one row on a grid: [{x, y}] with y = dnorm(x, est, se) */
  function curve(row, xlim, n) {
    n = n || 61; var out = [], a = Math.max(xlim[0], row.est - 4 * row.se), b = Math.min(xlim[1], row.est + 4 * row.se);
    for (var i = 0; i < n; i++) { var x = a + (b - a) * i / (n - 1); out.push({ x: x, y: pdf(x, row.est, row.se) }); }
    return out;
  }
  function svg(d, o) {
    o = o || {}; var W = 720, rowH = d.type === "rain" ? 46 : 30, top = 36, left = 150, right = 20, n = d.rows.length;
    var H = top + (n + 1) * rowH + 40, xl = d.xlim, nul = isFinite(o.nullValue) ? Number(o.nullValue) : 0, sx = function (x) { return left + (x - xl[0]) / (xl[1] - xl[0]) * (W - left - right); };
    var maxW = Math.max.apply(null, d.rows.map(function (s) { return s.weight; }));
    var p = ["<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 " + W + " " + H + "\" width=\"" + W + "\" role=\"img\" aria-label=\"" + esc(d.type) + " forest plot\" font-family=\"sans-serif\" font-size=\"11\">", "<rect width=\"" + W + "\" height=\"" + H + "\" fill=\"#fff\"/>"];
    var zeroX = sx(nul); if (zeroX > left && zeroX < W - right) p.push("<line x1=\"" + zeroX + "\" x2=\"" + zeroX + "\" y1=\"" + top + "\" y2=\"" + (H - 30) + "\" stroke=\"#888\" stroke-dasharray=\"3 3\"/>");
    if (d.type === "caterpillar") p.push("<rect x=\"" + sx(d.pooled.lo) + "\" y=\"" + top + "\" width=\"" + (sx(d.pooled.hi) - sx(d.pooled.lo)) + "\" height=\"" + (n * rowH) + "\" fill=\"#cfe3f7\" opacity=\"0.6\"/>");
    d.rows.concat([{ pooled: true, label: d.pooled.label, est: d.pooled.est, se: d.pooled.se, lo: d.pooled.lo, hi: d.pooled.hi }]).forEach(function (s, i) {
      var cy = top + i * rowH + rowH / 2;
      if (d.type !== "caterpillar" || !s.pooled) p.push("<text x=\"" + (left - 8) + "\" y=\"" + (cy + 4) + "\" text-anchor=\"end\"><title>" + esc(s.label) + "</title>" + esc(String(s.label).length > 24 ? String(s.label).slice(0, 23) + "\u2026" : s.label) + "</text>");
      if (d.type === "caterpillar" && s.pooled) return;
      if (d.type === "rain") {
        var c = curve(s, xl), ymax = c.reduce(function (m, q) { return Math.max(m, q.y); }, 0), amp = rowH * 0.8 * (s.pooled ? 1 : s.weight / maxW);
        p.push("<path d=\"M" + c.map(function (q) { return sx(q.x).toFixed(1) + "," + (cy + 6 - q.y / ymax * amp).toFixed(1); }).join(" L") + " L" + sx(c[c.length - 1].x).toFixed(1) + "," + (cy + 6) + " L" + sx(c[0].x).toFixed(1) + "," + (cy + 6) + " Z\" fill=\"" + (s.pooled ? "#d95f02" : "#1b9e77") + "\" opacity=\"0.45\"/>");
      }
      var th = d.type === "thick" && !s.pooled ? Math.max(0.5, 22 * s.weight / maxW) : (s.pooled ? 10 : 3);
      p.push("<rect x=\"" + sx(s.lo) + "\" y=\"" + (cy + (d.type === "rain" ? 6 : 0) - th / 2) + "\" width=\"" + Math.max(0, sx(s.hi) - sx(s.lo)) + "\" height=\"" + th + "\" fill=\"" + (s.pooled ? "#d95f02" : "#333") + "\"/>");
      p.push("<circle cx=\"" + sx(s.est) + "\" cy=\"" + (cy + (d.type === "rain" ? 6 : 0)) + "\" r=\"" + (s.pooled ? 4 : 2.5) + "\" fill=\"#fff\" stroke=\"#000\"/>");
    });
    var ay = H - 28; p.push("<line x1=\"" + left + "\" x2=\"" + (W - right) + "\" y1=\"" + ay + "\" y2=\"" + ay + "\" stroke=\"#000\"/>");
    for (var t = 0; t <= 4; t++) { var v = xl[0] + (xl[1] - xl[0]) * t / 4; p.push("<line x1=\"" + sx(v) + "\" x2=\"" + sx(v) + "\" y1=\"" + ay + "\" y2=\"" + (ay + 4) + "\" stroke=\"#000\"/><text x=\"" + sx(v) + "\" y=\"" + (ay + 16) + "\" text-anchor=\"middle\">" + (o.exp ? Math.exp(v) : v).toFixed(2) + "</text>"); }
    return p.join("") + "</svg>";
  }
  function csv(d) {
    return ["label,est,se,lo,hi,weight_percent"].concat(d.rows.map(function (s) { return [JSON.stringify(s.label), s.est, s.se, s.lo, s.hi, s.weight].join(","); })).concat([[JSON.stringify(d.pooled.label), d.pooled.est, d.pooled.se, d.pooled.lo, d.pooled.hi, ""].join(",")]).join("\n");
  }
  var api = { TYPES: TYPES, build: build, curve: curve, pdf: pdf, svg: svg, csv: csv };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmVizForests = api;

  if (typeof document === "undefined") return;
  function mount() {
    var el = function (id) { return document.getElementById(id); }, panel = el("fvz-panel");
    if (!panel) return;
    panel.addEventListener("toggle", function () {
      if (!panel.open || panel.dataset.ready) return; panel.dataset.ready = "1";
      var tpl = el("fvz-controls"); panel.appendChild(tpl.content.cloneNode(true)); tpl.remove();
      var msg = el("fvz-message"), plot = el("fvz-plot"), usedSig = null;
      var sig = function () { return JSON.stringify(["f-data", "f-scale", "f-null"].map(function (id) { return el(id) ? el(id).value : null; })); };
      function invalidate() { if (usedSig === null) return; usedSig = null; plot.replaceChildren(); plot.hidden = true; msg.textContent = "Inputs changed. Draw again to update the plot."; }
      ["fvz-type", "fvz-method"].forEach(function (id) { el(id).addEventListener("change", invalidate); });
      new MutationObserver(function () { if (usedSig !== null && sig() !== usedSig) invalidate(); }).observe(el("svg-host"), { childList: true, subtree: true });
      el("fvz-run").addEventListener("click", function () {
        try {
          var studies = (window._almLastStudies ? window._almLastStudies() : []).map(function (x) { return { label: x.label, est: x.est, se: x.se, v: x.v }; });
          var d = build(studies, { type: el("fvz-type").value, method: el("fvz-method").value });
          var ex = !!el("f-scale") && el("f-scale").value === "exp", show = function (v) { return (ex ? Math.exp(v) : v).toFixed(4); };
          plot.innerHTML = svg(d, { exp: ex, nullValue: el("f-null") ? Number(el("f-null").value) : 0 }); plot.hidden = false; usedSig = sig();
          msg.textContent = "Drawn for " + d.rows.length + " studies. Random effects (" + el("fvz-method").value + ") " + show(d.pooled.est) + ", usual 95% z interval [" + show(d.pooled.lo) + "; " + show(d.pooled.hi) + "]. The plot at the top uses Paule-Mandel with Hartung-Knapp, so its interval can differ.";
        } catch (e) { usedSig = null; plot.replaceChildren(); plot.hidden = true; msg.textContent = "Plot refused: " + e.message; }
      });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})(typeof window !== "undefined" ? window : globalThis);
