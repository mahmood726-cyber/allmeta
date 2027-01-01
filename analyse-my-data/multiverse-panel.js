(function () {
  "use strict";
  var A = window.AlmAnalyse;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function panel(title) { var p = el("div", "panel"); p.appendChild(el("h2", null, title)); return p; }
  function msg(kind, text) { return el("div", "msg " + kind, text); }
  // Descriptive comparison of a fixed set of analysis choices.
  // per-study covariates for the inclusion rules: a risk-of-bias column (if one exists) and a sample size
  function covariates(fx, t, d) {
    if (!t || !d) return { rob: false, n: false };
    var hd = t.headers.map(function (h) { return String(h).toLowerCase().replace(/[^a-z0-9]/g, ""); }), m = d.mapping || {};
    var robCol = -1, nCol = -1; hd.forEach(function (h, i) { if (robCol < 0 && /^(rob|rob2|riskofbias|overallrob|overallriskofbias|quality|bias)$/.test(h)) robCol = i; if (nCol < 0 && /^(n|samplesize|totaln|ntotal)$/.test(h)) nCol = i; });
    var num = function (r, c) { return c === undefined || c < 0 ? NaN : (String(r[c] || "").trim() === "" ? NaN : Number(r[c])); }, hasN = false, hasRob = false;
    fx.studies.forEach(function (st) {
      var r = t.rows[st.row - 1]; if (!r) return; if (robCol >= 0 && r[robCol] !== undefined && String(r[robCol]).trim() !== "") { st.rob = String(r[robCol]).trim(); hasRob = true; }
      var n = NaN; if (d.type === "binary" || d.type === "continuous") n = num(r, m.n1) + num(r, m.n0); else if (d.type === "correlation") n = num(r, m.n); else if (d.type === "proportion") n = num(r, m.total);
      if (!isFinite(n)) n = num(r, nCol); if (isFinite(n)) { st.n = n; hasN = true; }
    });
    return { rob: hasRob, n: hasN };
  }
  function multiversePanel(fx, lastTable, lastDet, minSize) {
    fx = Object.assign({}, fx, { studies: fx.studies.map(function (s) { return Object.assign({}, s); }) });
    var MV = window.AlmMultiverse, p = panel("How much do the analysis choices matter?"), full, S, cov = covariates(fx, lastTable, lastDet), minN = null;
    var ns0 = fx.studies.filter(function (s) { return isFinite(s.n); }).map(function (s) { return s.n; }).sort(function (a, c) { return a - c; });
    if (cov.n && ns0.length) minN = ns0[Math.floor(ns0.length / 4)];
    var keep = minSize; if (isFinite(keep) && keep > 0 && cov.n) minN = keep;
    try { full = MV.enumerateFull(fx.studies, { minN: minN || 0 }); S = MV.summariseFull(full, { nullValue: fx.scale === "logit" ? null : 0 }); } catch (e) { p.appendChild(msg("warn", "Could not run the choice comparison: " + e.message)); return p; }
    var specs = full.specs, sc = fx.scale, b = function (x) { return MV.back(x, sc); }, f = function (x) { return (Math.round(b(x) * 1000) / 1000).toFixed(3); }, pc = function (x) { return Math.round(100 * x) + "%"; }, r3 = function (x) { return Math.round(x * 1000) / 1000; };
    p.appendChild(el("p", null, "The same " + A.countText(fx.studies) + " analysed " + S.n + " ways: common-effect or random-effects with six tau-squared estimators, Wald or Hartung-Knapp intervals, each study left out in turn, small-study bias adjustments (trim-and-fill, PET, PEESE, where estimable) and different rules for which studies to keep. The estimate ranged from " + f(S.min) + " to " + f(S.max) + "; the main analysis is " + f(S.main.est) + ". " + (!S.hasNull ? "A single-group proportion has no 'no effect' value, so direction and significance are not compared." :
      pc(S.sameDirectionShare) + " of the analyses point the same way as the main one. " + S.significantCount + " of " + S.n + " (" + pc(S.significantShare) + ") have an interval that excludes no effect.")));
    if (!S.hasNull) { /* no null value: nothing to say about significance */ }
    else if (S.janus) p.appendChild(msg("warn", "Some analyses have intervals entirely on opposite sides of no effect (a 'Janus effect'). The conclusion depends on analysis choices."));
    else if (S.mainSignificanceFlipsIn > 0) p.appendChild(msg("warn", S.mainSignificanceFlipsIn + " of " + S.n + " analyses reach a different statistical conclusion from the main analysis. Check which choice does it before you rely on the main result."));
    else p.appendChild(msg("ok", "Every analysis reaches the same statistical conclusion as the main one."));
    if (S.factors.length) { var top = S.factors[0]; p.appendChild(el("p", null, "The largest difference between option medians is for: " + top.name + ". The median estimate differs by " + r3(top.moves) + (sc === "log" ? " on the log scale" : sc === "logit" ? " on the logit scale" : sc === "fisher" ? " on the Fisher z scale" : "") + " between its options.")); }
    var notes = [];
    if (!cov.rob) notes.push("no risk-of-bias column was found (add one called 'rob' or 'risk of bias', with 'high', 'serious' or 'critical' for high-risk studies, to add an analysis without them)");
    if (!cov.n) notes.push("no sample sizes were found (add an 'n' column to add a minimum-size rule)");
    if (full.outliers && full.outliers.length) notes.push("studies removed as outliers in one analysis: " + full.outliers.join(", "));
    full.skipped.forEach(function (k) { notes.push("rule '" + k.inclusion + "' skipped: " + k.why); });
    notes.push("selection models are not included in this comparison");
    p.appendChild(el("p", "hint", "Not included or note: " + notes.join("; ") + "."));
    if (cov.n) {
      var lab = el("label", null, "Minimum study size for the size rule "), inp = document.createElement("input"); inp.type = "number"; inp.id = "mvmin"; inp.min = "1"; inp.value = minN; inp.style.width = "7em";
      inp.addEventListener("change", function () { var v = parseFloat(inp.value); if (!p.parentNode || p.__redo) return; p.__redo = true; var np = multiversePanel(fx, lastTable, lastDet, v > 0 ? v : undefined); p.parentNode.replaceChild(np, p); }); lab.appendChild(inp); p.appendChild(lab);
    }
    p.id = "spec-curve";
    var sorted = specs.slice().sort(function (a, c) { return a.est - c.est; }), W = 640, H = 220, L = 46, R = 10, T = 10, B = 28, ns = "http://www.w3.org/2000/svg";
    var lo = Math.min.apply(null, sorted.map(function (s) { return s.lo; })), hi = Math.max.apply(null, sorted.map(function (s) { return s.hi; }));
    if (S.hasNull) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    var X = function (i) { return L + (W - L - R) * (sorted.length === 1 ? 0.5 : i / (sorted.length - 1)); }, Y = function (v) { return T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1)); };
    var svg = document.createElementNS(ns, "svg"); svg.style.width = "100%"; svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Specification curve: the pooled estimate and interval under each of " + S.n + " analyses, sorted by estimate");
    function sv(tag, attrs, text) { var e = document.createElementNS(ns, tag); Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (text !== undefined) e.textContent = text; svg.appendChild(e); return e; }
    if (S.hasNull) sv("line", { x1: L, x2: W - R, y1: Y(0), y2: Y(0), stroke: "currentColor", "stroke-dasharray": "4 3", opacity: ".55" });
    if (S.hasNull) sv("text", { x: L - 4, y: Y(0) + 4, "text-anchor": "end", "font-size": "11" }, sc === "log" ? "1" : "0");
    sorted.forEach(function (s, i) { var main = s === S.main, c = main ? "#c2410c" : "#4a6fa5"; sv("line", { x1: X(i), x2: X(i), y1: Y(s.lo), y2: Y(s.hi), stroke: c, "stroke-width": main ? 2.2 : 1, opacity: main ? 1 : .45 }); sv("circle", { cx: X(i), cy: Y(s.est), r: main ? 3.6 : 1.8, fill: c }); });
    if (Math.abs(hi) > 1e-9) sv("text", { x: L - 4, y: T + 10, "text-anchor": "end", "font-size": "10" }, f(hi)); if (Math.abs(lo) > 1e-9) sv("text", { x: L - 4, y: H - B, "text-anchor": "end", "font-size": "10" }, f(lo));
    p.appendChild(svg);
    p.appendChild(el("p", "hint", "Each vertical line is one analysis (its confidence interval) and the dot is its estimate, sorted from lowest to highest. Orange: the main analysis. " + (S.hasNull ? "Dashed line: no effect. " : "") + (sc === "log" ? "Axis on the log scale, labelled as ratios." : "")));
    var tb = el("table"), th = el("thead"), tr = el("tr"); ["Choice (largest median difference first)", "Option", "Analyses", "Lowest estimate", "Median", "Highest estimate"].forEach(function (h) { tr.appendChild(el("th", null, h)); }); th.appendChild(tr); tb.appendChild(th);
    var tbody = el("tbody");
    S.factors.forEach(function (fa) { fa.levels.forEach(function (lv, i) { var r = el("tr"); r.appendChild(el("td", null, i === 0 ? fa.name + " (median difference " + r3(fa.moves) + ")" : "")); r.appendChild(el("td", null, lv.level)); r.appendChild(el("td", null, String(lv.n))); r.appendChild(el("td", null, f(lv.min))); r.appendChild(el("td", null, f(lv.median))); r.appendChild(el("td", null, f(lv.max))); tbody.appendChild(r); }); });
    tb.appendChild(tbody); var wrap = el("div", "tablewrap"); wrap.appendChild(tb); p.appendChild(wrap);
    if (lastDet && lastDet.type === "binary") {
      try {
        var sets = {}; ["OR", "RR", "RD"].forEach(function (mm) { sets[mm] = A.toEffects(lastTable, lastDet, { measure: mm }).studies; });
        var cm = MV.compareMeasures(sets), t2 = el("table"), h2 = el("thead"), r2 = el("tr"); ["Effect measure", "Main analysis", "Analyses pointing the same way", "Analyses with interval excluding no effect"].forEach(function (h) { r2.appendChild(el("th", null, h)); }); h2.appendChild(r2); t2.appendChild(h2);
        var b2 = el("tbody"); cm.forEach(function (c) { var scl = c.measure === "RD" ? "identity" : "log", r = el("tr"); r.appendChild(el("td", null, c.measure)); r.appendChild(el("td", null, (Math.round(MV.back(c.main.est, scl) * 1000) / 1000).toFixed(3) + (c.mainSignificant ? " (excludes no effect)" : " (includes no effect)"))); r.appendChild(el("td", null, pc(c.sameDirectionShare))); r.appendChild(el("td", null, pc(c.significantShare))); b2.appendChild(r); });
        t2.appendChild(b2); var w2 = el("div", "tablewrap"); w2.appendChild(t2);
        p.appendChild(el("p", null, "Odds ratio, risk ratio and risk difference are on different scales, so they are compared only by direction and by whether the interval excludes no effect, and never pooled into one number.")); p.appendChild(w2);
      } catch (e) { /* the measure comparison is optional */ }
    }
    p.appendChild(el("p", "hint", "Option medians describe these specifications; other choices can differ between options. These analyses use the same studies, so they are not independent. Do not average them or read the share above as a probability. This is a way to see whether the result is fragile, not a second estimate."));
    return p;
  }
  window.AlmMultiversePanel = multiversePanel;
})();
