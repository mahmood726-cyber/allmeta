/* heterogeneity/reml-profile-panel.js -- the REML profile likelihood of tau^2, beside the page's REML card.
 *
 * The page reports one REML tau^2 (Fisher scoring). This panel draws the restricted log-likelihood the estimate comes from,
 * lists every local maximum on the grid (a boundary maximum at tau^2 = 0 counts) and says whether the profile has more than
 * one, or a flat stretch -- cases in which "the" REML estimate is a choice. It changes no number on the page.
 * Engine: shared/reml-profile-diagnostic.js. R check: metafor logLik(rma(yi, vi, tau2 = t, method = "REML")) on the same grid;
 * the engine matches metafor 5.2.1 to 1.6e-13 on seven data sets (hub/shared/tests/unit/reml-profile-diagnostic.test.mjs).
 * A diagnostic, not an estimator: it does not replace REML, and a unimodal profile says nothing further about the estimate.
 */
(function (global) {
  "use strict";
  function mount() {
  var K = global.AlmPanelKit, P = global.AlmRemlProfile, C = global.AlmTau2CI;
  var host = global.document && document.getElementById("remlprofile-mount");
  if (!host || host.dataset.ready || !K || !P || !C) return;
  host.dataset.ready = "1";
  var el = K.el;
  var sec = el("section", null, { "class": "remlprofile-panel", "data-alm-noautosave": "", "aria-labelledby": "rp-title", style: "margin-top:1rem;border-top:1px solid var(--border,#ccc);padding-top:.75rem" });
  sec.appendChild(el("h3", "REML profile likelihood of τ² (diagnostic)", { id: "rp-title", style: "margin:0 0 .3rem" }));
  sec.appendChild(el("p", "Draws the restricted log-likelihood behind the REML card above and lists its local maxima. Numbers above are unchanged. The profile matches metafor 5.2.1 (logLik of rma(…, tau2 = t, method = \"REML\")) to 1.6e-13 on seven reference data sets; it is a diagnostic, not a replacement for REML, and a single peak says nothing more than that.", { "class": "hint" }));
  var run = el("button", "Draw REML profile", { type: "button", id: "rp-run" }), rbtn = el("button", "Download R script", { type: "button", id: "rp-r" });
  rbtn.disabled = true;
  var status = el("div", "", { id: "rp-status", role: "status", "aria-live": "polite", "class": "hint" }), out = el("div", null, { id: "rp-out" });
  sec.appendChild(run); sec.appendChild(document.createTextNode(" ")); sec.appendChild(rbtn); sec.appendChild(status); sec.appendChild(out); host.appendChild(sec);
  var last = null;
  function clear(msg) { last = null; out.replaceChildren(); rbtn.disabled = true; status.textContent = msg || ""; }
  function current() {
    var stale = document.getElementById("analysis-stale");
    if (stale && !stale.hidden) return null;
    if (!global._almLastFE || !global._almLastFE()) return null;
    return global._almLastStudies ? global._almLastStudies() : null;
  }
  function plot(res) {
    var W = 640, H = 220, m = { l: 62, r: 14, t: 12, b: 34 }, ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg"); svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "REML profile log-likelihood against tau squared; " + res.maxima.length + " local maximum" + (res.maxima.length === 1 ? "" : "a"));
    svg.setAttribute("id", "rp-plot"); svg.style.cssText = "width:100%;max-width:640px;height:auto;color:var(--fg,#222)";
    var xs = res.grid, ys = res.ll, xmax = xs[xs.length - 1], ymax = Math.max.apply(null, ys), ymin = Math.min.apply(null, ys);
    var lo = Math.max(ymin, ymax - 8); if (lo >= ymax) lo = ymax - 1;
    function X(x) { return m.l + (x / xmax) * (W - m.l - m.r); }
    function Y(y) { return H - m.b - (Math.max(y, lo) - lo) / (ymax - lo) * (H - m.t - m.b); }
    function node(t, a, text) { var n = document.createElementNS(ns, t); Object.keys(a).forEach(function (k) { n.setAttribute(k, a[k]); }); if (text != null) n.textContent = text; svg.appendChild(n); return n; }
    node("line", { x1: m.l, y1: H - m.b, x2: W - m.r, y2: H - m.b, stroke: "currentColor" }); node("line", { x1: m.l, y1: m.t, x2: m.l, y2: H - m.b, stroke: "currentColor" });
    var d = xs.map(function (x, i) { return (i ? "L" : "M") + X(x).toFixed(1) + " " + Y(ys[i]).toFixed(1); }).join(" ");
    node("path", { d: d, fill: "none", stroke: "#2563eb", "stroke-width": "2" });
    res.maxima.forEach(function (mx, i) { node("circle", { cx: X(mx.tau2).toFixed(1), cy: Y(mx.ll).toFixed(1), r: "5", fill: i === 0 ? "#dc2626" : "#f59e0b", stroke: "currentColor" }); });
    node("text", { x: m.l + (W - m.l - m.r) / 2, y: H - 6, "text-anchor": "middle", "font-size": "11", fill: "currentColor" }, "τ²");
    node("text", { x: 4, y: m.t + 10, "font-size": "10", fill: "currentColor" }, K.fmt(ymax, 3)); node("text", { x: 4, y: H - m.b, "font-size": "10", fill: "currentColor" }, K.fmt(lo, 3));
    node("text", { x: m.l, y: H - m.b + 14, "font-size": "10", fill: "currentColor" }, "0"); node("text", { x: W - m.r, y: H - m.b + 14, "font-size": "10", "text-anchor": "end", fill: "currentColor" }, K.fmt(xmax, 3));
    return svg;
  }
  function rScript(d) {
    return ["# REML profile likelihood of tau^2 (allmeta heterogeneity page); R check of the grid below",
      "library(metafor)", "yi <- " + K.rvec(d.yi), "vi <- " + K.rvec(d.vi), "grid <- " + K.rvec(last.res.grid),
      "ll <- sapply(grid, function(t) as.numeric(logLik(rma(yi, vi, tau2 = t, method = \"REML\"))))",
      "page <- " + K.rvec(last.res.ll), "cat(\"max |page - metafor| =\", max(abs(page - ll)), \"\\n\")",
      "fit <- rma(yi, vi, method = \"REML\", control = list(threshold = 1e-10, maxiter = 1000))",
      "cat(\"metafor REML tau2 =\", fit$tau2, \"; page grid maximum at tau2 =\", " + K.r17(last.res.tau2Best) + ", \"\\n\")"].join("\n") + "\n";
  }
  function go() {
    var studies = current();
    if (!studies || studies.length < 2) { clear("Run the analysis first (at least 2 valid studies)."); return; }
    var d, res;
    try { d = C.prep(studies); res = P.remlProfile(d.yi, d.vi, { n: 401 }); } catch (e) { clear("Could not compute: " + (e.message || e)); return; }
    last = { res: res, d: d };
    var rows = res.maxima.map(function (m, i) { return [(i === 0 ? "highest" : "other"), K.fmt(m.tau2, 5), K.fmt(m.ll, 5), m.kind || ""]; });
    var verdict = res.multiModal ? "More than one local maximum: the REML estimate depends on the search. The page's REML card reports one of them." : res.flat ? "The profile is flat near its maximum: τ² is poorly determined and the REML estimate moves with the starting point." : "One clear maximum on the grid.";
    out.replaceChildren(plot(res), el("p", verdict, { id: "rp-verdict", "class": "hint", style: "font-weight:600" }), K.table("Local maxima of the REML profile (k = " + d.k + ")", ["Rank", "τ²", "Log-likelihood", "Kind"], rows, { id: "rp-table" }),
      el("p", res.note || "", { "class": "hint" }));
    rbtn.disabled = false; status.textContent = "REML profile drawn for " + d.k + " studies; best grid τ² = " + K.fmt(res.tau2Best, 5) + ".";
  }
  run.addEventListener("click", function () { status.textContent = "Computing…"; setTimeout(go, 0); });
  rbtn.addEventListener("click", function () { if (last) K.download("reml-profile-check.R", rScript(last.d), "text/plain"); });
  ["input", "change"].forEach(function (type) { document.addEventListener(type, function (e) { if (e.target && e.target.id && /^f-/.test(e.target.id)) clear(); }, true); });
  var stats = document.getElementById("stats-wrap");
  if (stats && global.MutationObserver) new MutationObserver(function () { clear(); }).observe(stats, { childList: true, subtree: true, characterData: true });
  global.__almRemlProfileLast = function () { return last; };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})(typeof window !== "undefined" ? window : globalThis);
