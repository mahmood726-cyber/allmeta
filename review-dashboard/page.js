/* Review dashboard: one screen, every panel redrawn from the same state (method, Hartung-Knapp, studies left out).
 * Arithmetic lives in shared/review-dashboard-core.js (tested); this file only reads the table and draws. */
(function () {
  "use strict";
  var A = window.AlmAnalyse, D = window.AlmReviewDash, NS = "http://www.w3.org/2000/svg";
  function $(id) { return document.getElementById(id); }
  var st = null; // { text, fx, studies, scale, measure, method, knha, exclude }

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function sv(tag, attrs, text) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (text !== undefined) e.textContent = text; return e; }
  function f(x, d) { return isFinite(x) ? x.toFixed(d === undefined ? 2 : d) : "–"; }
  function show(v) { return D.back(v, st.scale); }
  function note(host, level, text) { var m = el("div", "msg" + (level === "warn" ? " warn" : level === "ok" ? " ok" : ""), text); host.appendChild(m); }

  /* A table may hold several outcomes (column "outcome"), a "domain" (benefit / harm) and a per-study "rob" (low / some / high).
   * Those columns are read here and removed before the rest goes to Analyse my data's reader, one outcome at a time. */
  function q(c) { c = String(c === undefined ? "" : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }
  function robOf(v) { v = String(v || "").toLowerCase().trim(); return /^(low|l)\b/.test(v) ? "low" : /^(some|moderate|unclear|medium)\b/.test(v) ? "some" : /^(high|serious|critical|h)\b/.test(v) ? "high" : null; }
  function domainOf(v) { v = String(v || "").toLowerCase().trim(); return /harm|safety|adverse/.test(v) ? "harm" : /benefit|efficacy/.test(v) ? "benefit" : "other"; }
  function readOutcomes(text, msg) {
    var table = A.parseTable(text);
    if (!table.rows.length) { note(msg, "warn", "No data found. Paste a header row and at least two study rows, or load the example."); return null; }
    var H = table.headers.map(function (h) { return String(h).toLowerCase().trim(); });
    var oc = Math.max(H.indexOf("outcome"), H.indexOf("endpoint")), dc = H.indexOf("domain"), rc = Math.max(H.indexOf("rob"), H.indexOf("risk of bias"), H.indexOf("riskofbias"));
    var drop = {}; [oc, dc, rc].forEach(function (c) { if (c >= 0) drop[c] = true; });
    var keepCols = table.headers.map(function (h, j) { return j; }).filter(function (j) { return !drop[j]; });
    var groups = [], by = Object.create(null), oddRob = [], mixed = [];
    table.rows.forEach(function (r) { var name = oc >= 0 ? String(r[oc] || "").trim() || "(no outcome name)" : "All studies"; var id = name.toLowerCase(); if (!by[id]) { by[id] = { name: name, domain: dc >= 0 ? domainOf(r[dc]) : "other", rows: [], rob: [] }; groups.push(by[id]); } var g = by[id]; if (dc >= 0 && String(r[dc] || "").trim() && domainOf(r[dc]) !== g.domain && mixed.indexOf(g.name) < 0) mixed.push(g.name);
      if (rc >= 0 && String(r[rc] || "").trim() && !robOf(r[rc]) && oddRob.indexOf(String(r[rc]).trim()) < 0) oddRob.push(String(r[rc]).trim());
      g.rows.push(keepCols.map(function (j) { return r[j]; })); g.rob.push(rc >= 0 ? robOf(r[rc]) : null); });
    if (oddRob.length) note(msg, "warn", "Risk of bias not understood for: " + oddRob.slice(0, 4).join(", ") + (oddRob.length > 4 ? ", ..." : "") + ". Use low, some or high; those studies count as not rated.");
    if (mixed.length) note(msg, "warn", "More than one domain is given for " + mixed.slice(0, 3).join(", ") + "; the first one is used.");
    var out = [];
    groups.forEach(function (g) {
      var sub = [keepCols.map(function (j) { return q(table.headers[j]); }).join(",")].concat(g.rows.map(function (r) { return r.map(q).join(","); })).join("\n");
      var tb = oc < 0 && dc < 0 && rc < 0 ? table : A.parseTable(sub); if (!tb.rows.length) return;
      var det = A.detect(tb);
      if (!det.type || ["dta", "network", "dose-response"].indexOf(det.type) >= 0) { note(msg, "warn", (groups.length > 1 ? g.name + ": " : "") + (det.type ? "this is " + det.type + " data, which needs its own page; open Analyse my data and follow its pointer." : "could not tell what kind of data this is. Analyse my data explains the layouts it reads.")); return; }
      var fx = A.toEffects(tb, det, {});
      var yc = tb.headers.map(function (h) { return String(h).toLowerCase().trim(); }).indexOf("year");
      fx.studies.forEach(function (s) {
        var y = NaN; if (yc >= 0 && String(tb.rows[s.row - 1][yc]).trim() !== "") y = Number(tb.rows[s.row - 1][yc]); // an empty cell is not year 0
        if (!isFinite(y)) { var m = /(?:^|\D)((?:19|20)\d\d)(?:\D|$)/.exec(s.label); if (m) y = Number(m[1]); }
        s.year = y; s.rob = g.rob[s.row - 1] || null;
        if (fx.type === "binary" && det.mapping.ev0 !== undefined) { var e0 = Number(tb.rows[s.row - 1][det.mapping.ev0]), n0 = Number(tb.rows[s.row - 1][det.mapping.n0]); if (isFinite(e0) && isFinite(n0) && n0 > 0) s.c0 = e0 / n0; } // control-group risk, for absolute terms
        if (fx.type === "proportion") s.edge = (function (e, n) { return e === 0 || e === n; })(Number(tb.rows[s.row - 1][det.mapping.events]), Number(tb.rows[s.row - 1][det.mapping.total])); // 0.5 was added to this study's counts
      });
      if (fx.dropped.length) note(msg, "warn", (groups.length > 1 ? g.name + ": " : "") + fx.dropped.length + " row(s) could not be used and were left out: " + fx.dropped.slice(0, 4).map(function (d) { return d.label; }).join(", ") + (fx.dropped.length > 4 ? ", ..." : "") + ".");
      var seen = {}, repeated = []; fx.studies.forEach(function (s) { var key = "$" + String(s.label).trim().toLowerCase(); if (seen[key] === 1) repeated.push(s.label); seen[key] = (seen[key] || 0) + 1; });
      if (repeated.length) note(msg, "warn", (groups.length > 1 ? g.name + ": " : "") + "several rows share a study name (" + repeated.slice(0, 3).join(", ") + (repeated.length > 3 ? ", ..." : "") + "). This page treats every row as a separate study: intervals can be too narrow if they are one study reported twice.");
      if (fx.studies.length < 2) { note(msg, "warn", (groups.length > 1 ? g.name + ": " : "") + "fewer than two usable studies; left out."); return; }
      var noInfo = A.uninformative(fx); if (noInfo) { note(msg, "warn", (groups.length > 1 ? g.name + ": " : "") + noInfo); return; }
      out.push({ name: g.name, domain: g.domain, studies: fx.studies, scale: fx.scale, measure: fx.measure, type: det.type, tb: tb, det: det, fx: fx, findings: dataFindings(tb, det, fx) });
    });
    var ord = { benefit: 0, harm: 1, other: 2 }; out.forEach(function (o, i) { o.i0 = i; }); out.sort(function (a, b) { return ord[a.domain] - ord[b.domain] || a.i0 - b.i0; });
    return out;
  }
  function pick(i) {
    var o = st.outcomes[i]; st.outcome = i; st.baselines = st.baselines || {}; st.baseline = st.baselines[i]; st.thresholds = st.thresholds || {}; st.threshold = st.thresholds[i]; st.studies = o.studies; st.scale = o.scale; st.measure = o.measure; st.exclude = [];
    st.excludeAll = st.excludeAll || {}; st.exclude = (st.excludeAll[i] = st.excludeAll[i] || []);
  }
  /* Data checks for the report: Analyse my data's validation plus the extra checks in shared/data-checks.js (same rules as its page). */
  var NEW_CODES = { ARMS_SWAPPED: 1, IDENTICAL_ARMS: 1, SD_TOO_SMALL: 1, CI_ASYMMETRIC: 1, SE_SCALE_ODD: 1 };
  function dataFindings(tb, det, fx) {
    var f = []; try { f = A.validate(tb, det).slice(); } catch (e) { f = [{ severity: "warn", code: "NOT_CHECKED", rows: [], msg: "the checks could not be run on this outcome (" + e.message + ")." }]; }
    if (window.AlmDataChecks && ["binary", "continuous", "effect-ci", "effect-se"].indexOf(det.type) >= 0) {
      var m = det.mapping, ids = [], recs = [];
      fx.studies.forEach(function (s) {
        var r = tb.rows[s.row - 1], o = { label: s.label };
        (det.type === "binary" ? ["ev1", "n1", "ev0", "n0"] : det.type === "continuous" ? ["m1", "sd1", "n1", "m0", "sd0", "n0"] : ["est", "lo", "hi"]).forEach(function (k) { o[k] = Number(String(r[m[k]]).replace(",", ".")); });
        if (det.type === "effect-se") { o.est = s.yi; o.se = Math.sqrt(s.vi); o.ratio = false; } else if (det.type === "effect-ci") o.ratio = fx.scale === "log";
        ids.push(s.row); recs.push(o);
      });
      var have = {}; f.forEach(function (x) { have[x.code] = true; });
      window.AlmDataChecks.check(det.type, recs).forEach(function (x) {
        if (!(NEW_CODES[x.code] || (x.code === "EFFECT_OUTLIER" && !have.OUTLIER) || (x.code === "DUPLICATE_STUDY" && det.type === "effect-se" && !have.DUP_ROW))) return;
        var rows = x.rows.map(function (i) { return ids[i - 1]; });
        f.push({ severity: x.severity, code: x.code, rows: rows, msg: x.msg.replace(/Row \d+(?:, \d+)*/, "Row " + rows.join(", ")).replace(/row \d+(?:, \d+)*/, "row " + rows.join(", ")) });
      });
    }
    return f;
  }

  /* ---------- the report: the same page with the data and settings inside it, as one file ---------- */
  function fnv(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return ("00000000" + h.toString(16)).slice(-8); }
  function renderReportExtras(meta) {
    var host = $("reportx"); host.textContent = ""; host.hidden = false;
    function sec(title, hint) { var s = el("section", "panel"); s.appendChild(el("h2", null, title)); if (hint) s.appendChild(el("p", "hint", hint)); host.appendChild(s); return s; }
    var about = sec("About this report");
    about.appendChild(el("p", null, "Made " + (meta.generated || "").replace("T", " ").slice(0, 16) + " UTC with the Ahmadmeta Review dashboard. The data, the settings and the code that draws every chart are inside this one file; nothing is fetched when you open it, and nothing leaves your browser."));
    about.appendChild(el("p", "hint", "Data fingerprint " + fnv(st.text) + " (changes if any character of the data changes). Method: " + st.method + (st.method === "FE" ? "" : st.knha ? " with Hartung-Knapp" : " without Hartung-Knapp") + ". Pooling code is shared/ma-core.js, checked against R metafor."));
    var chk = sec("Checks on the data", "Run when the report was made, on the data as entered.");
    st.outcomes.forEach(function (o) {
      if (st.outcomes.length > 1) chk.appendChild(el("h3", null, o.name));
      if (!o.findings.length) { note(chk, "ok", "No problems found: no impossible values, duplicates or outliers."); return; }
      o.findings.forEach(function (x) { note(chk, x.severity === "error" ? "warn" : x.severity === "warn" ? "warn" : "info", (x.severity === "error" ? "Problem: " : x.severity === "warn" ? "Check: " : "Note: ") + x.msg); });
    });
    var dat = sec("The data", "Exactly as entered, so a co-author can check it against the source.");
    var w = el("div", "tablewrap"), tb = el("table"), parsed = A.parseTable(st.text), hr = el("tr"); parsed.headers.forEach(function (h) { hr.appendChild(el("th", null, h)); }); var th = el("thead"); th.appendChild(hr); tb.appendChild(th);
    var bd = el("tbody"); parsed.rows.forEach(function (r) { var tr = el("tr"); r.forEach(function (c) { tr.appendChild(el("td", null, c)); }); bd.appendChild(tr); }); tb.appendChild(bd); w.appendChild(tb); dat.appendChild(w);
    var det = el("details"); det.appendChild(el("summary", null, "The same data as text (copy into a spreadsheet)")); var pre = el("pre", null, st.text); det.appendChild(pre); dat.appendChild(det);
    var pk = Object.keys(st.plan || {}).filter(function (k) { return +k < st.outcomes.length; });
    var ps = sec("Analysis plan", pk.length ? "What was chosen, when it was locked, and what was added afterwards." : "No plan was locked in this report. Every analysis shown was chosen while looking at results, so read them all as exploratory.");
    pk.forEach(function (k) {
      var pl = st.plan[k], o = st.outcomes[+k], items = D.suggest(o.studies, { method: st.method, knha: st.knha, exclude: (st.excludeAll && st.excludeAll[k]) || [] }), title = {}; items.forEach(function (x) { title[x.id] = x; });
      if (st.outcomes.length > 1) ps.appendChild(el("h3", null, o.name));
      ps.appendChild(el("p", null, "Plan locked " + pl.at.replace("T", " ").slice(0, 16) + " UTC (fingerprint " + pl.fp + ", " + pl.ids.length + " analyses): " + pl.ids.map(function (i) { return title[i] ? title[i].title : i; }).join("; ") + "."));
      D.planNotes(pl, st.text, { method: st.method, knha: st.knha, exclude: (st.excludeAll && st.excludeAll[k]) || [] }).forEach(function (t) { ps.appendChild(el("p", null, t)); });
      if ((pl.added || []).length) ps.appendChild(el("p", null, "Added after seeing the results: " + pl.added.map(function (i) { return title[i] ? title[i].title : i; }).join("; ") + "."));
      var nex = D.multiplicity(items, pl.ids.concat(pl.added || [])); ps.appendChild(el("p", "hint", nex + " exploratory " + (nex === 1 ? "analysis was" : "analyses were") + " run."));
    });
    var wsec = sec("Write-up (draft)", "Built only from the numbers in this report, then edited by the author if marked. Sentences not marked as edited were computed from the data; what the draft cannot know is for the author to add: how studies were found, how risk of bias was judged, certainty of the evidence, and what the result means.");
    st.outcomes.forEach(function (o, i) {
      var out = window.AlmReviewText.write(writeInput(i)); if (!out) return; if (st.outcomes.length > 1) wsec.appendChild(el("h3", null, o.name));
      [["methods", "Methods"], ["results", "Results"], ["limitations", "Limitations"], ["plain", "Plain-language summary"]].forEach(function (sc) {
        var ed = st.edits && st.edits[i] && st.edits[i][sc[0]]; wsec.appendChild(el("h4", null, sc[1] + (ed !== undefined ? " (edited by the author)" : ""))); if (window.AlmReviewText.stale(st.edits && st.edits[i], out, sc[0])) wsec.appendChild(el("p", "msg warn", STALE)); wsec.appendChild(el("p", null, ed !== undefined ? ed : window.AlmReviewText.computed(out, sc[0])));
      });
    });
    var rs = sec("Reproduce it in R", "Each script uses metafor and the numbers on this page should match it. Left-out studies are not in the script.");
    st.outcomes.forEach(function (o, i) {
      try {
        var ex = (st.excludeAll && st.excludeAll[i]) || [], kept = o.studies.filter(function (s, j) { return ex.indexOf(j) < 0; }), fx2 = { type: o.fx.type, measure: o.fx.measure, scale: o.fx.scale, studies: kept, dropped: o.fx.dropped };
        var an = A.analyse(fx2, { method: st.method === "FE" ? "REML" : st.method, knha: st.method !== "FE" && st.knha });
        if (st.outcomes.length > 1) rs.appendChild(el("h3", null, o.name));
        var code = A.rScript(o.tb, o.det, fx2, an).replace(/^# R reference:.*$/m, "# R reference: metafor::rma. Run with Rscript --vanilla <this file>");
        if (st.method === "FE") code = code.replace('method = "REML"', 'method = "FE"'); // the shared engine has no fixed-effect option
        rs.appendChild(el("pre", null, code));
      } catch (e) { rs.appendChild(el("p", "hint", (o.name || "Outcome") + ": no R script could be written (" + e.message + ").")); }
    });
  }
  function buildReport() {
    var msg = $("report-msg"); msg.textContent = ""; if (!st) return;
    var base = location.href.split("#")[0].replace(/[^\/]*$/, "");
    function get(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u + " " + r.status); return r.text(); }); }
    get(base + "index.html").then(function (html) {
      var srcs = []; html.replace(/<script src="([^"]+)"><\/script>/g, function (m0, s) { srcs.push(s); return m0; });
      var css = []; html.replace(/<link rel="stylesheet" href="([^"]+)">/g, function (m0, s) { css.push(s); return m0; });
      return Promise.all(srcs.concat(css).map(function (s) { return get(new URL(s, base).href); })).then(function (texts) {
        var map = {}; srcs.concat(css).forEach(function (s, i) { map[s] = texts[i]; });
        var state = { text: st.text, method: st.method, knha: st.knha, exclude: st.exclude, outcome: st.outcome, excludeAll: st.excludeAll, baselines: st.baselines, thresholds: st.thresholds, plan: st.plan, edits: st.edits, generated: new Date().toISOString() };
        function safe(x) { return x.replace(/<\/(script)/gi, "<\\/$1"); }
        var out = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, function (m0, s) { return "<style>" + map[s].replace(/<\/style/gi, "<\\/style") + "</style>"; }).replace(/<script src="([^"]+)"><\/script>/g, function (m0, s) {
          if (s === "page.js") return "<script>window.__REPORT__ = " + JSON.stringify(state).replace(/</g, "\\u003c") + ";<\/script>\n<script>" + safe(map[s]) + "<\/script>";
          return "<script>" + safe(map[s]) + "<\/script>";
        }).replace("<body>", '<body class="report">').replace("<title>Review dashboard</title>", "<title>Review report</title>");
        var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([out], { type: "text/html" })); a.download = "review-report-" + fnv(st.text) + ".html"; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        note(msg, "ok", "Report saved (" + Math.round(out.length / 1024) + " KB). Open it in any browser; it works offline.");
      });
    }).catch(function (e) { note(msg, "warn", "Could not build the report (" + e.message + "). Saving a report works from the hosted page; a page opened straight from a local file cannot read its own scripts."); });
  }
  $("report").addEventListener("click", buildReport);

  var shownData = null; // the data box as it was when the analysis on screen was made
  function load(text, keep, planFirst) {
    var msg = $("load-msg"); msg.textContent = "";
    st = null; $("settings").hidden = true; $("out").hidden = true; // refused data must not leave the previous result on screen
    var outs = readOutcomes(text, msg); if (!outs) return false; if (!outs.length) { note(msg, "warn", "Nothing could be analysed."); return false; }
    st = { text: text, outcomes: outs, method: keep ? keep.method : "REML", knha: keep ? keep.knha : true, excludeAll: {}, baselines: keep ? D.cleanBaselines(keep.baselines) : {}, thresholds: keep ? D.cleanThresholds(keep.thresholds) : {}, plan: keep && keep.plan ? keep.plan : {}, seen: !!keep, seenOf: {} }; draft = {};
    var at = keep && keep.outcome < outs.length ? keep.outcome : 0; if (keep) outs.forEach(function (o, j) { // never fewer than two studies left
      var ex = (j === at ? keep.exclude : (keep.excludeAll || {})[j] || []).filter(function (i, n, all) { return i < o.studies.length && all.indexOf(i) === n; }); if (o.studies.length - ex.length >= 2) st.excludeAll[j] = ex;
    });
    pick(at);
    note(msg, "ok", outs.length > 1 ? outs.length + " outcomes read: " + outs.map(function (o) { return o.name + " (" + o.studies.length + ")"; }).join(", ") + "." : outs[0].studies.length + " studies read as " + (outs[0].measure || outs[0].type) + (outs[0].scale === "log" ? " (analysed on the log scale)" : "") + ".");
    $("settings").hidden = false; $("out").hidden = false; $("method").value = st.method; $("knha").checked = st.knha; $("knha").disabled = st.method === "FE"; shownData = $("data").value;
    view(planFirst); return true;
  }
  // The story and the all-analyses panel speak of "no effect" throughout; proportions have no such value.
  function view(planFirst) { var plain = D.nullOf(st.scale) === null; $("tab-story").disabled = plain; $("specbox").parentNode.hidden = plain; tab(planFirst ? "plan" : plain || !$("explore").hidden ? "explore" : "story"); }
  // The baseline risk the reader typed belongs to one outcome; the write-up, the share link and the saved report use it too.
  window.AlmDashThreshold = function (v) { if (!st) return; st.threshold = v; if (v === undefined) delete st.thresholds[st.outcome]; else st.thresholds[st.outcome] = v; if (window.__REPORT__) renderReportExtras(window.__REPORT__); };
  window.AlmDashBaseline = function (v) { if (!st) return; st.baseline = v; if (v === undefined) delete st.baselines[st.outcome]; else st.baselines[st.outcome] = v; if (window.__REPORT__) renderReportExtras(window.__REPORT__); };
  window.AlmDashPick = function (i) { if (!st || i === st.outcome) return; pick(i); $("article").__st = null; view(); window.scrollTo(0, 0); };

  function cfg() { return { method: st.method, knha: st.knha, exclude: st.exclude, scale: st.scale }; }
  function toggle(i) {
    var at = st.exclude.indexOf(i);
    if (at >= 0) st.exclude.splice(at, 1); else if (st.studies.length - st.exclude.length > 2) st.exclude.push(i);
    else { var m = $("load-msg"); m.textContent = ""; note(m, "warn", "Two studies must stay in."); return; }
    var from = document.activeElement && document.activeElement.closest ? document.activeElement.closest("#forest, #funnel") : null;
    draw();
    if (from) { var again = $(from.id).querySelectorAll("[role=button]")[i]; if (again) again.focus({ preventScroll: true }); } // redrawing dropped the keyboard focus
  }

  /* ---------- story / verdict ---------- */
  function drawStory() {
    var host = $("story"); host.textContent = ""; var c = cfg(), r = D.fit(st.studies, c), all = D.fit(st.studies, { method: st.method, knha: st.knha, exclude: [] });
    var ratio = st.scale === "log", ex = st.exclude.length;
    var hook = el("div", "hook"); hook.appendChild(el("div", "kicker", "The result"));
    var head = ({ PLO: "Proportion", ZCOR: "Correlation" }[st.measure] || st.measure || "Effect") + " " + f(show(r.mu)) + " (95% CI " + f(show(r.lo)) + " to " + f(show(r.hi)) + ")";
    hook.appendChild(el("div", "big", head));
    var sub = r.k + " studies" + (ex ? ", " + ex + " left out by you" : "") + "; " + r.method + (r.knha ? " with Hartung-Knapp" : "") + ". τ² " + f(r.tau2, 3) + ", I² " + f(r.I2, 0) + "%" + (r.pi ? "; prediction interval " + f(show(r.pi.lo)) + " to " + f(show(r.pi.hi)) : "") + ".";
    hook.appendChild(el("div", "hint", sub));
    if (ex && all) hook.appendChild(el("div", "hint", "With every study in: " + f(show(all.mu)) + " (" + f(show(all.lo)) + " to " + f(show(all.hi)) + ")."));
    host.appendChild(hook);
    host.appendChild(el("div", "kicker", "What it depends on"));
    var pts = st.studies.filter(function (s, i) { return st.exclude.indexOf(i) < 0; }).map(function (s) { return { y: s.yi, se: Math.sqrt(s.vi) }; });
    var eg = (pts.length >= 10 && window.AlmEgger) ? window.AlmEgger.eggerTest(pts) : null;
    D.verdict(st.studies, c, st.scale, eg).forEach(function (l) { note(host, l.level, l.text); });
    if (ratio === false && st.scale !== "log") host.appendChild(el("p", "hint", "Intervals are on the " + (st.scale === "identity" ? "original" : st.scale) + " scale; \"no effect\" is " + (D.nullOf(st.scale) === null ? "not marked for this scale" : D.nullOf(st.scale)) + "."));
  }

  /* ---------- forest ---------- */
  function drawForest() {
    var host = $("forest"); host.textContent = "";
    var c = cfg(), fitAll = D.fit(st.studies, c), loo = {}; D.leaveOneOut(st.studies, c).forEach(function (x) { loo[x.index] = x; });
    var n = st.studies.length, rowH = 24, left = 190, plotW = 330, right = 190, top = 28, H = top + (n + 2) * rowH + 30, W = left + plotW + right;
    var lo = Infinity, hi = -Infinity;
    st.studies.forEach(function (s) { var h = 1.96 * Math.sqrt(s.vi); lo = Math.min(lo, s.yi - h); hi = Math.max(hi, s.yi + h); });
    lo = Math.min(lo, fitAll.lo); hi = Math.max(hi, fitAll.hi); if (D.nullOf(st.scale) !== null) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); } var pad = (hi - lo) * .05; lo -= pad; hi += pad;
    function X(v) { return left + (v - lo) / (hi - lo) * plotW; }
    var svg = sv("svg", { viewBox: "0 0 " + W + " " + H, role: "group", "aria-label": "Forest plot of " + n + " studies" });
    svg.appendChild(sv("text", { x: 4, y: 16, "font-size": 11, "font-weight": 700 }, "Study"));
    svg.appendChild(sv("text", { x: left + plotW + 10, y: 16, "font-size": 11, "font-weight": 700 }, "Effect (95% CI)"));
    svg.appendChild(sv("text", { x: left + plotW + 130, y: 16, "font-size": 11, "font-weight": 700 }, "Without it"));
    var z = X(0), marked = D.nullOf(st.scale) !== null; if (marked) svg.appendChild(sv("line", { x1: z, x2: z, y1: top - 4, y2: top + n * rowH + rowH, stroke: "var(--border-strong)", "stroke-dasharray": "3 3" }));
    var wsum = 0, wts = st.studies.map(function (s, i) { var w = st.exclude.indexOf(i) < 0 ? 1 / (s.vi + fitAll.tau2) : 0; wsum += w; return w; });
    st.studies.forEach(function (s, i) {
      var y = top + i * rowH + rowH / 2, off = st.exclude.indexOf(i) >= 0, h = 1.96 * Math.sqrt(s.vi);
      var g = sv("g", { "class": "fr" + (off ? " off" : ""), tabindex: 0, role: "button", "aria-pressed": String(off), "aria-label": s.label + ": " + f(show(s.yi)) + (off ? ", left out. Press to put back." : ". Press to leave out.") });
      g.appendChild(sv("rect", { "class": "hit", x: 0, y: y - rowH / 2, width: W, height: rowH, fill: "transparent" }));
      g.appendChild(sv("text", { x: 4, y: y + 4, "font-size": 12 }, (off ? "✕ " : "") + (s.label.length > 26 ? s.label.slice(0, 25) + "…" : s.label)));
      g.appendChild(sv("line", { "class": "ci", x1: X(s.yi - h), x2: X(s.yi + h), y1: y, y2: y, stroke: "var(--accent)", "stroke-width": 1.6 }));
      var sz = off ? 3 : 3 + 6 * Math.sqrt(wts[i] / (wsum || 1));
      g.appendChild(sv("rect", { "class": "ci", x: X(s.yi) - sz, y: y - sz, width: 2 * sz, height: 2 * sz, fill: "var(--accent)" }));
      g.appendChild(sv("text", { x: left + plotW + 10, y: y + 4, "font-size": 11 }, f(show(s.yi)) + " (" + f(show(s.yi - h)) + " to " + f(show(s.yi + h)) + ")"));
      var l = loo[i];
      if (l && !off) { var t = sv("text", { x: left + plotW + 130, y: y + 4, "font-size": 11 }, f(show(l.fit.mu)) + (l.flips && marked ? "  ⚠ changes" : "")); if (l.flips && marked) t.setAttribute("font-weight", 700); g.appendChild(t); }
      g.addEventListener("click", function () { toggle(i); });
      g.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(i); } });
      svg.appendChild(g);
    });
    var py = top + n * rowH + rowH / 2 + 4, d = 7;
    svg.appendChild(sv("polygon", { points: X(fitAll.lo) + "," + py + " " + X(fitAll.mu) + "," + (py - d) + " " + X(fitAll.hi) + "," + py + " " + X(fitAll.mu) + "," + (py + d), fill: "var(--ink)" }));
    svg.appendChild(sv("text", { x: 4, y: py + 4, "font-size": 12, "font-weight": 700 }, "Pooled (" + fitAll.method + (fitAll.knha ? "+HK" : "") + ")"));
    svg.appendChild(sv("text", { x: left + plotW + 10, y: py + 4, "font-size": 11, "font-weight": 700 }, f(show(fitAll.mu)) + " (" + f(show(fitAll.lo)) + " to " + f(show(fitAll.hi)) + ")"));
    if (fitAll.pi) { var pyy = py + 14; svg.appendChild(sv("line", { x1: X(fitAll.pi.lo), x2: X(fitAll.pi.hi), y1: pyy, y2: pyy, stroke: "var(--muted)", "stroke-width": 2, "stroke-dasharray": "5 3" })); svg.appendChild(sv("text", { x: 4, y: pyy + 4, "font-size": 11 }, "Prediction interval")); }
    var ticks = 5; for (var t = 0; t <= ticks; t++) { var v = lo + (hi - lo) * t / ticks; svg.appendChild(sv("text", { x: X(v), y: H - 6, "font-size": 10, "text-anchor": "middle" }, f(show(v), st.scale === "log" ? 2 : 2))); }
    host.appendChild(svg);
  }

  /* ---------- funnel ---------- */
  function drawFunnel() {
    var host = $("funnel"); host.textContent = ""; var fitAll = D.fit(st.studies, cfg());
    var W = 360, H = 300, L = 44, B = 36, T = 10, R = 10, maxSe = 0, lo = Infinity, hi = -Infinity;
    st.studies.forEach(function (s) { var se = Math.sqrt(s.vi); maxSe = Math.max(maxSe, se); lo = Math.min(lo, s.yi); hi = Math.max(hi, s.yi); });
    lo = Math.min(lo, fitAll.mu - 1.96 * maxSe); hi = Math.max(hi, fitAll.mu + 1.96 * maxSe);
    function X(v) { return L + (v - lo) / (hi - lo) * (W - L - R); } function Y(se) { return T + se / maxSe * (H - T - B); }
    var svg = sv("svg", { viewBox: "0 0 " + W + " " + H, role: "group", "aria-label": "Funnel plot" });
    svg.appendChild(sv("polygon", { points: X(fitAll.mu) + "," + Y(0) + " " + X(fitAll.mu - 1.96 * maxSe) + "," + Y(maxSe) + " " + X(fitAll.mu + 1.96 * maxSe) + "," + Y(maxSe), fill: "var(--accent-soft)", stroke: "var(--border-strong)" }));
    svg.appendChild(sv("line", { x1: X(fitAll.mu), x2: X(fitAll.mu), y1: Y(0), y2: Y(maxSe), stroke: "var(--ink)" }));
    st.studies.forEach(function (s, i) {
      var off = st.exclude.indexOf(i) >= 0, cx = X(s.yi), cy = Y(Math.sqrt(s.vi));
      var c = sv("circle", { cx: cx, cy: cy, r: 5, fill: off ? "none" : "var(--accent)", stroke: off ? "var(--off)" : "var(--accent)", "stroke-width": 1.5, tabindex: 0, role: "button", "aria-label": s.label, style: "cursor:pointer" });
      c.appendChild(sv("title", {}, s.label + ": " + f(show(s.yi)) + (off ? " (left out)" : "")));
      c.addEventListener("click", function () { toggle(i); });
      c.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(i); } });
      svg.appendChild(c);
    });
    svg.appendChild(sv("text", { x: (L + W) / 2, y: H - 6, "font-size": 11, "text-anchor": "middle" }, "Effect" + (st.scale === "log" ? " (log scale)" : "")));
    svg.appendChild(sv("text", { x: 12, y: H / 2, "font-size": 11, transform: "rotate(-90 12 " + H / 2 + ")", "text-anchor": "middle" }, "Standard error (larger is lower)"));
    host.appendChild(svg);
    host.appendChild(el("p", "hint", "Open circles are studies you have left out. Funnel asymmetry has several causes besides reporting bias."));
  }

  /* ---------- cumulative ---------- */
  function drawCum() {
    var host = $("cum"); host.textContent = ""; var cu = D.cumulative(st.studies, cfg()); if (!cu.steps.length) return;
    var W = 360, H = 300, L = 70, T = 10, B = 28, R = 10, lo = Infinity, hi = -Infinity;
    cu.steps.forEach(function (s) { lo = Math.min(lo, s.fit.lo); hi = Math.max(hi, s.fit.hi); }); var marked = D.nullOf(st.scale) !== null; if (marked) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    function X(v) { return L + (v - lo) / (hi - lo) * (W - L - R); } var rh = (H - T - B) / cu.steps.length;
    var svg = sv("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Cumulative meta-analysis" });
    if (marked) svg.appendChild(sv("line", { x1: X(0), x2: X(0), y1: T, y2: H - B, stroke: "var(--border-strong)", "stroke-dasharray": "3 3" }));
    cu.steps.forEach(function (s, i) {
      var y = T + i * rh + rh / 2, clear = marked && (s.fit.hi < 0 || s.fit.lo > 0);
      svg.appendChild(sv("line", { x1: X(s.fit.lo), x2: X(s.fit.hi), y1: y, y2: y, stroke: clear ? "var(--ok)" : "var(--muted)", "stroke-width": 1.8 }));
      svg.appendChild(sv("circle", { cx: X(s.fit.mu), cy: y, r: 3.2, fill: clear ? "var(--ok)" : "var(--muted)" }));
      if (rh >= 11) svg.appendChild(sv("text", { x: 2, y: y + 3.5, "font-size": 9.5 }, s.n + " · " + (isFinite(s.year) ? s.year : s.label).toString().slice(0, 10)));
    });
    if (marked) svg.appendChild(sv("text", { x: (L + W) / 2, y: H - 6, "font-size": 10, "text-anchor": "middle" }, "Green = interval excludes no effect"));
    host.appendChild(svg);
    var first = null; cu.steps.forEach(function (s) { if (first === null && (s.fit.hi < 0 || s.fit.lo > 0)) first = s; });
    var last = cu.steps[cu.steps.length - 1], lastClear = last.fit.hi < 0 || last.fit.lo > 0;
    var txt = "Studies added " + (cu.byYear ? "in order of year" : "in the order given (not every study has a year)") + ". " + (!marked ? "" : first && lastClear ? "The interval first excluded no effect after " + first.n + " studies" + (isFinite(first.year) ? " (" + first.year + ")" : "") + "." : first ? "The interval excluded no effect after " + first.n + " studies" + (isFinite(first.year) ? " (" + first.year + ")" : "") + ", but no longer does with all of them." : "The interval never excluded no effect.");
    host.appendChild(el("p", "hint", txt));
  }

  /* ---------- method table ---------- */
  function drawSweep() {
    var host = $("sweep"); host.textContent = ""; var rows = D.methodSweep(st.studies, cfg());
    var t = el("table"), hr = el("tr"); ["Method", "Estimate", "95% CI", "τ²", "I²", "Conclusion"].forEach(function (h) { hr.appendChild(el("th", null, h)); }); var th = el("thead"); th.appendChild(hr); t.appendChild(th);
    var tb = el("tbody"); var cur = D.fit(st.studies, cfg()), curSide = D.side(cur);
    rows.forEach(function (r) { var tr = el("tr"); var ff = r.fit, marked = D.nullOf(st.scale) !== null, same = !marked || r.side === curSide;
      [r.method + (r.knha ? " + Hartung-Knapp" : ""), f(show(ff.mu)), f(show(ff.lo)) + " to " + f(show(ff.hi)), f(ff.tau2, 3), f(ff.I2, 0) + "%", marked ? { down: "below no effect", up: "above no effect", unclear: "includes no effect" }[r.side] + (same ? "" : " ⚠") : "–"].forEach(function (v, j) { var td = el("td", j === 5 && !same ? "flip" : "", v); tr.appendChild(td); }); tb.appendChild(tr); });
    t.appendChild(tb); host.appendChild(t);
  }

  window.AlmDashSync = function () { if (!st) return; $("method").value = st.method; $("knha").checked = st.knha; $("knha").disabled = st.method === "FE"; };
  var reviewFilter = {};
  var dirty = true;
  function draw() { dirty = true; if (!$("plan").hidden || !$("write").hidden) { if (window.__REPORT__) renderReportExtras(window.__REPORT__); if (!$("plan").hidden) renderPlan(); else renderWrite(); return; } if (window.__REPORT__) renderReportExtras(window.__REPORT__); if (!$("explore").hidden) paintExplore(); else if (window.AlmStory) { dirty = false; window.AlmStory.render($("article"), st); } }
  function paintExplore() { dirty = false; drawStory(); drawForest(); drawFunnel(); drawCum(); drawSweep(); $("reviewpanel").hidden = st.outcomes.length < 2; if (st.outcomes.length > 1) window.AlmStory.drawOverview($("reviewbox"), st, window.AlmDashPick, reviewFilter);
    if (D.nullOf(st.scale) !== null) window.AlmStory.drawSpec($("specbox"), st, function () { $("method").value = st.method; $("knha").checked = st.knha; draw(); }); }

  /* ---------- plan the analyses: choose first, then lock, then see the results ---------- */
  var DEFAULT_ON = { primary: 1, estimators: 1, fixed: 1, loo: 1, robonly: 1 }, draft = {};
  function planOf() { st.plan = st.plan || {}; return st.plan[st.outcome]; }
  function resultTable(host, o, res) {
    var tb = el("table"), hr = el("tr"); if (!res.rows.length) { if (res.text) host.appendChild(el("p", null, res.text)); return; } ["", "Estimate", "95% interval"].forEach(function (h) { hr.appendChild(el("th", null, h)); }); var th = el("thead"); th.appendChild(hr); tb.appendChild(th);
    var bd = el("tbody"); res.rows.forEach(function (r) { var tr = el("tr"); tr.appendChild(el("td", null, r.label)); tr.appendChild(el("td", null, f(D.back(r.mu, o.scale)))); tr.appendChild(el("td", null, f(D.back(r.lo, o.scale)) + " to " + f(D.back(r.hi, o.scale)))); bd.appendChild(tr); }); tb.appendChild(bd);
    var w = el("div", "tablewrap"); w.appendChild(tb); host.appendChild(w); if (res.text) host.appendChild(el("p", "hint", res.text));
  }
  function planResults(host, afterNote) {
    st.seenOf[st.outcome] = true; var pl = planOf(), items = D.suggest(st.studies, cfg()), byId = {}; items.forEach(function (x) { byId[x.id] = x; });
    function one(id, added) {
      var x = byId[id], res = D.runAnalysis(id, st.studies, cfg()), s = el("section", "panel"); var h = el("h2", null, x.title); s.appendChild(h);
      s.appendChild(el("p", "hint", (added ? "Added after seeing the results \u2014 treat as exploratory. " : "") + D.KIND[x.kind] + ". " + x.why)); resultTable(s, st.outcomes[st.outcome], res); host.appendChild(s);
    }
    pl.ids.forEach(function (id) { if (byId[id] && byId[id].available) one(id, false); });
    (pl.added || []).forEach(function (id) { if (byId[id] && byId[id].available) one(id, true); });
  }
  function renderPlan() {
    var host = $("plan"); host.textContent = ""; if (!st) return;
    var items = D.suggest(st.studies, cfg()), pl = planOf(), o = st.outcomes[st.outcome];
    var intro = el("section", "panel"); intro.appendChild(el("h2", null, "Plan the analyses" + (st.outcomes.length > 1 ? " \u2014 " + o.name : "")));
    intro.appendChild(el("p", null, (st.seen || st.seenOf[st.outcome] ? "Results have already been shown on this page, so a plan locked now is recorded as chosen after seeing them. To plan first, load the data with \"Plan first, results hidden\". " : "No result has been shown yet. Choose what to run, then lock the plan. ") + "The report records the plan and when it was locked, and labels anything you add afterwards as added after seeing the results. Nothing is hidden: every analysis offered is labelled, and the page says why one is unavailable."));
    if (st.outcomes.length > 1) { // plan each outcome without leaving this tab
      var pr = el("div", "row"), pl0 = el("label", null, "Outcome "), sel = el("select"); sel.id = "plan-outcome"; st.outcomes.forEach(function (q, i) { var op = el("option", null, q.name + (st.plan[i] ? " (locked)" : "")); op.value = i; op.selected = i === st.outcome; sel.appendChild(op); });
      sel.addEventListener("change", function () { pick(+sel.value); $("article").__st = null; view(true); $("plan-outcome").focus(); }); pl0.appendChild(sel); pr.appendChild(pl0); intro.appendChild(pr);
    }
    host.appendChild(intro);
    if (pl) {
      var ban = el("div", "msg ok", "Plan locked " + pl.at.replace("T", " ").slice(0, 16) + " UTC \u00b7 fingerprint " + pl.fp + " \u00b7 " + pl.ids.length + " analyses"); host.appendChild(ban); D.planNotes(pl, st.text, cfg()).forEach(function (t, i) { host.appendChild(el("div", "msg " + (i || pl.seen !== false ? "warn" : "ok"), t)); });
      var ex = D.multiplicity(items, pl.ids.concat(pl.added || [])); if (ex > 1) host.appendChild(el("div", "msg warn", ex + " exploratory analyses have been run. Each extra look gives more chances of a chance finding, so read their p-values and intervals as hypothesis-generating."));
      planResults(host);
      var more = items.filter(function (x) { return x.available && pl.ids.indexOf(x.id) < 0 && (pl.added || []).indexOf(x.id) < 0; });
      if (more.length) { var ms = el("section", "panel"); ms.appendChild(el("h2", null, "Other analyses available (these will be marked as added after seeing the results)"));
        more.forEach(function (x) { var r = el("div", "row"); var b = el("button", null, "Run: " + x.title); b.type = "button"; b.addEventListener("click", function () { pl.added = (pl.added || []).concat([x.id]); renderPlan(); }); r.appendChild(b); r.appendChild(el("span", "hint", D.KIND[x.kind])); ms.appendChild(r); }); host.appendChild(ms); }
      var un = el("button", null, "Start a new plan (clears this one)"); un.type = "button"; un.addEventListener("click", function () { delete st.plan[st.outcome]; renderPlan(); }); host.appendChild(un); return;
    }
    var key = st.outcome; if (!draft[key]) { draft[key] = {}; items.forEach(function (x) { draft[key][x.id] = !!(DEFAULT_ON[x.id] && x.available); }); } var ch = draft[key];
    var list = el("section", "panel"), warn = el("div", "msg warn");
    items.forEach(function (x) {
      var row = el("div"); row.style.cssText = "padding:.45rem 0;border-bottom:1px solid var(--border)"; var lab = el("label"), cb = el("input"); cb.type = "checkbox"; cb.checked = !!ch[x.id] && x.available; cb.disabled = !x.available;
      cb.addEventListener("change", function () { ch[x.id] = cb.checked; count(); }); lab.appendChild(cb); lab.appendChild(document.createTextNode(" " + x.title + " ")); var bg = el("span", "hint", "[" + D.KIND[x.kind] + "]"); lab.appendChild(bg); lab.style.fontWeight = "600"; row.appendChild(lab);
      row.appendChild(el("p", "hint", x.available ? x.why : "Not available: " + x.unavailable)); list.appendChild(row);
    });
    function ids() { return items.filter(function (x) { return ch[x.id] && x.available; }).map(function (x) { return x.id; }); }
    function count() { var n = D.multiplicity(items, ids()); warn.textContent = ""; warn.hidden = n < 2; warn.appendChild(document.createTextNode(n + " exploratory analyses chosen. Each extra look gives more chances of a chance finding; the report will say how many were run.")); }
    var bar = el("div", "row"); function btn(t, fn, cls) { var b = el("button", cls || null, t); b.type = "button"; b.addEventListener("click", fn); bar.appendChild(b); return b; }
    btn("Select all possible", function () { items.forEach(function (x) { ch[x.id] = x.available; }); renderPlan(); });
    btn("Planned and sensitivity only", function () { items.forEach(function (x) { ch[x.id] = x.available && x.kind !== "exploratory"; }); renderPlan(); });
    btn("Lock the plan and run", function () { var chosen = ids(); if (!chosen.length) return; st.plan = st.plan || {}; st.plan[st.outcome] = { ids: chosen, added: [], at: new Date().toISOString(), fp: D.planFingerprint(chosen, st.text), seen: !!(st.seen || st.seenOf[st.outcome]), set: D.settingsKey(cfg()) }; renderPlan(); }, "primary");
    host.appendChild(list); host.appendChild(warn); host.appendChild(bar); count();
  }


  /* ---------- write it up: methods, results, limitations, plain summary, only from what was computed ---------- */
  var SEC = [["methods", "Methods"], ["results", "Results"], ["limitations", "Limitations"], ["plain", "Plain-language summary"]];
  var STALE = "The data or settings behind this section changed after it was edited: check the numbers in the edited text.";
  function writeInput(i) {
    i = i === undefined ? st.outcome : i; var o = st.outcomes[i], ex = (st.excludeAll && st.excludeAll[i]) || [], pl = (st.plan || {})[i] || null, kept = o.studies.filter(function (s, j) { return ex.indexOf(j) < 0; }), eg = null;
    if (kept.length >= 10 && window.AlmEgger) eg = window.AlmEgger.eggerTest(kept.map(function (s) { return { y: s.yi, se: Math.sqrt(s.vi) }; }));
    return { name: o.name, measure: o.measure, scale: o.scale, studies: o.studies, method: st.method, knha: st.knha, exclude: ex, plan: pl, planNotes: pl ? D.planNotes(pl, st.text, { method: st.method, knha: st.knha, exclude: ex }) : null, egger: eg, baseline: (st.baselines || {})[i], threshold: (st.thresholds || {})[i] };
  }
  function renderWrite() {
    var host = $("write"); host.textContent = ""; if (!st) return; st.edits = st.edits || {};
    var out = window.AlmReviewText.write(writeInput()), o = st.outcomes[st.outcome]; if (!out) return;
    var top = el("section", "panel"); top.appendChild(el("h2", null, "Write it up" + (st.outcomes.length > 1 ? " \u2014 " + o.name : "")));
    top.appendChild(el("p", null, "A first draft built only from the numbers on this page. Every sentence says what it was computed from. It is yours to check, correct and extend: edit any box, and what you write is kept in the saved report."));
    var todo = el("details"); todo.appendChild(el("summary", null, "What this draft cannot know (still yours to write)")); var ul = el("ul"); out.todo.forEach(function (x) { ul.appendChild(el("li", null, x)); }); todo.appendChild(ul); top.appendChild(todo);
    if (st.outcomes.length > 1) { var pr = el("div", "row"), lb = el("label", null, "Outcome "), sel = el("select"); sel.id = "write-outcome"; st.outcomes.forEach(function (q, i) { var op = el("option", null, q.name); op.value = i; op.selected = i === st.outcome; sel.appendChild(op); });
      sel.addEventListener("change", function () { pick(+sel.value); $("article").__st = null; view(); tab("write"); $("write-outcome").focus(); }); lb.appendChild(sel); pr.appendChild(lb); top.appendChild(pr); }
    host.appendChild(top);
    SEC.forEach(function (sc) {
      var key = sc[0], s = el("section", "panel"); s.appendChild(el("h2", null, sc[1]));
      var ta = el("textarea"); ta.setAttribute("aria-label", sc[1]); ta.style.cssText = "min-height:9rem;font:1rem/1.55 Georgia,serif;width:100%"; var computed = window.AlmReviewText.computed(out, key), saved = st.edits[st.outcome] && st.edits[st.outcome][key];
      ta.value = saved !== undefined ? saved : computed; ta.addEventListener("input", function () { st.edits[st.outcome] = st.edits[st.outcome] || {}; st.edits[st.outcome][key] = ta.value; st.edits[st.outcome][key + "_of"] = window.AlmReviewText.textKey(computed); if (old) { old.remove(); old = null; } });
      ta.addEventListener("change", function () { if (window.__REPORT__) renderReportExtras(window.__REPORT__); });
      var old = null; if (window.AlmReviewText.stale(st.edits[st.outcome], out, key)) { old = el("div", "msg warn", STALE + " Editing it again, or resetting it, removes this note."); s.appendChild(old); }
      s.appendChild(ta);
      if (key === "plain") s.appendChild(el("p", "hint", "Reading level of the computed text: about grade " + out.grade.toFixed(0) + " (Flesch-Kincaid, a rough guide; plain-language summaries aim for roughly grade 8 or lower)."));
      var row = el("div", "row"), cp = el("button", null, "Copy"), rs = el("button", null, "Reset to the computed text"); cp.type = rs.type = "button";
      cp.addEventListener("click", function () { function done(ok) { cp.textContent = ok ? "Copied" : "Copy blocked: select the text"; setTimeout(function () { cp.textContent = "Copy"; }, 2500); } if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(function () { done(true); }, function () { done(false); }); else done(false); });
      rs.addEventListener("click", function () { if (st.edits[st.outcome]) { delete st.edits[st.outcome][key]; delete st.edits[st.outcome][key + "_of"]; } if (window.__REPORT__) renderReportExtras(window.__REPORT__); renderWrite(); });
      row.appendChild(cp); row.appendChild(rs); s.appendChild(row);
      var d = el("details"); d.appendChild(el("summary", null, "Where each sentence comes from")); var tb = el("table"); out[key].forEach(function (x) { var tr = el("tr"); tr.appendChild(el("td", null, x.t)); var c2 = el("td", "hint", x.src); c2.style.whiteSpace = "normal"; tr.appendChild(c2); tb.appendChild(tr); }); tb.querySelectorAll("td:first-child").forEach(function (c) { c.style.whiteSpace = "normal"; c.style.textAlign = "left"; });
      var w = el("div", "tablewrap"); w.appendChild(tb); d.appendChild(w); s.appendChild(d); host.appendChild(s);
    });
    var rf = el("section", "panel"); rf.appendChild(el("h2", null, "References for the methods named")); out.refs.forEach(function (x) { rf.appendChild(el("p", "hint", x)); }); rf.appendChild(el("p", "hint", "Check each reference before you cite it. Reporting items follow PRISMA 2020 (Page et al., BMJ 2021;372:n71); this draft covers the synthesis methods, results and limitations items only."));
    host.appendChild(rf);
  }

  function tab(which) {
    var ex = which === "explore", pl = which === "plan", wr = which === "write"; $("explore").hidden = !ex; $("article").hidden = ex || pl || wr; $("plan").hidden = !pl; $("write").hidden = !wr;
    ["story", "explore", "plan", "write"].forEach(function (k) { var on = k === which; $("tab-" + k).setAttribute("aria-selected", String(on)); $("tab-" + k).className = on ? "primary" : ""; });
    if (!st) return; if (!pl) st.seen = true; if (ex) paintExplore(); else if (pl) renderPlan(); else if (wr) renderWrite(); else window.AlmStory.render($("article"), st);
  }
  $("tab-plan").addEventListener("click", function () { tab("plan"); });
  $("tab-write").addEventListener("click", function () { tab("write"); });
  $("tab-story").addEventListener("click", function () { tab("story"); });
  $("tab-explore").addEventListener("click", function () { tab("explore"); });
  window.AlmDashGoExplore = function () { tab("explore"); window.scrollTo(0, 0); };

  function shareUrl() { return location.href.split("#")[0] + "#v=" + D.encodeState({ text: st.text, method: st.method, knha: st.knha, exclude: st.exclude, outcome: st.outcome, excludeAll: st.excludeAll, baselines: st.baselines, thresholds: st.thresholds, plan: st.plan }); }

  $("go").addEventListener("click", function () { load($("data").value); });
  $("data").addEventListener("input", function () {
    if (!st) return;
    // The analysis (with its locked plan, exclusions and thresholds) is only hidden, so undoing the edit brings it back.
    var changed = $("data").value !== shownData, was = $("out").hidden;
    $("settings").hidden = changed; $("out").hidden = changed;
    if (changed) { $("reportx").textContent = ""; $("reportx").hidden = true; }
    if (changed !== was) $("load-msg").textContent = changed ? "Input changed: show the dashboard again to update the results and report, or undo the edit to return to them." : "The data are as they were analysed.";
  });
  $("planfirst").addEventListener("click", function () { load($("data").value, null, true); });
  var MULTI = "outcome,domain,study,year,rob,events_treatment,n_treatment,events_control,n_control\nDeath from any cause,benefit,M1,2008,low,30,400,42,400\nDeath from any cause,benefit,M2,2010,low,22,350,31,340\nDeath from any cause,benefit,M3,2012,some,15,200,20,210\nDeath from any cause,benefit,M4,2014,low,80,1500,105,1500\nDeath from any cause,benefit,M5,2016,high,9,120,12,118\nDeath from any cause,benefit,M6,2018,low,41,800,55,790\nDeath from any cause,benefit,M7,2020,some,12,180,14,175\nHospital admission,benefit,H1,2009,low,20,300,24,300\nHospital admission,benefit,H2,2011,some,18,250,19,255\nHospital admission,benefit,H3,2013,high,25,400,24,405\nHospital admission,benefit,H4,2015,low,150,2000,210,2000\nHospital admission,benefit,H5,2017,some,14,220,15,215\nHospital admission,benefit,H6,2019,low,22,310,25,300\nSerious adverse events,harm,S1,2008,low,20,400,18,400\nSerious adverse events,harm,S2,2010,low,15,350,16,340\nSerious adverse events,harm,S3,2012,some,9,200,8,210\nSerious adverse events,harm,S4,2014,low,52,1500,45,1500\nSerious adverse events,harm,S5,2015,high,6,120,4,118\nSerious adverse events,harm,S6,2017,low,30,800,27,790\nSerious adverse events,harm,S7,2019,some,8,180,9,175\nSerious adverse events,harm,S8,2021,low,25,600,21,610\nNausea,harm,N1,2009,low,40,200,15,200\nNausea,harm,N2,2011,some,60,300,25,300\nNausea,harm,N3,2013,low,25,150,22,150\nNausea,harm,N4,2015,low,90,500,30,500\nNausea,harm,N5,2017,high,12,100,10,100\nNausea,harm,N6,2019,some,70,400,45,400\n"; // ARTIFICIAL numbers made up to show the layout; not from any real trial
  $("ex2").addEventListener("click", function () { $("data").value = MULTI; load(MULTI); });
  $("ex").addEventListener("click", function () { $("data").value = window.AlmAnalyseExamples["binary-bcg"].text; load($("data").value); });
  $("method").addEventListener("change", function () { if (!st) return; st.method = this.value; $("knha").disabled = st.method === "FE"; draw(); });
  $("knha").addEventListener("change", function () { if (!st) return; st.knha = this.checked; draw(); });
  $("reset").addEventListener("click", function () { if (!st) return; st.exclude.length = 0; draw(); });
  $("share").addEventListener("click", function () {
    if (!st) return; var url = shareUrl(), m = $("share-msg");
    try { history.replaceState(null, "", url.slice(url.indexOf("#"))); } catch (e) { /* the address stays as it is */ }
    function done(ok) { m.textContent = ok ? "Link copied. It is also in the address bar." : "Copy it from the address bar."; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); }); else done(false);
  });

  if (window.__REPORT__) { var R0 = window.__REPORT__; R0.plan = D.cleanPlan(R0.plan); R0.edits = window.AlmReviewText.cleanEdits(R0.edits); $("data").value = R0.text; if (load(R0.text, R0)) { st.edits = R0.edits || {}; renderReportExtras(R0); } } // draw() renews it when a setting changes
  else {
  var m = /^#v=(.+)$/.exec(location.hash);
  if (m) { var s0 = D.decodeState(m[1]); if (s0) { $("data").value = s0.text; load(s0.text, s0); } else note($("load-msg"), "warn", "That link could not be read."); }
  }
})();
