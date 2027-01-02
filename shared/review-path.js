/* shared/review-path.js -- AlmReview: one review, entered once, used by every page.
 *
 * Analyse my data keeps the review here (localStorage "alm-review-v1": a list of outcomes, each with the pasted table, the
 * plan and the main result). A separate page opened as ../<page>/?review=<outcome id> fills its own boxes from it, runs its
 * own calculation and shows a bar with the way back. Opened without ?review= a page is exactly what it was.
 *
 * Nothing is calculated here. Effects and standard errors are those of AlmAnalyse.toEffects; counts, means and 2x2 tables are
 * the typed cells. Nothing leaves the browser.
 *
 * Store:  list() get(id) save(outcome) remove(id) clear() newId() freeName(name) stored()
 * Make:   outcome({ id, name, text, example, table, det, design, fx, out, plan })
 * Pages:  pagesFor(outcome) -> { groups: [{ title, links: [{ page, label, why, href }] }], held: [..] }
 *         fill(page, outcome, by) -> { set: [[selector, value]], run, panel, note, left, logs, renamed } or null
 * The model of the main result (outcome.model) goes along: a page that has the same choice is set to it, a page that has it
 * only in one of its extra panels gets that panel opened and run, and every other page says what it uses instead.
 * To add a page: one entry in PAGES and this script at the end of its index.html. */
