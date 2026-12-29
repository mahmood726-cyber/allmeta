(function () {
  "use strict";
  var A = window.AlmAnalyse, RC = window.AlmReviewChecker, $ = function (id) { return document.getElementById(id); };
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; }
  var out = $("out");
  function back(sc) { return sc === "log" ? Math.exp : sc === "fisher" ? Math.tanh : sc === "logit" ? function (v) { return 1 / (1 + Math.exp(-v)); } : function (v) { return v; }; }
  function fmt(v) { return isFinite(v) ? (Math.abs(v) >= 100 ? v.toFixed(1) : v.toFixed(3)) : "-"; }
  function run() {
    out.textContent = "";
    function warn(t) { var p = el("div", "msg warn", t); out.appendChild(p); }
    var table = A.parseTable($("data").value);
    if (!table.rows.length) { warn("Paste a header row and at least two study rows, or load the example."); return; }
    var det = A.detect(table);
    if (!det.type || ["dta", "network", "dose-response"].indexOf(det.type) >= 0) { warn("This table is " + (det.type || "not recognised") + "; the checker handles pairwise data (counts, means, effects with SE or CI, correlations, proportions)."); return; }
    var fx = A.toEffects(table, det, $("measure").value ? { measure: $("measure").value } : {});
    if (!fx.studies || fx.studies.length < 2) { warn("Fewer than two usable studies were read from the table."); return; }
    var res = RC.check(fx.studies, { est: $("r-est").value, lo: $("r-lo").value, hi: $("r-hi").value, k: $("r-k").value, I2: $("r-i2").value, estimator: $("r-est-m").value, ci: $("r-ci").value }, { back: back(fx.scale), scale: fx.scale });
    var cls = res.verdict === "matches" || res.verdict === "matches-their-method" ? "ok" : "warn", box = el("section", "panel");
    box.appendChild(el("h2", null, "Result"));
    box.appendChild(el("p", "verdict", res.label));
    res.reasons.forEach(function (r) { box.appendChild(el("div", "msg " + cls, r)); });
    if (res.call) box.appendChild(el("p", "hint", "In R: res <- " + res.call + "; res"));
    if (fx.scale === "fisher" || fx.scale === "logit") box.appendChild(el("p", "hint", "Results are shown back-transformed from " + (fx.scale === "fisher" ? "Fisher's z" : "logit") + "; a paper may have used another transformation (for example Freeman-Tukey), which would not reproduce here."));
    out.appendChild(box);
    if (res.grid && res.grid.length) {
      var p = el("section", "panel"), w = el("div", "tablewrap"), t = el("table"), th = el("thead"), h = el("tr"), b = el("tbody");
      p.appendChild(el("h2", null, "Every method tried, with " + res.k + " studies"));
      ["Method and interval", "Pooled", "95% CI", "I-squared %", "Agrees"].forEach(function (x) { h.appendChild(el("th", null, x)); }); th.appendChild(h); t.appendChild(th);
      res.grid.forEach(function (g) { var tr = el("tr", g.ok ? "hit" : ""); [RC.name(g), fmt(g.est), fmt(g.lo) + " to " + fmt(g.hi), fmt(g.I2), g.ok ? "yes" : g.okEst ? "estimate only" : "no"].forEach(function (x) { tr.appendChild(el("td", null, x)); }); b.appendChild(tr); });
      t.appendChild(b); w.appendChild(t); p.appendChild(w); out.appendChild(p);
    }
    out.appendChild(el("p", "hint", "Agreement means within one unit of the last printed digit. A match shows the numbers follow from the table you typed; it does not check the table against the paper. Pooling is the same code as Analyse my data (checked against R metafor)."));
  }
  $("go").addEventListener("click", run);
  $("ex").addEventListener("click", function () {
    $("data").value = window.AlmAnalyseExamples && window.AlmAnalyseExamples["binary-bcg"] ? window.AlmAnalyseExamples["binary-bcg"].text : "";
    $("measure").value = "RR"; $("r-est").value = "0.4896"; $("r-lo").value = "0.3449"; $("r-hi").value = "0.6950"; $("r-k").value = "13"; $("r-est-m").value = "DL"; $("r-ci").value = "z"; run();
  });
})();
