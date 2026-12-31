/* shared/analysis-plan-network.js -- the analyses AlmPlan can propose for a network of treatments: one row per study
 * arm, with events and total, or mean, SD and n; or one row per comparison, naming both treatments, with the effect and its
 * standard error or limits, or with the numbers of both groups. The network model is shared/nma-multiarm-v1.js (validated against
 * netmeta): contrast-based, with the correlation between the comparisons of a study with three or more arms.
 * Each analysis carries its own R code (meta::pairwise, netmeta, netconnection, netrank, netsplit, decomp.design, metafor).
 *
 * Effects per study follow netmeta's pairwise(): 0.5 is added to every arm of a study with an empty cell, and once to the
 * total for risk ratios. One change: standardised differences use Hedges' small-sample factor (pairwise() leaves it out),
 * so that a two-arm study has the same effect here as in analysis-plan-pairwise.js and in metafor's escalc().
 * Sources of the defaults: REML as in analysis-plan-pairwise.js (netmeta's own default is DerSimonian-Laird, which is
 * offered); ten studies for a small-study test: Cochrane Handbook 13.3.5.4. Direct against indirect evidence is
 * back-calculated as netmeta's netsplit() does. Where no source is given the choice is this page's own, and the reason text says why.
 */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var P = global.AlmPlan || require("./analysis-plan.js"), U = P.u, dep = U.dep, fmt = U.fmt, fmtP = U.fmtP, plural = U.plural;
  var E = function () { return dep("AlmNmaMultiarm", "nma-multiarm-v1.js"); }, T = function () { return dep("AlmTail", "upper-tail.js"); }, MA = function () { return dep("AlmMaCore", "ma-core.js"); };
  var RR = function () { return dep("AlmRrCountPolicy", "rr-count-policy.js"); };
  var Z = 1.959963984540054, YES = [["yes", "Yes"], ["no", "No"]];
  var EST = [["REML", "REML"], ["DL", "DerSimonian-Laird"], ["ML", "Maximum likelihood"]];
  var NAME = { OR: "OR", RR: "RR", RD: "RD", MD: "MD", SMD: "SMD (Hedges' g)", HR: "HR", ratio: "ratio", effect: "effect" }, LONG = { HR: "hazard ratio", ratio: "ratio", effect: "effect", OR: "odds ratio", RR: "risk ratio", RD: "risk difference", MD: "mean difference", SMD: "standardised mean difference (Hedges' g)" };
  function list(a, max) { max = max || 6; return a.slice(0, max).join(", ") + (a.length > max ? " and " + (a.length - max) + " more" : ""); }
  function pText(p) { return "p " + fmtP(p).replace(/^(\d)/, "= $1"); }
  function vs(a, b) { function q(t) { return / vs /.test(t) ? "\"" + t + "\"" : t; } return q(a) + " vs " + q(b); } // the quotes keep "A vs B" + "C" apart from "A" + "B vs C"

  // ---------- reading the arms ----------
  function tidy(x) { var s = String(x === undefined || x === null ? "" : x); if (s.normalize) s = s.normalize("NFC"); return s.replace(/\s+/g, " ").trim(); }
  // Whether the variances of all comparisons of n arms belong to one positive definite covariance (Cholesky) and give no arm a
  // negative variance, which netmeta refuses.
  function fits(n, pair) {
    var C = [], i, j, k, t; function v(a, b) { return a === b ? 0 : pair[Math.min(a, b) + "," + Math.max(a, b)].v; }
    for (i = 0, k = 0; i < n; i++) for (j = 0; j < i; j++) k += v(i, j);
    for (i = 0; i < n; i++) { for (j = 0, t = 0; j < n; j++) t += v(i, j); if (t < k / (n - 1)) return false; }
    for (i = 1; i < n; i++) { C[i] = []; for (j = 1; j <= i; j++) { t = (v(0, i) + v(0, j) - v(i, j)) / 2; for (k = 1; k < j; k++) t -= C[i][k] * C[j][k]; if (i === j) { if (!(t > 1e-9 * v(0, i))) return false; C[i][i] = Math.sqrt(t); } else C[i][j] = t / C[j][j]; } }
    return true;
  }
  // One row per comparison (treat1, treat2, effect with its standard error or limits), as netmeta takes them. The effect is
  // treat1 compared with treat2. A study with three or more treatments must give every comparison among them. When its rounded numbers do
  // not add up exactly (A-B plus B-C against A-C), the estimates of a common-effect model of that
  // study alone, which do, stand in for them, in the R script too. Standard errors are always used as entered. Any set of standard errors gives one covariance of the study's comparisons,
  // Cov(a-c, b-c) = (se(a-c)^2 + se(b-c)^2 - se(a-b)^2) / 2; a study where that is not a covariance is left out and named.
  function readContrasts(table, det) {
    var A = dep("AlmAnalyse", "analyse-my-data.js"), m = det.mapping, fx = A.toEffects(table, { type: m.lo !== undefined && m.hi !== undefined && m.se === undefined && m.vi === undefined ? "effect-ci" : "effect-se", mapping: m, headers: det.headers, effectIs: det.effectIs }, {});
    var by = Object.create(null), ids = [], spell = Object.create(null), other = [], blankRow = [], same = [], notes = [], S = [];
    function name(x) { var t = tidy(x), k = t.toLowerCase(); if (!spell[k]) spell[k] = t; else if (spell[k] !== t && other.indexOf(t) < 0) other.push(t); return spell[k]; }
    fx.studies.forEach(function (e) {
      var r = table.rows[e.row - 1], a = tidy(r[m.t1]), b = tidy(r[m.t2]), id = m.label === undefined ? "Row " + e.row : tidy(r[m.label]); if (!a || !b || !id) { blankRow.push(e.row); return; }
      a = name(a); b = name(b); if (a === b) { same.push(e.row); return; } if (!by[id]) { by[id] = []; ids.push(id); } by[id].push({ a: a, b: b, y: e.yi, v: e.vi });
    });
    if (fx.dropped.length) notes.push("Row" + (fx.dropped.length > 1 ? "s " : " ") + list(fx.dropped.map(function (d) { return d.row; }), 12) + " left out: the numbers are missing or impossible.");
    if (blankRow.length) notes.push("Row" + (blankRow.length > 1 ? "s " : " ") + list(blankRow, 12) + " left out: no study or no treatment name.");
    if (same.length) notes.push("Row" + (same.length > 1 ? "s " : " ") + list(same, 12) + " left out: a treatment is compared with itself.");
    if (other.length) notes.push("Read as the same treatment although written with other capital letters: " + list(other) + ".");
    var twice = [], part = [], odd = [], moved = [];
    ids.forEach(function (id) {
      var L = by[id], arms = [], pair = {}, dup = false; L.forEach(function (q) { [q.a, q.b].forEach(function (t) { if (arms.indexOf(t) < 0) arms.push(t); }); });
      L.forEach(function (q) { var i = arms.indexOf(q.a), j = arms.indexOf(q.b), k = Math.min(i, j) + "," + Math.max(i, j); if (pair[k]) dup = true; pair[k] = { y: i < j ? -q.y : q.y, v: q.v }; }); // y: later arm minus earlier arm
      var n = arms.length, need = n * (n - 1) / 2; if (dup) { twice.push(id); return; } if (L.length < need) { part.push(id + " (" + L.length + " of " + need + ")"); return; }
      if (n > 2) {
        var at = arms.map(function (_, i) { var t = 0; arms.forEach(function (_, j) { if (i !== j) t += i > j ? pair[j + "," + i].y : -pair[i + "," + j].y; }); return t / n; }), off = 0;
        Object.keys(pair).forEach(function (k) { var q = k.split(","); off = Math.max(off, Math.abs(at[q[1]] - at[q[0]] - pair[k].y) / Math.sqrt(pair[k].v)); });
        if (off > 0.5 || !fits(n, pair)) { odd.push(id); return; } if (off > 1e-6) moved.push(id);
      }
      S.push({ id: id, zero: false, rounded: moved.indexOf(id) >= 0, arms: arms.map(function (t) { return { t: t, n: 0 }; }), rows: L.map(function (q) { return { study: id, t1: q.b, t2: q.a, est: q.y, se: Math.sqrt(q.v) }; }) });
    });
    if (twice.length) notes.push(plural(twice.length, "study") + " left out because the same two treatments are compared twice: " + list(twice) + ". If the rows are separate groups of people, give them different study names.");
    if (part.length) notes.push(plural(part.length, "study") + " left out because a study with three or more treatments needs every comparison among them: " + list(part) + ". Add the missing rows.");
    if (odd.length) notes.push(plural(odd.length, "study") + " with three or more treatments left out because the comparisons do not fit together: " + list(odd) + ". Check the direction of each effect and the standard errors.");
    if (moved.length) notes.push("In " + plural(moved.length, "study") + " the rounded effects do not add up exactly, so the closest effects that do are used (weighted by the standard errors, which stay as entered): " + list(moved) + ".");
    var me = LONG[fx.measure] ? fx.measure : fx.scale === "log" ? "ratio" : "effect"; return { given: true, rounded: moved.length > 0, counts: false, measure: me, scale: fx.scale, S: S, notes: notes, graph: graph(S) };
  }
  // Two groups side by side, each with a column naming its treatment: turned into one row per study arm.
  function unfold(table, det) {
    var m = det.mapping, counts = m.ev1 !== undefined && m.n1 !== undefined && m.ev0 !== undefined && m.n0 !== undefined, cells = counts ? [["ev1", "n1"], ["ev0", "n0"]] : [["m1", "sd1", "n1"], ["m0", "sd0", "n0"]], seen = Object.create(null), rows = [], bad = [], skip = {};
    (table.widthErrors || []).forEach(function (w) { skip[w.row] = true; });
    table.rows.forEach(function (r, i) { if (skip[i + 1]) { bad.push(i + 1); return; } [m.t1, m.t2].forEach(function (t, g) {
      var id = m.label === undefined ? "Row " + (i + 1) : tidy(r[m.label]), a = [id, tidy(r[t])].concat(cells[g].map(function (k) { return r[m[k]]; })), k = JSON.stringify(a.map(function (x) { return String(x).toLowerCase(); })); if (seen[k]) return; seen[k] = true; rows.push(a); // an arm shared by two rows of a study is listed once
    }); });
    return { table: { headers: ["study", "treatment"].concat(counts ? ["events", "total"] : ["mean", "sd", "n"]), rows: rows, widthErrors: [] }, det: { type: "network", mapping: counts ? { label: 0, treat: 1, events: 2, total: 3 } : { label: 0, treat: 1, mean: 2, sd: 3, n: 4 } }, bad: bad };
  }
  // One entry per study with at least two usable arms; notes say what was left out and why.
  function read(table, det, measure) {
    if (det.layout === "contrast") return readContrasts(table, det);
    if (det.layout === "wide") { var u = unfold(table, det), R = read(u.table, u.det, measure); if (u.bad.length) R.notes.unshift("Row" + (u.bad.length > 1 ? "s " : " ") + list(u.bad, 12) + " left out: the number of fields does not fit the header."); return R; }
    var m = det.mapping, counts = m.events !== undefined && m.total !== undefined, M = counts ? ["OR", "RR", "RD"] : ["SMD", "MD"], nCol = counts ? m.total : m.total !== undefined ? m.total : m.n;
    if (M.indexOf(measure) < 0) measure = M[0];
    var by = Object.create(null), ids = [], spell = Object.create(null), other = [], bad = [], blankRow = [], notes = [], wide = {};
    (table.widthErrors || []).forEach(function (w) { wide[w.row] = true; });
    table.rows.forEach(function (r, i) {
      if (wide[i + 1]) { bad.push(i + 1); return; }
      var id = tidy(r[m.label]), t = tidy(r[m.treat]); if (!id || !t) { blankRow.push(i + 1); return; }
      var a = { t: t, n: U.toNum(r[nCol]) }, ok;
      if (counts) { a.e = U.toNum(r[m.events]); ok = a.e >= 0 && a.n > 0 && a.e <= a.n; } else { a.m = U.toNum(r[m.mean]); a.s = U.toNum(r[m.sd]); ok = isFinite(a.m) && a.s > 0 && a.n >= 2; }
      if (!ok || !isFinite(a.n)) { bad.push(i + 1); return; }
      // the same name in other letters is the same treatment (R's netmeta matches names without regard to case)
      var key = t.toLowerCase(); if (!spell[key]) spell[key] = t; else if (spell[key] !== t) { if (other.indexOf(t) < 0) other.push(t); a.t = spell[key]; }
      if (!by[id]) { by[id] = []; ids.push(id); } by[id].push(a);
    });
    if (bad.length) notes.push("Row" + (bad.length > 1 ? "s " : " ") + list(bad, 12) + " left out: the numbers are missing or impossible.");
    if (blankRow.length) notes.push("Row" + (blankRow.length > 1 ? "s " : " ") + list(blankRow, 12) + " left out: no study or no treatment name.");
    if (other.length) notes.push("Read as the same treatment although written with other capital letters: " + list(other) + ".");
    var twice = [], single = [], none = [], full = [], rrBoundary = [], S = [];
    ids.forEach(function (id) {
      var A = by[id], seen = Object.create(null), dup = null, zero = false; A.forEach(function (a) { if (seen[a.t]) dup = a.t; seen[a.t] = true; if (counts && (a.e === 0 || a.e === a.n)) zero = true; });
      var nAll = counts ? A.filter(function (a) { return a.e === a.n; }).length : 0;
      if (dup) twice.push(id + " (" + dup + ")"); else if (A.length < 2) single.push(id);
      else if (counts && measure !== "RD" && A.every(function (a) { return a.e === 0; })) none.push(id);
      else if (measure === "RR" && RR().singleAllEvent(A)) rrBoundary.push(id);
      else if (measure === "OR" && nAll === A.length) full.push(id); // meta::pairwise keeps all-event RR pairs (with a special sampling variance below).
      else S.push({ id: id, arms: A, zero: zero });
    });
    // The all-event pair correction can make a reconstructed arm variance negative
    // even with two all-event arms. Keep the engine's netmeta validity check; omit
    // the whole count-derived study here, before graph, fit and R export are built.
    if (measure === "RR") S = S.filter(function (s) {
      if (s.arms.length < 3) return true;
      var problem = E().checkStudies(contrasts({ measure: measure, S: [s] })).filter(function (p) { return /negative variance/.test(p); })[0];
      if (!problem) return true;
      notes.push("RR " + problem + "; left out of the pooled fit. netmeta refuses these multi-arm standard errors; this page continues with the remaining studies.");
      return false;
    });
    if (twice.length) notes.push(plural(twice.length, "study") + " left out because a treatment is listed twice: " + list(twice) + ". Add the rows together, or give them different names.");
    if (single.length) notes.push(plural(single.length, "study") + " left out with a single usable arm, so nothing to compare: " + list(single) + ".");
    if (none.length) notes.push(plural(none.length, "study") + " left out with no events in any arm, which says nothing about " + LONG[measure] + "s: " + list(none) + ".");
    if (full.length) notes.push(plural(full.length, "study") + " left out because everyone had the event in every arm: " + list(full) + ".");
    if (rrBoundary.length) notes.push(plural(rrBoundary.length, "study") + " left out: " + RR().reason + ": " + list(rrBoundary) + ". This compatibility limit does not apply to all-event pairs.");
    return { counts: counts, measure: measure, scale: measure === "OR" || measure === "RR" ? "log" : "identity", S: S, notes: notes, graph: graph(S) };
  }
  function graph(S) { // who is compared with whom; nothing here looks at an outcome
    var tr = [], ix = Object.create(null), edges = [], eix = Object.create(null), des = Object.create(null), nd = 0, arms = 0, darms = 0;
    S.forEach(function (s) {
      var L = s.arms.map(function (a) { if (ix[a.t] === undefined) { ix[a.t] = tr.length; tr.push({ name: a.t, studies: 0, people: 0 }); } var q = tr[ix[a.t]]; q.studies++; q.people += a.n; return ix[a.t]; }).sort(function (a, b) { return a - b; });
      arms += L.length - 1; var k = L.join(","); if (!des[k]) { des[k] = true; nd++; darms += L.length - 1; }
      L.forEach(function (a, i) { L.slice(i + 1).forEach(function (b) { var q = a + "," + b; if (!eix[q]) { eix[q] = { a: a, b: b, studies: 0 }; edges.push(eix[q]); } eix[q].studies++; }); });
    });
    var group = tr.map(function (_, i) { return i; }), moved = true;
    while (moved) { moved = false; edges.forEach(function (e) { var g = Math.min(group[e.a], group[e.b]); if (group[e.a] !== g || group[e.b] !== g) { group[e.a] = group[e.b] = g; moved = true; } }); }
    var parts = []; group.forEach(function (g, i) { var p = parts.filter(function (q) { return q.g === g; })[0]; if (!p) parts.push(p = { g: g, names: [] }); p.names.push(tr[i].name); });
    edges.sort(function (x, y) { return x.a - y.a || x.b - y.b; });
    var n = tr.length, df = arms - (n - parts.length), dfW = arms - darms;
    return { treatments: tr, names: tr.map(function (t) { return t.name; }), edges: edges.map(function (e) { return { a: tr[e.a].name, b: tr[e.b].name, studies: e.studies }; }), parts: parts.map(function (p) { return p.names; }),
      designs: nd, multi: S.filter(function (s) { return s.arms.length > 2; }).length, df: df, dfWithin: dfW, dfBetween: df - dfW };
  }
  function pickReference(G) {
    var plain = function (t) { return t.toLowerCase().replace(/[_./\\-]+/g, " ").trim(); }, rules = [/^(placebo|plac|pbo|pla)$/, /^(placebo|control|controls|no|usual|standard|sham)( (placebo|control|contact|treatment|intervention|therapy|care|of care|procedure))+$/, /^(control|controls|ctrl|sham|none|nothing|tau|treatment as usual|wait(ing)? ?list|dummy)$/, /^(placebo|control)\b(?!.*(\+|&|\band\b|\bplus\b|\bwith\b))/];
    for (var i = 0; i < rules.length; i++) { var h = G.names.filter(function (t) { return rules[i].test(plain(t)); }); if (h.length) return { name: h[0], why: "\"" + h[0] + "\" looks like the untreated or usual-care group, so effects are easiest to read against it." }; }
    var best = G.treatments.slice().sort(function (a, b) { return b.studies - a.studies; })[0]; return best ? { name: best.name, why: "No treatment is named like a placebo or control; \"" + best.name + "\" is in the most studies." } : null;
  }

  // ---------- design: what the proposal may look at ----------
  function design(table, det, measure) {
    var R = read(table, det, measure), G = R.graph, ref = pickReference(G), vsRef = 0;
    G.edges.forEach(function (e) { if (ref && e.studies > 1 && (e.a === ref.name || e.b === ref.name)) vsRef += e.studies; });
    return { type: det.type, given: !!R.given, counts: R.counts, measure: R.measure, scale: R.scale, k: R.S.length, notes: R.notes.length, treatments: G.names, edges: G.edges, parts: G.parts, designs: G.designs, multi: G.multi, df: G.df, dfWithin: G.dfWithin, dfBetween: G.dfBetween,
      zero: R.S.filter(function (s) { return s.zero; }).length, reference: ref, vsRef: vsRef };
  }
  function blocked(d) { // the reason no network estimate is possible, or null
    if (d.k < 1) return "No study with two usable arms was found.";
    if (d.parts.length > 1) return "The studies form " + d.parts.length + " separate groups with no study linking them: " + d.parts.map(function (p) { return "(" + list(p, 8) + ")"; }).join(" and ") + ". Treatments in different groups cannot be compared. Analyse each group on its own, or check for a treatment spelled in two ways.";
    if (d.k < 2) return "Needs at least two usable studies.";
    return null;
  }
  function after(f) { return function (d) { var b = blocked(d); return b ? { state: "no", why: d.parts.length > 1 ? "Needs one linked network; these studies form " + d.parts.length + " separate groups." : b } : f(d); }; }
  var LOOPLESS = "No comparison is supported by two separate lines of evidence (there is no closed loop between different sets of studies), so there is nothing to check direct evidence against. Whether the studies are alike enough to be linked has to be judged from their patients and methods.";

  // ---------- effects per study, as netmeta's pairwise() builds them ----------
  function contrasts(R) { // rows { study, t1, t2, est, se }: est is t2 minus t1 on the analysis scale
    if (R.given) return R.S.reduce(function (L, s) {
      if (!s.rounded) return L.concat(s.rows); var a = E().analyse(s.rows, { method: "DL", given: true }); if (!a.ok) throw new Error(a.error);
      return L.concat(s.rows.map(function (r) { return Object.assign({}, r, { est: a.common.TE[a.treatments.indexOf(r.t2)][a.treatments.indexOf(r.t1)], typed: r.est }); }));
    }, []);
    var rows = [], me = R.measure;
    R.S.forEach(function (s) {
      var c = s.zero ? 0.5 : 0, N = 0, ss = 0, J = 1, sp = 1;
      if (me === "SMD") { s.arms.forEach(function (a) { N += a.n; ss += (a.n - 1) * a.s * a.s; }); var m = N - s.arms.length; sp = Math.sqrt(ss / m); J = Math.exp(T()._lgamma(m / 2) - 0.5 * Math.log(m / 2) - T()._lgamma((m - 1) / 2)); }
      var A = s.arms.map(function (a) {
        if (me === "OR") return { t: a.t, y: Math.log((a.e + c) / (a.n - a.e + c)), v: 1 / (a.e + c) + 1 / (a.n - a.e + c) };
        if (me === "RR") return { t: a.t, y: Math.log((a.e + c) / (a.n + c)), v: 1 / (a.e + c) - 1 / (a.n + c) };
        if (me === "RD") return { t: a.t, y: a.e / a.n, v: (a.e + c) * (a.n - a.e + c) / Math.pow(a.n + 2 * c, 3) };
        return me === "MD" ? { t: a.t, y: a.m, v: a.s * a.s / a.n } : { t: a.t, y: J * a.m / sp, v: 1 / a.n };
      });
      A.forEach(function (a, i) { A.slice(i + 1).forEach(function (b, j) { var d = b.y - a.y, v = a.v + b.v + (me === "SMD" ? d * d / (2 * N) : 0), x = s.arms[i], z = s.arms[i + 1 + j];
        // meta::metabin (RR.Cochrane=FALSE): when BOTH arms have only events, keep the original events in the variance.
        // Applying the increment to events here would give variance zero; a single all-event arm keeps the usual formula.
        if (me === "RR" && x.e === x.n && z.e === z.n) v = 1 / x.e - 1 / (x.n + c) + 1 / z.e - 1 / (z.n + c);
        if (!isFinite(d) || !(v > 0)) throw new Error("Study " + s.id + " has no usable effect or standard error for " + vs(b.t, a.t) + ".");
        rows.push({ study: s.id, t1: a.t, t2: b.t, est: d, se: Math.sqrt(v), x: x, z: z }); }); });
    });
    return rows;
  }
  function context(table, det, plan) {
    var it = P.item(plan, "main"), o = it ? it.options.filter(function (x) { return x.id === "measure"; })[0] : null, R = read(table, det, o ? o.value : plan.measure), G = R.graph, made = {};
    var c = { table: table, det: det, R: R, G: G, S: R.S.map(function (s) { return { label: s.id }; }), k: R.S.length, scale: R.scale, measure: R.measure, name: NAME[R.measure] };
    c.rows = function () { return made.rows || (made.rows = contrasts(R)); };
    // standardised differences from one study share its SD, so their variances are not sums of arm variances; seDecimals: 0
    // makes the engine take them as given, which is also what netmeta does
    c.engineOpts = R.given ? { given: true } : R.measure === "SMD" ? { seDecimals: 0 } : {};
    c.settings = function () { var m = c.get("main"), refs = G.names, r = refs.indexOf(m.reference) >= 0 ? m.reference : null; return { common: m.model === "common", estimator: m.estimator || "REML", ref: r, pi: m.pi }; };
    c.net = function (small) { // everything netmeta reports, for the settings of the main analysis
      if (G.parts.length !== 1) throw new Error(blocked({ k: c.k, parts: G.parts }) || "There is no connected network to analyse.");
      var s = c.settings(), key = s.estimator + "|" + (small || ""); if (made[key]) return made[key];
      if (!s.ref) throw new Error("The reference treatment is in no usable study for this effect measure. Choose another one.");
      if (!s.common && G.df < 1) throw new Error("The spread between studies cannot be estimated for this effect measure; choose the common-effect model.");
      var a = E().analyse(c.rows(), { method: s.common ? "DL" : s.estimator, ref: s.ref, smallValues: small || "desirable", seDecimals: c.engineOpts.seDecimals, given: c.engineOpts.given }); if (!a.ok) throw new Error(R.measure === "SMD" && /negative variance/.test(a.error) ? "A study with three or more arms has standardised differences so large that their standard errors do not fit together. Check whether its standard deviations are really standard errors, or use the mean difference." : a.error);
      a.at = Object.create(null); a.treatments.forEach(function (t, i) { a.at[t] = i; }); return (made[key] = a);
    };
    c.pair = function (a, b) { var n = c.net(), s = c.settings(), L = s.common ? n.common : n.random, i = n.at[a], j = n.at[b]; return { mu: L.TE[i][j], se: L.seTE[i][j], lo: L.lower[i][j], hi: L.upper[i][j], pi: !s.common && n.predict ? { lo: n.predict.lower[i][j], hi: n.predict.upper[i][j] } : null }; }; // a minus b
    c.direct = function (a, b) { return c.rows().filter(function (r) { return (r.t1 === a && r.t2 === b) || (r.t1 === b && r.t2 === a); }).map(function (r) { return { y: r.t2 === a ? r.est : -r.est, v: r.se * r.se }; }); };
    c.turn = function (a, b) { return a === (c.settings().ref) ? [b, a] : [a, b]; }; // a pair with the reference is read as "treatment vs reference"
    c.edges = function () { return G.edges.map(function (e) { var q = c.turn(e.a, e.b); return { a: q[0], b: q[1], studies: e.studies }; }); };
    c.links = function (a, b) { var e = G.edges.filter(function (q) { return (q.a === a && q.b === b) || (q.a === b && q.b === a); })[0]; return e ? e.studies : 0; };
    return c;
  }
  function nums(prefix, f, o) { o[prefix + " estimate"] = f.mu; o[prefix + " lower"] = f.lo; o[prefix + " upper"] = f.hi; }
  function wald(mu, se) { return { mu: mu, se: se, lo: mu - Z * se, hi: mu + Z * se }; }
  function floor0(q) { return q < 1e-10 ? 0 : q; } // a difference of two equal sums
  function modelWords(c) { var s = c.settings(); return s.common ? "common-effect model" : "random effects, " + s.estimator; }

  // ---------- R names ----------
  // netmeta joins treatment names with one of these characters and stops if every one of them is in use; then T1, T2, ... stand in
  function rId(c, t) { var N = c.G.names; return U.rStr([":", "-", "_", "/", "+", ".", "|", "*"].every(function (s) { return N.some(function (x) { return x.indexOf(s) >= 0; }); }) ? "T" + (N.indexOf(t) + 1) : t); }
  function cell(c, m, a, b) { return m + "[" + rId(c, a) + ", " + rId(c, b) + "]"; }
  function which(c) { return c.settings().common ? "common" : "random"; }

  // ---------- analyses ----------
  var WHO = "What was compared with what?", MAIN = "Main result", DIFFER = "How much do the studies differ?", AGREE = "Do direct and indirect evidence agree?";
  var main = {
    id: "main", group: MAIN, title: "Network estimates", what: "The effect of every treatment against one reference, from studies that compared them directly and studies that link them through other treatments.",
    advice: function (d) { var b = blocked(d); return b ? { state: "no", why: b } : { state: "on", why: d.k + " studies link " + plural(d.treatments.length, "treatment") + " in one network, so all can be compared with \"" + d.reference.name + "\"." + (d.multi ? " " + plural(d.multi, "study") + (d.multi === 1 ? " has" : " have") + " three or more arms; the shared arm is allowed for." : "") }; },
    options: function (d) {
      var o = [{ id: "measure", label: "Effect measure", choices: d.given ? [[d.measure, LONG[d.measure].charAt(0).toUpperCase() + LONG[d.measure].slice(1)]] : d.counts ? [["OR", "Odds ratio"], ["RR", "Risk ratio"], ["RD", "Risk difference"]] : [["SMD", "Standardised difference (Hedges' g)"], ["MD", "Mean difference"]], value: d.measure, why: d.given ? "As given in your table." : d.counts ? "The page's setting. Risk ratios are easier to read; odds ratios fit more kinds of data." : "Choose the mean difference if every study used the same scale." }];
      o.push({ id: "reference", label: "Compare everything with", choices: d.treatments.map(function (t) { return [t, t]; }), value: d.reference.name, why: d.reference.why });
      o.push({ id: "model", label: "Model", choices: d.df > 0 ? [["random", "Random effects"], ["common", "Common effect"]] : [["common", "Common effect"]], value: d.df > 0 ? "random" : "common", why: d.df > 0 ? "Different studies rarely estimate exactly the same effect." : "No comparison has a second study and there is no loop, so the spread between studies cannot be estimated." });
      if (d.df > 0) o.push({ id: "estimator", label: "Between-study variance", choices: EST, value: "REML", why: "One spread is shared by all comparisons. REML is the usual recommendation; DerSimonian-Laird is the default of R's netmeta." });
      if (d.df > 1) o.push({ id: "pi", label: "Prediction intervals", choices: YES, value: d.k >= 5 ? "yes" : "no", why: d.k >= 5 ? "Show how much the true effect may differ in a new setting." : "Too uncertain with fewer than 5 studies." });
      return o;
    },
    run: function (c, o) {
      var a = c.net(), s = c.settings(), ref = s.ref, n = {}, sc = c.scale, none = U.nullValue(sc), clear = 0, showPi = !s.common && o.pi === "yes" && a.predict, indirect = [];
      var L = c.G.names.filter(function (t) { return t !== ref; }), est = L.map(function (t) { var f = c.pair(t, ref); nums(vs(t, ref), f, n); if (showPi) { n[vs(t, ref) + " prediction lower"] = f.pi.lo; n[vs(t, ref) + " prediction upper"] = f.pi.hi; } if (U.side(f, sc) !== 0) clear++; if (!c.links(t, ref)) indirect.push(t); return { label: t, mu: f.mu, lo: f.lo, hi: f.hi, pi: showPi ? f.pi : undefined, compare: false }; });
      if (!s.common) n.tau2 = a.tau2;
      var out = { est: est, nums: n, forest: true, reference: ref, head: ["Treatment", "Studies against " + ref, c.name + " against " + ref + " (95% interval)"].concat(showPi ? ["95% prediction interval"] : []),
        rows: est.map(function (e) { return [e.label, String(c.links(e.label, ref)), U.ci(e, sc)].concat(showPi ? [fmt(U.back(e.pi.lo, sc)) + " to " + fmt(U.back(e.pi.hi, sc))] : []); }),
        say: [c.k + " studies, " + c.G.names.length + " treatments (" + modelWords(c) + (s.common ? "" : ", tau " + fmt(a.tau) + (sc === "log" ? " on the log scale" : "")) + "). Values are each treatment compared with " + ref + "; " + (sc === "log" ? "below 1 means " + (c.measure === "OR" ? "lower odds of the event" : c.measure === "HR" ? "a lower hazard of the event" : c.measure === "ratio" ? "a lower value" : "a lower risk of the event") : "below 0 means a lower " + (c.R.counts || c.measure === "RD" ? "risk of the event" : c.R.given ? "value" : "mean")) + "."], warn: c.R.notes.slice() };
      out.say.push(clear + " of " + est.length + " intervals " + (clear === 1 ? "excludes " : "exclude ") + none + " (no effect)." + (clear < est.length ? " An interval that includes it does not show that there is no effect." : ""));
      if (indirect.length) out.say.push((indirect.length === est.length ? "No treatment" : "No study compared " + list(indirect) + " with " + ref + " directly;") + (indirect.length === est.length ? " was compared with " + ref + " directly." : " " + (indirect.length === 1 ? "that estimate rests" : "those estimates rest") + " on indirect evidence only."));
      if (showPi) out.say.push("The prediction interval is the range expected for the true effect in a new study.");
      if (s.common) out.warn.push("A common-effect model assumes every study of a comparison estimates the same effect; the intervals leave out differences between studies.");
      if (plainDiffers(c)) out.warn.push("For a study with three or more arms, this page uses the correlation between its comparisons that the standard errors imply. R's netmeta before version 3.9-0 (November 2026), run with " + s.estimator + " on the same typed effects, treats those comparisons as independent, so its tau-squared and standard errors can differ, sometimes clearly. Version 3.9-0 gave this page's values on the one network we compared. The R script prints both results.");
      var z = c.R.S.filter(function (x) { return x.zero; }).length; if (z) out.warn.push("0.5 was added to every arm of " + plural(z, "study") + " with an empty cell. If events are rare, the Mantel-Haenszel method on the network meta-analysis page needs no such addition.");
      if (c.measure === "RR" && !s.common && c.R.S.some(function (x) { return x.arms.length > 2 && x.zero; })) out.warn.push("For multi-arm RR studies with an empty cell, this page estimates heterogeneity using covariance reconstructed from the contrast standard errors. R's netmeta uses n + 2 times the increment for its shared-arm covariance, so its default REML estimate can differ. The R script reproduces this page's covariance choice.");
      return out;
    },
    r: function (c, o) { var ref = c.settings().ref, ch = []; c.G.names.forEach(function (t) { if (t === ref) return; var n = vs(t, ref);
      ch.push([n + " estimate", cell(c, "M$TE", t, ref)], [n + " lower", cell(c, "M$lower", t, ref)], [n + " upper", cell(c, "M$upper", t, ref)], [n + " prediction lower", cell(c, "net$lower.predict", t, ref)], [n + " prediction upper", cell(c, "net$upper.predict", t, ref)]); });
      return { code: ["# each treatment (row of the matrix) against the reference (column)"], checks: ch.concat([["tau2", "net$tau2"]]) }; },
    text: function (o, c) { var s = c.settings(), n = LONG[c.measure]; if (!s.ref) return "The studies do not form one network, so no network estimate is planned."; return "We will compare " + c.G.names.length + " treatments in a network meta-analysis of " + n + "s, with " + s.ref + " as the reference, using a " + (s.common ? "common-effect model" : "random-effects model with one between-study variance (" + s.estimator + ")") + " and allowing for the correlation between comparisons of studies with three or more arms" + (o.pi === "yes" && !s.common ? ", with 95% prediction intervals." : "."); }
  };

  var geometry = {
    id: "geometry", group: WHO, title: "The network of treatments", what: "Which treatments were compared, in how many studies, whether everything is linked, and which comparisons nobody made.",
    advice: function (d) { return d.k < 1 ? { state: "no", why: blocked(d) } : { state: "on", why: d.parts.length > 1 ? "The treatments are not all linked; this shows where the gap is." : "Always reported: it shows what the estimates rest on." }; },
    run: function (c) {
      var G = c.G, n = {}, pairs = G.names.length * (G.names.length - 1) / 2, missing = []; G.names.forEach(function (a, i) { G.names.slice(i + 1).forEach(function (b) { if (!c.links(a, b)) missing.push(vs.apply(null, c.turn(a, b))); }); });
      n.studies = c.k; n.treatments = G.names.length; n["pairwise comparisons within studies"] = c.rows().length; n["separate groups"] = G.parts.length; n["pairs compared directly"] = G.edges.length;
      c.edges().forEach(function (e) { n["studies of " + vs(e.a, e.b)] = e.studies; });
      var say = [plural(c.k, "study") + (G.multi ? " (" + G.multi + " with three or more arms)" : "") + " and " + plural(G.names.length, "treatment") + ". " + G.edges.length + " of " + plural(pairs, "possible pair") + (G.edges.length === 1 ? " was" : " were") + " compared directly."];
      say.push(G.parts.length > 1 ? blocked({ k: c.k, parts: G.parts }) : "Every treatment is linked to every other, directly or through others.");
      if (missing.length && G.parts.length === 1) say.push("Indirect evidence only: " + list(missing, 10) + ".");
      var thin = G.edges.filter(function (e) { return e.studies === 1; }).length; if (thin) say.push(thin + " of the " + plural(G.edges.length, "direct comparison") + (thin === 1 ? " rests" : " rest") + " on a single study.");
      return { nums: n, say: say, warn: G.parts.length > 1 ? c.R.notes.slice() : [], network: { nodes: G.treatments.map(function (t) { return { name: t.name, n: t.people, studies: t.studies }; }), edges: G.edges.slice() },
        head: ["Compared directly", "Studies"], rows: c.edges().map(function (e) { return [vs(e.a, e.b), String(e.studies)]; }) };
    },
    r: function (c) { var ch = [["studies", "nc$k"], ["treatments", "nc$n"], ["pairwise comparisons within studies", "nc$m"], ["separate groups", "nc$n.subnets"], ["pairs compared directly", "sum(nc$A.matrix > 0) / 2"]];
      c.edges().forEach(function (e) { ch.push(["studies of " + vs(e.a, e.b), cell(c, "nc$A.matrix", e.a, e.b)]); }); return { code: ["nc <- netconnection(p$treat1, p$treat2, p$studlab)"], checks: ch }; },
    text: function () { return "A description of the network: treatments, studies per comparison, whether it is connected, and which comparisons have indirect evidence only."; }
  };

  var league = {
    id: "league", group: MAIN, title: "League table", what: "Every treatment against every other, not only against the reference.",
    advice: after(function (d) { return d.treatments.length < 3 ? { state: "no", why: "There are only two treatments, so the main result already says it all." } : { state: "on", why: "The reference is often not the comparison that matters in practice." }; }),
    pairs: function (c) { var L = []; c.G.names.forEach(function (a, i) { c.G.names.slice(i + 1).forEach(function (b) { L.push(c.turn(a, b)); }); }); return L; },
    run: function (c) { var n = {}, N = c.G.names; league.pairs(c).forEach(function (q) { nums(vs(q[0], q[1]), c.pair(q[0], q[1]), n); });
      return { nums: n, head: [""].concat(N), rows: N.map(function (a) { return [a].concat(N.map(function (b) { return a === b ? "" : U.ci(c.pair(a, b), c.scale); })); }),
        say: ["Read across: each cell is the " + c.name + " of the row's treatment compared with the column's, with its 95% interval (" + modelWords(c) + ")."], warn: N.length > 4 ? [league.pairs(c).length + " comparisons are shown; with 95% intervals about 1 in 20 would exclude no effect by chance alone."] : [] }; },
    r: function (c) { var ch = []; league.pairs(c).forEach(function (q) { var n = vs(q[0], q[1]); ch.push([n + " estimate", cell(c, "M$TE", q[0], q[1])], [n + " lower", cell(c, "M$lower", q[0], q[1])], [n + " upper", cell(c, "M$upper", q[0], q[1])]); }); return { code: ["# first treatment (row) against the second (column); netleague(net) prints the whole table"], checks: ch }; },
    text: function () { return "A league table with the network estimate for every pair of treatments."; }
  };

  var rank = {
    id: "rank", group: MAIN, title: "Ranking of the treatments", what: "Orders the treatments by P-score: the average certainty, from 0 to 1, that a treatment is better than another one.",
    advice: after(function (d) { return d.treatments.length < 3 ? { state: "no", why: "There are only two treatments." } : { state: "caution", why: "Not ticked: a ranking hides how small or uncertain the differences are, and it needs you to say which direction is good. If you tick it, read it next to the league table." }; }),
    options: function (d) { return [{ id: "good", label: "Better is", choices: d.given ? [["low", d.scale === "log" ? "Below 1" : "Below 0"], ["high", d.scale === "log" ? "Above 1" : "Above 0"]] : d.counts ? [["low", "Fewer events"], ["high", "More events"]] : [["low", "A lower mean"], ["high", "A higher mean"]], value: "low", why: "The page cannot know this. " + (d.given ? "Below " + (d.scale === "log" ? 1 : 0) + " is right if a lower value is good, such as fewer deaths; it is wrong for cures or responses." : d.counts ? "Fewer events is right for deaths or relapses, wrong for cures or responses." : "A lower mean is right for pain or blood pressure, wrong for function or quality of life.") }]; },
    run: function (c, o) { var a = c.net(o.good === "high" ? "undesirable" : "desirable"), ps = c.settings().common ? a.pscore.common : a.pscore.random, n = {}, L = c.G.names.map(function (t) { n["P-score of " + t] = ps[a.at[t]]; return { t: t, p: ps[a.at[t]] }; }).sort(function (x, y) { return y.p - x.p; });
      var ref = L[0].t, close = L.slice(1).filter(function (x) { return U.side(c.pair(x.t, ref), c.scale) === 0; }).map(function (x) { return x.t; });
      return { nums: n, head: ["Rank", "Treatment", "P-score", c.name + " against " + ref + " (95% interval)"], rows: L.map(function (x, i) { return [String(i + 1), x.t, x.p.toFixed(2), i ? U.ci(c.pair(x.t, ref), c.scale) : ""]; }),
        say: ["Taking " + (c.R.given ? "effects " + (o.good === "high" ? "above " : "below ") + U.nullValue(c.scale) : c.R.counts ? (o.good === "high" ? "more" : "fewer") + " events" : "a " + (o.good === "high" ? "higher" : "lower") + " mean") + " as better, " + ref + " has the highest P-score (" + L[0].p.toFixed(2) + ")." + (close.length ? " The data do not clearly separate it from " + list(close) + "." : " Its interval against each other treatment excludes no effect.")],
        warn: ["First place does not mean clearly best: the P-score reflects neither the size of the differences nor the quality of the studies."] }; },
    r: function (c, o) { return { code: ["ps <- netrank(net, small.values = \"" + (o.good === "high" ? "undesirable" : "desirable") + "\", method = \"P-score\", common = TRUE, random = TRUE)$ranking." + which(c)], checks: c.G.names.map(function (t) { return ["P-score of " + t, "ps[" + rId(c, t) + "]"]; }) }; },
    text: function (o, c) { return "Treatments ranked by P-score (" + (c.R.given ? (o.good === "high" ? "above " : "below ") + U.nullValue(c.scale) : c.R.counts ? (o.good === "high" ? "more" : "fewer") + " events" : (o.good === "high" ? "higher" : "lower") + " mean") + " is better), read together with the size and uncertainty of the differences."; }
  };

  var het = {
    id: "het", group: DIFFER, title: "Heterogeneity", what: "How far the true effects spread between studies of the same comparison.",
    advice: after(function (d) { return d.df < 1 ? { state: "no", why: "No comparison has a second study and there is no loop, so the spread between studies cannot be estimated." } : { state: "on", why: "Always reported." + (d.dfWithin < 3 ? " Few studies repeat the same comparison here, so the estimate is very uncertain." : "") }; }),
    run: function (c) { var a = c.net(), s = c.settings(), o = { Q: a.Q, "p of Q": a.pvalQ, I2: 100 * a.I2 }, tl = c.scale === "log" ? ", log scale" : "", rows = []; if (a.df < 1) throw new Error("The spread between studies cannot be estimated for this effect measure.");
      if (!s.common) { o.tau2 = a.tau2; rows.push(["tau (SD of true effects" + tl + ", shared by all comparisons)", fmt(a.tau)]); }
      if (a.lowerI2 !== null) { o["I2 lower"] = 100 * a.lowerI2; o["I2 upper"] = 100 * a.upperI2; }
      rows.push(["I-squared (share of the variation not due to chance)", fmt(100 * a.I2, 0) + "%" + (a.lowerI2 === null ? "" : " (" + fmt(100 * a.lowerI2, 0) + "% to " + fmt(100 * a.upperI2, 0) + "%)")], ["Q test (all differences around the network model)", fmt(a.Q) + " on " + a.df + " df, " + pText(a.pvalQ)]);
      return { nums: o, head: ["", "Estimate"], rows: rows, say: [s.common ? "The main analysis uses a common-effect model, which ignores the spread between studies." : "Within a comparison, the true effects of the studies are estimated to vary with a standard deviation of " + fmt(a.tau) + (c.scale === "log" ? " on the log scale" : "") + ".", "Q and I-squared mix two things: studies of the same comparison that differ, and comparisons that do not fit together." + (c.G.dfBetween > 0 ? " The analysis of inconsistency separates them." : "")] }; },
    r: function () { return { code: [], checks: [["Q", "net$Q"], ["p of Q", "net$pval.Q"], ["I2", "100 * net$I2"], ["I2 lower", "100 * net$lower.I2"], ["I2 upper", "100 * net$upper.I2"], ["tau2", "net$tau2"]] }; },
    text: function () { return "Heterogeneity: the between-study variance shared by all comparisons, I-squared and Cochran's Q for the whole network."; }
  };

  // Q between designs when the studies of one design may differ (netmeta: decomp.design()$Q.inc.random): the spread is the
  // DerSimonian-Laird estimate from the model that gives every design its own effects.
  function betweenRandom(c) {
    var X = E(), st = X.buildStudies(c.rows()).studies, asm = X.assemble(st, c.net().treatments, c.settings().ref), start = Object.create(null), nc = 0, D = [];
    st.forEach(function (s) { var k = JSON.stringify(s.arms); if (start[k] === undefined) { start[k] = nc; nc += s.arms.length - 1; } s.contrasts.forEach(function (_, i) { D.push(start[k] + i); }); });
    var XD = D.map(function (j) { var r = new Array(nc).fill(0); r[j] = 1; return r; }), fit = function (M, V) { var g = X.gls(M, asm.y, V); if (!g) throw new Error("The comparison of designs could not be computed."); return X.generalisedDL(M, asm.y, V, g, asm.blocks); };
    var t2 = fit(XD, asm.V).tau2, V = asm.V.map(function (r) { return r.slice(); }); asm.blocks.forEach(function (b) { for (var i = 0; i < b.len; i++) for (var j = 0; j < b.len; j++) V[b.start + i][b.start + j] += i === j ? t2 : t2 / 2; });
    return { tau2: t2, Q: fit(asm.X, V).Q - fit(XD, V).Q };
  }
  var incons = {
    id: "incons", group: AGREE, title: "Inconsistency in the whole network", what: "Splits the differences in the network into those between studies of the same set of treatments and those between different sets of studies.",
    advice: after(function (d) { return d.dfBetween < 1 ? { state: "no", why: LOOPLESS } : { state: "on", why: "The network has closed loops, so different sets of studies answer the same question and can be compared." }; }),
    run: function (c) {
      var a = c.net(), d = a.decomp, n = {}, rows = [], random = null; if (!d || d.df[2] < 1) throw new Error(LOOPLESS);
      ["total", "within designs", "between designs"].forEach(function (w, i) { n["Q " + w] = d.Q[i]; n["df " + w] = d.df[i]; if (d.pval[i] !== null) n["p " + w] = d.pval[i]; rows.push([["All differences", "Between studies of the same treatments", "Between sets of studies (inconsistency)"][i], d.df[i] ? fmt(floor0(d.Q[i])) : "", String(d.df[i]), d.pval[i] === null ? "" : fmtP(d.pval[i])]); });
      if (d.df[1] > 0) { random = betweenRandom(c); random.p = T().pchisqUpper(random.Q, d.df[2]); n["Q between designs, random effects"] = random.Q; n["p between designs, random effects"] = random.p; rows.push(["The same, allowing studies of the same treatments to differ", fmt(floor0(random.Q)), String(d.df[2]), fmtP(random.p)]); }
      var p = random ? random.p : d.pval[2];
      return { nums: n, head: ["Differences", "Q", "df", "p"], rows: rows, say: [(random ? "Test for inconsistency, allowing for heterogeneity: " : "Test for inconsistency: ") + pText(p) + ". " + (p < 0.1 ? "Different sets of studies disagree more than chance would easily give. Look at the direct and indirect estimates, and at how those studies differ, before relying on the network." : "No clear sign of inconsistency. This test often misses real disagreement, so it does not show that the evidence is consistent."), "A set is the group of studies that compared the same treatments (a \"design\")."],
        warn: random ? [] : ["No set of treatments was studied twice, so ordinary differences between studies cannot be told apart from inconsistency."] };
    },
    r: function () { return { code: ["dd <- decomp.design(net)", "Q <- dd$Q.decomp; R <- dd$Q.inc.random   # rows: total, within designs, between designs; R: the spread within designs is allowed for"], checks: [["total", 1], ["within designs", 2], ["between designs", 3]].reduce(function (L, w) { return L.concat([["Q " + w[0], "Q$Q[" + w[1] + "]"], ["df " + w[0], "Q$df[" + w[1] + "]"], ["p " + w[0], "Q$pval[" + w[1] + "]"]]); }, []).concat([["Q between designs, random effects", "R$Q"], ["p between designs, random effects", "R$pval"]]) }; },
    text: function () { return "Inconsistency: Cochran's Q split into differences within and between designs, and the design-by-treatment test allowing for heterogeneity within designs."; }
  };

  // Direct, network and (by back-calculation) indirect estimates of one pair, as netmeta's netsplit()
  function split(c, a, b) {
    var net = c.pair(a, b), t2 = c.settings().common ? 0 : c.net().tau2, sw = 0, sy = 0; c.direct(a, b).forEach(function (r) { var w = 1 / (r.v + t2); sw += w; sy += w * r.y; });
    var dir = wald(sy / sw, 1 / Math.sqrt(sw)), share = net.se * net.se / (dir.se * dir.se), out = { net: net, dir: dir, share: share, ind: null };
    if (share < 1 && 1 - share >= 5e-4) { out.ind = wald((net.mu - share * dir.mu) / (1 - share), net.se / Math.sqrt(1 - share)); out.diff = wald(dir.mu - out.ind.mu, Math.sqrt(dir.se * dir.se + out.ind.se * out.ind.se)); out.p = T().p2norm(out.diff.mu / out.diff.se); } // 5e-4: netsplit's tol.direct
    return out;
  }
  var nsplit = {
    id: "split", group: AGREE, title: "Direct against indirect evidence", what: "For each comparison with both kinds of evidence: what the head-to-head studies say, what the rest of the network says, and whether they differ.",
    advice: after(function (d) { return d.dfBetween < 1 ? { state: "no", why: LOOPLESS } : { state: "on", why: "Shows which comparison is behind any inconsistency." + (d.multi ? " In studies with three or more arms the two kinds of evidence are not fully separate." : "") }; }),
    run: function (c) {
      var n = {}, rows = [], only = [], L = [], ratio = c.scale === "log"; c.edges().forEach(function (e) { var s = split(c, e.a, e.b), v = vs(e.a, e.b); if (!s.ind) { only.push(v); return; } s.v = v; L.push(s);
        nums(v + " direct", s.dir, n); nums(v + " indirect", s.ind, n); n[v + " share direct"] = s.share; n[v + " difference"] = s.diff.mu; n[v + " p"] = s.p; rows.push([v, String(e.studies), fmt(100 * s.share, 0) + "%", U.ci(s.dir, c.scale), U.ci(s.ind, c.scale), U.ci(s.diff, c.scale), fmtP(s.p)]); });
      if (!L.length) throw new Error("No comparison has both direct and indirect evidence.");
      var low = L.filter(function (s) { return s.p < 0.05; });
      return { nums: n, head: ["Comparison", "Studies", "Share direct", "Direct " + c.name, "Indirect " + c.name, ratio ? "Ratio of the two" : "Difference", "p"], rows: rows,
        say: [low.length ? "Direct and indirect evidence differ (p below 0.05) for " + low.length + " of " + plural(L.length, "comparison") + ": " + list(low.map(function (s) { return s.v; })) + "." : "No comparison shows a clear difference between direct and indirect evidence. With few studies a real difference is easily missed."].concat(only.length ? ["Direct evidence only: " + list(only) + "."] : []),
        warn: L.length > 1 ? ["These " + L.length + " tests overlap and are not corrected for their number; about 1 in 20 would fall below 0.05 by chance."] : [] };
    },
    r: function (c) { var w = which(c), ch = []; c.edges().forEach(function (e) { var v = vs(e.a, e.b), at = function (m) { return cell(c, "net$" + m, e.a, e.b); };
      ch.push([v + " direct estimate", at("TE.direct." + w)], [v + " direct lower", at("lower.direct." + w)], [v + " direct upper", at("upper.direct." + w)], [v + " indirect estimate", at("TE.indirect." + w)], [v + " indirect lower", at("lower.indirect." + w)], [v + " indirect upper", at("upper.indirect." + w)], [v + " share direct", at("P." + w)], [v + " difference", at("TE.direct." + w) + " - " + at("TE.indirect." + w)], [v + " p", "pv(" + rId(c, e.a) + ", " + rId(c, e.b) + ")"]); });
      return { code: ["s <- netsplit(net, method = \"Back-calculation\")", "pv <- function(a, b) s$compare." + w + "$p[s$comparison %in% c(paste(a, b, sep = net$sep.trts), paste(b, a, sep = net$sep.trts))]"], checks: ch }; },
    text: function () { return "Direct and indirect evidence compared for every comparison that has both (back-calculation method)."; }
  };

  // ---- each comparison on its own ----
  var CTL = ["ctl <- list(threshold = 1e-10, tol = 1e-12, maxiter = 5000)", "own <- function(a, b, method) {   # a against b, from the studies that compared them",
    "  i <- p$treat1 == a & p$treat2 == b; j <- p$treat1 == b & p$treat2 == a", "  y <- c(p$TE[i], -p$TE[j]); v <- c(p$seTE[i], p$seTE[j])^2",
    "  tryCatch(rma(y, v, method = method, control = ctl), error = function(e) rma(y, v, method = method, control = list(threshold = 1e-8, stepadj = 0.5, maxiter = 10000)))", "}"];
  var alone = {
    id: "alone", group: AGREE, title: "Each comparison on its own", what: "An ordinary meta-analysis for each pair of treatments, using only the studies that compared them.",
    advice: function (d) { return d.k < 1 ? { state: "no", why: blocked(d) } : { state: "on", why: d.parts.length > 1 ? "Still possible although the network is not linked." : "Shows what the network adds to the head-to-head studies." }; },
    run: function (c) { var s = c.settings(), n = {}, one = 0, linked = true; try { c.net(); } catch (e) { linked = false; } var rows = c.edges().map(function (e) { var L = c.direct(e.a, e.b), v = vs(e.a, e.b), y = L.map(function (r) { return r.y; }), w = L.map(function (r) { return r.v; }), f, many = L.length > 1;
        if (many) { var q = MA().pool(y, w, { method: s.common ? "FE" : s.estimator, knha: false }); f = { mu: q.mu, lo: q.ciLo, hi: q.ciHi, tau2: q.tau2 }; } else { one++; f = wald(y[0], Math.sqrt(w[0])); }
        nums(v, f, n); if (many && !s.common) n[v + " tau2"] = f.tau2;
        return [v, String(L.length), U.ci(f, c.scale)].concat(s.common ? [] : [many ? fmt(f.tau2) : ""]).concat(linked ? [U.ci(c.pair(e.a, e.b), c.scale)] : []); });
      return { nums: n, head: ["Comparison", "Studies", c.name + " from these studies only (95% interval)"].concat(s.common ? [] : ["tau-squared"]).concat(linked ? ["From the whole network"] : []), rows: rows,
        say: [(s.common ? "Common-effect" : "Random-effects (" + s.estimator + ")") + " pooling, comparison by comparison" + (s.common ? "" : ", each with a spread of its own") + ", with normal (Wald) intervals as in the network." + (one ? " " + plural(one, "comparison") + (one === 1 ? " has" : " have") + " a single study, shown as it is." : "")],
        warn: s.common ? [] : ["With two to four studies per comparison these intervals tend to be too narrow, because the spread is poorly known."] }; },
    r: function (c) { var s = c.settings(), code = CTL.slice(), ch = []; c.edges().forEach(function (e, i) { var v = vs(e.a, e.b), o = "o" + (i + 1); code.push(o + " <- own(" + rId(c, e.a) + ", " + rId(c, e.b) + ", \"" + (s.common || e.studies < 2 ? "FE" : s.estimator) + "\")"); ch.push([v + " estimate", o + "$b"], [v + " lower", o + "$ci.lb"], [v + " upper", o + "$ci.ub"], [v + " tau2", o + "$tau2"]); }); return { code: code, checks: ch }; },
    text: function () { return "A separate pairwise meta-analysis of each comparison, from head-to-head studies only."; }
  };

  // ---- small studies ----
  var small = {
    id: "small", group: "Are small or missing studies a problem?", title: "Small-study effects against the reference", what: "Tests whether small studies give systematically different effects against the reference, each comparison having an average of its own (a comparison-adjusted funnel-plot test).",
    advice: after(function (d) { var r = "\"" + d.reference.name + "\""; return d.vsRef < 3 ? { state: "no", why: "Too few studies share a comparison with " + r + "." } : d.vsRef >= 10 ? { state: "on", why: d.vsRef + " study results against " + r + " in comparisons with two or more studies: enough to look." } : { state: "caution", why: "Not advised: " + d.vsRef + " of the 10 study results against " + r + " usually asked for. With so few it cannot tell bias from chance." }; }),
    options: function (d) { return [{ id: "test", label: "Study size measured by", choices: (d.counts ? [["n", "Number of people (Peters, for counts)"]] : []).concat([["se", "Standard error (Egger)"]]), value: d.counts ? "n" : "se", why: d.counts ? "With odds ratios the effect and its standard error are linked, which gives false alarms." : d.measure === "SMD" ? "For standardised differences the test can raise false alarms, because the effect and its standard error are linked." : "The usual test." }]; },
    run: function (c, o) {
      var ref = c.settings().ref, by = Object.create(null), used = [], names = [], per = {}, shared = false; if (!ref) throw new Error("The reference treatment is in no usable study for this effect measure. Choose another one.");
      c.rows().forEach(function (r) { if (r.t1 !== ref && r.t2 !== ref) return; var t = r.t1 === ref ? r.t2 : r.t1, w = 1 / (r.se * r.se), x = r.se; if (c.links(t, ref) < 2) return;
        if (o.test === "n") { var N = r.x.n + r.z.n, e = r.x.e + r.z.e; x = 1 / N; w = e > 0 && e < N ? 1 / (1 / e + 1 / (N - e)) : 0; } if (!(w > 0)) return;
        if (!by[t]) { by[t] = true; names.push(t); } if (per[r.study]) shared = true; per[r.study] = true; used.push({ t: t, y: r.t1 === ref ? r.est : -r.est, x: x, w: w }); });
      var scale = Math.max.apply(null, used.map(function (u) { return u.x; }).concat([0])), f = used.length ? U.regress(used.map(function (u) { return u.y; }), used.map(function (u) { return 1 / u.w; }), used.map(function (u) { return [u.x / scale].concat(names.map(function (t) { return u.t === t ? 1 : 0; })); }), { method: "FE", test: "hk" }) : null;
      if (!f || !(f.se[0] > 0)) throw new Error("Too few studies against " + ref + ", or all of the same size, so there is nothing to test.");
      var b = f.beta[0] / scale, se = f.se[0] / scale, p = T().p2t(b / se, f.df);
      return { nums: { slope: b, "standard error": se, p: p }, say: ["Test of " + used.length + " study results against " + ref + " in " + plural(names.length, "comparison") + ": " + pText(p) + ". " + (p < 0.1 ? "Small studies differ from large ones more than chance would easily give. Missing studies are one explanation; real differences between small and large studies are another." : "No clear sign that small studies differ. That does not show that no studies are missing."), "Comparisons with " + ref + " that have one study, and comparisons between other treatments, are not used."],
        warn: (used.length < 10 ? ["Only " + used.length + " of the 10 study results usually asked for."] : []).concat(shared ? ["A study with three or more arms enters more than once and is treated here as if its comparisons were separate studies."] : []) };
    },
    r: function (c, o) { var ref = rId(c, c.settings().ref); return { code: ["i <- p$treat1 == " + ref + " | p$treat2 == " + ref + "; q <- as.data.frame(p)[i, ]", "other <- ifelse(q$treat1 == " + ref + ", q$treat2, q$treat1); y <- ifelse(q$treat1 == " + ref + ", -q$TE, q$TE)"].concat(o.test === "n" ? ["N <- q$n1 + q$n2; e <- q$event1 + q$event2; x <- 1 / N; w <- ifelse(e > 0 & e < N, 1 / (1 / e + 1 / (N - e)), 0)"] : ["x <- q$seTE; w <- 1 / x^2"]).concat(["k <- ave(x, other, FUN = length) > 1 & w > 0; y <- y[k]; x <- x[k]; w <- w[k]; other <- other[k]", "f <- if (length(unique(other)) > 1) lm(y ~ x + other, weights = w) else lm(y ~ x, weights = w)", "s <- coef(summary(f))"]), checks: [["slope", "s[\"x\", 1]"], ["standard error", "s[\"x\", 2]"], ["p", "s[\"x\", 4]"]] }; },
    text: function (o, c) { return "Small-study effects: a weighted regression of the effects against " + (c.settings().ref || "the reference") + " on " + (o.test === "n" ? "one over the study size" : "their standard errors") + ", with a separate average for each comparison."; }
  };

  // ---------- R prelude ----------
  function prelude(c) {
    var A = [], s = c.settings(), M = c.measure, num = function (k) { return U.rVec(A.map(function (a) { return a[k]; })); }, coded = c.G.names.length && rId(c, c.G.names[0]) !== U.rStr(c.G.names[0]); c.R.S.forEach(function (x) { x.arms.forEach(function (a) { A.push({ id: x.id, t: a.t, e: a.e, n: a.n, m: a.m, s: a.s }); }); });
    if (!A.length) return "# no usable study";
    var W = c.R.given ? c.rows() : [], G2 = function (f) { return W.map(f).join(", "); };
    var L = c.R.given ? ["# one row per comparison; TE is treat1 compared with treat2" + (c.scale === "log" ? ", on the log scale" : ""), "p <- data.frame(studlab = c(" + G2(function (x) { return U.rStr(x.study); }) + "),", "  treat1 = c(" + G2(function (x) { return rId(c, x.t2); }) + "),", "  treat2 = c(" + G2(function (x) { return rId(c, x.t1); }) + "),", "  TE = " + U.rVec(W.map(function (x) { return x.typed === undefined ? x.est : x.typed; })) + ",", "  seTE = " + U.rVec(W.map(function (x) { return x.se; })) + ")"] : ["study <- c(" + A.map(function (a) { return U.rStr(a.id); }).join(", ") + ")", "treat <- c(" + A.map(function (a) { return rId(c, a.t); }).join(", ") + ")"];
    if (coded) L.push("# T1, T2, ... stand for: " + c.G.names.map(function (t, i) { return "T" + (i + 1) + " = " + U.rStr(t); }).join("; "));
    var plain = plainDiffers(c); if (plain) L.push("typed <- p   # the rows as they were entered");
    if (c.R.given) { if (c.R.rounded) L.push("# a study whose rounded effects do not add up: the closest effects that do, from a common-effect model of that study alone; the standard errors stay as entered", "for (id in c(" + list(c.R.S.filter(function (x) { return x.rounded; }).map(function (x) { return U.rStr(x.id); }), Infinity) + ")) { i <- p$studlab == id; p$TE[i] <- netmeta(TE, seTE, treat1, treat2, studlab, data = p[i, ], tol.multiarm = 1e6, warn = FALSE)$TE.common[cbind(p$treat1[i], p$treat2[i])] }"); } else if (c.R.counts) L.push("events <- " + num("e"), "n <- " + num("n"), "p <- pairwise(treat = treat, event = events, n = n, studlab = study, sm = \"" + M + "\", allstudies = TRUE)   # every pair of arms; 0.5 is added to every arm of a study with an empty cell");
    else L.push("m <- " + num("m"), "sd <- " + num("s"), "n <- " + num("n"), "p <- pairwise(treat = treat, mean = m, sd = sd, n = n, studlab = study, sm = \"" + M + "\")   # every pair of arms");
    if (M === "SMD" && !c.R.given) L.push("# Hedges' small-sample factor, which pairwise() leaves out; N and k: people and arms in the study (its SD is pooled over all arms)", "N <- as.numeric(tapply(n, study, sum)[p$studlab]); k <- as.numeric(tapply(n, study, length)[p$studlab])", "p$TE <- p$TE * exp(lgamma((N - k) / 2) - log(sqrt((N - k) / 2)) - lgamma((N - k - 1) / 2))", "p$seTE <- sqrt(1 / p$n1 + 1 / p$n2 + p$TE^2 / (2 * N))");
    if (c.G.parts.length !== 1 || !s.ref) return L.concat([""]).join("\n");
    // netmeta's REML and ML use a within-study covariance that differs slightly from the one implied by the standard errors for
    // standardised differences, and for risk ratios with an empty cell. There the variance is estimated with the implied one.
    var own = !s.common && s.estimator !== "DL" && c.R.S.some(function (x) { return x.arms.length > 2 && (M === "SMD" || c.R.given || (M === "RR" && x.zero)); });
    // For typed effects the difference can be clear, so the script also runs netmeta alone and prints both results (plainDiffers).
    // netmeta can also stop with REML or ML when one single comparison does not converge (Baker 2009); the same function then helps.
    var lik = !s.common && s.estimator !== "DL", args = (c.R.given ? "TE, seTE, treat1, treat2, studlab, data = p, sm = \"" + (NAME[M] && M.length < 4 ? M : "") + "\"" : "p") + ", common = " + (s.common ? "TRUE" : "FALSE") + ", random = " + (s.common ? "FALSE" : "TRUE") + ", reference.group = " + rId(c, s.ref)  + ", warn = FALSE", preset = "netmeta(" + args + ", tau.preset = tau_net(p, \"" + s.estimator + "\"))";
    if (lik) L.push("# between-study variance with the covariance of a multi-arm study that its standard errors imply", "tau_net <- function(p, method) {", "  y <- NULL; X <- NULL; V <- list(); st <- NULL; ar <- NULL; tr <- unique(c(p$treat1, p$treat2))", "  for (id in unique(p$studlab)) {", "    g <- which(p$studlab == id); a <- unique(c(p$treat1[g], p$treat2[g])); d <- v <- matrix(0, length(a), length(a), dimnames = list(a, a))",
      "    for (i in g) { t1 <- p$treat1[i]; t2 <- p$treat2[i]; d[t1, t2] <- p$TE[i]; d[t2, t1] <- -p$TE[i]; v[t1, t2] <- v[t2, t1] <- p$seTE[i]^2 }", "    b <- a[1]; o <- a[-1]; y <- c(y, d[o, b]); V[[id]] <- (outer(v[o, b], v[o, b], \"+\") - v[o, o]) / 2; st <- c(st, rep(id, length(o))); ar <- c(ar, o)", "    X <- rbind(X, outer(o, tr[-1], \"==\") - outer(rep(b, length(o)), tr[-1], \"==\"))", "  }",
      "  sqrt(rma.mv(y, bldiag(V), mods = X, intercept = FALSE, random = ~ factor(ar) | factor(st), rho = 0.5, method = method)$tau2)", "}");
    L.push("net <- " + (own ? preset : lik ? "tryCatch(netmeta(" + args + ", method.tau = \"" + s.estimator + "\"), error = function(e) " + preset + ")" : "netmeta(" + args + ", method.tau = \"DL\")"),
      "M <- list(TE = net$TE." + which(c) + ", lower = net$lower." + which(c) + ", upper = net$upper." + which(c) + ")   # row against column", "");
    if (plain) L.push("# netmeta alone, on the rows as entered: before netmeta 3.9-0 (November 2026) its " + s.estimator + " treats the comparisons of a study with three or more arms as independent; 3.9-0 and later gave this page's tau2 on the one network we compared" + (c.R.rounded ? ".\n# tol.multiarm is raised because netmeta stops when the effects of such a study do not add up exactly" : ""),
      "plain <- tryCatch(netmeta(" + args.replace("data = p,", "data = typed,") + ", method.tau = \"" + s.estimator + "\"" + (c.R.rounded ? ", tol.multiarm = 1e6" : "") + "), error = function(e) { cat(\"netmeta alone stopped:\", conditionMessage(e), \"\\n\"); NULL })",
      "if (!is.null(plain)) {", "  ref <- " + rId(c, s.ref) + "; others <- setdiff(rownames(net$TE.random), ref)",
      "  cat(\"tau2: this page\", format(net$tau2, digits = 5), \"| netmeta alone\", format(plain$tau2, digits = 5), \"\\n\")",
      "  cat(\"netmeta version\", as.character(packageVersion(\"netmeta\")), if (packageVersion(\"netmeta\") >= \"3.9.0\") \"(3.9-0 and later agreed with this page on the one network we compared; if they differ here, independence of the comparisons is not the expected reason)\" else \"(before 3.9-0: tau2 treats the comparisons as independent, which can differ from this page)\", \"\\n\")",
      "  cat(\"Each treatment against\", ref, " + (c.scale === "log" ? "\"(log scale)\", " : "") + "\"\\n\")",
      "  print(data.frame(treatment = others, page = net$TE.random[others, ref], page.se = net$seTE.random[others, ref], netmeta = plain$TE.random[others, ref], netmeta.se = plain$seTE.random[others, ref]), digits = 5, row.names = FALSE)", "}", "");
    return L.join("\n");
  }
  // Typed effects with standard errors, a study with three or more arms, and REML or ML: netmeta leaves out the covariance of that
  // study's comparisons when it estimates the between-study variance; this page uses the one the standard errors imply.
  function plainDiffers(c) { var s = c.settings(); return !!(c.R.given && !s.common && s.estimator !== "DL" && c.G.parts.length === 1 && s.ref && c.R.S.some(function (x) { return x.arms.length > 2; })); }

  P.register("network", {
    design: design, context: context, analyses: [main, geometry, league, rank, het, incons, nsplit, alone, small], primaryIds: ["main"],
    primary: function (d) { var b = blocked(d); return b && d.k > 0 ? { id: "geometry", why: "No network estimate is possible, so the description of the network comes first." } : { id: "main", why: "" }; },
    r: { packages: ["metafor", "netmeta"], prelude: prelude }
  });
  if (isNode) module.exports = { read: read, graph: graph, contrasts: contrasts, pickReference: pickReference, betweenRandom: betweenRandom, split: split };
})(typeof window !== "undefined" ? window : globalThis);