(function (global) {
  "use strict";
  var KEY = "alm-review-v1", EXAMPLE = "example";

  // This script also runs on receiving pages that do not load the analysis engine.
  // Match Analyse my data / DUP_LABEL: case-insensitive labels, without changing the rows sent.
  function repeatedCount(studies) {
    var seen = Object.create(null); studies.forEach(function (s) { seen[String(s.label).toLowerCase()] = true; });
    var n = Object.keys(seen).length;
    return n < studies.length ? studies.length + " effects from " + n + (n === 1 ? " study" : " studies") : undefined;
  }

  // ---------- store ----------
  function read() { try { var e = JSON.parse(global.localStorage.getItem(KEY)); return e && e._schema === KEY && Array.isArray(e.outcomes) ? e.outcomes.filter(function (o) { return o && typeof o.id === "string" && typeof o.text === "string"; }) : []; } catch (x) { return []; } }
  function write(list) { try { global.localStorage.setItem(KEY, JSON.stringify({ _schema: KEY, _savedAt: new Date().toISOString(), outcomes: list })); return true; } catch (x) { return false; } }
  function get(id) { return read().filter(function (o) { return o.id === id; })[0] || null; }
  function save(o) { var l = read(), at = -1; l.forEach(function (x, i) { if (x.id === o.id) at = i; }); if (at < 0) l.push(o); else l[at] = o; return write(l); }
  function remove(id) { return write(read().filter(function (o) { return o.id !== id; })); }
  function clear() { try { global.localStorage.removeItem(KEY); return true; } catch (x) { return false; } }
  function newId() { return "o" + Date.now().toString(36) + Math.floor(Math.random() * 1679616).toString(36); }
  // A name no other outcome has: the GRADE table tells outcomes apart by name.
  function freeName(name, id) {
    var used = read().filter(function (o) { return o.id !== id && o.id !== EXAMPLE; }).map(function (o) { return o.name; }), base = String(name || "").trim(), n;
    if (base && used.indexOf(base) < 0) return base;
    for (n = base ? 2 : 1; ; n++) { var t = base ? base + " (" + n + ")" : "Outcome " + n; if (used.indexOf(t) < 0) return t; }
  }

  // ---------- what one outcome holds ----------
  function clean(s) { return String(s === null || s === undefined ? "" : s).replace(/\s+/g, " ").trim(); }
  function blank(x) { return x === undefined || x === null || /^(|na|n\/a|nan|null|\.|-)$/i.test(String(x).trim()); }
  var CELLS = { binary: ["ev1", "n1", "ev0", "n0"], continuous: ["m1", "sd1", "n1", "m0", "sd0", "n0"], correlation: ["r", "n"], proportion: ["events", "total"], dta: ["tp", "fp", "fn", "tn"] };
  // How the main result was pooled: { common, est, ci: "z" | "hk" | "floor" }, or { own: name } for a method of its own.
  function modelOf(a, main) {
    if (a.model) return a.model; if (!main || !a.plan) return null; if (main.id !== "main") return { own: main.title };
    var p, o; try { p = JSON.parse(a.plan); o = p.items.filter(function (i) { return i.id === "main"; })[0].options; } catch (e) { return null; }
    if (!o || !o.model) return null; if (o.model === "common") return { common: true, est: "FE", ci: "z" };
    return { common: false, est: o.estimator, ci: main.fit && main.fit.hk ? (o.ci === "floor" ? "floor" : "hk") : "z" };
  }
  function outcome(a) {
    var m = a.det.mapping, type = a.det.type, cells = CELLS[type] || [], num = function (x) { return Number(String(x).replace(/,(?=\d{3}(\D|$))/g, "").trim()); };
    var year = a.det.mapping.year, mods = (a.design && a.design.moderators) || [];
    mods.forEach(function (x) { if (x.year && year === undefined) year = x.index; });
    var used = a.fx ? a.fx.studies.map(function (s) { return s.row; }) : a.table.rows.map(function (r, i) { return i + 1; });
    var studies = used.map(function (row, i) {
      var r = a.table.rows[row - 1], s = { row: row, label: clean(a.fx ? a.fx.studies[i].label : m.label !== undefined && r[m.label]) || "Study " + row, by: {} };
      var people = PAIR.indexOf(type) < 0 || cells.length ? undefined : m.n1 !== undefined && m.n0 !== undefined ? num(r[m.n1]) + num(r[m.n0]) : m.total !== undefined ? num(r[m.total]) : m.n !== undefined ? num(r[m.n]) : undefined;
      if (people > 0 && Math.floor(people) === people) s.people = people;
      if (a.fx) { s.est = a.fx.studies[i].yi; s.se = Math.sqrt(a.fx.studies[i].vi); s.zero = !!a.fx.studies[i].zero; }
      cells.forEach(function (c) { if (m[c] !== undefined) s[c] = num(r[m[c]]); });
      if (year !== undefined && !blank(r[year]) && isFinite(num(r[year]))) s.year = num(r[year]);
      mods.forEach(function (x) { if (!blank(r[x.index])) s.by[x.name] = x.kind === "number" ? num(r[x.index]) : clean(r[x.index]); });
      return s;
    }).filter(function (s) { return a.fx || cells.every(function (c) { return s[c] >= 0 && Math.floor(s[c]) === s[c]; }); });
    var o = { id: a.id, name: a.name, text: a.text, type: type, measure: a.fx ? a.fx.measure : type.toUpperCase(), scale: a.fx ? a.fx.scale : null, k: studies.length, studies: studies,
      countText: a.fx ? repeatedCount(studies) : undefined,
      columns: mods.map(function (x) { return { name: x.name, kind: x.kind, year: !!x.year }; }), plan: a.plan || null, savedAt: new Date().toISOString() };
    var main = a.out && a.out.results.filter(function (r) { return r.primary && !r.error; })[0], e = main && main.est && main.est[0];
    o.model = modelOf(a, main);
    if (e && a.fx && isFinite(e.lo) && isFinite(e.hi)) { var b = o.scale === "log" ? Math.exp : function (x) { return x; }; o.result = { est: b(e.mu), lo: b(e.lo), hi: b(e.hi), say: main.say[0] || "" }; }
    return o;
  }

  // ---------- the pages ----------
  var LONG = { OR: "odds ratio", RR: "risk ratio", HR: "hazard ratio", RD: "risk difference", MD: "mean difference", SMD: "standardised mean difference", ratio: "ratio", effect: "effect" };
  var PAIR = ["binary", "continuous", "effect-se", "effect-ci"];
  function pair(o) { return PAIR.indexOf(o.type) >= 0; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function long(o) { return LONG[o.measure] || "effect"; }
  function onScale(o) { return cap(o.scale === "log" ? "log " + long(o) : long(o)); }
  // A study name as a page's box can hold it. A page reads commas in a name (raw: the last columns are the numbers), or takes
  // a name in double quotes (quoted), or can do neither (plain: commas are left out). Names that would then be the same get their row number.
  function named(o, how) {
    var seen = {}, was = {}, sure = function (l) { return how === "quoted" ? l : how === "raw" ? l.replace(/\s*,\s*/g, ", ").replace(/^[#\s]+/, "") : l.replace(/[,;"]+/g, " ").replace(/\s+/g, " ").replace(/^[#\s]+/, "").trim(); };
    var S = o.studies.map(function (s, i) {
      var l = sure(s.label) || "Study " + (s.row || i + 1); if (seen["_" + l] && was["_" + l] !== s.label) l += " (row " + (s.row || i + 1) + ")"; else was["_" + l] = s.label;
      seen["_" + l] = true; return Object.assign({}, s, { label: how === "quoted" && /[,;"#]/.test(l) ? '"' + l.replace(/"/g, '""') + '"' : l, renamed: how === "plain" && l !== s.label });
    });
    return Object.assign({}, o, { studies: S });
  }
  function quoted(x) { return /[",;]/.test(x) ? '"' + String(x).replace(/"/g, '""') + '"' : x; }
  function lines(o, f) { return o.studies.map(function (s) { return f(s).join(", "); }).join("\n"); }
  function les(o) { return lines(o, function (s) { return [s.label, s.est, s.se]; }); }
  function esl(o) { return lines(o, function (s) { return [s.est, s.se, s.label]; }); }
  function apart(o) { return Object.assign({}, o, { studies: o.studies.map(function (s, i) { return o.studies.slice(0, i).some(function (q) { return q.label === s.label; }) ? Object.assign({}, s, { label: s.label + " (row " + (s.row || i + 1) + ")" }) : s; }) }); } // for a page that refuses a name used twice
  // The side publication selection is taken to favour when a page has to be told: that of the common-effect estimate.
  function favoured(o) { return o.studies.reduce(function (t, s) { return t + s.est / (s.se * s.se); }, 0) < 0 ? "negative" : "positive"; }
  function zero(o) { return o.studies.some(function (s) { return s.zero; }); }
  function known(o) { return ["OR", "RR", "RD"].indexOf(o.measure) >= 0 ? o.measure : "OR"; }

  // ---------- the model of the main result, on each page ----------
  var EST = { REML: "REML", DL: "DerSimonian-Laird", PM: "Paule-Mandel", ML: "maximum likelihood", SJ: "Sidik-Jonkman" }, CI = { z: "Wald interval", hk: "Hartung-Knapp interval", floor: "Hartung-Knapp interval, never narrower than Wald" };
  function settings(m) { return m.own ? m.own.charAt(0).toLowerCase() + m.own.slice(1) : m.common ? "common effect" : "random effects, " + EST[m.est] + ", " + CI[m.ci]; }
  function own() { return { say: "This page fits a model of its own, so your settings do not apply here." }; }
  function always(what, est, ci) { return function (m) { return { say: "This page always uses " + what + (m.est === est && m.ci === ci ? ", as you did." : ", so its pooled number can differ.") }; }; }
  function menu(sel, values, z) { // a page with one menu for the model
    return function (m) {
      var v = m.common ? values.FE : values[m.est], w = z ? " Its intervals are Wald intervals" + (m.ci === "z" ? ", as yours." : ", so they can differ from yours.") : "";
      if (v) return { set: [[sel, v]], say: "This page is set to " + (m.common ? "the common-effect model" : EST[m.est]) + ", as you chose." + w };
      v = values.REML ? "REML" : "DL"; return { set: [[sel, values[v]]], say: "This page does not have " + (m.common ? "a common-effect model" : m.own ? "that method" : EST[m.est]) + ", so it uses " + EST[v] + " and its pooled number can differ." + (m.ci === "z" || !z ? "" : w) };
    };
  }
  function ten(o) { return o.k >= 10; }

  var RESULT = "Look closer at the result", SMALL = "Are small or unpublished studies a problem?", WHY = "What explains the differences?", COUNTS = "Work from the counts", BAYES = "Bayesian versions", ENOUGH = "Is there enough evidence?", FINISH = "Judge the evidence", OWN = "The page made for these data";
  var PAGES = {
    "forest-plot": { names: "raw", model: function (m) {
        if (m.common) return { say: "The plot shows a common-effect and a random-effects diamond. Yours is the common-effect one." };
        if (m.est === "PM" && m.ci === "floor") return { say: "The random-effects diamond uses your settings." };
        if (m.own) return own(m);
        return { panel: { id: "fpo-panel", set: [["#fpo-method", m.est], ["#fpo-ci", { z: "classic", hk: "HK", floor: "HK-se" }[m.ci]]], tick: "#fpo-draw", run: "#fpo-run", done: "#fpo-summary", link: "Go to the plot with your settings" }, say: "The first plot always uses Paule-Mandel and a Hartung-Knapp interval, never narrower than Wald. A second plot below it uses your settings." };
      }, label: "Forest plot", group: RESULT, why: "Every study and the pooled result, with the full set of drawing options.", when: pair,
      fill: function (o) { return { set: [["#f-title", o.name], ["#f-effect", o.scale === "log" ? cap(long(o)) : onScale(o)], ["#f-measure", LONG[o.measure] && o.measure.length < 4 ? o.measure : ""], ["#f-scale", o.scale === "log" ? "exp" : "linear"], ["#f-null", "0"], ["#f-data", les(o)]], logs: true }; } },
    "heterogeneity": { names: "raw", model: function (m) {
        var v = !m.common && !m.own; return { set: [["#f-tau2", v ? m.est.toLowerCase() : "reml"]], say: v ? "This page is set to " + EST[m.est] + ", as you chose. It shows a Wald interval and a Hartung-Knapp interval that is never narrower than Wald" + (m.ci === "hk" ? ", so that one can be wider than yours." : ".") : "This page measures how much the studies differ, so it always uses random effects (here REML) and its pooled number can differ." };
      }, label: "Heterogeneity", group: RESULT, why: "How much the studies disagree, and which ones cause it.", when: pair,
      fill: function (o) { return { set: [["#f-grade-scale", o.scale === "log" ? "ratio" : "linear"], ["#f-data", les(o)]], run: "#btn-run", logs: true }; } },
    "assumption-sliders": { names: "raw", model: function (m) {
        var tail = " The clinical threshold (0.2) is only a placeholder: type your own, on the analysis scale.";
        if (m.own) return { say: own().say + tail };
        if (m.common) return { say: "This page does not have a common-effect model, so it uses REML and its pooled number can differ." + tail };
        return { set: [["#method", m.est], ["#hk", { z: "0", hk: "1", floor: "2" }[m.ci]]], say: "This page is set to " + EST[m.est] + " and a " + CI[m.ci] + ", as you chose. Some cards use another reference model and say so." + tail };
      }, label: "Assumption sliders", group: RESULT, why: "What if an assumption is wrong? Where does the conclusion tip?", when: pair,
      fill: function (o) { return { set: [["#favor", favoured(o)], ["#data", "study,yi,sei\n" + lines(o, function (s) { return ["\"" + String(s.label).replace(/"/g, "\"\"") + "\"", s.est, s.se]; })]], run: "#load", logs: true }; } },
    "influence": { names: "quoted", model: function (m) {
        if (m.own) return own(m); var w = m.ci === "z" ? "" : " Its intervals are Wald intervals, so they can differ from yours.";
        if (m.est === "REML") return { say: "This page uses REML, as you chose." + w };
        return { panel: { id: "infest-panel", set: [["#infest-method", m.common ? "EE" : m.est]], run: "#infest-run", done: "#infest-table tbody tr", link: "Go to the table with your model" }, say: "The first tables always use REML. A table below them uses your model (" + (m.common ? "common effect" : EST[m.est]) + ")." + w };
      }, label: "Influence", group: RESULT, why: "Whether one study drives the result.", when: function (o) { return pair(o) && o.k >= 3; },
      fill: function (o) { return { set: [["#src", esl(o)]], run: "#btn-run", logs: true }; } },
    "gosh": { names: "plain", model: menu("#model", { FE: "FE", DL: "DL" }), label: "GOSH plot", group: RESULT, why: "The pooled result in every possible subset of the studies.", when: function (o) { return pair(o) && o.k >= 4; },
      fill: function (o) { return { set: [["#src", esl(o)]], run: "#btn-run", logs: true }; } },
    "funnel-plot": { names: "raw", model: function (m) { return { say: "The centre line is the common-effect estimate" + (m.common ? ", as you chose." : ", so it can differ from your pooled result.") }; }, label: "Funnel plot", group: SMALL, why: "Small-study effects, drawn.", when: pair, hold: ten,
      fill: function (o) { return { set: [["#f-title", o.name], ["#f-effect", onScale(o)], ["#f-null", "0"], ["#f-data", les(o)]], logs: true }; } },
    "pubbias-tests": { model: own, label: "Publication-bias tests", group: SMALL, why: "Egger, Begg, Peters and other tests side by side.", when: pair, hold: ten,
      fill: function (o) {
        var b = o.type === "binary" && o.measure === "OR";
        return { set: [["#format", b ? "binary" : "te-se"], ["#src", b ? lines(o, function (s) { return [s.ev1, s.n1, s.ev0, s.n0]; }) : lines(o, function (s) { return [s.est, s.se]; })]], run: "#btn-run", logs: true };
      } },
    "limit-ma": { names: "quoted", model: own, label: "Limit meta-analysis", group: SMALL, why: "The result adjusted for small-study effects.", when: pair, hold: ten,
      fill: function (o) { return { set: [["#src", esl(o)]], run: "#btn-run", logs: true }; } },
    "copas": { model: function (m) { var d = m.est === "DL"; return { set: [["#opt-tau", d ? "DL" : "REML"]], say: "This page fits a model of its own. The ordinary random-effects result beside it uses " + (d ? "DerSimonian-Laird" : "REML") + (m.est === "REML" || d ? ", as you chose." : ", not your settings.") }; }, label: "Copas selection model", group: SMALL, why: "How the result changes if some studies stayed unpublished.", when: pair, hold: ten,
      fill: function (o) { return { set: [["#opt-title", o.name], ["#src", lines(o, function (s) { return [s.est, s.se]; })]], run: "#btn-run", logs: true }; } },
    "pet-peese": { names: "quoted", model: own, label: "PET-PEESE", group: SMALL, why: "The result extrapolated to a very large study.", when: pair, hold: ten,
      fill: function (o) { return { set: [["#src", esl(o)]], run: "#btn-run", logs: true }; } },
    "meta-regression": { names: "quoted", model: function (m) { return { say: "This page always uses Paule-Mandel with a Knapp-Hartung interval" + (m.est === "PM" ? "." : ", not your " + (m.common ? "common-effect model" : m.own ? "method" : EST[m.est]) + ", so its numbers can differ.") }; }, label: "Meta-regression", group: WHY, why: "Whether the effect changes with a number you recorded.", when: pair, by: function (c) { return c.kind === "number"; },
      fill: function (o, by) {
        var s = o.studies.filter(function (x) { return isFinite(x.by[by]) && x.by[by] !== null && x.by[by] !== undefined; });
        return { set: [["#f-title", o.name], ["#f-modlabel", by], ["#f-effectlabel", onScale(o)], ["#f-data", s.map(function (x) { return [x.label, x.est, x.se, x.by[by]].join(", "); }).join("\n")]], run: "#btn-run", left: o.k - s.length, logs: true };
      } },
    "cumulative-subgroup": { names: "quoted", model: function (m) {
        if (m.own) return own(m);
        return { panel: { id: "sgt-panel", set: [["#sgt-method", m.common ? "EE" : m.est], ["#sgt-tau", "common"], ["#sgt-ci", m.ci === "z" ? "classic" : "HK"]], run: "#sgt-run", done: "#sgt-groups", link: "Go to the table with your settings" }, say: "The first view always uses Paule-Mandel in each group and Wald intervals. A table below it uses your settings" + (m.ci === "floor" ? ", except that its Hartung-Knapp intervals can be narrower than Wald." : ".") };
      }, label: "Subgroups", group: WHY, why: "The result in each group.", when: pair, by: function (c) { return c.kind === "group"; },
      fill: function (o, by) {
        var s = o.studies.filter(function (x) { return !blank(x.by[by]); });
        return { set: [["#f-title", o.name + " by " + by], ["#f-view", "subgroup"], ["#f-data", "label,est,se,year,group\n" + s.map(function (x) { return [x.label, x.est, x.se, x.year === undefined ? "" : x.year, quoted(x.by[by])].join(","); }).join("\n")]], left: o.k - s.length, logs: true };
      } },
    "HTA": { model: function (m) {
        if (m.own) return { say: "The interval of your main result comes from a method of its own; this page backs a standard error out of that interval, as typed." };
        return { set: [["#pm-ci", m.ci === "z" ? "z" : "hk"]], say: "The interval type is set to " + (m.ci === "z" ? "Wald" : "Hartung-Knapp") + ", as in your main result. The probabilistic run uses the standard error implied by that interval." };
      }, label: "Cost-effectiveness model", group: "Weigh cost and benefit", why: "Put the pooled ratio into a simple two-strategy model: cost per QALY, uncertainty, value of information.",
      when: function (o) { return pair(o) && o.scale === "log" && ["HR", "RR", "OR"].indexOf(o.measure) >= 0 && !!o.result && o.result.est > 0 && o.result.lo > 0 && o.result.hi > o.result.lo; },
      fill: function (o) { return { set: [["#pm-measure", o.measure], ["#pm-ratio", String(o.result.est)], ["#pm-lo", String(o.result.lo)], ["#pm-hi", String(o.result.hi)], ["#pm-k", String(o.k)]], run: "#pm-run", note: "The model needs the outcome to be an event to avoid. Answer \"What does the ratio count?\" and press Run model; a ratio for a good outcome (response, survival) has to be turned round first. The ratio must compare the new treatment with the comparator, in that order. Baseline risk, costs and utilities on this page are placeholders." }; } },
    "mh-peto": { names: "quoted", model: function () { return null; }, label: "Mantel-Haenszel and Peto", group: COUNTS, why: "Pools the counts directly, without 0.5 added to empty cells.", when: function (o) { return o.type === "binary"; },
      fill: function (o) { return { set: [["#measure", known(o)], ["#src", lines(o, function (s) { return [s.label, s.ev1, s.n1, s.ev0, s.n0]; })]], run: "#btn-run", note: "This page pools the counts with other methods, so its number is not meant to equal your plan's." }; } },
    "exact-rare-events": { names: "quoted", model: function () { return null; }, label: "Exact method for rare events", group: COUNTS, why: "For studies with no events in a group.", when: function (o) { return o.type === "binary" && zero(o); },
      fill: function (o) { return { set: [["#f-data", "study,x,n,y,m\n" + apart(o).studies.map(function (s) { return [s.label, s.ev1, s.n1, s.ev0, s.n0].join(","); }).join("\n")]], run: "#btn-run", note: "This page gives odds ratios by an exact method, so its number is not meant to equal your plan's." }; } },
    "fragility": { names: "quoted", model: always("DerSimonian-Laird and a Wald interval", "DL", "z"), label: "Fragility index", group: COUNTS, why: "How many events would have to change to change the conclusion.", when: function (o) { return o.type === "binary"; },
      fill: function (o) { return { set: [["#measure", known(o)], ["#data", lines(o, function (s) { return [s.ev1, s.n1, s.ev0, s.n0, s.label]; })]], run: "#btn-run" }; } },
    "bayesian-ma": { names: "raw", model: own, label: "Bayesian meta-analysis", group: BAYES, why: "A posterior and the chance of a useful effect.", when: pair,
      fill: function (o) { return { set: [["#f-data", les(o)]], note: "The prior (mean 0, SD 1) is this page's starting value. Set your own.", logs: true }; } },
    "bma-tau-priors": { names: "plain", model: own, label: "Priors for heterogeneity", group: BAYES, why: "Averages over several priors, for few studies.", when: function (o) { return pair(o) && o.k < 10; },
      fill: function (o) { return { set: [["#src", lines(o, function (s) { return [s.label, s.est, s.se * s.se]; })]], run: "#btn-run", logs: true }; } },
    "tsa": { names: "raw", model: menu("#f-model", { FE: "FE", DL: "DL" }), label: "Trial sequential analysis", group: ENOUGH, why: "Whether more trials are needed.", when: function (o) { return pair(o) && ["OR", "RR", "HR", "MD", "SMD"].indexOf(o.measure) >= 0; },
      fill: function (o) {
        var y = o.studies.every(function (s) { return s.year !== undefined; }), p = Object.assign({}, o, { studies: y ? o.studies.slice().sort(function (a, b) { return a.year - b.year; }) : o.studies });
        return { set: [["#f-title", o.name], ["#f-data", les(p)]], note: "Set the target effect for your question: 0.20 is only this page's starting value." + (y ? "" : " Studies are in the order of your table; this analysis needs them oldest first."), logs: true };
      } },
    "correlation-ma": { names: "raw", model: menu("#f-method", { FE: "FE", REML: "REML", PM: "PM", DL: "DL" }, true), label: "Correlation meta-analysis", group: OWN, why: "Corrections for reliability, moderators and more.", when: function (o) { return o.type === "correlation"; },
      fill: function (o) { return { set: [["#f-data", lines(o, function (s) { return [s.label, s.r, s.n]; })]] }; } },
    "proportion-ma": { names: "quoted", model: menu("#tau-est", { FE: "FE", REML: "REML", PM: "PM", DL: "DL", ML: "ML" }, true), label: "Proportion meta-analysis", group: OWN, why: "Other transformations and a binomial model.", when: function (o) { return o.type === "proportion"; },
      fill: function (o) { return { set: [["#trans", "logit"], ["#src", lines(o, function (s) { return [s.events, s.total, s.label]; })]], run: "#btn-run" }; } },
    "dta-sroc": { names: "raw", label: "Diagnostic accuracy: SROC", group: OWN, why: "The summary ROC curve, Fagan and Deeks plots.", when: function (o) { return o.type === "dta"; }, fill: dta },
    "hsroc": { names: "raw", label: "Diagnostic accuracy: HSROC", group: OWN, why: "The hierarchical model with its curve.", when: function (o) { return o.type === "dta"; }, fill: dta },
    "rob": { label: "Risk of bias", group: FINISH, why: "Your study names are listed, ready to judge.", when: function (o) { return o.type !== "network" && o.type !== "dose-response"; },
      fill: function (o) { return { lend: ["ma-studies-v1", "MaStudies", o.studies.map(function (s) { return { label: s.label, est: isFinite(s.est) ? s.est : 0, se: isFinite(s.se) ? s.se : 1 }; })], run: "#btn-from-bus", note: "Studies already listed here keep their judgements." }; } },
    "etd": { label: "Evidence to Decision table", group: FINISH, why: "Your pooled results become outcome rows with absolute effects per 1,000; the panel judges the rest.", when: function (o) { return pair(o) && !!o.result; },
      fill: function (o) {
        var all = o.id === EXAMPLE ? [o] : read().filter(function (x) { return x.id !== EXAMPLE && x.result && pair(x); });
        var rows = all.map(function (x) { var r = { pointEstimate: x.result.est, ciLo: x.result.lo, ciHi: x.result.hi, scale: x.scale === "log" ? "ratio" : "linear", k: x.k, label: x.name }; if (LONG[x.measure] && x.measure.length < 4) r.measure = x.measure; return r; });
        return { lend: ["ma-pooled-v1", "MaPooled", rows], run: "#btn-load-pooled", note: (all.length > 1 ? "All " + all.length + " outcomes you have run are loaded. " : "") + "Set whether each event is good or bad, and the baseline risk, before reading the per-1,000 figures." };
      } },
    "grade-sof": { label: "GRADE summary of findings", group: FINISH, why: "Your main result goes into the table; you judge the certainty.", when: function (o) { return pair(o) && !!o.result; },
      fill: function (o) {
        var all = o.id === EXAMPLE ? [o] : read().filter(function (x) { return x.id !== EXAMPLE && x.result && pair(x); });
        var none = [], rows = all.map(function (x) {
          var n = x.studies.reduce(function (t, s) { return t + (x.type === "binary" || x.type === "continuous" ? s.n1 + s.n0 : s.people === undefined ? NaN : s.people); }, 0), r = { pointEstimate: x.result.est, ciLo: x.result.lo, ciHi: x.result.hi, scale: x.scale === "log" ? "ratio" : "linear", k: x.k, label: x.name };
          if (n > 0) r.nTotal = n; else none.push(x); if (LONG[x.measure] && x.measure.length < 4) r.measure = x.measure; return r;
        });
        return { lend: ["ma-pooled-v1", "MaPooled", rows], run: "#btn-load-pooled", note: (all.length > 1 ? "All " + all.length + " outcomes you have run are in the table. " : "") + (none.length ? "The number of people is not known" + (all.length > 1 ? " for " + none.map(function (x) { return x.name; }).join(", ") : "") + ", because the table " + (none.some(function (x) { return x.studies.some(function (s) { return s.people !== undefined; }); }) ? "gives it for only some studies" : "has no column for it") + ". Type it in here. " : "") + "Judgements already made here are kept." };
      } }
  };
  function dta(o) { return { set: [["#f-title", o.name], ["#f-method", "reml"], ["#f-data", lines(o, function (s) { return [s.label, s.tp, s.fp, s.fn, s.tn]; })]], run: "#btn-run" }; }

  function pagesFor(o) {
    var groups = [], at = {}, held = [];
    Object.keys(PAGES).forEach(function (id) {
      var p = PAGES[id]; if (!p.when(o)) return; if (p.hold && !p.hold(o)) { held.push(p.label); return; }
      var cols = p.by ? o.columns.filter(p.by) : [null]; if (!cols.length) return;
      if (!at[p.group]) { at[p.group] = { title: p.group, links: [] }; groups.push(at[p.group]); }
      cols.forEach(function (c) { at[p.group].links.push({ page: id, label: p.label + (c ? " by " + c.name : ""), why: p.why, href: "../" + id + "/?review=" + encodeURIComponent(o.id) + (c ? "&by=" + encodeURIComponent(c.name) : "") }); });
    });
    return { groups: groups, held: held };
  }
  function told(o) { var f = function (x) { return Math.abs(x) >= 0.001 || x === 0 ? x.toFixed(3) : x.toPrecision(2); }, r = o.result; return (LONG[o.measure] && o.measure.length < 4 ? o.measure + " " : "") + f(r.est) + " (" + f(r.lo) + " to " + f(r.hi) + ")"; }
  function fill(page, o, by) { var p = Object.prototype.hasOwnProperty.call(PAGES, page) && PAGES[page]; if (!p || !p.when(o)) return null; if (p.by && !o.columns.some(function (c) { return p.by(c) && c.name === by; })) return null;
    var q = p.names ? named(o, p.names) : o, f = p.fill(q, by), m = p.model && o.model ? p.model(o.model) : null; f.renamed = q.studies.some(function (s) { return s.renamed; });
    if (pair(o) && repeatedCount(o.studies)) {
      var used = f.left ? o.studies.filter(function (s) { return page === "meta-regression" ? isFinite(s.by[by]) && s.by[by] !== null && s.by[by] !== undefined : !blank(s.by[by]); }) : o.studies;
      f.countText = repeatedCount(used) || used.length + (used.length === 1 ? " study" : " studies");
      f.effectRows = true;
    }
    if (m) { f.set = (m.set || []).concat(f.set); f.panel = m.panel; f.model = "Your main result: " + settings(o.model) + (pair(o) && o.result ? ", " + told(o) : "") + ". " + m.say; }
    else if (p.model && !o.model) f.model = "Save this outcome again on the page Analyse my data to bring its model along; the settings here are this page's own.";
    return f;
  }

  // ---------- on a separate page ----------
  function say(node, ev) { node.dispatchEvent(new Event(ev, { bubbles: true })); }
  function put(d, sel, value) { var n = d.querySelector(sel); if (!n) return null; if (n.tagName === "SELECT" && !Array.prototype.some.call(n.options, function (q) { return q.value === value; })) return n; n.value = value; if (n.tagName !== "SELECT") say(n, "input"); say(n, "change"); return n; }
  // Lends the shared data to the page's own "load" button, then puts back what other tools had shared.
  function lend(l, press) { var s = global.localStorage, was = s.getItem(l[0]); try { global[l[1]].write(l[2]); press(); } finally { if (was === null) s.removeItem(l[0]); else s.setItem(l[0], was); } }
  // Opens one of the page's own extra panels, sets it and runs it. The page draws its first result a little later than its boxes
  // are filled and then clears the panel, so the panel is run again until its result stays.
  function runPanel(d, p, tries, kept) {
    var box = d.getElementById(p.id), b, t; if (!box || tries > 20) return; if (box.tagName === "DETAILS") box.open = true;
    b = d.querySelector(p.run); t = d.querySelector(p.done); if (b && t && !t.hidden) kept++; else kept = 0;
    if (b && !kept) { p.set.forEach(function (s) { put(d, s[0], s[1]); }); if (p.tick && !d.querySelector(p.tick).checked) d.querySelector(p.tick).click(); b.click(); }
    if (kept < 3) setTimeout(function () { runPanel(d, p, tries + 1, kept); }, 250);
  }
  function receive(page) {
    var d = global.document, q = new URLSearchParams(global.location.search), id = q.get("review"); if (!id) return false;
    var o = get(id), f = o && fill(page, o, q.get("by")), bar = d.createElement("div"), text = d.createElement("p"), row = d.createElement("p"), back = d.createElement("a"), before = null, box = null;
    function press() { var b = f.run && d.querySelector(f.run); if (b) b.click(); }
    bar.id = "alm-review-bar"; bar.setAttribute("role", "region"); bar.setAttribute("aria-label", "Your review");
    bar.style.cssText = "margin:.75rem clamp(1rem,3vw,3rem);padding:.6rem .9rem;border:1px solid var(--border-strong,#7a8294);border-left:4px solid var(--accent,#2c5e8a);border-radius:6px;background:var(--panel,#fff);color:var(--ink,#15181d);font:.92rem/1.45 system-ui,sans-serif;overflow-wrap:anywhere";
    text.style.cssText = "margin:0 0 .3rem;max-width:none"; row.style.cssText = "margin:0;display:flex;flex-wrap:wrap;gap:.4rem 1rem;align-items:center;max-width:none";
    back.href = "../analyse-my-data/" + (o ? "?review=" + encodeURIComponent(id) : ""); back.textContent = "Back to your review"; back.style.cssText = "color:var(--accent,#2c5e8a);font-weight:600;padding:.25rem 0"; row.appendChild(back);
    if (!f) text.textContent = o ? "This page cannot use the data of \"" + o.name + "\". It shows its own example." : "This outcome is not in this browser any more, so the page shows its own example. Open your review and paste the data again.";
    else {
      (f.set || []).forEach(function (s) { var n = d.querySelector(s[0]); if (n && n.tagName === "TEXTAREA") { box = n; before = n.value !== n.defaultValue && n.value !== s[1] && n.value.trim() ? n.value : null; } put(d, s[0], s[1]); });
      if (f.lend) lend(f.lend, press); else press();
      text.textContent = "Loaded from your review: " + o.name + ", " + (f.countText || (o.k - (f.left || 0)) + " studies") + "." + (f.left ? " " + f.left + (f.effectRows ? (f.left === 1 ? " effect row has" : " effect rows have") : (f.left === 1 ? " study has" : " studies have")) + " no value in this column and " + (f.left === 1 ? "is" : "are") + " left out." : "") + (f.logs && o.scale === "log" ? " Effects here are " + onScale(o).toLowerCase() + "s: 0 means no difference." : "") + (f.renamed ? " Commas and quotation marks are left out of study names here, because this page splits lines at them." : "") + (f.model ? " " + f.model : "") + (f.note ? " " + f.note : "") + (f.lend ? "" : " Changes made here stay on this page.");
      if (f.panel) { var go = d.createElement("a"); go.id = "alm-review-panel"; go.href = "#" + f.panel.id; go.textContent = f.panel.link; go.style.cssText = back.style.cssText; row.appendChild(go); runPanel(d, f.panel, 0, 0); }
      if (before !== null) {
        var b = d.createElement("button"); b.type = "button"; b.id = "alm-review-undo"; b.textContent = "Put back what this page had before"; b.style.cssText = "font:inherit;min-height:2rem;padding:.2rem .6rem;border:1px solid var(--border-strong,#7a8294);border-radius:6px;background:transparent;color:inherit;cursor:pointer;box-shadow:none";
        b.addEventListener("click", function () { box.value = before; say(box, "input"); say(box, "change"); press(); text.textContent = "The earlier data are back in the box. Other settings may still be those of the review."; b.remove(); }); row.appendChild(b);
      }
    }
    bar.appendChild(text); bar.appendChild(row);
    var h = d.querySelector("body > header"); if (h) h.insertAdjacentElement("afterend", bar); else d.body.insertBefore(bar, d.body.firstChild);
    return !!f;
  }

  var api = { KEY: KEY, EXAMPLE: EXAMPLE, PAGES: PAGES, list: read, get: get, save: save, remove: remove, clear: clear, newId: newId, freeName: freeName, outcome: outcome, pagesFor: pagesFor, fill: fill, receive: receive };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  global.AlmReview = api;
  var me = document.currentScript && document.currentScript.getAttribute("data-page");
  if (me) { if (document.readyState === "complete") receive(me); else global.addEventListener("load", function () { setTimeout(function () { receive(me); }, 0); }); }
})(typeof window !== "undefined" ? window : globalThis);
