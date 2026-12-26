/* crossed-ma/influence-panel.js: "Which cluster drives the result" panel (#almci). Reads the last fit
 * (window.__almCrossedMa), refits without each level of a chosen column and shows Cook's distance and DFBETAS. */
(function (root) {
  "use strict";
  if (typeof document === "undefined") return;
  var finite = Number.isFinite;
  function el(tag, attrs, text) { var e = document.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (text !== undefined) e.textContent = text; return e; }
  var show = function (v) { return !finite(v) ? "-" : v === 0 ? "0" : Math.abs(v) >= 1e-4 ? Number(v.toPrecision(5)).toString() : v.toExponential(3); };
  function mount() {
    var host = document.getElementById("almci"), E = root.AlmCrossedInfluence;
    if (!host || !E || host.dataset.mounted) return;
    host.dataset.mounted = "1"; host.setAttribute("aria-labelledby", "almci-title");
    host.append(el("h2", { id: "almci-title" }, "Which study drives the result (leave-one-cluster-out)"));
    host.append(el("p", {}, "Optional, and separate from the results above. The model fitted above is refitted without each level of one column (usually the study), with every variance component re-estimated, as metafor::cooks.distance and dfbetas do with cluster = that column. Cook's distance is the squared change in all coefficients, scaled by their full-data covariance matrix. DFBETAS is the change in one coefficient in units of the standard error of the full-data estimate with the variances held at their leave-one-out values. There is no agreed cut-off: compare the largest values with the rest. Not available with known correlation matrices."));
    var sel = el("select", { id: "almci-col", "aria-label": "Column to leave out" });
    var run = el("button", { type: "button", id: "almci-run" }, "Run leave-one-cluster-out");
    var dl = el("button", { type: "button", id: "almci-csv", disabled: "" }, "Download influence CSV");
    host.append(el("label", { for: "almci-col" }, "Leave out each level of "), sel, run, dl);
    var status = el("p", { id: "almci-status", role: "status", "aria-live": "polite" }, "Fit the model above first, then run.");
    var wrap = el("div", { style: "overflow-x:auto" }), t = el("table", { "aria-label": "Leave-one-cluster-out influence" }), th = el("thead"), tr = el("tr"), tb = el("tbody", { id: "almci-body" });
    t.append(el("caption", {}, "Leave-one-cluster-out influence"), th, tb); th.append(tr); wrap.append(t); host.append(status, wrap);
    var last = null;
    function fill() {
      var cur = root.__almCrossedMa; sel.replaceChildren();
      if (cur) Object.keys(cur.input.columns).forEach(function (c) { sel.append(el("option", { value: c }, c)); });
    }
    sel.addEventListener("focus", fill); run.addEventListener("focus", fill); fill();
    run.addEventListener("click", function () {
      var cur = root.__almCrossedMa; fill();
      if (!cur) { status.textContent = "Fit the model above first."; return; }
      var col = sel.value || Object.keys(cur.input.columns)[0], r;
      try { r = E.influence(cur.input, col); } catch (e) { if (!e.refusal) throw e; status.textContent = "Not calculated: " + e.message; tb.replaceChildren(); dl.disabled = true; last = null; return; }
      last = r; tr.replaceChildren(); tb.replaceChildren();
      ["Left out", "Effects", "Cook's distance"].concat(r.names.map(function (m) { return "DFBETAS " + m; })).forEach(function (h) { tr.append(el("th", { scope: "col" }, h)); });
      var max = Math.max.apply(null, r.rows.map(function (x) { return finite(x.cook) ? x.cook : -1; }));
      r.rows.forEach(function (x) {
        var row = el("tr"); if (x.cook === max) row.setAttribute("data-largest", "1");
        row.append(el("td", {}, x.cluster), el("td", {}, String(x.k)));
        if (x.error) { var td = el("td", { colspan: String(1 + r.names.length) }, "Not refitted: " + x.error); row.append(td); }
        else { row.append(el("td", { "data-key": "cook" }, show(x.cook))); x.dfbetas.forEach(function (v) { row.append(el("td", {}, show(v))); }); }
        tb.append(row);
      });
      var ok = r.rows.filter(function (x) { return !x.error; }).length;
      status.textContent = r.rows.length + " clusters left out one at a time; " + ok + " refitted." + (ok < r.rows.length ? " Some refits failed (listed), usually because a grouping is left with one level." : "");
      dl.disabled = false;
    });
    dl.addEventListener("click", function () {
      if (!last) return;
      var a = el("a", { href: URL.createObjectURL(new Blob([E.csv(last)], { type: "text/csv" })), download: "crossed-influence.csv" });
      document.body.append(a); a.click(); a.remove();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})(typeof window !== "undefined" ? window : globalThis);
