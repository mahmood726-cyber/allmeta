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
 *         fill(page, outcome, by) -> { set: [[selector, value]], run, note, left, logs } or null
 * To add a page: one entry in PAGES and this script at the end of its index.html. */
(function (global) {
  "use strict";
  var KEY = "alm-review-v1", EXAMPLE = "example";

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
  function clean(s) { return String(s === null || s === undefined ? "" : s).replace(/[,;"\t\r\n]+/g, " ").replace(/\s+/g, " ").replace(/^[\s#]+/, "").trim(); } // the pages split a line at these characters
  function blank(x) { return x === undefined || x === null || /^(|na|n\/a|nan|null|\.|-)$/i.test(String(x).trim()); }
  var CELLS = { binary: ["ev1", "n1", "ev0", "n0"], continuous: ["m1", "sd1", "n1", "m0", "sd0", "n0"], correlation: ["r", "n"], proportion: ["events", "total"], dta: ["tp", "fp", "fn", "tn"] };
  function outcome(a) {
    var m = a.det.mapping, type = a.det.type, cells = CELLS[type] || [], num = function (x) { return Number(String(x).replace(/,(?=\d{3}(\D|$))/g, "").trim()); };
    var year = a.det.mapping.year, mods = (a.design && a.design.moderators) || [];
    mods.forEach(function (x) { if (x.year && year === undefined) year = x.index; });
    var used = a.fx ? a.fx.studies.map(function (s) { return s.row; }) : a.table.rows.map(function (r, i) { return i + 1; });
    var studies = used.map(function (row, i) {
      var r = a.table.rows[row - 1], s = { label: clean(a.fx ? a.fx.studies[i].label : m.label !== undefined && r[m.label]) || "Study " + row, by: {} };
      if (a.fx) { s.est = a.fx.studies[i].yi; s.se = Math.sqrt(a.fx.studies[i].vi); s.zero = !!a.fx.studies[i].zero; }
      cells.forEach(function (c) { if (m[c] !== undefined) s[c] = num(r[m[c]]); });
      if (year !== undefined && !blank(r[year]) && isFinite(num(r[year]))) s.year = num(r[year]);
      mods.forEach(function (x) { if (!blank(r[x.index])) s.by[x.name] = x.kind === "number" ? num(r[x.index]) : clean(r[x.index]); });
      return s;
    }).filter(function (s) { return a.fx || cells.every(function (c) { return s[c] >= 0 && Math.floor(s[c]) === s[c]; }); });
    var o = { id: a.id, name: a.name, text: a.text, type: type, measure: a.fx ? a.fx.measure : type.toUpperCase(), scale: a.fx ? a.fx.scale : null, k: studies.length, studies: studies,
      columns: mods.map(function (x) { return { name: x.name, kind: x.kind, year: !!x.year }; }), plan: a.plan || null, savedAt: new Date().toISOString() };
    var main = a.out && a.out.results.filter(function (r) { return r.primary && !r.error; })[0], e = main && main.est && main.est[0];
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
  function lines(o, f) { return o.studies.map(function (s) { return f(s).join(", "); }).join("\n"); }
  function les(o) { return lines(o, function (s) { return [s.label, s.est, s.se]; }); }
  function esl(o) { return lines(o, function (s) { return [s.est, s.se, s.label]; }); }
  function apart(o, i) { var l = o.studies[i].label, n = o.studies.slice(0, i).filter(function (s) { return s.label === l; }).length; return n ? l + " (row " + (i + 1) + ")" : l; } // for a page that refuses a name used twice
  function zero(o) { return o.studies.some(function (s) { return s.zero; }); }
  function known(o) { return ["OR", "RR", "RD"].indexOf(o.measure) >= 0 ? o.measure : "OR"; }
  var TAU = "This page has its own setting for the between-study variance, so its pooled number can differ slightly from your plan.";
  function ten(o) { return o.k >= 10; }

  var RESULT = "Look closer at the result", SMALL = "Are small or unpublished studies a problem?", WHY = "What explains the differences?", COUNTS = "Work from the counts", BAYES = "Bayesian versions", ENOUGH = "Is there enough evidence?", FINISH = "Judge the evidence", OWN = "The page made for these data";
  var PAGES = {
    "forest-plot": { label: "Forest plot", group: RESULT, why: "Every study and the pooled result, with the full set of drawing options.", when: pair,
      fill: function (o) { return { set: [["#f-title", o.name], ["#f-effect", o.scale === "log" ? cap(long(o)) : onScale(o)], ["#f-measure", LONG[o.measure] && o.measure.length < 4 ? o.measure : ""], ["#f-scale", o.scale === "log" ? "exp" : "linear"], ["#f-null", "0"], ["#f-data", les(o)]], note: TAU, logs: true }; } },
    "heterogeneity": { label: "Heterogeneity", group: RESULT, why: "How much the studies disagree, and which ones cause it.", when: pair,
      fill: function (o) { return { set: [["#f-tau2", "reml"], ["#f-grade-scale", o.scale === "log" ? "ratio" : "linear"], ["#f-data", les(o)]], run: "#btn-run", logs: true }; } },
    "influence": { label: "Influence", group: RESULT, why: "Whether one study drives the result.", when: function (o) { return pair(o) && o.k >= 3; },
      fill: function (o) { return { set: [["#src", esl(o)]], run: "#btn-run", note: TAU, logs: true }; } },
    "gosh": { label: "GOSH plot", group: RESULT, why: "The pooled result in every possible subset of the studies.", when: function (o) { return pair(o) && o.k >= 4; },
      fill: function (o) { return { set: [["#model", "DL"], ["#src", esl(o)]], run: "#btn-run", note: TAU, logs: true }; } },
    "funnel-plot": { label: "Funnel plot", group: SMALL, why: "Small-study effects, drawn.", when: pair, hold: ten,
      fill: function (o) { return { set: [["#f-title", o.name], ["#f-effect", onScale(o)], ["#f-null", "0"], ["#f-data", les(o)]], logs: true }; } },
    "pubbias-tests": { label: "Publication-bias tests", group: SMALL, why: "Egger, Begg, Peters and other tests side by side.", when: pair, hold: ten,
      fill: function (o) {
        var b = o.type === "binary" && o.measure === "OR";
        return { set: [["#format", b ? "binary" : "te-se"], ["#src", b ? lines(o, function (s) { return [s.ev1, s.n1, s.ev0, s.n0]; }) : lines(o, function (s) { return [s.est, s.se]; })]], run: "#btn-run", logs: true };
      } },
    "limit-ma": { label: "Limit meta-analysis", group: SMALL, why: "The result adjusted for small-study effects.", when: pair, hold: ten,
      fill: function (o) { return { set: [["#src", esl(o)]], run: "#btn-run", logs: true }; } },
    "copas": { label: "Copas selection model", group: SMALL, why: "How the result changes if some studies stayed unpublished.", when: pair, hold: ten,
      fill: function (o) { return { set: [["#opt-title", o.name], ["#src", lines(o, function (s) { return [s.est, s.se]; })]], run: "#btn-run", logs: true }; } },
    "pet-peese": { label: "PET-PEESE", group: SMALL, why: "The result extrapolated to a very large study.", when: pair, hold: ten,
      fill: function (o) { return { set: [["#src", esl(o)]], run: "#btn-run", logs: true }; } },
    "meta-regression": { label: "Meta-regression", group: WHY, why: "Whether the effect changes with a number you recorded.", when: pair, by: function (c) { return c.kind === "number"; },
      fill: function (o, by) {
        var s = o.studies.filter(function (x) { return isFinite(x.by[by]) && x.by[by] !== null && x.by[by] !== undefined; });
        return { set: [["#f-title", o.name], ["#f-modlabel", by], ["#f-effectlabel", onScale(o)], ["#f-data", s.map(function (x) { return [x.label, x.est, x.se, x.by[by]].join(", "); }).join("\n")]], run: "#btn-run", left: o.k - s.length, logs: true };
      } },
    "cumulative-subgroup": { label: "Subgroups", group: WHY, why: "The result in each group.", when: pair, by: function (c) { return c.kind === "group"; },
      fill: function (o, by) {
        var s = o.studies.filter(function (x) { return !blank(x.by[by]); });
        return { set: [["#f-title", o.name + " by " + by], ["#f-view", "subgroup"], ["#f-data", "label,est,se,year,group\n" + s.map(function (x) { return [x.label, x.est, x.se, x.year === undefined ? "" : x.year, x.by[by]].join(","); }).join("\n")]], left: o.k - s.length, note: TAU, logs: true };
      } },
    "mh-peto": { label: "Mantel-Haenszel and Peto", group: COUNTS, why: "Pools the counts directly, without 0.5 added to empty cells.", when: function (o) { return o.type === "binary"; },
      fill: function (o) { return { set: [["#measure", known(o)], ["#src", lines(o, function (s) { return [s.label, s.ev1, s.n1, s.ev0, s.n0]; })]], run: "#btn-run", note: "This page pools the counts with other methods, so its number is not meant to equal your plan's." }; } },
    "exact-rare-events": { label: "Exact method for rare events", group: COUNTS, why: "For studies with no events in a group.", when: function (o) { return o.type === "binary" && zero(o); },
      fill: function (o) { return { set: [["#f-data", "study,x,n,y,m\n" + o.studies.map(function (s, i) { return [apart(o, i), s.ev1, s.n1, s.ev0, s.n0].join(","); }).join("\n")]], run: "#btn-run", note: "This page gives odds ratios by an exact method, so its number is not meant to equal your plan's." }; } },
    "fragility": { label: "Fragility index", group: COUNTS, why: "How many events would have to change to change the conclusion.", when: function (o) { return o.type === "binary"; },
      fill: function (o) { return { set: [["#measure", known(o)], ["#data", lines(o, function (s) { return [s.ev1, s.n1, s.ev0, s.n0, s.label]; })]], run: "#btn-run", note: TAU }; } },
    "bayesian-ma": { label: "Bayesian meta-analysis", group: BAYES, why: "A posterior and the chance of a useful effect.", when: pair,
      fill: function (o) { return { set: [["#f-data", les(o)]], note: "The prior (mean 0, SD 1) is this page's starting value. Set your own.", logs: true }; } },
    "bma-tau-priors": { label: "Priors for heterogeneity", group: BAYES, why: "Averages over several priors, for few studies.", when: function (o) { return pair(o) && o.k < 10; },
      fill: function (o) { return { set: [["#src", lines(o, function (s) { return [s.label, s.est, s.se * s.se]; })]], run: "#btn-run", logs: true }; } },
    "tsa": { label: "Trial sequential analysis", group: ENOUGH, why: "Whether more trials are needed.", when: function (o) { return pair(o) && ["OR", "RR", "HR", "MD", "SMD"].indexOf(o.measure) >= 0; },
      fill: function (o) {
        var y = o.studies.every(function (s) { return s.year !== undefined; }), p = Object.assign({}, o, { studies: y ? o.studies.slice().sort(function (a, b) { return a.year - b.year; }) : o.studies });
        return { set: [["#f-title", o.name], ["#f-data", les(p)]], note: "Set the target effect for your question: 0.20 is only this page's starting value." + (y ? "" : " Studies are in the order of your table; this analysis needs them oldest first."), logs: true };
      } },
    "correlation-ma": { label: "Correlation meta-analysis", group: OWN, why: "Corrections for reliability, moderators and more.", when: function (o) { return o.type === "correlation"; },
      fill: function (o) { return { set: [["#f-method", "REML"], ["#f-data", lines(o, function (s) { return [s.label, s.r, s.n]; })]] }; } },
    "proportion-ma": { label: "Proportion meta-analysis", group: OWN, why: "Other transformations and a binomial model.", when: function (o) { return o.type === "proportion"; },
      fill: function (o) { return { set: [["#trans", "logit"], ["#tau-est", "REML"], ["#src", lines(o, function (s) { return [s.events, s.total, s.label]; })]], run: "#btn-run" }; } },
    "dta-sroc": { label: "Diagnostic accuracy: SROC", group: OWN, why: "The summary ROC curve, Fagan and Deeks plots.", when: function (o) { return o.type === "dta"; }, fill: dta },
    "hsroc": { label: "Diagnostic accuracy: HSROC", group: OWN, why: "The hierarchical model with its curve.", when: function (o) { return o.type === "dta"; }, fill: dta },
    "rob": { label: "Risk of bias", group: FINISH, why: "Your study names are listed, ready to judge.", when: function (o) { return o.type !== "network" && o.type !== "dose-response"; },
      fill: function (o) { return { lend: ["ma-studies-v1", "MaStudies", o.studies.map(function (s) { return { label: s.label, est: isFinite(s.est) ? s.est : 0, se: isFinite(s.se) ? s.se : 1 }; })], run: "#btn-from-bus", note: "Studies already listed here keep their judgements." }; } },
    "grade-sof": { label: "GRADE summary of findings", group: FINISH, why: "Your main result goes into the table; you judge the certainty.", when: function (o) { return pair(o) && !!o.result; },
      fill: function (o) {
        var all = o.id === EXAMPLE ? [o] : read().filter(function (x) { return x.id !== EXAMPLE && x.result && pair(x); });
        return { lend: ["ma-pooled-v1", "MaPooled", all.map(function (x) {
          var n = x.studies.reduce(function (t, s) { return t + (x.type === "binary" || x.type === "continuous" ? s.n1 + s.n0 : NaN); }, 0), r = { pointEstimate: x.result.est, ciLo: x.result.lo, ciHi: x.result.hi, scale: x.scale === "log" ? "ratio" : "linear", k: x.k, label: x.name };
          if (n > 0) r.nTotal = n; if (LONG[x.measure] && x.measure.length < 4) r.measure = x.measure; return r;
        })], run: "#btn-load-pooled", note: (all.length > 1 ? "All " + all.length + " outcomes you have run are in the table. " : "") + "Judgements already made here are kept." };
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
  function fill(page, o, by) { var p = Object.prototype.hasOwnProperty.call(PAGES, page) && PAGES[page]; if (!p || !p.when(o)) return null; if (p.by && !o.columns.some(function (c) { return p.by(c) && c.name === by; })) return null; return p.fill(o, by); }

  // ---------- on a separate page ----------
  function say(node, ev) { node.dispatchEvent(new Event(ev, { bubbles: true })); }
  function put(d, sel, value) { var n = d.querySelector(sel); if (!n) return null; if (n.tagName === "SELECT" && !Array.prototype.some.call(n.options, function (q) { return q.value === value; })) return n; n.value = value; if (n.tagName !== "SELECT") say(n, "input"); say(n, "change"); return n; }
  // Lends the shared data to the page's own "load" button, then puts back what other tools had shared.
  function lend(l, press) { var s = global.localStorage, was = s.getItem(l[0]); try { global[l[1]].write(l[2]); press(); } finally { if (was === null) s.removeItem(l[0]); else s.setItem(l[0], was); } }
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
      text.textContent = "Loaded from your review: " + o.name + ", " + (o.k - (f.left || 0)) + " studies." + (f.left ? " " + f.left + (f.left === 1 ? " study has" : " studies have") + " no value in this column and " + (f.left === 1 ? "is" : "are") + " left out." : "") + (f.logs && o.scale === "log" ? " Effects here are " + onScale(o).toLowerCase() + "s: 0 means no difference." : "") + (f.note ? " " + f.note : "") + (f.lend ? "" : " Changes made here stay on this page.");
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
