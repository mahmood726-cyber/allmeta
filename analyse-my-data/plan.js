/* The "design my analysis" part of Analyse my data: shows the proposed plan (shared/analysis-plan.js), lets the reader tick,
 * untick and change it, runs what is ticked, and offers the plan in words, the R script and a check of every number in R.
 * No estimate is shown before "Run the plan" is pressed. */
(function () {
  "use strict";
  var P = window.AlmPlan, F = window.AlmPlanFigures;
  var BADGE = { on: "Suggested", off: "Optional", caution: "Not advised", no: "Not possible" };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function msg(kind, text) { return el("div", "msg " + kind, text); }
  function btn(text, id, cls) { var b = el("button", cls || null, text); b.type = "button"; if (id) b.id = id; return b; }
  function panel(title) { var p = el("div", "panel"); p.appendChild(el("h2", null, title)); return p; }
  function save(text, name, type) { var u = URL.createObjectURL(new Blob([text], { type: type || "text/plain;charset=utf-8" })), a = el("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(u); }, 1500); }
  function copy(text, b) { if (!navigator.clipboard || !navigator.clipboard.writeText) return; navigator.clipboard.writeText(text).then(function () { var t = b.textContent; b.textContent = "Copied"; setTimeout(function () { b.textContent = t; }, 1200); }, function () {}); }

  // Same plain link and hint styling as the other routes; enter the clustered data on the target page.
  function dependenceHint(studies) {
    var note = window.AlmAnalyse.independenceText(studies); if (!note) return null;
    var p = el("p", "hint", note + " For related effects, use ");
    [["multilevel-ma", "Multilevel meta-analysis"], ["crossed-ma", "nested or crossed effects"]].forEach(function (q, i) {
      if (i) p.appendChild(document.createTextNode(" or "));
      var a = el("a", null, q[1]); a.href = "../" + q[0] + "/"; a.target = "_blank"; a.rel = "noopener"; p.appendChild(a);
    });
    p.appendChild(document.createTextNode(". Enter the data and study grouping on that page.")); return p;
  }

  // host: where to draw. o: { table, det, measure, seen: a result of these data was already on screen, onRun, planText: a saved plan to start from, onReport(plan, out, script, rcheck) }
  function mount(host, o) {
    var d = P.design(o.table, o.det, o.measure); if (!d) return null;
    var plan = P.propose(d), box = panel("Your analysis plan"), list = el("div"), after = el("div"), n = 0, ran = false, stale = null, rcheck = null, touched = false; // touched: the reader changed a setting that no run has used yet
    if (o.seen) P.markSeen(plan, "quick"); if (o.planText) try { P.load(o.planText, plan); } catch (e) { o.planText = null; }
    box.setAttribute("aria-live", "off"); after.setAttribute("aria-live", "off"); box.id = "plan"; list.id = "plan-list"; after.id = "plan-results"; host.appendChild(box); host.appendChild(after);
    var intro = el("p", "big"), status = el("div", "hint"); intro.id = "plan-count"; status.id = "plan-status"; status.setAttribute("role", "status");
    box.appendChild(intro); box.appendChild(el("p", "hint", o.seen ? "You have already seen a result for these data; the plan will say so." : "Nothing has been calculated for you to see yet. The suggestions come from the kind of data, the number of studies and your columns, not from the results, so the plan cannot lean towards a wanted answer."));
    var dependence = d.countText && dependenceHint(window.AlmAnalyse.toEffects(o.table, o.det, { measure: o.measure }).studies); if (dependence) box.appendChild(dependence);
    if (plan.primaryWhy) box.appendChild(msg("info", plan.primaryWhy));
    function bar(second) {
      var r = el("div", "row"), run = btn("Run the plan", second ? null : "plan-run", "primary"); run.addEventListener("click", go); r.appendChild(run); if (second) return r;
      var all = btn("Tick everything possible", "plan-all"), back = btn("Back to the suggestion", "plan-reset"), sv = btn("Save plan", "plan-save"), ld = btn("Use a saved plan", "plan-load"), f = el("input"); f.type = "file"; f.accept = ".json,application/json"; f.hidden = true; f.id = "plan-file"; f.setAttribute("aria-label", "Saved plan file");
      all.addEventListener("click", function () { plan.items.forEach(function (i) { P.setOn(plan, i.id, true); }); changed(); draw(); });
      back.addEventListener("click", function () { P.setPrimary(plan, plan.advisedPrimary); plan.items.forEach(function (i) { P.setOn(plan, i.id, i.advised); i.options.forEach(function (x) { P.setOption(plan, i.id, x.id, x.advised); }); }); changed(); draw(); });
      sv.addEventListener("click", function () { save(P.save(plan), "analysis-plan.json", "application/json"); });
      ld.addEventListener("click", function () { f.click(); });
      f.addEventListener("change", function () { var q = f.files[0]; if (!q) return; var rd = new FileReader(); rd.onload = function () { f.value = ""; try { var fresh = P.propose(d); if (plan.seen) { fresh.seen = plan.seen; fresh.log = plan.log; } var r = P.load(String(rd.result), fresh); plan = fresh; changed(); draw(); status.textContent = "Saved plan applied (made for " + (r.countThen || r.studiesThen + " studies") + "; these data have " + (d.countText || d.k) + ")." + (r.missing.length ? " Could not be applied: " + r.missing.join("; ") + "." : ""); } catch (e) { status.textContent = e.message; } }; rd.readAsText(q); });
      [all, back, sv, ld, f].forEach(function (b) { r.appendChild(b); }); return r;
    }
    function count() { var on = plan.items.filter(function (i) { return i.on; }).length; intro.textContent = on + (on === 1 ? " analysis" : " analyses") + " ticked, for " + (d.countText || d.k + (d.k === 1 ? " study" : " studies")) + ". Change anything, then run."; }
    function changed() { touched = true; count(); status.textContent = ""; if (ran && !stale) { stale = msg("warn", "The plan was changed after these results were made. Press Run the plan to update them; the plan will record the change as made after seeing results."); stale.id = "plan-stale"; after.insertBefore(stale, after.firstChild); } n++; }
    function row(i) {
      var r = el("div", "plan-item" + (i.state === "no" ? " no" : "")), id = "pl-" + i.id.replace(/[^A-Za-z0-9]/g, function (c) { return "_" + c.charCodeAt(0); }), top = el("div", "plan-top"), c = el("input"), l = el("label", null, i.title), b = el("span", "badge " + i.state, BADGE[i.state]);
      c.type = "checkbox"; c.id = id; c.checked = i.on; c.disabled = i.state === "no" || plan.primary === i.id; l.htmlFor = id; r.dataset.id = i.id; c.setAttribute("aria-describedby", id + "-why");
      top.appendChild(c); top.appendChild(l); top.appendChild(b); r.appendChild(top); r.appendChild(el("p", "plan-what", i.what)); var w = el("p", "hint", i.why); w.id = id + "-why"; r.appendChild(w);
      var opts = el("div", "plan-opts"), canPrimary = plan.primaryIds.length > 1 && plan.primaryIds.indexOf(i.id) >= 0;
      if (canPrimary) { var pl = el("label", "plan-main"), pr = el("input"); pr.type = "radio"; pr.name = "plan-primary"; pr.checked = plan.primary === i.id; pr.addEventListener("change", function () { P.setPrimary(plan, i.id); changed(); draw(); var x = document.getElementById(id); if (x) x.closest(".plan-item").querySelector("input[type=radio]").focus(); }); pl.appendChild(pr); pl.appendChild(document.createTextNode(" Main analysis")); top.insertBefore(pl, b); }
      i.options.forEach(function (x) {
        var wrap = el("div", "plan-opt"), lab = el("label", null, x.label), s = el("select"), why = el("span", "hint", x.why); s.id = id + "-" + x.id; lab.htmlFor = s.id; if (x.why) { why.id = s.id + "-why"; s.setAttribute("aria-describedby", why.id); }
        x.choices.forEach(function (q) { var e = el("option", null, q[1] + (q[0] === x.advised && x.choices.length > 1 ? " (suggested)" : "")); e.value = String(q[0]); s.appendChild(e); }); s.value = String(x.value); s.disabled = x.choices.length < 2;
        s.addEventListener("change", function () { P.setOption(plan, i.id, x.id, s.value); changed(); }); wrap.appendChild(lab); wrap.appendChild(s); if (x.why) wrap.appendChild(why); opts.appendChild(wrap);
      });
      opts.hidden = !i.on; if (i.options.length) r.appendChild(opts);
      c.addEventListener("change", function () { P.setOn(plan, i.id, c.checked); opts.hidden = !c.checked; changed(); });
      return r;
    }
    function draw() {
      list.textContent = ""; count(); var groups = [], by = {}, no = [];
      plan.items.forEach(function (i) { if (i.state === "no") { no.push(i); return; } if (!by[i.group]) { by[i.group] = []; groups.push(i.group); } by[i.group].push(i); });
      groups.forEach(function (g) { var f = el("fieldset", "plan-group"); f.appendChild(el("legend", null, g)); by[g].forEach(function (i) { f.appendChild(row(i)); }); list.appendChild(f); });
      if (no.length) { var dt = el("details"); dt.appendChild(el("summary", null, "Not possible with these data (" + no.length + ")")); no.forEach(function (i) { dt.appendChild(row(i)); }); list.appendChild(dt); }
      list.appendChild(bar(true));
    }

    // ---- results ----
    // svg: the drawing; name: of the files. The files have their own colours and font, so they look the same outside this page.
    function saves(svg, name) {
      var K = window.AlmPlanPackage, r = el("div", "row"), s = K.alone(svg), a = btn("Download figure (SVG)"), b = btn("Download figure (PNG)"), t = el("span", "hint"); t.setAttribute("role", "status"); name = K.fileName(name);
      a.addEventListener("click", function () { save(s, name + ".svg", "image/svg+xml"); });
      b.addEventListener("click", function () { b.disabled = true; K.png(s).then(function (x) { b.disabled = false; if (x) save(x, name + ".png", "image/png"); else t.textContent = "This browser could not make the PNG; the SVG has the same drawing."; }); });
      [a, b].forEach(function (x) { x.setAttribute("aria-label", x.textContent + ": " + name); r.appendChild(x); }); r.appendChild(t); return r;
    }
    function figure(svg, name) { var f = drawing(svg), d; if (!f || !window.AlmPlanPackage) return f; d = el("div"); d.appendChild(f); d.appendChild(saves(svg, name)); return d; }
    function drawing(svg) { if (!svg) return null; var w = el("div", "tablewrap"); w.tabIndex = 0; w.setAttribute("role", "region"); w.setAttribute("aria-label", "Figure"); w.innerHTML = svg; return w; } // svg: built by plan-figures.js, every label escaped
    function table(head, rows, title) {
      var w = el("div", "tablewrap"), t = el("table"), h = el("thead"), tr = el("tr"), b = el("tbody"); w.tabIndex = 0; w.setAttribute("role", "region"); w.setAttribute("aria-label", title);
      head.forEach(function (x) { var c = el("th", null, x); c.scope = "col"; tr.appendChild(c); }); h.appendChild(tr); t.appendChild(h); rows.forEach(function (r) { var q = el("tr"); r.forEach(function (x) { q.appendChild(el("td", null, x === null || x === undefined ? "" : String(x))); }); b.appendChild(q); }); t.appendChild(b); w.appendChild(t);
      if (rows.length <= 12) return w; var dt = el("details"); dt.appendChild(el("summary", null, "Show the table (" + rows.length + " rows)")); dt.appendChild(w); return dt;
    }
    function show(r, out) {
      var p = panel(r.title + (r.primary ? " (main analysis)" : "")); p.dataset.result = r.id;
      if (r.error) { p.appendChild(msg("warn", "Not done: " + r.error)); return p; }
      r.say.forEach(function (s, i) { p.appendChild(el("p", r.primary && i === 0 ? "big" : null, s)); }); r.warn.forEach(function (s) { p.appendChild(msg("warn", s)); });
      var hint = r.primary && out.ctx.S && dependenceHint(out.ctx.S); if (hint) p.appendChild(hint);
      var f = null; try { f = figure(F.forResult(r, out), r.title); } catch (e) { p.appendChild(msg("warn", "The figure could not be drawn: " + e.message)); } if (f) p.appendChild(f);
      if (r.curve && r.curve.note) p.appendChild(el("p", "hint", r.curve.note)); if (r.head && r.rows && r.rows.length) { p.appendChild(table(r.head, r.rows, r.title)); if (window.AlmPlanPackage) { var tb = btn("Download table (CSV)"); tb.setAttribute("aria-label", "Download table (CSV): " + r.title); tb.addEventListener("click", function () { save(window.AlmPlanPackage.csv(r.head, r.rows), window.AlmPlanPackage.fileName(r.title) + ".csv", "text/csv;charset=utf-8"); }); p.appendChild(tb); } }
      return p;
    }
    function go() {
      var out; stale = null; rcheck = null; after.textContent = ""; n++; status.textContent = "Running...";
      try { out = P.run(plan, o.table, o.det); } catch (e) { status.textContent = "The plan could not be run: " + e.message; return; }
      if (!out.results.length) { status.textContent = "Nothing is ticked, or no study can be used."; return; }
      out.results.filter(function (r) { return r.primary; }).forEach(function (r) { after.appendChild(show(r, out)); });
      if (out.overview.total) { var ov = panel("Does the answer hold up?"); ov.id = "plan-overview"; out.overview.say.forEach(function (s, i) { ov.appendChild(el("p", i === 0 ? "big" : null, s)); }); var g = figure(F.overview(out), "Does the answer hold up"); if (out.overview.rows.length > 14) { var dt = el("details"); dt.appendChild(el("summary", null, "Show all " + out.overview.total + " next to the main analysis")); dt.appendChild(g); ov.appendChild(dt); } else ov.appendChild(g); ov.appendChild(el("p", "hint", "Counting analyses is a way to see how much the choices matter. It is not a vote: they use the same studies.")); after.appendChild(ov); }
      out.results.filter(function (r) { return !r.primary; }).forEach(function (r) { after.appendChild(show(r, out)); });
      P.markRun(plan); // before the record is written: changes made since the last run belong to the analysis that has just been run
      after.appendChild(words()); after.appendChild(inR(out, n)); ran = true; touched = false; P.markSeen(plan, "run");
      status.textContent = "Done: " + out.results.filter(function (r) { return !r.error; }).length + " of " + out.results.length + " analyses run."; if (o.onRun) o.onRun(out, plan, function () { return { plan: plan, table: o.table, det: o.det, out: out, script: P.rScript(plan, out), rcheck: rcheck }; }); after.firstChild.tabIndex = -1; after.firstChild.focus({ preventScroll: false });
    }
    function words() { var p = panel("The plan in words"), t = P.protocolText(plan, o.table, o.det), h = el("div"), c = btn("Copy"); h.id = "plan-words"; t.forEach(function (s) { h.appendChild(el("p", null, s)); }); c.addEventListener("click", function () { copy(t.join("\n\n"), c); }); p.appendChild(h); p.appendChild(el("p", "hint", "For a protocol or a methods section. The page knows only what was done here; add anything you did elsewhere.")); p.appendChild(c); return p; }
    function inR(out, mine) {
      var p = panel("The same plan in R"), s = P.rScript(plan, out), pre = el("pre", null, s), r = el("div", "row"), dl = btn("Download R script", "plan-r-dl"), cp = btn("Copy script"), ck = btn("Check every number in R (in your browser)", "plan-r-check", "primary"), st = el("div", "hint"), ro = el("pre");
      pre.tabIndex = 0; pre.setAttribute("aria-label", "R script of the plan"); ro.tabIndex = 0; ro.hidden = true; ro.id = "plan-r-out"; ro.setAttribute("aria-label", "R comparison"); st.id = "plan-r-status"; st.setAttribute("role", "status");
      dl.addEventListener("click", function () { save(s, "analysis-plan.R"); }); cp.addEventListener("click", function () { copy(s, cp); });
      ck.addEventListener("click", function () {
        if (!window.AlmWebR || typeof window.AlmWebR.runR !== "function") { st.textContent = "The R runner did not load; download the script and run it in R."; return; }
        var script = P.rCheckScript(plan, out), pk = P.packages(plan, out); ck.disabled = true; ro.hidden = true;
        window.AlmWebR.runR({ script: script, packages: pk, onStatus: function (x) { st.textContent = x; } }).then(function (q) {
          ck.disabled = false; if (mine !== n || !p.isConnected) { st.textContent = "The plan changed while R was running, so this check no longer applies. Run the plan and check again."; return; }
          ro.hidden = false; if (!q.ok) { st.textContent = "R could not finish: " + q.error; ro.textContent = q.error; return; }
          var last = q.stdout.trim().split(/\r?\n/).pop(), m = /^(MATCH|MISMATCH) (\d+)\/(\d+)/.exec(last); ro.textContent = q.stdout; rcheck = q.stdout;
          st.textContent = !m ? "R finished without a result: " + last : m[1] === "MATCH" ? "All " + m[2] + " numbers agree with R (" + pk.join(", ") + "). R was given the same columns as the page: this checks the arithmetic, not whether the right columns were used." : m[2] + " of " + m[3] + " numbers agree with R. The ones that differ are marked DIFFERS below.";
        });
      });
      p.appendChild(pre); [dl, cp, ck].forEach(function (b) { r.appendChild(b); }); p.appendChild(r); p.appendChild(st); p.appendChild(ro); return p;
    }
    box.appendChild(bar(false)); box.appendChild(status); box.appendChild(list); draw();
    current = { plan: function () { return plan; }, run: go, unrun: function () { return box.isConnected && touched; } };
    return current;
  }
  var current = null; // the plan on screen, if any
  window.AlmPlanUI = { mount: mount, dependenceHint: dependenceHint, unrun: function () { return !!(current && current.unrun()); } };
})();
