(function () {
  "use strict";
  var A = window.AlmAnalyse, RC = window.AlmReviewChecker, $ = function (id) { return document.getElementById(id); };
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; }
  var out = $("out");
  function back(sc) { return sc === "log" ? Math.exp : sc === "fisher" ? Math.tanh : sc === "logit" ? function (v) { return 1 / (1 + Math.exp(-v)); } : function (v) { return v; }; }
  var digits = 3; // as many as the paper prints, at least three
  function fmt(v, d) { return isFinite(v) ? (Math.abs(v) >= 100 ? v.toFixed(1) : v.toFixed(d === undefined ? digits : d)) : "-"; }
  function run() {
    out.textContent = "";
    function warn(t) { var p = el("div", "msg warn", t); out.appendChild(p); }
    var table = A.parseTable($("data").value);
    if (!table.rows.length) { warn("Paste a header row and at least two study rows, or load the example."); return; }
    var det = A.detect(table);
    if (!det.type || ["dta", "network", "dose-response"].indexOf(det.type) >= 0) { warn("This table is " + (det.type || "not recognised") + "; the checker handles pairwise data (counts, means, effects with SE or CI, correlations, proportions)."); return; }
    var chosen = $("measure").value, others = { binary: ["OR", "RR", "RD"], continuous: ["SMD", "MD"] }[det.type] || [];
    if (!others.length) chosen = ""; // the measure is for counts and means only
    if (chosen && others.indexOf(chosen) < 0) { warn("The measure " + chosen + " does not fit this table, which holds " + (det.type === "binary" ? "event counts" : "means and SDs") + "."); return; }
    function effects(m) { return A.toEffects(table, det, m ? { measure: m } : {}); }
    var fx = effects(others.length ? chosen : ""), tsc = $("tscale").value;
    if (tsc) {
      if (det.type !== "effect-se") { warn("The scale of the table can be set only for effects with standard errors; for other tables it is read from the columns."); return; }
      if (fx.scale === "log" && tsc !== "log") { warn("The effect column is named as a ratio (" + table.headers[det.mapping.est] + "), so it is read on the log scale. If it holds something else, rename the column to \"effect\"."); return; }
      fx.scale = tsc; // the effects are taken as typed, on the scale you name; results are shown back-transformed from it
    }
    (table.notes || []).forEach(warn);
    if (fx.dropped.length) warn(fx.dropped.length + (fx.dropped.length > 1 ? " rows were" : " row was") + " left out because the numbers could not be read or used: " + fx.dropped.map(function (d) { return d.label + " (row " + d.row + ")"; }).join(", ") + ". The result below is without " + (fx.dropped.length > 1 ? "them." : "it."));
    if (!fx.studies || fx.studies.length < 2) { warn("Fewer than two usable studies were read from the table."); return; }
    function variant(f, what, plain) { return { studies: f.studies, back: back(f.scale), scale: f.scale, what: what, auto: !chosen && !!plain }; }
    var variants = [variant(fx, others.length ? "as " + fx.measure : "", true)];
    [fx.measure].concat(others.filter(function (m) { return m !== fx.measure; })).forEach(function (m) {
      var f = m === fx.measure ? fx : effects(m), some = f.studies.filter(function (s) { return !s.doubleZero; }); if (f.dropped.length !== fx.dropped.length) return;
      if (m !== fx.measure) variants.push(variant(f, "as " + m, true));
      if (some.length > 1 && some.length < f.studies.length) variants.push(variant({ studies: some, scale: f.scale }, "as " + m + " without the " + (f.studies.length - some.length) + " with no events (or only events) in both groups"));
    });
    if (det.type === "proportion" && det.mapping.events !== undefined && det.mapping.total !== undefined) {
      var items = [], rows = []; fx.studies.forEach(function (s) { var r = table.rows[s.row - 1], x = Number(r[det.mapping.events]), n = Number(r[det.mapping.total]); if (isFinite(x) && isFinite(n) && n > 0) { items.push({ x: x, n: n, label: s.label }); rows.push(s.row); } });
      if (items.length === fx.studies.length) RC.proportionVariants(items, rows).forEach(function (v) { variants.push(v); });
    }
    var typed = { est: $("r-est").value, lo: $("r-lo").value, hi: $("r-hi").value, k: $("r-k").value, I2: $("r-i2").value, estimator: $("r-est-m").value, ci: $("r-ci").value };
    var res = RC.checkTable(variants, typed), used = res.variant || variants[0]; digits = Math.max(3, RC.decimals(typed.est) || 0);
    var cls = res.verdict === "matches" || res.verdict === "matches-their-method" ? "ok" : "warn", box = el("section", "panel");
    box.appendChild(el("h2", null, "Result"));
    box.appendChild(el("p", "verdict", res.label));
    res.reasons.forEach(function (r) { box.appendChild(el("div", "msg " + cls, r)); });
    box.appendChild(el("p", "hint", "Read from the table: " + fx.studies.length + " studies, " + ({ binary: "event counts", continuous: "means and SDs", "effect-se": "effects with standard errors", "effect-ci": "effects with intervals" }[det.type] || det.type + "s") + (used.what ? ", pooled " + used.what : "") + "."));
    if (res.call && used.scale === "proportion") box.appendChild(el("p", "hint", "In R the table is first turned into effects with escalc(measure = \"" + (/PFT/.test(used.what) ? "PFT" : /PAS/.test(used.what) ? "PAS" : "PR") + "\", xi = events, ni = total); " + (/PFT/.test(used.what) ? "the pooled value is then back-transformed with transf.ipft.hm and the totals." : /PAS/.test(used.what) ? "the pooled value is then back-transformed with transf.iarcsin." : "no back-transformation is needed.")));
    if (res.call) box.appendChild(el("p", "hint", "In R (metafor)" + (used.scale === "identity" || used.scale === "proportion" ? "" : ", on the " + ({ log: "log", logit: "logit", fisher: "Fisher z", proportion: "transformed proportion" }[used.scale]) + " scale") + ": res <- " + res.call + "; res"));
    if (used.scale === "fisher" || used.scale === "logit") box.appendChild(el("p", "hint", "Results are shown back-transformed from " + (used.scale === "fisher" ? "Fisher's z" : "logit") + "; if the numbers do not reproduce, the paper may have used another transformation, which is tried when you type both limits."));
    out.appendChild(box);
    if (res.grid && res.grid.length) {
      var p = el("section", "panel"), w = el("div", "tablewrap"), t = el("table"), th = el("thead"), h = el("tr"), b = el("tbody");
      p.appendChild(el("h2", null, "Every method tried, with " + res.k + " studies"));
      ["Method and interval", "Pooled", "95% CI", "I-squared %", "Agrees"].forEach(function (x) { h.appendChild(el("th", null, x)); }); th.appendChild(h); t.appendChild(th);
      res.grid.forEach(function (g) { var tr = el("tr", g.ok ? "hit" : ""); [RC.name(g), fmt(g.est), fmt(g.lo) + " to " + fmt(g.hi), fmt(g.I2, 1), g.ok ? "yes" : g.okEst ? "estimate only" : "no"].forEach(function (x) { tr.appendChild(el("td", null, x)); }); b.appendChild(tr); });
      t.appendChild(b); w.tabIndex = 0; w.setAttribute("role", "region"); w.setAttribute("aria-label", "Every method tried"); w.appendChild(t); p.appendChild(w); out.appendChild(p);
    }
    out.appendChild(el("p", "hint", "Agreement means within one unit of the last printed digit. A match shows the numbers follow from the table you typed; it does not check the table against the paper. Pooling is the same code as Analyse my data (checked against R metafor)."));
  }
  $("go").addEventListener("click", run);
  // A result must not stand beside numbers it was not worked out from.
  ["input", "change"].forEach(function (t) { document.querySelector("main").addEventListener(t, function () { if (out.firstChild) { out.textContent = ""; out.appendChild(el("p", "hint", "The entries changed. Press Check again.")); } }); });
  $("ex").addEventListener("click", function () {
    $("data").value = window.AlmAnalyseExamples && window.AlmAnalyseExamples["binary-bcg"] ? window.AlmAnalyseExamples["binary-bcg"].text : "";
    $("measure").value = "RR"; $("tscale").value = ""; $("r-est").value = "0.4896"; $("r-lo").value = "0.3449"; $("r-hi").value = "0.6950"; $("r-k").value = "13"; $("r-est-m").value = "DL"; $("r-ci").value = "z"; run();
  });
})();
