(function () {
  "use strict";
  var A = window.AlmAnalyse, EX = window.AlmAnalyseExamples, V = window.AlmReviewUI, $ = function (id) { return document.getElementById(id); };
  var BUS_PAGES = { "forest-plot": 1, "funnel-plot": 1, "heterogeneity": 1, "influence": 1, "meta-regression": 1 };
  var wanted, saved = null; // the effect measure and the plan kept with an outcome that was just opened
  // Which data have had a result on screen. Kept for this browser tab (sessionStorage), as a short fingerprint of the text and never the
  // data themselves, so a reload does not make the plan say "nothing has been calculated" about results the reader has seen.
  function RememberedSeen() {
    var KEY = "alm-analyse-seen", mem = Object.create(null), saved = [];
    function fp(t) { var h = 5381, i; t = String(t); for (i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return t.length + ":" + h.toString(36); }
    try { saved = JSON.parse(window.sessionStorage.getItem(KEY) || "[]"); } catch (e) { saved = []; }
    if (!Array.isArray(saved)) saved = [];
    saved.forEach(function (k) { mem[k] = true; });
    var box = {};
    return new Proxy(box, {
      get: function (_, t) { return mem[fp(t)] === true; },
      set: function (_, t, v) { var k = fp(t); mem[k] = !!v; try { window.sessionStorage.setItem(KEY, JSON.stringify(Object.keys(mem).filter(function (x) { return mem[x]; }).slice(-200))); } catch (e) {} return true; }
    });
  }
  var state = null, gen = 0, planning = false, shown = RememberedSeen(); // planning: show the plan and no estimate; shown: the data whose results have been on screen, under any effect measure
  var earlier = ""; // the earlier version pasted under "What changed?", kept while the current data are edited

  Object.keys(EX).forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = EX[k].title; $("example").appendChild(o); });
  var none = document.createElement("option"); none.value = ""; none.textContent = "Choose an example..."; $("example").insertBefore(none, $("example").firstChild); $("example").value = "";
  $("example").addEventListener("change", function () { if ($("example").value) { closeBook(); $("data").value = EX[$("example").value].text; V.fresh(true); run(); } });

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function panel(title, step) { var p = el("div", "panel"), h = el("h2"); if (step) h.appendChild(el("span", "step", String(step))); h.appendChild(document.createTextNode(title)); p.appendChild(h); return p; }
  function msg(kind, text) { return el("div", "msg " + kind, text); }
  function fmt(x) { if (!isFinite(x)) return "NA"; var a = Math.abs(x); if (a > 0 && a < 0.001) return x.toPrecision(2); return x.toFixed(a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3); }
  function download(text, name, type) { var u = URL.createObjectURL(new Blob([text], { type: type || "text/plain;charset=utf-8" })), a = el("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(u); }, 1500); }
    // ---- extra data checks (shared/data-checks.js): only findings the built-in checks do not already give ----
  var NEW_CODES = { ARMS_SWAPPED: 1, IDENTICAL_ARMS: 1, SD_TOO_SMALL: 1, CI_ASYMMETRIC: 1, SE_SCALE_ODD: 1 };
  function addDataChecks(table, det, fx, findings, host) {
    if (!window.AlmDataChecks || ["binary", "continuous", "effect-ci", "effect-se"].indexOf(det.type) < 0) return;
    var m = det.mapping, ids = [], recs = [];
    function g(row, role) { var x = String(row[m[role]]).replace(",", "."); return Number(x); }
    fx.studies.forEach(function (st) {
      var r = table.rows[st.row - 1], o = { label: st.label };
      var roles = det.type === "binary" ? ["ev1", "n1", "ev0", "n0"] : det.type === "continuous" ? ["m1", "sd1", "n1", "m0", "sd0", "n0"] : ["est", "lo", "hi"];
      roles.forEach(function (k) { o[k] = g(r, k); });
      if (det.type === "effect-se") { o.est = st.yi; o.se = Math.sqrt(st.vi); o.ratio = false; } // already on the analysis scale (log for ratios and for logOR/logRR/logHR columns)
      else if (det.type === "effect-ci") o.ratio = fx.scale === "log";
      ids.push(st.row); recs.push(o);
    });
    var have = {}; findings.forEach(function (f) { have[f.code] = true; });
    window.AlmDataChecks.check(det.type, recs).forEach(function (f) {
      if (!(NEW_CODES[f.code] || (f.code === "EFFECT_OUTLIER" && !have.OUTLIER) || (f.code === "DUPLICATE_STUDY" && det.type === "effect-se" && !have.DUP_ROW))) return;
      var rows = f.rows.map(function (i) { return ids[i - 1]; });
      var nf = { severity: f.severity, code: f.code, rows: rows, msg: f.msg.replace(/Row \d+(?:, \d+)*/, "Row " + rows.join(", ")).replace(/row \d+(?:, \d+)*/, "row " + rows.join(", ")) };
      findings.push(nf);
      host.appendChild(msg(nf.severity === "error" ? "err" : "warn", (nf.severity === "error" ? "Problem: " : "Check: ") + nf.msg));
    });
    var ok = host.querySelector(".msg.ok"); if (ok && findings.length) ok.remove();
  }
  // ---- how safe is the shown result: several effects per study, few studies (shared/analysis-safeguards.js). Adds numbers; changes none. ----
  function safeguardPanels(fx, an, only) { // only === "cluster": the plan route, which has its own results; the cluster-robust check is the same help the quick route gives
    var G = window.AlmSafeguards, host = el("div"); if (!G) return host;
    var sc = fx.scale, back = function (v) { return sc === "log" ? Math.exp(v) : sc === "fisher" ? Math.tanh(v) : sc === "logit" ? 1 / (1 + Math.exp(-v)) : v; };
    function tbl(head, rows, label) {
      var wrap = el("div", "tablewrap"), t = el("table"), th = el("thead"), hr = el("tr"), b = el("tbody"); wrap.tabIndex = 0; wrap.setAttribute("role", "region"); wrap.setAttribute("aria-label", label);
      head.forEach(function (h) { var c = el("th", null, h); c.scope = "col"; hr.appendChild(c); }); th.appendChild(hr); t.appendChild(th);
      rows.forEach(function (r) { var tr = el("tr"); r.forEach(function (c) { tr.appendChild(el("td", null, c)); }); b.appendChild(tr); }); t.appendChild(b); wrap.appendChild(t); return wrap;
    }
    function ci(x) { return fmt(x.lo) + " to " + fmt(x.hi); }
    var cc = null; try { cc = G.clusterCheck(fx.studies, { back: back }); } catch (e) { cc = null; }
    if (cc) {
      var p = panel("Several results from one study: a cluster-robust check"); p.id = "cluster-check";
      p.appendChild(el("p", "hint", cc.effects + " effects come from " + cc.studies + " studies, so they are not independent. " + (only ? "A pooled result that treats every row as independent" : "The result above treats every row as independent") + ", which usually makes the interval too narrow. Below, the same data are pooled with a cluster-robust (CR2, Satterthwaite) variance, which does not need the correlation between a study's effects to be known. The result depends a little on the assumed correlation, so three values are shown."));
      var rows = [["Rows treated as independent" + (only ? "" : " (shown above)"), fmt(an.shown.est), ci(an.shown), "-"]];
      cc.fits.forEach(function (f) { rows.push(f.error ? ["Cluster-robust, correlation " + f.rho, "-", f.error, "-"] : ["Cluster-robust, correlation " + f.rho, fmt(f.est), ci(f), fmt(f.df)]); });
      p.appendChild(tbl(["Method", "Pooled", "95% CI", "Degrees of freedom"], rows, "Cluster-robust check"));
      cc.notes.forEach(function (n) { p.appendChild(msg("warn", n)); });
      p.appendChild(el("p", "hint", "Same method and numbers as robumeta (small-sample correction) and clubSandwich in R. It is a check on the interval, not a better estimate of the effect. For a full model with study-level variance use the multilevel page."));
      host.appendChild(p);
    }
    if (only) return host;
    var fs = null; try { fs = G.fewStudies(fx.studies, { back: back, method: an.method, nullValue: sc === "logit" ? null : 0 }); } catch (e) { fs = null; }
    if (fs && !cc) {
      var q = panel("Few studies: how much the interval depends on the method"); q.id = "few-studies";
      q.appendChild(el("p", "hint", "With " + fs.k + " studies the choice of interval matters. The same data, " + fs.method + " between-study variance:"));
      var r2 = [["Usual z interval", fmt(fs.wald.est), ci(fs.wald)], ["Hartung-Knapp (shown above)", fmt(fs.hk.est), ci(fs.hk)], ["Hartung-Knapp, never narrower than the fixed-effect-style interval (variance factor at least 1)", fmt(fs.hkFloor.est), ci(fs.hkFloor)]];
      if (fs.pi) r2.push(["95% prediction interval for a new study (t distribution)", "-", A.piText(fs.pi, sc === "log" ? 1 : sc === "logit" ? null : 0)]);
      q.appendChild(tbl(["Interval", "Pooled", "95% interval"], r2, "Intervals for few studies"));
      fs.notes.forEach(function (n) { q.appendChild(msg("warn", n)); });
      host.appendChild(q);
    }
    var AP = window.AlmAsPublished;
    if (AP && fx.studies.length >= 2) {
      var ap = panel("Match the paper's method"); ap.id = "as-published";
      ap.appendChild(el("p", "hint", "Papers differ in how they estimate the between-study variance and the interval, and the answer moves with it. Choose what the paper used to see this data analysed that way; the result above is not changed. The table shows every combination."));
      var row = el("div", "row"), se = el("select"), sc2 = el("select"), out2 = el("div"); se.id = "ap-est"; sc2.id = "ap-ci"; se.setAttribute("aria-label", "Between-study variance estimator"); sc2.setAttribute("aria-label", "Interval");
      AP.ESTIMATORS.forEach(function (e) { var o = el("option", null, e[1]); o.value = e[0]; se.appendChild(o); }); AP.INTERVALS.forEach(function (c) { var o = el("option", null, c[1]); o.value = c[0]; sc2.appendChild(o); });
      se.value = "DL"; sc2.value = "z"; row.appendChild(se); row.appendChild(sc2);
      var pre = el("select"); pre.id = "ap-preset"; pre.setAttribute("aria-label", "Settings a paper may have used"); AP.PRESETS.forEach(function (x) { var o = el("option", null, x[1]); o.value = x[0]; pre.appendChild(o); });
      pre.addEventListener("change", function () { if (!pre.value) return; var v = pre.value.split("|"); se.value = v[0]; sc2.value = v[1]; drawAP(); });
      function own() { pre.value = [se.value, sc2.value].join("|"); if (pre.selectedIndex < 0) pre.value = ""; drawAP(); } // the preset menu follows the two menus
      row.appendChild(pre);
      // Proportions: papers also pool on other scales. Shown beside, never replacing the page's logit result.
      var tr = null, RCk = window.AlmReviewChecker, pv = null;
      if (RCk && fx.type === "proportion" && fx.studies.every(function (s) { return s.pn !== undefined; })) {
        pv = RCk.proportionVariants(fx.studies.map(function (s) { return { x: s.px, n: s.pn, label: s.label }; }));
        tr = el("select"); tr.id = "ap-scale"; tr.setAttribute("aria-label", "Scale the proportions are pooled on");
        [["logit", "Pooled on the logit scale (as above)"]].concat(pv.map(function (v, i) { return [String(i), "Pooled " + v.what]; })).forEach(function (x) { var o = el("option", null, x[1]); o.value = x[0]; tr.appendChild(o); });
        tr.addEventListener("change", function () { drawAP(); }); row.appendChild(tr);
      }
      ap.appendChild(row); ap.appendChild(out2);
      function drawAP() {
        out2.textContent = ""; var V = tr && tr.value !== "logit" ? pv[Number(tr.value)] : null;
        var r = AP.compare(V ? V.studies : fx.studies, { estimator: se.value, ci: sc2.value, back: V ? V.back : back, scale: V ? "proportion" : sc });
        if (V) out2.appendChild(msg("warn", "These are proportions pooled " + V.what + ", the way some papers do. The result above, on the logit scale, is not changed. In R the table is first turned into effects with escalc(measure = \"" + (/PFT/.test(V.what) ? "PFT" : /PAS/.test(V.what) ? "PAS" : "PR") + "\", xi, ni)."));
        var prd = V ? (/PFT/.test(V.what) ? "predict(res, transf = transf.ipft.hm, targs = list(ni = ni))" : /PAS/.test(V.what) ? "predict(res, transf = transf.iarcsin)" : "predict(res)") : sc === "log" ? "predict(res, transf = exp)" : sc === "logit" ? "predict(res, transf = transf.ilogit)" : sc === "fisher" ? "predict(res, transf = transf.ztor)" : "predict(res)";
        var fn = AP.fewNote(r); if (fn) out2.appendChild(msg("warn", fn.text));
        if (!r || !r.chosen || r.chosen.error) { out2.appendChild(msg("warn", "This setting could not be fitted for these data.")); return; }
        var c = r.chosen; out2.appendChild(el("p", "big", "With these settings (" + se.options[se.selectedIndex].text + ", " + sc2.options[sc2.selectedIndex].text + "): " + fmt(c.est) + " (95% CI " + ci(c) + ")"));
        out2.appendChild(el("p", "hint", "Between-study variance " + fmt(c.tau2) + ", I-squared " + fmt(c.I2) + "%" + (c.pi ? "; 95% prediction interval " + A.piText(c.pi, null) : "") + ". In R: res <- " + r.rCall + "; " + prd));
        if (cc) out2.appendChild(msg("warn", "Some studies give several effects. This panel, like the R call, treats every row as a separate study, so its intervals can be too narrow; see the panel on several effects per study."));
        if (r.spread && r.spread.excludesNull !== null && r.spread.excludesNull > 0 && r.spread.excludesNull < r.spread.n) out2.appendChild(msg("warn", "The conclusion depends on the method: the interval excludes no effect in " + r.spread.excludesNull + " of the " + r.spread.n + " combinations and includes it in the rest."));
        else if (r.spread && r.spread.excludesNull !== null) out2.appendChild(el("p", "hint", "The conclusion about no effect is the same in all " + r.spread.n + " combinations."));
        var rows = r.grid.filter(function (g) { return !g.error; }).map(function (g) { return [AP.ESTIMATORS.filter(function (e) { return e[0] === g.estimator; })[0][1], AP.INTERVALS.filter(function (i) { return i[0] === g.ci; })[0][1], fmt(g.est), ci(g)]; });
        out2.appendChild(tbl(["Variance estimator", "Interval", "Pooled", "95% CI"], rows, "All combinations of estimator and interval"));
      }
      se.addEventListener("change", own); sc2.addEventListener("change", own); own(); host.appendChild(ap);
    }
    return host;
  }
  // ---- which typed numbers to double-check first (shared/entry-slips.js) ----
  function checkFirstPanel(table, det, measure) {
    var p = panel("Which numbers to double-check first"), E = window.AlmEntrySlips, SHOW = 10;
    p.id = "cf"; p.appendChild(el("p", "hint", "Nobody re-checks every number twice. This tries single typing slips in every number you entered (a wrong digit, two digits exchanged, one left out or typed twice, a decimal point one place out in a number typed with one, a lost minus sign, a standard error typed as an SD) and lists the numbers where a slip would change your conclusion."));
    if (!E) { p.appendChild(msg("err", "The check did not load.")); return p; }
    var row = el("div", "row"), go = el("button", null, "Find them"), st = el("span", "hint"), res = el("div");
    go.type = "button"; go.id = "cf-go"; st.id = "cf-status"; st.setAttribute("role", "status"); res.id = "cf-out";
    go.addEventListener("click", function () {
      go.disabled = true; res.textContent = ""; st.textContent = "Working...";
      E.runAsync(table, det, { measure: measure, cancelled: function () { return !p.isConnected; }, progress: function (i, n) { st.textContent = i < n ? "Tried " + i + " of " + n + " numbers..." : ""; } }).then(function (r) {
        go.disabled = false; if (r) show(r);
      }, function (e) { go.disabled = false; st.textContent = ""; res.appendChild(msg("err", "Could not run the check: " + e.message)); });
    });
    function show(r) {
      E.summary(r).forEach(function (s) { res.appendChild(el("p", null, s)); });
      var list = r.decisive ? r.cells.filter(function (c) { return c.flips; }) : r.cells.slice(0, SHOW);
      function table1(cs, from) {
        var wrap = el("div", "tablewrap"), t = el("table"), th = el("thead"), h = el("tr"), b = el("tbody");
        wrap.tabIndex = 0; wrap.setAttribute("role", "region"); wrap.setAttribute("aria-label", "Numbers to double-check, in order");
        ["Study", "Number", "Typed", r.decisive ? "Slips that change the conclusion" : "Largest move (standard errors)"].concat(r.decisive ? ["For example, if it should be"] : []).forEach(function (x) { var c = el("th", null, x); c.scope = "col"; c.style.whiteSpace = "normal"; h.appendChild(c); }); th.appendChild(h); t.appendChild(th);
        cs.forEach(function (c, i) {
          var tr = el("tr"), S = c.example && c.example.shown, a = [(from + i + 1) + ". " + c.study, c.column, c.typed, r.decisive ? c.flips + " of " + c.tried : fmt(c.maxShift)];
          if (r.decisive) a.push(c.example.text + " (" + E.KIND_TEXT[c.example.kind] + "): " + fmt(S.est) + " (" + fmt(S.lo) + " to " + fmt(S.hi) + ")");
          a.forEach(function (x, j) { var d = el("td", null, x); if (j === 0 || j === 4) d.style.whiteSpace = "normal"; tr.appendChild(d); }); b.appendChild(tr);
        });
        t.appendChild(b); wrap.appendChild(t); return wrap;
      }
      res.appendChild(table1(list.slice(0, SHOW), 0));
      if (list.length > SHOW) { var d = el("details"); d.appendChild(el("summary", null, "Show the other " + (list.length - SHOW))); d.appendChild(table1(list.slice(SHOW), SHOW)); res.appendChild(d); }
      var cp = el("button", null, "Copy as a checklist"); cp.type = "button"; cp.id = "cf-copy";
      cp.addEventListener("click", function () { copy(list.map(function (c, i) { return "[ ] " + (i + 1) + ". " + c.study + ": " + c.column + " = " + c.typed; }).join("\n"), cp); }); res.appendChild(cp);
    }
    row.appendChild(go); row.appendChild(st); p.appendChild(row); p.appendChild(res); return p;
  }

  // ---- methods paragraph (shared/methods-text.js) ----
  function renderMethods(fx, an, verified, mt, notes, cols, extra) {
    if (!window.AlmMethodsText) { mt.textContent = A.methodsText(fx, an, { verified: !!verified, columns: cols, notes: extra }); return; }
    var r = window.AlmMethodsText.write({ k: an.k, countText: A.countText(fx.studies), independence: A.independenceText(fx.studies), measure: ({ OR: "OR", RR: "RR", RD: "RD", HR: "HR", SMD: "SMD", MD: "MD", ZCOR: "ZCOR", PLO: "PLO" })[fx.measure] || "GEN", scale: fx.scale === "log" ? "log" : "identity",
      model: "random", estimator: an.method, ci: an.knha ? "hksj" : "wald", prediction: !!an.pi, heterogeneity: true,
      zeroCells: { countText: A.independenceText(fx.studies) ? A.countText(fx.studies.filter(function (s) { return s.zero; })) : undefined, studies: fx.studies.filter(function (s) { return s.zero; }).length, correction: 0.5, onlyZero: true },
      excluded: fx.dropped.map(function (d) { return d.label; }), software: { name: "the Ahmadmeta 'Analyse my data' page" }, rVerified: verified || undefined,
      result: { estimate: an.mu, lo: an.lo, hi: an.hi, tau2: an.tau2, I2: an.I2, onLogScale: fx.scale === "log", backTransform: fx.scale === "fisher" ? "fisher" : fx.scale === "logit" ? "logit" : undefined, piLo: an.pi ? an.pi.lo : null, piHi: an.pi ? an.pi.hi : null } });
    mt.textContent = r.paragraph + (r.results ? " " + r.results : "") + (cols ? " Values were read from the columns " + cols + "." : "") + (extra ? " " + extra.text : "") + (verified ? " The R check was given the same columns as the page, so it covers the arithmetic only, not whether these were the right columns." : "");
    while (notes.firstChild) notes.removeChild(notes.firstChild);
    var todo = r.missing.filter(function (x) { return !/software/.test(x); });
    if (todo.length) notes.appendChild(msg("info", "Still to add before you reuse this: " + todo.join("; ") + "."));
    r.warnings.forEach(function (w) { notes.appendChild(msg("warn", w)); });
    var d = document.createElement("details"), sm = document.createElement("summary"); sm.textContent = "References for the methods named"; d.appendChild(sm);
    r.references.forEach(function (x) { d.appendChild(el("p", "hint", x.text)); }); notes.appendChild(d);
  }
  function copy(text, btn) { var done = function () { var t = btn.textContent; btn.textContent = "Copied"; setTimeout(function () { btn.textContent = t; }, 1200); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {}); }

  // ---- what changed since an earlier version (shared/what-changed.js) ----
  function whatChangedPanel(text, measure) {
    var p = panel("What changed since an earlier version?"), W = window.AlmWhatChanged;
    p.id = "wc"; p.appendChild(el("p", "hint", "Updated a review, corrected an extraction or answering a reviewer? Paste the earlier version of the same table. Studies are matched by name, and the move in the pooled result is shared out between the studies added, removed and corrected."));
    if (!W) { p.appendChild(msg("err", "The comparison did not load.")); return p; }
    var lb = el("label", "hint", "Earlier version, with its header row:"), ta = el("textarea"), row = el("div", "row"), go = el("button", null, "Compare with the data above"), res = el("div");
    lb.htmlFor = ta.id = "wc-old"; ta.spellcheck = false; ta.style.minHeight = "6rem"; ta.value = earlier; go.type = "button"; go.id = "wc-go"; res.id = "wc-out"; res.setAttribute("role", "status");
    ta.addEventListener("input", function () { earlier = ta.value; res.textContent = ""; });
    go.addEventListener("click", function () {
      res.textContent = ""; earlier = ta.value; var r;
      if (!earlier.trim()) { res.appendChild(msg("warn", "Paste the earlier version first.")); return; }
      try { r = W.compare(A.readingOf(earlier) ? earlier : A.withReading(earlier, A.readingOf(text)), text, { measure: measure }); } catch (e) { res.appendChild(msg("err", e.message)); return; }
      W.summary(r).forEach(function (s) { res.appendChild(el("p", null, s)); });
      if (!r.changes.length) return;
      var ratio = r.scale === "log", wrap = el("div", "tablewrap"), t = el("table"), h = el("tr"), th = el("thead"), b = el("tbody");
      wrap.tabIndex = 0; wrap.setAttribute("role", "region"); wrap.setAttribute("aria-label", "Share of each change in the move of the pooled result");
      ["Change", ratio ? "Share of the move (factor)" : "Share of the move", "Share in lower limit", "Share in upper limit", "Result with only this change"].forEach(function (x) { var c = el("th", null, x); c.scope = "col"; c.style.whiteSpace = "normal"; h.appendChild(c); }); th.appendChild(h); t.appendChild(th);
      W.ranked(r).forEach(function (c) { var tr = el("tr"); [W.label(c), W.showShare(r, c.share.mu), W.showShare(r, c.share.lo), W.showShare(r, c.share.hi), fmt(c.alone.shown.est) + " (" + fmt(c.alone.shown.lo) + " to " + fmt(c.alone.shown.hi) + ")"].forEach(function (x, i) { var d = el("td", null, x); if (!i) d.style.whiteSpace = "normal"; tr.appendChild(d); }); b.appendChild(tr); });
      var tot = el("tr", "pooled"); ["All changes together", W.showShare(r, r.after.mu - r.before.mu), W.showShare(r, r.after.lo - r.before.lo), W.showShare(r, r.after.hi - r.before.hi), fmt(r.after.shown.est) + " (" + fmt(r.after.shown.lo) + " to " + fmt(r.after.shown.hi) + ")"].forEach(function (x) { tot.appendChild(el("td", null, x)); }); b.appendChild(tot);
      t.appendChild(b); wrap.appendChild(t); res.appendChild(wrap);
      if (r.scale === "fisher" || r.scale === "logit") res.appendChild(el("p", "hint", "Shares are on the analysis scale (" + (r.scale === "fisher" ? "Fisher's z" : "logit") + ")."));
      var cp = el("button", null, "Copy this explanation"); cp.type = "button"; cp.id = "wc-copy";
      cp.addEventListener("click", function () { copy(W.summary(r).join(" ") + "\n" + W.ranked(r).map(function (c) { return W.label(c) + ": " + W.showShare(r, c.share.mu); }).join("\n"), cp); }); res.appendChild(cp);
    });
    p.appendChild(lb); p.appendChild(ta); row.appendChild(go); p.appendChild(row); p.appendChild(res); return p;
  }

  function setOptions(det, prev) {
    var sel = $("mbin"), box = $("opts"); sel.innerHTML = "";
    var list = det.type === "binary" ? [["OR", "Odds ratio"], ["RR", "Risk ratio"], ["RD", "Risk difference"]] : det.type === "continuous" ? [["SMD", "Standardised mean difference (Hedges' g)"], ["MD", "Mean difference (same units in every study)"]] : null;
    if (!list) { box.hidden = true; return; }
    list.forEach(function (p) { var o = el("option", null, p[1]); o.value = p[0]; sel.appendChild(o); });
    if (prev && list.some(function (p) { return p[0] === prev; })) sel.value = prev;
    box.hidden = false;
  }

  // ---- are the typed numbers in the paper? (shared/source-check.js) ----
  var papers = Object.create(null); // text pasted from each paper, by study name; kept in this tab only, never saved or sent
  var SRC_ROLES = { binary: ["ev1", "n1", "ev0", "n0"], continuous: ["m1", "sd1", "n1", "m0", "sd0", "n0"], correlation: ["r", "n"], proportion: ["events", "total"], "effect-se": ["est", "se", "vi"], "effect-ci": ["est", "lo", "hi"] };
  function sourcePanel(table, det) {
    var p = panel("Check your numbers against the papers"), C = window.AlmSourceCheck, m = det.mapping; p.id = "sc";
    var d = el("details"); d.appendChild(el("summary", null, "Paste a paper's abstract, results or table and see which of your numbers are in it")); p.appendChild(d);
    if (!C) { d.appendChild(msg("err", "The check did not load.")); return p; }
    d.appendChild(el("p", "hint", "For each number you typed, this shows the sentence it is in, or says that it is not there and names a number one typing slip away. It reads numbers, not characters (0\u00b778, 12,345, \"twelve\"). The text stays in this tab. It cannot tell whether a sentence is about the right outcome or group: read the sentence."));
    var names = Object.create(null), studies = table.rows.map(function (r, i) {
      var s = m.label !== undefined && r[m.label] ? r[m.label] : "Study " + (i + 1); names[s] = (names[s] || 0) + 1; if (names[s] > 1) s += " (row " + (i + 1) + ")";
      var seen = {}; return { name: s, label: m.label !== undefined && r[m.label] ? r[m.label] : "Study " + (i + 1), cells: SRC_ROLES[det.type].filter(function (k) { if (m[k] === undefined || r[m[k]] === undefined || seen[m[k]]) return false; seen[m[k]] = 1; return true; }).map(function (k) { return { role: k, column: table.headers[m[k]], typed: r[m[k]] }; }) };
    });
    var l1 = el("label", "hint", "Study"), sel = el("select"), l2 = el("label", "hint", "Text from its paper"), ta = el("textarea"), res = el("div"), tot = el("p", "hint");
    l1.htmlFor = sel.id = "sc-study"; l2.htmlFor = ta.id = "sc-text"; ta.spellcheck = false; ta.style.minHeight = "7rem"; res.id = "sc-out"; res.setAttribute("role", "status"); tot.id = "sc-total";
    function verdicts(s) { return papers[s.name] && papers[s.name].trim() ? C.check(s.cells, papers[s.name]) : null; }
    function options() { var v = sel.value; sel.textContent = ""; studies.forEach(function (s) { var r = verdicts(s), bad = r && r.filter(function (x) { return !C.ok(x.verdict); }).length, o = el("option", null, s.name + (r ? (bad ? " \u2013 " + bad + " to look at" : " \u2013 all found") : "")); o.value = s.name; sel.appendChild(o); }); if (v) sel.value = v; }
    function total() {
      var done = 0, n = 0, bad = 0; studies.forEach(function (s) { var r = verdicts(s); if (r) { done++; n += r.length; bad += r.filter(function (x) { return !C.ok(x.verdict); }).length; } });
      tot.textContent = done ? (A.independenceText(studies) ? done + " effect rows checked out of " + A.countText(studies) : done + " of " + studies.length + " studies checked") + ": " + (n - bad) + " of " + n + " numbers found where they belong" + (bad ? ", " + bad + " to look at." : ".") : ""; cp.hidden = !done;
    }
    function show() {
      res.textContent = ""; var s = studies.filter(function (x) { return x.name === sel.value; })[0], r = s && verdicts(s); if (!r) return;
      var wrap = el("div", "tablewrap"), t = el("table"), th = el("thead"), h = el("tr"), b = el("tbody"); wrap.tabIndex = 0; wrap.setAttribute("role", "region"); wrap.setAttribute("aria-label", "Typed numbers and the sentences they are in");
      ["Number", "Typed", "Verdict", "Sentence in the text"].forEach(function (x) { var c = el("th", null, x); c.scope = "col"; c.style.textAlign = "left"; h.appendChild(c); }); th.appendChild(h); t.appendChild(th);
      r.forEach(function (x) {
        var tr = el("tr"), v = (C.ok(x.verdict) ? "\u2713 " : "\u26a0 ") + C.TEXT[x.verdict] + (x.verdict === "near" ? ": " + x.other + " (" + x.slip + ")" : x.verdict === "percent" ? " (" + x.other + "%)" : x.verdict === "rounded" ? " (" + x.other + ")" : "");
        [x.column, x.typed, v].forEach(function (y) { var c = el("td", null, y); c.style.textAlign = "left"; c.style.whiteSpace = "normal"; tr.appendChild(c); });
        var q = el("td"), at = 0; q.style.textAlign = "left"; q.style.whiteSpace = "normal"; q.style.minWidth = "14rem";
        x.marks.forEach(function (mk) { q.appendChild(document.createTextNode(x.sentence.slice(at, mk[0]))); q.appendChild(el("mark", null, x.sentence.slice(mk[0], mk[1]))); at = mk[1]; }); q.appendChild(document.createTextNode(x.sentence.slice(at)));
        tr.appendChild(q); b.appendChild(tr);
      });
      t.appendChild(b); wrap.appendChild(t); res.appendChild(wrap);
    }
    var row = el("div", "row"), cp = el("button", null, "Copy the record for all studies"); cp.type = "button"; cp.id = "sc-copy";
    cp.addEventListener("click", function () { var L = []; studies.forEach(function (s) { var r = verdicts(s); if (r) r.forEach(function (x) { L.push(s.name + " | " + x.column + " = " + x.typed + " | " + C.TEXT[x.verdict] + (x.other !== null ? " (" + x.other + ")" : "") + " | " + (x.sentence || "-")); }); }); copy(L.join("\n"), cp); });
    options(); ta.value = papers[sel.value] || "";
    sel.addEventListener("change", function () { ta.value = papers[sel.value] || ""; show(); });
    var timer; ta.addEventListener("input", function () { papers[sel.value] = ta.value; clearTimeout(timer); timer = setTimeout(function () { options(); show(); total(); }, 150); });
    [l1, sel, l2, ta, res, tot].forEach(function (x) { d.appendChild(x); }); row.appendChild(cp); d.appendChild(row); show(); total();
    if (Object.keys(papers).some(function (k) { return papers[k] && papers[k].trim(); })) d.open = true;
    return p;
  }
  $("clear").addEventListener("click", function () { papers = Object.create(null); });

  // The reader matched the columns or chose rows: the choice goes into the box as a comment line, so it is kept with the data.
  function reread(text, rowsChanged, name) {
    if (rowsChanged) { V.fresh(false); $("outcome-name").value = name || ""; } // other rows are another outcome; the one kept before stays
    $("data").value = text; go(); var h = $("out").querySelector("h2"); if (h) { h.tabIndex = -1; h.focus(); }
  }
  function pairFx(table, det, measure) { return ["dta", "network", "dose-response"].indexOf(det.type) < 0 ? A.toEffects(table, det, { measure: measure }) : null; }
  function addModerators(table, det, fx, out) {
    var M = window.AlmModerators, cols = M.extraColumns(table, det).filter(function (c) { return !M.circularName(c.name); });
    if (!cols.length) return;
    var p = panel("Does something explain the differences between studies?"), row = el("div", "row"), lab = el("label", "hint", "Compare by column: "), sel = el("select"), body = el("div");
    p.id = "moderators"; p.appendChild(el("p", "hint", "These are exploratory, observational comparisons, separate from the main result and any saved analysis plan. Numeric columns use one-moderator regression; text categories use subgroup analysis. The quick-analysis R download includes all candidate columns; the main R check still checks only the main pooled result. Moderator results are not included in the report or saved plan."));
    lab.setAttribute("for", "mod-col"); sel.id = "mod-col"; body.id = "mod-out"; body.setAttribute("aria-live", "polite");
    var none = el("option", null, "No column chosen: nothing is compared"); none.value = ""; sel.appendChild(none);
    cols.forEach(function (c, i) { var o = el("option", null, c.name + (c.kind === "numeric" ? " (number: regression)" : " (groups: subgroup analysis)")); o.value = String(i); sel.appendChild(o); });
    row.appendChild(lab); row.appendChild(sel); p.appendChild(row); p.appendChild(body); out.appendChild(p);
    function show() {
      body.textContent = ""; if (sel.value === "") { body.appendChild(el("p", "hint", "Pick a column above to compare studies by it. Nothing is chosen for you: each comparison you run is one more look at the data.")); return; }
      var c = cols[Number(sel.value)], cell = function (s) { return table.rows[s.row - 1][c.index]; };
      if (c.kind === "numeric") {
        var r = M.metaReg(fx, cell);
        if (r.excluded) {
          body.appendChild(msg("warn", "Excluded " + r.excluded + " rows with missing or non-numeric moderator values (data rows counted after the header):"));
          var excluded = el("ul");
          r.excludedRows.forEach(function (s) { excluded.appendChild(el("li", null, "Data row " + s.row + " (" + s.label + "): " + s.reason + ".")); });
          body.appendChild(excluded);
        }
        if (!r.ok) { body.appendChild(msg("warn", r.error)); return; }
        body.appendChild(el("p", "big", "Slope per unit of " + c.name + ": " + fmt(r.slope) + " (95% CI " + fmt(r.ciLo) + " to " + fmt(r.ciHi) + "), p = " + (r.p < 0.001 ? "<0.001" : r.p.toFixed(3))));
        body.appendChild(el("p", "hint", "Effect is on the " + (fx.scale === "log" ? "log" : fx.scale === "identity" ? "original" : fx.scale) + " scale. " + r.k + " studies. Between-study variance without / with the moderator: " + fmt(r.tau2None) + " / " + fmt(r.tau2) + " (R-squared " + fmt(r.R2) + "%); residual heterogeneity Q = " + fmt(r.QE) + " on " + r.df + " df."));
        body.appendChild(el("p", "hint", "Slope SE = " + fmt(r.se) + "; t = " + fmt(r.t) + "; QM (F, 1 and " + r.df + " df) = " + fmt(r.QM) + "."));
        body.appendChild(msg("info", r.note));
      } else {
        var g = M.subgroups(fx, cell);
        if (!g.ok) { body.appendChild(msg("warn", g.error)); return; }
        body.appendChild(el("p", "big", "Test for difference between groups: Q = " + fmt(g.Qb) + " on " + g.df + " df, p = " + (g.p < 0.001 ? "<0.001" : g.p.toFixed(3))));
        var tw = el("div", "tablewrap"), tb = el("table"), hr = el("tr"); ["Group", "Studies", "Pooled " + A.shortName(fx), "95% CI", "I-squared %"].forEach(function (h) { var th = el("th", null, h); th.scope = "col"; hr.appendChild(th); }); tb.appendChild(hr);
        g.groups.forEach(function (q) { var tr = el("tr"); [q.name, String(q.k), fmt(q.shown.est), fmt(q.shown.lo) + " to " + fmt(q.shown.hi), fmt(q.I2)].forEach(function (t) { tr.appendChild(el("td", null, t)); }); tb.appendChild(tr); });
        tw.tabIndex = 0; tw.setAttribute("role", "region"); tw.setAttribute("aria-label", "Subgroup estimates"); tw.appendChild(tb); body.appendChild(tw);
        if (g.unlabelled.length) body.appendChild(msg("warn", "Excluded " + g.unlabelled.length + " rows with missing group values: " + g.unlabelled.join(", ") + "."));
        if (M.smallGroupNote(g.groups)) body.appendChild(msg("warn", M.smallGroupNote(g.groups)));
        body.appendChild(msg("info", g.note));
      }
    }
    sel.addEventListener("change", show); show();
  }
  function run() { planning = false; go(); }
  function plan() { planning = true; go(); }
  function go() {
    clearShare(); // All analysis paths, including saved outcomes and programmatic table replacements.
    gen++; var out = $("out"); out.textContent = "";
    var text = $("data").value, table = A.parseTable(text);
    if (!table.rows.length) { var p0 = panel("Nothing to analyse"); p0.appendChild(msg("warn", (table.notes[0] || "No data.") + " Paste a header row and at least two data rows, or choose an example.")); out.appendChild(p0); return; }
    var det = A.detect(table);
    setOptions(det, $("opts").hidden ? wanted : $("mbin").value); wanted = undefined;
    var measure = $("opts").hidden ? undefined : $("mbin").value;
    // 1 detection
    var p1 = panel("What this looks like", 1), label = { binary: "Binary outcome in two groups (events and totals)", continuous: "Continuous outcome in two groups (mean, SD, n)", "effect-se": "Effect sizes with standard errors", "effect-ci": "Effect sizes with confidence limits", correlation: "Correlations", dta: "Diagnostic test accuracy (2x2 tables)", network: "Network of treatments (one row per study arm)", "dose-response": "Dose-response", proportion: "Single-group proportions" }[det.type] || "Not recognised";
    p1.appendChild(el("p", "big", table.prepared ? "Prepared effects" : label + (det.confidence === "medium" ? " (a guess; check)" : "")));
    det.reasons.forEach(function (r) { p1.appendChild(el("p", "hint", r)); });
    table.notes.forEach(function (n) { p1.appendChild(msg("info", n)); });
    if (window.AlmColumnsUI) window.AlmColumnsUI.mount(p1, { text: text, table: table, det: det, apply: reread });
    out.appendChild(p1);
    if(table.prepared) {state=null;return;}
    // 2 checks
    var findings = A.validate(table, det), p2 = panel("Checks on your data", 2);
    if (!findings.length) p2.appendChild(msg("ok", "No problems found: no impossible values, duplicates or outliers."));
    findings.forEach(function (f) { p2.appendChild(msg(f.severity === "error" ? "err" : f.severity === "warn" ? "warn" : "info", (f.severity === "error" ? "Problem: " : f.severity === "warn" ? "Check: " : "Note: ") + f.msg)); });
    out.appendChild(p2);
    if (!det.type) { state = null; return; }
    if (SRC_ROLES[det.type]) out.appendChild(sourcePanel(table, det));
    var planned = window.AlmPlanUI && ["binary", "continuous", "effect-se", "effect-ci", "correlation", "proportion", "dta", "network", "dose-response"].indexOf(det.type) >= 0;
    if (planning && planned) {
      if (["dta", "network", "dose-response"].indexOf(det.type) < 0) addDataChecks(table, det, A.toEffects(table, det, { measure: measure }), findings, p2);
      state = { type: det.type };
      var foot = el("div"), extra = el("div"); // checks that show estimates, so only once the plan has been run
      var onRun = function (res, plan, all) {
        var o = V.keep({ text: text, table: table, det: det, fx: pairFx(table, det, res.measure || measure), design: plan.design, plan: window.AlmPlan.save(plan), out: res });
        foot.textContent = ""; foot.appendChild(V.next(o)); foot.appendChild(V.pack(o, text, all));
        shown[text.trim()] = true; extra.textContent = ""; if (!SRC_ROLES[det.type]) return;
        extra.appendChild(el("p", "hint", "The next two checks use the standard analysis (" + res.name + ", random effects, REML, Hartung-Knapp interval), whatever was chosen in the plan."));
        extra.appendChild(checkFirstPanel(table, det, res.measure)); extra.appendChild(whatChangedPanel(text, res.measure));
        var modFx = pairFx(table, det, res.measure || measure);
        if (window.AlmModerators && modFx) addModerators(table, det, modFx, extra);
        try { if (modFx) extra.appendChild(safeguardPanels(modFx, A.analyse(modFx, {}), "cluster")); } catch (e) { /* the plan's own results stand */ }
      };
      if (!window.AlmPlanUI.mount(out, { table: table, det: det, measure: measure, seen: !!shown[text.trim()], onRun: onRun, planText: saved })) { var pn = panel("Your analysis plan"); pn.appendChild(msg("warn", "No study in these rows can be used, so there is nothing to plan. See the checks above.")); out.appendChild(pn); }
      out.appendChild(foot); out.appendChild(extra); saved = null; return;
    }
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
    var kept = V.keep({ text: text, table: table, det: det, fx: fx, design: window.AlmPlan.design(table, det, measure), result: an && an.shown, model: an && { common: false, est: an.method, ci: an.knha ? "hk" : "z" } });
    var links = el("div", "links"); links.appendChild(el("span", "hint", "Open in: "));
    [rec.primary].concat(rec.also).forEach(function (r, i) {
      var a = el("a", i === 0 ? "btn primary" : "btn", r.label); var mine = kept && !BUS_PAGES[r.page] && window.AlmReview.fill(r.page, kept);
      a.href = "../" + r.page + "/" + (BUS_PAGES[r.page] && fx ? "?fromBus=1" : mine ? "?review=" + encodeURIComponent(kept.id) : ""); a.title = r.why; a.target = "_blank"; a.rel = "noopener";
      a.addEventListener("click", function () { if (BUS_PAGES[r.page] && fx && ["correlation", "proportion"].indexOf(det.type) < 0 && window.MaStudies) window.MaStudies.write(A.busStudies(fx)); });
      links.appendChild(a);
    });
    p3.appendChild(links);
    p3.appendChild(el("p", "hint", rec.primary.page === "nma" || rec.primary.page === "dose-response-ma" ? "These pages open with their own example; enter your data there." : "These pages open with your studies already loaded."));
    out.appendChild(p3);
    if (!an) { out.appendChild(V.next(kept)); state = { type: det.type }; return; }
    shown[text.trim()] = true;
    state = { type: det.type, measure: fx.measure, table: table, det: det, fx: fx, an: an };
    // 4 results
    var p4 = panel("Result", 4), S = an.shown;
    var fp = A.figures(S.lo, S.hi, fx.scale === "logit" ? undefined : fx.scale === "log" ? 1 : 0);
    p4.appendChild(el("p", "big", "Pooled " + A.shortName(fx) + ": " + fp(S.est) + " (95% CI " + fp(S.lo) + " to " + fp(S.hi) + ")"));
    p4.appendChild(el("p", "hint", A.countText(fx.studies) + "; random effects, " + an.method + (an.knha ? ", Hartung-Knapp interval" : "") + (S.pi ? "; 95% prediction interval " + A.piText(S.pi, fx.scale === "log" ? 1 : fx.scale === "logit" ? null : 0) : "") + "; I-squared " + fmt(an.I2) + "%, tau-squared " + (an.tau2 > 0 && an.tau2 < 0.0005 ? an.tau2.toPrecision(2) : fmt(an.tau2))));
    var dependence = window.AlmPlanUI.dependenceHint(fx.studies); if (dependence) p4.appendChild(dependence);
    p4.id = "forest-step";
    if (window.AlmPlanFigures) { // the forest plot: one square per study (size = weight), the pooled diamond last
      try {
        var sc0 = fx.scale, fw = function (v) { return sc0 === "log" ? Math.log(v) : sc0 === "fisher" ? Math.atanh(v) : sc0 === "logit" ? Math.log(v / (1 - v)) : v; };
        var wt = fx.studies.map(function (s) { return 1 / (s.vi + an.tau2); }), wmax = Math.max.apply(null, wt), z0 = 1.959964;
        var rows0 = fx.studies.map(function (s, i) { var e = Math.sqrt(s.vi); return { label: s.label, mu: s.yi, lo: s.yi - z0 * e, hi: s.yi + z0 * e, w: wt[i] / wmax, kind: "study" }; });
        rows0.push({ label: "Pooled (random effects)", mu: an.mu, lo: an.lo, hi: an.hi, kind: "pool" });
        var svg0 = window.AlmPlanFigures.forest(rows0, { scale: sc0, name: A.shortName(fx), head: "Study", label: "Forest plot of " + fx.studies.length + " studies and the pooled result" });
        if (svg0) { var fd = el("div"); fd.id = "forest-figure"; fd.style.cssText = "max-width:100%;overflow-x:auto;margin:.5rem 0"; fd.innerHTML = svg0; p4.appendChild(fd); }
      } catch (e) { /* the table below still shows every number */ }
    }
    var tw = el("div", "tablewrap"), tb = el("table"), th = el("thead"), hr = el("tr");
    ["Study", "Effect", "95% CI", "Weight %"].forEach(function (h) { hr.appendChild(el("th", null, h)); }); th.appendChild(hr); tb.appendChild(th);
    var body = el("tbody"), wsum = 0, w = fx.studies.map(function (s) { var t = 1 / (s.vi + an.tau2); wsum += t; return t; });
    fx.studies.forEach(function (s, i) { var tr = el("tr"), z = 1.959964, sc = fx.scale; function bk(v) { return sc === "log" ? Math.exp(v) : sc === "fisher" ? Math.tanh(v) : sc === "logit" ? 1 / (1 + Math.exp(-v)) : v; }
      var lo = bk(s.yi - z * Math.sqrt(s.vi)), hi = bk(s.yi + z * Math.sqrt(s.vi)), fs = A.figures(lo, hi);
      [s.label, fs(bk(s.yi)), fs(lo) + " to " + fs(hi), fmt(100 * w[i] / wsum)].forEach(function (c) { tr.appendChild(el("td", null, c)); }); body.appendChild(tr); });
    var tp = el("tr", "pooled"); ["Pooled", fp(S.est), fp(S.lo) + " to " + fp(S.hi), "100"].forEach(function (c) { tp.appendChild(el("td", null, c)); }); body.appendChild(tp);
    tb.appendChild(body); tw.appendChild(tb); p4.appendChild(tw);
    var rn = A.rangeNote ? A.rangeNote(fx, an) : ""; if (rn) { var rne = msg("warn", rn); rne.id = "range-note"; p4.appendChild(rne); }
    if (fx.dropped.length) p4.appendChild(msg("warn", fx.dropped.length + " row(s) could not be used and were left out: " + fx.dropped.map(function (d) { return d.label; }).join(", ") + "."));
    out.appendChild(p4);
    out.appendChild(safeguardPanels(fx, an));
    if (window.AlmModerators) addModerators(table, det, fx, out);
    out.appendChild(checkFirstPanel(table, det, measure));
    // 5 plain English
    var p5 = panel("What this means", 5); A.interpret(fx, an).forEach(function (s) { p5.appendChild(el("p", null, s)); }); out.appendChild(p5);
    out.appendChild(whatChangedPanel(text, measure));
    // 6 methods
    var p6 = panel("Methods paragraph for your report", 6), mt = el("p", null, ""); mt.id = "methods"; p6.appendChild(mt);
    p6.id = "methods-step"; var mnote = el("div", null, ""); mnote.id = "methods-notes"; p6.appendChild(mnote);
    renderMethods(fx, an, false, mt, mnote, A.columnsUsed(table, det), A.reportNotes(table, det));
    var cb = el("button", null, "Copy"); cb.type = "button"; cb.addEventListener("click", function () { copy(mt.textContent, cb); }); p6.appendChild(cb); out.appendChild(p6);
    // 7 R
    var script = A.rScript(table, det, fx, an), p7 = panel("R script and check against R", 7);
    var pre = el("pre", null, script); pre.tabIndex = 0; pre.setAttribute("aria-label", "R script"); p7.appendChild(pre);
    var row = el("div", "row"), dl = el("button", null, "Download R script"), cp = el("button", null, "Copy script"), chk = el("button", "primary", "Check in R (in your browser)");
    var bun = el("button", null, "Download reproducibility bundle (.zip)"); bun.id = "bundle-dl";
    [dl, cp, chk, bun].forEach(function (b) { b.type = "button"; row.appendChild(b); }); p7.appendChild(row);
    var st = el("div", "hint"); st.id = "rcheck-status"; st.setAttribute("role", "status"); var ro = el("pre"); ro.id = "rcheck-out"; ro.hidden = true; ro.tabIndex = 0; ro.setAttribute("aria-label", "R comparison output");
    p7.id = "r-step"; p7.appendChild(st); p7.appendChild(ro); out.appendChild(p7); out.appendChild(V.next(kept));
    tourRefresh(text, measure, an, chk, st);
    if (window.AlmParityBadge) window.AlmParityBadge.attach();
    dl.addEventListener("click", function () { download(script, "analyse-my-data.R"); });
    // The bundle holds the data this result was computed from (text), not an edit made in the box since.
    bun.addEventListener("click", function () {
      if (!window.AlmBundle) { st.textContent = "The bundle writer did not load."; return; }
      var mp = $("methods"), rep = window.AlmReport ? window.AlmReport.build({ title: "Meta-analysis report", fx: fx, an: an, findings: findings, interpretation: A.interpret(fx, an), methods: mp ? mp.textContent : "", script: script, measureName: A.shortName(fx), rcheck: null }) : null;
      window.AlmBundle.build({ text: text, measure: measure, an: an, script: script, report: rep, methods: mp ? mp.textContent : "", buildInfo: window.AlmBuildInfo || null, when: new Date().toISOString() }).then(function (z) {
        download(z, "analysis-bundle.zip", "application/zip"); st.textContent = "Bundle written. Keep it with your paper; anyone can check it under \"Check a reproducibility bundle\" on this page.";
      }, function (e) { st.textContent = "Could not write the bundle: " + e.message; });
    });
    var ed = el("button", null, "Download interactive report (.html)"); ed.id = "editorial-dl"; ed.type = "button"; row.appendChild(ed);
    ed.addEventListener("click", function () {
      if (!window.AlmEditorialReport) { st.textContent = "The report writer did not load."; return; }
      var mp = $("methods"), done = function (h) {
        var html = window.AlmEditorialReport.build({ title: "Meta-analysis report", fx: fx, an: an, A: A, findings: findings, interpretation: A.interpret(fx, an), methods: mp ? mp.textContent : "", script: script, text: text, measureName: A.shortName(fx), buildInfo: window.AlmBuildInfo || null, when: new Date().toISOString().slice(0, 10), rcheck: null, dataHash: h });
        download(html, "analysis-report.html", "text/html;charset=utf-8"); st.textContent = "Report written. It is one file that works offline and holds your data, results and R script; it makes no network request. Put it with your paper's data (for example on Zenodo) rather than relying on a journal to host it.";
      };
      if (window.crypto && crypto.subtle && window.TextEncoder) crypto.subtle.digest("SHA-256", new TextEncoder().encode(text.replace(/\r\n?/g, "\n"))).then(function (b) { done(Array.prototype.map.call(new Uint8Array(b), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("")); }, function () { done(undefined); }); else done(undefined);
    });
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
        if (/^MATCH \d+\/\d+$/.test(last)) { var mp = $("methods"); if (mp) renderMethods(fx, an, { metaforVersion: v.metafor || "" }, mp, $("methods-notes"), A.columnsUsed(table, det), A.reportNotes(table, det)); }
      });
    });
  }
  $("go").addEventListener("click", run); $("go-plan").addEventListener("click", plan);
  if ($("bundle-file")) $("bundle-file").addEventListener("change", function () {
    var f = $("bundle-file").files[0]; if (!f || !window.AlmBundle) return;
    var out = $("out"), pn = panel("Bundle check: " + f.name); out.textContent = ""; out.appendChild(pn);
    if (f.size > 50e6) { pn.appendChild(msg("err", "The file is larger than 50 MB.")); return; }
    var r = new FileReader();
    r.onload = function () {
      window.AlmBundle.verify(new Uint8Array(r.result), { AlmAnalyse: A }).then(function (res) {
        pn.appendChild(el("p", "big", res.ok ? "Bundle verified" : "Bundle did NOT verify"));
        res.lines.forEach(function (l) { pn.appendChild(msg(res.ok ? "ok" : "err", l)); });
        res.hashProblems.concat(res.numberProblems).forEach(function (l) { pn.appendChild(msg("err", l)); });
        if (res.ok) pn.appendChild(msg("info", "Written " + res.written + " by Ahmadmeta " + (res.tool && res.tool.version) + " (build " + (res.tool && res.tool.shortSha) + "). This shows the files are unchanged and the numbers reproduce from the bundled data; it does not show who wrote the bundle or that the data are right."));
      }, function (e) { pn.appendChild(msg("err", "Could not check the bundle: " + e.message)); });
    };
    r.readAsArrayBuffer(f);
  });
  $("mbin").addEventListener("change", go);
  // The empty state: what the page does, and one click to see it on real data.
  function emptyPanel() {
    var p = panel("Nothing to analyse"); p.appendChild(el("p", "hint", "Paste data or pick an example, then press Plan my analysis."));
    p.appendChild(el("p", null, "Not sure where to start? See the whole path on a real data set, or try a small example of another kind."));
    var row = el("div", "row"), w = el("button", "primary", "See the worked example (13 BCG trials)"), c = el("button", null, "Try a continuous-outcome example"), r = el("button", null, "Try hazard ratios with confidence intervals");
    [w, c, r].forEach(function (b) { b.type = "button"; row.appendChild(b); }); row.id = "empty-examples"; p.appendChild(row);
    w.addEventListener("click", function () { startExample("binary-bcg", true); });
    c.addEventListener("click", function () { startExample("continuous", false); });
    r.addEventListener("click", function () { startExample("effect-ci-hr", false); });
    return p;
  }
  function startExample(k, tour) {
    closeBook(); $("example").value = k; $("data").value = EX[k].text; V.fresh(true);
    tourOn = !!tour && k === "binary-bcg"; wanted = tourOn ? "RR" : undefined; run();
  }
  $("clear").addEventListener("click", function () { V.fresh(false); closeBook(); earlier = ""; $("data").value = ""; $("example").value = ""; $("opts").hidden = true; $("out").textContent = ""; $("out").appendChild(emptyPanel()); state = null; gen++; });
  // ---- files: text, Excel (shared/xlsx-read.js), or RevMan (shared/revman-reader.js) ----
  var book = null, bookNo = 0, revman = null, revmanChoices = [];
  function fileTrouble(title, text) { $("out").textContent = ""; var p = panel(title); p.appendChild(msg("err", text)); $("out").appendChild(p); }
  function closeBook() { book = null; revman = null; revmanChoices = []; bookNo++; $("sheet-row").hidden = true; $("sheet-note").textContent = ""; $("revman-row").hidden = true; $("revman-note").textContent = ""; }
  function takeRevman() {
    V.fresh(false); saved = null; wanted = undefined; $("opts").hidden = true;
    $("data").value = ""; state = null; gen++;
    if ($("revman-choice").value === "") { fileTrouble("Choose a RevMan outcome", "Choose one comparison, outcome and subgroup above. Subgroups are not merged."); return; }
    var t = window.AlmRevman.table(revman, revmanChoices[Number($("revman-choice").value)]);
    $("revman-note").textContent = t.notes.join(" ");
    if (!t.read) { fileTrouble("Not carried over", "This selection has no supported complete arm rows. See the import note above."); return; }
    $("data").value = t.text; $("outcome-name").value = t.name; wanted = t.measure; plan();
  }
  function openRevman(review) {
    revman = review; revmanChoices = window.AlmRevman.choices(review);
    var sel = $("revman-choice"); sel.textContent = "";
    var empty = el("option", null, "Choose an outcome and subgroup..."); empty.value = ""; sel.appendChild(empty);
    revmanChoices.forEach(function (c, i) { var option = el("option", null, c.label); option.value = String(i); sel.appendChild(option); });
    $("revman-row").hidden = false;
    $("revman-note").textContent = review.title + ". " + revmanChoices.length + " selections available. Only one selection is carried over; subgroups are not merged.";
    takeRevman();
  }
  $("revman-choice").addEventListener("change", function () { if (revman) takeRevman(); });
  function known(t) { return !!A.detect(A.parseTable(t)).type; }
  function takeSheet(i) {
    clearShare(); // An empty sheet returns before the shared analysis path runs.
    var s = book.sheets[i], t = window.AlmXlsx.table(s, known); $("sheet").value = String(i); V.fresh(false);
    $("sheet-note").textContent = ["Read from the sheet \"" + s.name + "\"."].concat(t ? t.notes : []).join(" ");
    if (!t) { $("data").value = ""; fileTrouble("Nothing to read in this sheet", "The sheet \"" + s.name + "\" has no table with a header row and at least one row below it."); return; }
    $("data").value = t.text; plan();
  }
  function readFile(f) {
    if (!f) return; closeBook(); var mine = bookNo, excel = /\.xl\w+$/i.test(f.name), max = excel ? 25 : 5;
    if (f.size > max * 1e6) { fileTrouble("File too large", "The file is larger than " + max + " MB; paste the study rows instead."); return; }
    f.arrayBuffer().then(function (b) {
      b = new Uint8Array(b); if (mine !== bookNo) return;
      return window.AlmRevman.recognises(b, f.name).then(function (isRevman) {
        if (mine !== bookNo) return;
        if (isRevman) return window.AlmRevman.parse(b).then(function (review) { if (mine === bookNo) openRevman(review); });
        if (!excel && !(b[0] === 0x50 && b[1] === 0x4b && b[2] === 3) && !(b[0] === 0xd0 && b[1] === 0xcf)) { $("data").value = window.AlmXlsx.decode(b); V.fresh(false); plan(); return; }
        return window.AlmXlsx.open(b).then(function (w) {
          if (mine !== bookNo) return; book = w; var sel = $("sheet"), at = -1; sel.textContent = "";
          w.sheets.forEach(function (s, i) { var o = el("option", null, s.name + (s.hidden ? " (hidden)" : "")); o.value = String(i); sel.appendChild(o); var t = at < 0 && !s.hidden && window.AlmXlsx.table(s, known); if (t && t.recognised) at = i; });
          if (at < 0) w.sheets.forEach(function (s, i) { if (at < 0 && !s.hidden && window.AlmXlsx.table(s, known)) at = i; });
          $("sheet-row").hidden = w.sheets.length < 2; takeSheet(Math.max(at, 0));
        });
      });
    }).catch(function (e) { if (mine === bookNo) fileTrouble("The file could not be opened", e.message); });
  }
  $("sheet").addEventListener("change", function () { if (book) takeSheet(Number($("sheet").value)); });
  $("file").addEventListener("change", function () { readFile($("file").files[0]); $("file").value = ""; });
  // The file input is hidden, so its label is the keyboard route to the picker.
  $("file-label").addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("file").click(); } });
  var d = $("drop"); ["dragenter", "dragover"].forEach(function (ev) { d.addEventListener(ev, function (e) { e.preventDefault(); d.classList.add("over"); }); });
  ["dragleave", "drop"].forEach(function (ev) { d.addEventListener(ev, function (e) { e.preventDefault(); d.classList.remove("over"); }); });
  d.addEventListener("drop", function (e) { readFile(e.dataTransfer && e.dataTransfer.files[0]); });
  $("data").addEventListener("paste", function () { closeBook(); setTimeout(plan, 50); });
  // Saved outcomes and shared links enter through the same checks and plan UI.
  function restore(o) { closeBook(); $("data").value = o.text; $("example").value = ""; $("opts").hidden = true; wanted = o.measure; saved = o.plan; plan(); }
  var SHARE_MAX_CHARS = 200000, SHARE_MAX_PACKED = 7000, SHARE_MAX_BYTES = 1000000, shareNo = 0, incomingShare = null;
  function shareMsg(kind, text) { var o = $("share-out"); o.textContent = ""; if (text) o.appendChild(msg(kind, text)); return o; }
  function clearShare() { shareNo++; incomingShare = null; shareMsg("info", ""); }
  V.start(restore);
  $("data").addEventListener("input", clearShare);
  ["clear", "go", "go-plan"].forEach(function (id) { $(id).addEventListener("click", clearShare); });
  ["example", "mbin", "file", "sheet"].forEach(function (id) { $(id).addEventListener("change", clearShare); });
  $("share").addEventListener("click", function () {
    var text = $("data").value, mine = ++shareNo, kept = V.current(), o = kept || incomingShare;
    shareMsg("info", "");
    if (!text.trim()) { shareMsg("warn", "Nothing to share yet: paste data or pick an example first."); return; }
    if (text.length > SHARE_MAX_CHARS) { shareMsg("warn", "This table is too large for a link (limit: " + SHARE_MAX_CHARS + " text characters). Share a data file instead."); return; }
    var planText = o && o.text === text ? o.plan : null;
    var payload = { v: 1, text: text, measure: $("opts").hidden ? null : $("mbin").value, plan: planText || null };
    // The stored plan may choose a different measure from the quick-analysis selector.
    if (planText) payload.measure = o.measure;
    if (new TextEncoder().encode(JSON.stringify(payload)).length > SHARE_MAX_BYTES) { shareMsg("warn", "This table and plan are too large for a link. Share a data file instead."); return; }
    window.AlmUrlPack.pack(payload, { maxLen: SHARE_MAX_PACKED }).then(function (s) {
      if (mine !== shareNo) return;
      var url = new URL(location.href); url.search = ""; url.hash = "a=" + s;
      var host = shareMsg("ok", "Link ready. It contains your data inside the address itself, so anyone who has the link can read it. " + (planText ? kept ? "Includes the plan last saved with this outcome." : "Includes the plan from the link you opened; changes you made to it since are left out until you run the plan." : "Includes text and measure only; no saved plan is available for these data."));
      var inp = el("input"); inp.type = "text"; inp.readOnly = true; inp.value = url.href; inp.id = "share-url"; inp.setAttribute("aria-label", "Link to this analysis"); inp.style.cssText = "width:100%;margin:.3rem 0";
      inp.addEventListener("focus", function () { inp.select(); }); host.appendChild(inp);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url.href).catch(function () {});
    }, function (e) { if (mine === shareNo) shareMsg("warn", e && e.code === "TOO_LARGE" ? "This table and plan are too large for a link (packed limit: " + SHARE_MAX_PACKED + " characters). Share a data file instead." : "Could not make a link: " + e.message); });
  });
  function openShared() {
    if (!/^#a=/.test(location.hash)) return;
    var mine = ++shareNo, m = /^#a=([A-Za-z0-9_-]+)$/.exec(location.hash);
    Promise.resolve().then(function () {
      if (!m) throw new Error("damaged link");
      return window.AlmUrlPack.unpack(m[1], { maxLen: SHARE_MAX_PACKED, maxBytes: SHARE_MAX_BYTES });
    }).then(function (o) {
      if (mine !== shareNo) return;
      if (!o || o.v !== 1 || typeof o.text !== "string" || !o.text.trim() || o.text.length > SHARE_MAX_CHARS ||
          (o.measure != null && ["OR", "RR", "RD", "MD", "SMD", "HR", "effect", "ratio", "ZCOR", "PLO", "DTA", "NETWORK", "DOSE-RESPONSE"].indexOf(o.measure) < 0)) throw new Error("invalid data");
      if (o.plan != null) {
        if (typeof o.plan !== "string") throw new Error("invalid plan");
        var p = JSON.parse(o.plan);
        if (!p || p.format !== "allmeta-analysis-plan" || p.type !== A.detect(A.parseTable(o.text)).type || !Array.isArray(p.items) || p.items.some(function (i) { return !i || typeof i.id !== "string"; })) throw new Error("invalid plan");
        // Validate against this data's choices, including unticked items: loading
        // a plan otherwise silently replaces unknown values with the suggestion.
        var table = A.parseTable(o.text), det = A.detect(table), proposal = window.AlmPlan.propose(window.AlmPlan.design(table, det, o.measure));
        p.items.forEach(function (i) {
          var item = window.AlmPlan.item(proposal, i.id);
          if (!item || (i.options != null && (typeof i.options !== "object" || Array.isArray(i.options)))) throw new Error("invalid plan options");
          Object.keys(i.options || {}).forEach(function (key) {
            var option = item.options.filter(function (q) { return q.id === key; })[0];
            if (!option || !option.choices.some(function (q) { return q[0] === i.options[key]; })) throw new Error("invalid plan option");
          });
        });
      }
      V.fresh(false); restore({ text: o.text, measure: o.measure, plan: o.plan || null });
      incomingShare = o; // Keep the validated plan for re-sharing before a run saves an outcome.
      shareMsg("info", "Opened from a shared link. Data checks and the analysis plan are shown below. Run the plan to recompute results here; no results from the link are trusted.");
    }).catch(function () {
      if (mine !== shareNo) return;
      V.fresh(false); closeBook(); $("data").value = ""; $("opts").hidden = true; wanted = undefined; saved = null; state = null; gen++;
      fileTrouble("Link could not be opened", "This link is damaged or was not made by this page, so nothing was loaded. Paste your data above instead.");
      shareMsg("info", "");
    });
  }

  // Worked example (?example=binary-bcg&tour=1): the BCG vaccine trials, from pasted data to forest plot, methods paragraph and the R check.
  // The reference numbers are metafor's published output for these 13 trials (risk ratio, REML), pinned in hub/shared/tests/unit/analyse-my-data.test.mjs.
  var tourOn = false, tourObs = null, REF = { mu: -0.7145, tau2: 0.3132, I2: 92.2 };
  function tourHide() { tourOn = false; if (tourObs) { tourObs.disconnect(); tourObs = null; } if ($("tour")) { $("tour").hidden = true; $("tour").textContent = ""; } }
  function tourRefresh(text, measure, an, chk, st) {
    var box = $("tour"); if (!box) return;
    if (!tourOn || text.trim() !== EX["binary-bcg"].text.trim() || measure !== "RR" || !an) { box.hidden = true; box.textContent = ""; return; }
    if (tourObs) { tourObs.disconnect(); tourObs = null; }
    box.textContent = ""; box.hidden = false;
    var p = panel("Worked example: 13 BCG vaccine trials, checked against R");
    p.appendChild(el("p", null, "This is the standard example from the metafor package for R (13 trials of BCG vaccine against tuberculosis). The table on the left is what you would paste from a spreadsheet; follow the panels below."));
    var ol = el("ol"); ol.style.cssText = "margin:.3rem 0 .6rem;padding-left:1.3rem";
    [["", "The table of trials (one row each) was recognised as events and totals in two groups, and checked."], ["#forest-step", "Forest plot and table: one square per trial, the diamond is the pooled risk ratio."], ["#methods-step", "A methods paragraph for your report, written from what was actually run."], ["#r-step", "The R script, and a button that runs the same analysis in real R (metafor) inside your browser and compares every number."]].forEach(function (x, i) {
      var li = el("li"); if (x[0]) { var a = el("a", null, x[1]); a.href = x[0]; li.appendChild(a); } else li.textContent = x[1]; ol.appendChild(li); });
    p.appendChild(ol);
    var tw = el("div", "tablewrap"), tb = el("table"), th = el("thead"), hr = el("tr");
    ["Quantity (log risk ratio, REML)", "metafor in R (published)", "This page"].forEach(function (h) { hr.appendChild(el("th", null, h)); }); th.appendChild(hr); tb.appendChild(th);
    var bd = el("tbody");
    [["Pooled log risk ratio", REF.mu.toFixed(4), an.mu.toFixed(4)], ["Between-study variance (tau-squared)", REF.tau2.toFixed(4), an.tau2.toFixed(4)], ["I-squared (%)", REF.I2.toFixed(1), an.I2.toFixed(1)]].forEach(function (r) { var tr = el("tr"); r.forEach(function (c) { tr.appendChild(el("td", null, c)); }); bd.appendChild(tr); });
    tb.appendChild(bd); tw.appendChild(tb); p.appendChild(tw);
    p.appendChild(el("p", "hint", "The left column is metafor's printed result for these trials, kept in this repository's tests. To see it recomputed live, press the button: R is downloaded into your browser the first time (a few minutes) and nothing leaves your device."));
    var row = el("div", "row"), go = el("button", "primary", "Check this in real R now"), verdict = el("span", "hint"); verdict.id = "tour-verdict"; verdict.setAttribute("role", "status");
    go.type = "button"; go.addEventListener("click", function () { var t = $("r-step"); if (t && t.scrollIntoView) t.scrollIntoView({ block: "start" }); chk.click(); });
    var own = el("a", "btn", "Use my own data"); own.href = "./"; row.appendChild(go); row.appendChild(own); row.appendChild(verdict); p.appendChild(row);
    box.appendChild(p);
    if (window.MutationObserver) { tourObs = new MutationObserver(function () { verdict.textContent = st.textContent || ""; }); tourObs.observe(st, { childList: true, characterData: true, subtree: true }); }
  }
  $("data").addEventListener("input", function () { if (tourOn && $("data").value.trim() !== EX["binary-bcg"].text.trim()) tourHide(); });
  ["example", "mbin", "file", "sheet"].forEach(function (id) { $(id).addEventListener("change", tourHide); });
  $("clear").addEventListener("click", tourHide);
  if (typeof document !== "undefined" && !$("out").querySelector("#empty-examples") && !$("data").value) { $("out").textContent = ""; $("out").appendChild(emptyPanel()); }
  // A file dropped on the hub's front door arrives here through sessionStorage (shared/../hub/drop.js), in this tab only.
  (function takeHandoff() {
    if (typeof URLSearchParams === "undefined" || !/[?&]handoff=1\b/.test(location.search)) return;
    var raw = null; try { raw = window.sessionStorage.getItem("alm-handoff"); window.sessionStorage.removeItem("alm-handoff"); } catch (e) { raw = null; }
    if (!raw) { fileTrouble("The file did not arrive", "The file dropped on the home page could not be passed on (the browser may block storage). Drop it here instead."); return; }
    try {
      var o = JSON.parse(raw), bin = atob(o.b64), u = new Uint8Array(bin.length), i; for (i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      readFile(new File([u], String(o.name || "data.csv").slice(0, 200), { type: String(o.type || "") }));
    } catch (e) { fileTrouble("The file did not arrive", "The file could not be read after it was passed on. Drop it here instead."); }
  })();
  (function startFromAddress() {
    if (typeof URLSearchParams === "undefined" || !location.search) return;
    var q = new URLSearchParams(location.search), k = q.get("example");
    if (location.hash || !k || !Object.prototype.hasOwnProperty.call(EX, k)) return;
    $("example").value = k; $("data").value = EX[k].text; V.fresh(true);
    if (q.get("tour") === "1" && k === "binary-bcg") { tourOn = true; wanted = "RR"; }
    run();
  })();
  openShared(); window.addEventListener("hashchange", openShared);
})();
