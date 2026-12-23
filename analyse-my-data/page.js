(function () {
  "use strict";
  var A = window.AlmAnalyse, EX = window.AlmAnalyseExamples, $ = function (id) { return document.getElementById(id); };
  var BUS_PAGES = { "forest-plot": 1, "funnel-plot": 1, "heterogeneity": 1, "influence": 1, "meta-regression": 1 };
  var state = null, gen = 0;

  Object.keys(EX).forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = EX[k].title; $("example").appendChild(o); });
  var none = document.createElement("option"); none.value = ""; none.textContent = "Choose an example..."; $("example").insertBefore(none, $("example").firstChild); $("example").value = "";
  $("example").addEventListener("change", function () { if ($("example").value) { $("data").value = EX[$("example").value].text; run(); } });

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function panel(title, step) { var p = el("div", "panel"), h = el("h2"); if (step) h.appendChild(el("span", "step", String(step))); h.appendChild(document.createTextNode(title)); p.appendChild(h); return p; }
  function msg(kind, text) { return el("div", "msg " + kind, text); }
  function fmt(x) { if (!isFinite(x)) return "NA"; var a = Math.abs(x); return x.toFixed(a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3); }
  function download(text, name, type) { var u = URL.createObjectURL(new Blob([text], { type: type || "text/plain;charset=utf-8" })), a = el("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(u); }, 1500); }
    // ---- extra data checks (shared/data-checks.js): only findings the built-in checks do not already give ----
  var NEW_CODES = { ARMS_SWAPPED: 1, IDENTICAL_ARMS: 1, SD_TOO_SMALL: 1, CI_ASYMMETRIC: 1 };
  function addDataChecks(table, det, fx, findings, host) {
    if (!window.AlmDataChecks || ["binary", "continuous", "effect-ci"].indexOf(det.type) < 0) return;
    var m = det.mapping, ids = [], recs = [];
    function g(row, role) { var x = String(row[m[role]]).replace(",", "."); return Number(x); }
    fx.studies.forEach(function (st) {
      var r = table.rows[st.row - 1], o = { label: st.label };
      var roles = det.type === "binary" ? ["ev1", "n1", "ev0", "n0"] : det.type === "continuous" ? ["m1", "sd1", "n1", "m0", "sd0", "n0"] : ["est", "lo", "hi"];
      roles.forEach(function (k) { o[k] = g(r, k); });
      if (det.type === "effect-ci") o.ratio = fx.scale === "log";
      ids.push(st.row); recs.push(o);
    });
    var have = {}; findings.forEach(function (f) { have[f.code] = true; });
    window.AlmDataChecks.check(det.type, recs).forEach(function (f) {
      if (!(NEW_CODES[f.code] || (f.code === "EFFECT_OUTLIER" && !have.OUTLIER))) return;
      var rows = f.rows.map(function (i) { return ids[i - 1]; });
      var nf = { severity: f.severity, code: f.code, rows: rows, msg: f.msg.replace(/Row [\d, ]+/, "Row " + rows.join(", ")).replace(/row [\d, ]+/, "row " + rows.join(", ")) };
      findings.push(nf);
      host.appendChild(msg(nf.severity === "error" ? "err" : "warn", (nf.severity === "error" ? "Problem: " : "Check: ") + nf.msg));
    });
    var ok = host.querySelector(".msg.ok"); if (ok && findings.length) ok.remove();
  }
  // ---- methods paragraph (shared/methods-text.js) ----
  function renderMethods(fx, an, verified, mt, notes) {
    if (!window.AlmMethodsText) { mt.textContent = A.methodsText(fx, an, { verified: !!verified }); return; }
    var r = window.AlmMethodsText.write({ k: an.k, measure: ({ OR: "OR", RR: "RR", RD: "RD", HR: "HR", SMD: "SMD", MD: "MD", ZCOR: "ZCOR", PLO: "PLO" })[fx.measure] || "GEN", scale: fx.scale === "log" ? "log" : "identity",
      model: "random", estimator: an.method, ci: an.knha ? "hksj" : "wald", prediction: !!an.pi, heterogeneity: true,
      zeroCells: { studies: fx.studies.filter(function (s) { return s.zero; }).length, correction: 0.5, onlyZero: true },
      excluded: fx.dropped.map(function (d) { return d.label; }), software: { name: "the allmeta 'Analyse my data' page" }, rVerified: verified || undefined,
      result: { estimate: an.mu, lo: an.lo, hi: an.hi, tau2: an.tau2, I2: an.I2, onLogScale: fx.scale === "log", piLo: an.pi ? an.pi.lo : null, piHi: an.pi ? an.pi.hi : null } });
    mt.textContent = r.paragraph + (r.results ? " " + r.results : "");
    while (notes.firstChild) notes.removeChild(notes.firstChild);
    var todo = r.missing.filter(function (x) { return !/software/.test(x); });
    if (todo.length) notes.appendChild(msg("info", "Still to add before you reuse this: " + todo.join("; ") + "."));
    r.warnings.forEach(function (w) { notes.appendChild(msg("warn", w)); });
    var d = document.createElement("details"), sm = document.createElement("summary"); sm.textContent = "References for the methods named"; d.appendChild(sm);
    r.references.forEach(function (x) { d.appendChild(el("p", "hint", x.text)); }); notes.appendChild(d);
  }
  function copy(text, btn) { var done = function () { var t = btn.textContent; btn.textContent = "Copied"; setTimeout(function () { btn.textContent = t; }, 1200); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {}); }

  function setOptions(det, prev) {
    var sel = $("mbin"), box = $("opts"); sel.innerHTML = "";
    var list = det.type === "binary" ? [["OR", "Odds ratio"], ["RR", "Risk ratio"], ["RD", "Risk difference"]] : det.type === "continuous" ? [["SMD", "Standardised mean difference (Hedges' g)"], ["MD", "Mean difference (same units in every study)"]] : null;
    if (!list) { box.hidden = true; return; }
    list.forEach(function (p) { var o = el("option", null, p[1]); o.value = p[0]; sel.appendChild(o); });
    if (prev && list.some(function (p) { return p[0] === prev; })) sel.value = prev;
    box.hidden = false;
  }

  function addModerators(table, det, fx, an, out) {
    var M = window.AlmModerators, cols = M.extraColumns(table, det);
    if (!cols.length || fx.studies.length < 4) return;
    var p = panel("Does something explain the differences between studies?"), row = el("div", "row"), lab = el("label", "hint", "Compare by column: "), sel = el("select"), body = el("div");
    lab.setAttribute("for", "mod-col"); sel.id = "mod-col"; body.id = "mod-out"; body.setAttribute("aria-live", "polite");
    cols.forEach(function (c) { var o = el("option", null, c.name + (c.kind === "numeric" ? " (number: regression)" : " (groups: subgroup analysis)")); o.value = String(c.index); sel.appendChild(o); });
    row.appendChild(lab); row.appendChild(sel); p.appendChild(row); p.appendChild(body); out.appendChild(p);
    function show() {
      body.textContent = ""; var c = cols.filter(function (q) { return String(q.index) === sel.value; })[0], cell = function (s) { return table.rows[s.row - 1][c.index]; };
      if (c.kind === "numeric") {
        var r = M.metaReg(fx, function (s) { return M._num(cell(s)); });
        if (!r.ok) { body.appendChild(msg("warn", r.error)); return; }
        body.appendChild(el("p", "big", "Slope per unit of " + c.name + ": " + fmt(r.slope) + " (95% CI " + fmt(r.ciLo) + " to " + fmt(r.ciHi) + "), p = " + (r.p < 0.001 ? "<0.001" : r.p.toFixed(3))));
        body.appendChild(el("p", "hint", "Effect is on the " + (fx.scale === "log" ? "log" : fx.scale === "identity" ? "original" : fx.scale) + " scale. " + r.k + " studies. Between-study variance falls from " + fmt(r.tau2None) + " to " + fmt(r.tau2) + " (R-squared " + fmt(r.R2) + "%); residual heterogeneity Q = " + fmt(r.QE) + " on " + r.df + " df."));
        body.appendChild(msg("info", r.note));
      } else {
        var g = M.subgroups(fx, cell);
        if (!g.ok) { body.appendChild(msg("warn", g.error)); return; }
        body.appendChild(el("p", "big", "Test for difference between groups: Q = " + fmt(g.Qb) + " on " + g.df + " df, p = " + (g.p < 0.001 ? "<0.001" : g.p.toFixed(3))));
        var tw = el("div", "tablewrap"), tb = el("table"), hr = el("tr"); ["Group", "Studies", "Pooled " + A.shortName(fx), "95% CI", "I-squared %"].forEach(function (h) { hr.appendChild(el("th", null, h)); }); tb.appendChild(hr);
        g.groups.forEach(function (q) { var tr = el("tr"); [q.name, String(q.k), fmt(q.shown.est), fmt(q.shown.lo) + " to " + fmt(q.shown.hi), fmt(q.I2)].forEach(function (t) { tr.appendChild(el("td", null, t)); }); tb.appendChild(tr); });
        tw.appendChild(tb); body.appendChild(tw);
        if (g.single.length) body.appendChild(msg("warn", "Left out because they have one study: " + g.single.join(", ") + "."));
        body.appendChild(msg("info", g.note));
      }
    }
    sel.addEventListener("change", show); show();
  }
  function run() {
    gen++; var out = $("out"); out.textContent = "";
    var text = $("data").value, table = A.parseTable(text);
    if (!table.rows.length) { var p0 = panel("Nothing to analyse"); p0.appendChild(msg("warn", (table.notes[0] || "No data.") + " Paste a header row and at least two data rows, or choose an example.")); out.appendChild(p0); return; }
    var det = A.detect(table);
    setOptions(det, $("opts").hidden ? undefined : $("mbin").value);
    var measure = $("opts").hidden ? undefined : $("mbin").value;
    // 1 detection
    var p1 = panel("What this looks like", 1), label = { binary: "Binary outcome in two groups (events and totals)", continuous: "Continuous outcome in two groups (mean, SD, n)", "effect-se": "Effect sizes with standard errors", "effect-ci": "Effect sizes with confidence limits", correlation: "Correlations", dta: "Diagnostic test accuracy (2x2 tables)", network: "Network of treatments (one row per study arm)", "dose-response": "Dose-response", proportion: "Single-group proportions" }[det.type] || "Not recognised";
    p1.appendChild(el("p", "big", label + (det.confidence === "medium" ? " (a guess; check)" : "")));
    det.reasons.forEach(function (r) { p1.appendChild(el("p", "hint", r)); });
    table.notes.forEach(function (n) { p1.appendChild(msg("info", n)); });
    out.appendChild(p1);
    // 2 checks
    var findings = A.validate(table, det), p2 = panel("Checks on your data", 2);
    if (!findings.length) p2.appendChild(msg("ok", "No problems found: no impossible values, duplicates or outliers."));
    findings.forEach(function (f) { p2.appendChild(msg(f.severity === "error" ? "err" : f.severity === "warn" ? "warn" : "info", (f.severity === "error" ? "Problem: " : f.severity === "warn" ? "Check: " : "Note: ") + f.msg)); });
    out.appendChild(p2);
    if (!det.type) { state = null; return; }
    var fx = null, an = null;
    if (["dta", "network", "dose-response"].indexOf(det.type) < 0) {
      fx = A.toEffects(table, det, { measure: measure });
      try { an = A.analyse(fx, {}); } catch (e) { p2.appendChild(msg("err", "Could not analyse: " + e.message)); }
    }
    if (fx) addDataChecks(table, det, fx, findings, p2);
    var rec = A.recommend(det, fx, an, findings);
    // 3 recommendation
    var p3 = panel("Recommended analysis", 3);
    p3.appendChild(el("p", "big", rec.primary.label)); p3.appendChild(el("p", null, rec.primary.why));
    rec.cautions.forEach(function (c) { p3.appendChild(msg("warn", c)); });
    var links = el("div", "links"); links.appendChild(el("span", "hint", "Open in: "));
    [rec.primary].concat(rec.also).forEach(function (r, i) {
      var a = el("a", i === 0 ? "btn primary" : "btn", r.label); a.href = "../" + r.page + "/" + (BUS_PAGES[r.page] && fx ? "?fromBus=1" : ""); a.title = r.why; a.target = "_blank"; a.rel = "noopener";
      a.addEventListener("click", function () { if (BUS_PAGES[r.page] && fx && ["correlation", "proportion"].indexOf(det.type) < 0 && window.MaStudies) window.MaStudies.write(A.busStudies(fx)); });
      links.appendChild(a);
    });
    p3.appendChild(links);
    p3.appendChild(el("p", "hint", "Pages marked with your data (forest plot, heterogeneity, funnel, influence, meta-regression) open with your studies already loaded; the others open empty and need the data entered there."));
    out.appendChild(p3);
    if (!an) { state = { type: det.type }; return; }
    state = { type: det.type, measure: fx.measure, table: table, det: det, fx: fx, an: an };
    // 4 results
    var p4 = panel("Result", 4), S = an.shown;
    p4.appendChild(el("p", "big", "Pooled " + A.shortName(fx) + ": " + fmt(S.est) + " (95% CI " + fmt(S.lo) + " to " + fmt(S.hi) + ")"));
    p4.appendChild(el("p", "hint", an.k + " studies; random effects, " + an.method + (an.knha ? ", Hartung-Knapp interval" : "") + (S.pi ? "; 95% prediction interval " + fmt(S.pi.lo) + " to " + fmt(S.pi.hi) : "") + "; I-squared " + fmt(an.I2) + "%, tau-squared " + fmt(an.tau2)));
    var tw = el("div", "tablewrap"), tb = el("table"), th = el("thead"), hr = el("tr");
    ["Study", "Effect", "95% CI", "Weight %"].forEach(function (h) { hr.appendChild(el("th", null, h)); }); th.appendChild(hr); tb.appendChild(th);
    var body = el("tbody"), wsum = 0, w = fx.studies.map(function (s) { var t = 1 / (s.vi + an.tau2); wsum += t; return t; });
    fx.studies.forEach(function (s, i) { var tr = el("tr"), z = 1.959964, sc = fx.scale; function bk(v) { return sc === "log" ? Math.exp(v) : sc === "fisher" ? Math.tanh(v) : sc === "logit" ? 1 / (1 + Math.exp(-v)) : v; }
      [s.label, fmt(bk(s.yi)), fmt(bk(s.yi - z * Math.sqrt(s.vi))) + " to " + fmt(bk(s.yi + z * Math.sqrt(s.vi))), fmt(100 * w[i] / wsum)].forEach(function (c) { tr.appendChild(el("td", null, c)); }); body.appendChild(tr); });
    var tp = el("tr", "pooled"); ["Pooled", fmt(S.est), fmt(S.lo) + " to " + fmt(S.hi), "100"].forEach(function (c) { tp.appendChild(el("td", null, c)); }); body.appendChild(tp);
    tb.appendChild(body); tw.appendChild(tb); p4.appendChild(tw);
    if (fx.dropped.length) p4.appendChild(msg("warn", fx.dropped.length + " row(s) could not be used and were left out: " + fx.dropped.map(function (d) { return d.label; }).join(", ") + "."));
    out.appendChild(p4);
    // 5 plain English
    var p5 = panel("What this means", 5); A.interpret(fx, an).forEach(function (s) { p5.appendChild(el("p", null, s)); }); out.appendChild(p5);
    // moderators (only when the table has a usable extra column)
    if (window.AlmModerators) addModerators(table, det, fx, an, out);
    // 6 methods
    var p6 = panel("Methods paragraph for your report", 6), mt = el("p", null, ""); mt.id = "methods"; p6.appendChild(mt);
    var mnote = el("div", null, ""); mnote.id = "methods-notes"; p6.appendChild(mnote);
    renderMethods(fx, an, false, mt, mnote);
    var cb = el("button", null, "Copy"); cb.type = "button"; cb.addEventListener("click", function () { copy(mt.textContent, cb); }); p6.appendChild(cb); out.appendChild(p6);
    // 7 R
    var script = A.rScript(table, det, fx, an), p7 = panel("R script and check against R", 7);
    var pre = el("pre", null, script); pre.tabIndex = 0; pre.setAttribute("aria-label", "R script"); p7.appendChild(pre);
    var row = el("div", "row"), dl = el("button", null, "Download R script"), cp = el("button", null, "Copy script"), chk = el("button", "primary", "Check in R (in your browser)");
    [dl, cp, chk].forEach(function (b) { b.type = "button"; row.appendChild(b); }); p7.appendChild(row);
    var st = el("div", "hint"); st.id = "rcheck-status"; st.setAttribute("role", "status"); var ro = el("pre"); ro.id = "rcheck-out"; ro.hidden = true; ro.tabIndex = 0; ro.setAttribute("aria-label", "R comparison output");
    p7.appendChild(st); p7.appendChild(ro); out.appendChild(p7);
    if (window.AlmParityBadge) window.AlmParityBadge.attach();
    dl.addEventListener("click", function () { download(script, "analyse-my-data.R"); });
    cp.addEventListener("click", function () { copy(script, cp); });
    chk.addEventListener("click", function () {
      if (!window.AlmWebR || typeof window.AlmWebR.runR !== "function") { st.textContent = "The R runner did not load; download the script and run it in R."; return; }
      var my = ++gen, me = state; chk.disabled = true; ro.hidden = true; ro.textContent = "";
      window.AlmWebR.runR({ script: A.rCheckScript(table, det, fx, an), packages: ["metafor"], onStatus: function (s) { st.textContent = s; } }).then(function (r) {
        chk.disabled = false;
        if (my !== gen || state !== me) { st.textContent = "R result discarded: the analysis on the page changed while R was running. Press Check in R again."; ro.textContent = ""; return; }
        ro.hidden = false;
        if (!r.ok) { st.textContent = "WebR failed: " + r.error; ro.textContent = "WebR error: " + r.error; return; }
        var last = r.stdout.trim().split(/\r?\n/).pop(), v = r.versions || {};
        st.textContent = "R (WebR " + (v.webR || "?") + ", metafor " + (v.metafor || "?") + "): " + last; ro.textContent = r.stdout;
        if (/^MATCH \d+\/\d+$/.test(last)) { var mp = $("methods"); if (mp) renderMethods(fx, an, { metaforVersion: v.metafor || "" }, mp, $("methods-notes")); }
      });
    });
  }
  $("go").addEventListener("click", run);
  $("mbin").addEventListener("change", run);
  $("clear").addEventListener("click", function () { $("data").value = ""; $("example").value = ""; $("opts").hidden = true; $("out").textContent = ""; var p = panel("Nothing to analyse"); p.appendChild(el("p", "hint", "Paste data or pick an example, then press Analyse.")); $("out").appendChild(p); state = null; gen++; });
  function readFile(f) { if (!f) return; if (f.size > 5e6) { $("out").textContent = ""; var pp = panel("File too large"); pp.appendChild(msg("err", "The file is larger than 5 MB; paste the study rows instead.")); $("out").appendChild(pp); return; } var r = new FileReader(); r.onload = function () { $("data").value = String(r.result); run(); }; r.readAsText(f); }
  $("file").addEventListener("change", function () { readFile($("file").files[0]); });
  var d = $("drop"); ["dragenter", "dragover"].forEach(function (ev) { d.addEventListener(ev, function (e) { e.preventDefault(); d.classList.add("over"); }); });
  ["dragleave", "drop"].forEach(function (ev) { d.addEventListener(ev, function (e) { e.preventDefault(); d.classList.remove("over"); }); });
  d.addEventListener("drop", function (e) { readFile(e.dataTransfer && e.dataTransfer.files[0]); });
  $("data").addEventListener("paste", function () { setTimeout(run, 50); });
})();
