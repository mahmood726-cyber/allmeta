/* shared/analysis-plan-dta.js -- the analyses AlmPlan can propose for diagnostic accuracy studies (TP, FP, FN, TN per study).
 *
 * The models are the ones in shared/dta-bivariate.js (Reitsma 2005, as R package mada) and shared/dta-glmm.js (exact counts,
 * as lme4::glmer). Each analysis carries its own R code (mada::reitsma, AUC, sroc, madad; metafor::rma; lme4::glmer; lm).
 * In a browser this file also needs dta-bivariate.js, dta-glmm.js, ma-core.js and upper-tail.js.
 *
 * Results are pairs (sensitivity and specificity), so "est" stays empty: there is no single value of no effect to compare with.
 * roc.run() returns roc = { points: [{ fpr, sens, n, label }], curve: [[fpr, sens]..], summary: { fpr, sens },
 * region: [[fpr, sens]..] (95% confidence region), prediction: [[fpr, sens]..] (95% region for a new study) }.
 *
 * Sources of the defaults: a bivariate model rather than two separate averages, and the exact counts when cells are empty:
 * Cochrane Handbook for Systematic Reviews of Diagnostic Test Accuracy, chapter 10. Deeks' test rather than Egger's: Deeks
 * 2005. Where those say nothing (four studies per group, ten per characteristic, the rule for empty cells) the choice is this
 * page's own or mada's, and the reason text says why.
 */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var P = global.AlmPlan || require("./analysis-plan.js"), U = P.u, dep = U.dep, fmt = U.fmt, fmtP = U.fmtP, plural = U.plural;
  var B = function () { return dep("AlmDTABivariate", "dta-bivariate.js"); }, G = function () { return dep("AlmDtaGlmm", "dta-glmm.js"); }, MA = function () { return dep("AlmMaCore", "ma-core.js"); }, T = function () { return dep("AlmTail", "upper-tail.js"); };
  var Z = 1.959963984540054, MIN = 4, CELLS = ["tp", "fp", "fn", "tn"];
  var METHOD = [["reml", "REML"], ["ml", "Maximum likelihood"]], RULE = [["all", "Add 0.5 to every cell of every study"], ["single", "Add 0.5 only in studies with an empty cell"]];

  // ---------- numbers and words ----------
  function expit(x) { return 1 / (1 + Math.exp(-x)); }
  function pct(p) { // never rounded to 0% or 100% when it is not
    if (!isFinite(p)) return "NA"; var x = 100 * p; if (x > 0 && x < 0.01) return "<0.01%"; if (x < 100 && x > 99.99) return ">99.99%"; return x.toFixed((x > 0 && x < 0.05) || (x < 100 && x >= 99.95) ? 2 : 1) + "%";
  }
  function pCI(a) { return pct(a[0]) + " (" + pct(a[1]) + " to " + pct(a[2]) + ")"; }
  function nCI(a) { return fmt(a[0]) + " (" + fmt(a[1]) + " to " + fmt(a[2]) + ")"; }
  function pEq(p) { return "p " + fmtP(p).replace(/^(\d)/, "= $1"); }
  function sideWords(p) { return p < 0.05 ? "a difference larger than chance would easily give" : "no clear difference, which does not show that there is none"; }
  function range(a) { return [Math.min.apply(null, a), Math.max.apply(null, a)]; }
  function finite(o) { Object.keys(o).forEach(function (k) { if (!isFinite(o[k])) throw new Error("The model gave no usable answer for these studies."); }); return o; }

  // ---------- design: what the proposal may look at ----------
  // A study can be used if all four counts are there and it has people with and people without the condition.
  function usable(table, det) {
    var m = det.mapping, wide = {}, rows = [], dropped = []; (table.widthErrors || []).forEach(function (w) { wide[w.row] = true; });
    table.rows.forEach(function (r, i) {
      var lab = m.label !== undefined && !U.blank(r[m.label]) ? String(r[m.label]).trim() : "Study " + (i + 1), s = { row: i + 1, label: lab }, why = "";
      if (wide[i + 1]) why = "it has a different number of columns";
      else { CELLS.forEach(function (c) { s[c] = U.toNum(r[m[c]]); if (!isFinite(s[c])) why = why || c.toUpperCase() + " is missing or not a number"; else if (s[c] < 0) why = why || c.toUpperCase() + " is negative"; });
        if (!why && !(s.tp + s.fn > 0)) why = "nobody in it has the condition"; if (!why && !(s.fp + s.tn > 0)) why = "everybody in it has the condition"; }
      if (why) dropped.push({ row: i + 1, label: lab, why: why }); else rows.push(s);
    });
    return { rows: rows, dropped: dropped };
  }
  function empty(s) { return CELLS.some(function (c) { return s[c] === 0; }); }
  // Extra columns that could explain differences. "Group" and similar headers are kept: here they are not a treatment arm.
  function moderators(table, det, rows) {
    var used = {}, out = []; ["label"].concat(CELLS).forEach(function (r) { if (det.mapping[r] !== undefined) used[det.mapping[r]] = true; });
    table.headers.forEach(function (h, j) {
      var name = String(h).trim(); if (used[j] || U.blank(h) || /(^|[_ .-])(id|no|nr|number|row|index)$/i.test(name) || /^(study|result|record|trial|pm)id$/i.test(name)) return;
      var v = rows.map(function (s) { return table.rows[s.row - 1][j]; }).filter(function (x) { return !gone(x); }); if (v.length < MIN) return;
      v = U.labels(v).of.filter(function (x) { return x !== null; });
      var n = {}; v.forEach(function (x) { x = String(x).trim(); n[x] = (n[x] || 0) + 1; });
      var lev = Object.keys(n), big = lev.filter(function (l) { return n[l] >= MIN; }), numeric = v.every(function (x) { return isFinite(U.toNum(x)); });
      if (numeric && lev.length >= 3 && !(lev.length <= 4 && big.length === lev.length)) out.push({ index: j, name: name, kind: "number", filled: v.length });
      else if (lev.length >= 2 && lev.length <= Math.max(2, v.length / 2)) out.push({ index: j, name: name, kind: "group", filled: v.length, groups: lev.length, usable: big.length, smallest: big.length ? Math.min.apply(null, big.map(function (l) { return n[l]; })) : 0 });
    });
    return out;
  }
  function gone(x) { return U.blank(x) || /^(na|n\/a|nan|\.|-)$/i.test(String(x).trim()); }
  function design(table, det) {
    var u = usable(table, det);
    return { type: "dta", measure: "DTA", scale: "logit", k: u.rows.length, dropped: u.dropped.length, moderators: moderators(table, det, u.rows), emptyCells: u.rows.some(empty) };
  }
  function context(table, det, plan) {
    var u = usable(table, det), S = u.rows;
    return { table: table, det: det, scale: "logit", measure: "DTA", name: "sensitivity and specificity", k: S.length, S: S, dropped: u.dropped, lab: S.map(function (s) { return s.label; }),
      col: function (j) { return S.map(function (s) { var x = table.rows[s.row - 1][j]; return gone(x) ? null : String(x).trim(); }); } };
  }
  function dropWarn(c) { return c.dropped.length ? ["Left out: " + c.dropped.map(function (d) { return d.label + " (row " + d.row + ": " + d.why + ")"; }).join("; ") + "."] : []; }

  // ---------- fits ----------
  function rule(c) { return c.get("main").cc || c.get("separate").cc || "all"; }
  function method(c) { return c.get("main").method || "reml"; }
  function biv(S, m, cc, X) {
    var f; try { f = B().fit(S, { method: m, correctionControl: cc, X: X }); } catch (e) { throw new Error("The bivariate model could not be fitted to these studies (" + e.message.replace(/^dta-bivariate: /, "") + ")."); }
    if (!f.coef.every(isFinite) || !f.vcov.every(function (r, i) { return r[i] > 0 && r.every(isFinite); })) throw new Error("The bivariate model gave no usable answer for these studies.");
    return f;
  }
  // What the model says about its own footing: a spread of zero or a perfect correlation is a limit, not a finding.
  function noSpread(f) { return f.Psi[0][0] < 1e-6 || f.Psi[1][1] < 1e-6; }
  function atLimit(f) { return noSpread(f) || Math.abs(f.Psi[0][1] / Math.sqrt(f.Psi[0][0] * f.Psi[1][1])) > 0.999; }
  function footing(f) { return (f.converged === false ? ["The fitting stopped before it settled; do not rely on this result."] : []).concat(atLimit(f) ? ["The estimated differences between studies ran to a limit (no spread, or a perfect link between sensitivity and specificity). This is common with few studies. The averages are usually still usable; the summary curve and the regions around it are not reliable."] : []); }
  // Summary measures with 95% intervals from the average logit sensitivity and logit false-positive rate and their covariance.
  // Likelihood ratios by the delta method, as in dta-bivariate.js.
  var KEYS = []; ["sensitivity", "specificity", "positive likelihood ratio", "negative likelihood ratio", "diagnostic odds ratio"].forEach(function (k) { KEYS.push(k, k + " lower", k + " upper"); });
  function summary(m, V) {
    var s = expit(m[0]), f = expit(m[1]), se0 = Math.sqrt(V[0][0]), se1 = Math.sqrt(V[1][1]);
    function ratio(l, a, b) { var h = Z * Math.sqrt(Math.max(0, a * a * V[0][0] + b * b * V[1][1] - 2 * a * b * V[0][1])); return [Math.exp(l), Math.exp(l - h), Math.exp(l + h)]; }
    return { mu: m, V: V, sens: [s, expit(m[0] - Z * se0), expit(m[0] + Z * se0)], spec: [expit(-m[1]), expit(-m[1] - Z * se1), expit(-m[1] + Z * se1)],
      lrp: ratio(Math.log(s / f), 1 - s, 1 - f), lrn: ratio(Math.log(expit(-m[0]) / expit(-m[1])), s, f), dor: ratio(m[0] - m[1], 1, 1) };
  }
  function put(prefix, q, n, few) { var a = q.sens.concat(q.spec, few ? [] : q.lrp.concat(q.lrn, q.dor)); a.forEach(function (x, i) { n[prefix + KEYS[i]] = x; }); return finite(n); }
  function keyChecks(prefix, r, few, tol) { return KEYS.slice(0, few ? 6 : 15).map(function (k, i) { var c = [prefix + k, r.replace("#", String(i + 1))]; if (tol) c.push(tol); return c; }); }
  function separateFit(c) { // two univariate random-effects averages; no link between them
    var cc = rule(c), any = c.S.some(empty), one = function (hit, miss) { var y = [], v = []; c.S.forEach(function (s) { var a = cc === "all" ? (any ? 0.5 : 0) : empty(s) ? 0.5 : 0, p = s[hit] + a, q = s[miss] + a; y.push(Math.log(p / q)); v.push(1 / p + 1 / q); }); return MA().pool(y, v, { method: "REML", knha: false }); };
    var a = one("tp", "fn"), b = one("fp", "tn"); return summary([a.mu, b.mu], [[a.se * a.se, 0], [0, b.se * b.se]]);
  }
  function exactFit(c) { return once(c, "exact", function () { return fitExact(c); }); }
  function fitExact(c) {
    var f; try { f = G().fit(c.S.map(function (s) { return { tp: s.tp, fp: s.fp, fn: s.fn, tn: s.tn }; }), { nAGQ: 1, multiStart: false }); } catch (e) { throw new Error("The exact model could not be fitted (" + e.message + ")"); }
    if (!f.converged || !f.covarianceUsable) throw new Error("The exact model did not settle on an answer for these studies.");
    var V = f.covariance, q = summary([f.par.muA, -f.par.muB], [[V[0][0], -V[0][1]], [-V[0][1], V[1][1]]]); q.limit = f.between.onBoundary; return q;
  }
  // glmer stops its search when the fit barely improves, so its last digits are looser than the page's Newton steps. If the
  // spread or the link runs to its limit the curvature there is not defined, and the two programs' intervals can differ by a little under 1%.
  function exactTol(limit) { return limit ? "1e-2" : "2e-4"; }
  function once(c, key, fit) { c.memo = c.memo || {}; if (!c.memo[key]) c.memo[key] = fit(); return c.memo[key]; } // several analyses need the same fit
  function mainFit(c) { return once(c, "main", function () { return fitMain(c); }); }
  function fitMain(c) { return biv(c.S, method(c), rule(c)); }
  // The averages of whichever analysis is the main one: what a patient's result means should follow from that.
  function chosen(c) {
    var id = c.plan.primary; if (id !== "exact" && id !== "separate") id = c.k >= MIN ? "main" : "separate";
    if (id === "main") { var f = mainFit(c); return summary(f.coef, f.vcov); } return id === "exact" ? exactFit(c) : separateFit(c);
  }
  function chosenR(c) { var id = c.plan.primary; if (id !== "exact" && id !== "separate") id = c.k >= MIN ? "main" : "separate"; return id === "main" ? ["f <- " + rBiv(c), "s <- summ(coef(f), vcov(f))"] : id === "exact" ? rExact : rSeparate(c); }
  function table4(q) { return [["Sensitivity", pCI(q.sens), "of people with the condition, the share the test finds"], ["Specificity", pCI(q.spec), "of people without it, the share the test clears"], ["Positive likelihood ratio", nCI(q.lrp), "a positive result multiplies the odds of the condition by this"], ["Negative likelihood ratio", nCI(q.lrn), "a negative result multiplies the odds of the condition by this"], ["Diagnostic odds ratio", nCI(q.dor), "one overall number; 1 means the test tells nothing"]]; }
  function sentence(q, c, how) { return "Across " + plural(c.k, "study") + " the test finds " + pCI(q.sens) + " of people who have the condition (sensitivity, 95% interval) and correctly clears " + pCI(q.spec) + " of those who do not (specificity)" + (how ? "; " + how : "") + "."; }
  var HEAD = ["", "Average (95% interval)", "Meaning"];

  // ---------- R pieces ----------
  function rBiv(c, data, m, form) { return "biv(" + (data || "d") + ", " + U.rStr(m || method(c)) + ", " + U.rStr(rule(c)) + (form ? ", " + form : "") + ")"; }
  function rSeparate(c) { return ["h <- if (" + U.rStr(rule(c)) + " == \"all\") any(d == 0) else rowSums(d == 0) > 0; h <- 0.5 * h", "one_side <- function(a, b) rma(log((a + h) / (b + h)), 1 / (a + h) + 1 / (b + h), method = \"REML\", control = list(threshold = 1e-10, tol = 1e-12, maxiter = 5000))",
    "r1 <- one_side(d$TP, d$FN); r2 <- one_side(d$FP, d$TN)", "s <- summ(c(r1$b, r2$b), diag(c(r1$se, r2$se)^2))"]; }
  var rExact = ["suppressPackageStartupMessages(library(lme4))", "k <- nrow(d); long <- data.frame(study = factor(rep(1:k, 2)), right = c(d$TP, d$TN), wrong = c(d$FN, d$FP), sens = rep(1:0, each = k), spec = rep(0:1, each = k))",
    "g <- suppressWarnings(suppressMessages(glmer(cbind(right, wrong) ~ 0 + sens + spec + (0 + sens + spec | study), data = long, family = binomial, control = glmerControl(optimizer = \"bobyqa\", optCtrl = list(maxfun = 1e5), tolPwrss = 1e-10))))",
    "turn <- diag(c(1, -1)); s <- summ(turn %*% fixef(g), turn %*% as.matrix(vcov(g)) %*% turn)"];

  // ---------- main results ----------
  function ccOption(d) { return d.emptyCells ? [{ id: "cc", label: "Empty cells", choices: RULE, value: "all", why: "A study with an empty cell needs a small addition before this model can use it. Adding it to every study treats them alike and is the usual rule of the R package mada; the analysis on exact counts needs no addition." }] : []; }
  var main = {
    id: "main", group: "Main result", title: "Average sensitivity and specificity (bivariate model)", what: "One average for each, estimated together, because a test read more strictly usually gains specificity and loses sensitivity.",
    advice: function (d) { return d.k < MIN ? { state: "no", why: "Needs at least four studies to estimate how sensitivity and specificity move together; there " + (d.k === 1 ? "is 1." : "are " + d.k + ".") } : { state: "on", why: d.k < 10 ? "The recommended model for accuracy studies. With " + d.k + " studies its intervals are approximate." : "The recommended model for accuracy studies; " + d.k + " studies are available." }; },
    options: function (d) { return [{ id: "method", label: "Fitting method", choices: METHOD, value: "reml", why: "Maximum likelihood tends to understate how much studies differ, most of all when there are few." }].concat(ccOption(d)); },
    run: function (c) {
      var f = mainFit(c), q = summary(f.coef, f.vcov); return { nums: put("", q, {}), head: HEAD, rows: table4(q), warn: dropWarn(c).concat(footing(f)),
        say: [sentence(q, c), "A positive result multiplies the odds of having the condition by " + fmt(q.lrp[0]) + ", a negative result by " + fmt(q.lrn[0]) + ". What that means for a patient depends on how likely the condition was before the test."] };
    },
    r: function (c) { return { code: ["f <- " + rBiv(c), "s <- summ(coef(f), vcov(f))"], checks: keyChecks("", "s[#]") }; },
    text: function (o, c) { return "We will average sensitivity and specificity together with the bivariate random-effects model (" + (o.method === "ml" ? "maximum likelihood" : "REML") + ")" + (c.plan.design.emptyCells ? ", adding 0.5 " + (o.cc === "single" ? "to the cells of studies with an empty cell" : "to every cell of every study because some cells are empty") : "") + ", and report likelihood ratios and the diagnostic odds ratio with 95% intervals."; }
  };
  var exact = {
    id: "exact", group: "Main result", title: "The same averages from the exact counts", what: "A model of the counts themselves (binomial), so nothing is added to empty cells.",
    advice: function (d) { return d.k < MIN ? { state: "no", why: "Needs at least four studies." } : d.k < 5 ? { state: "caution", why: "With four studies this model often fails to settle on an answer." } : d.emptyCells ? { state: "on", why: "Some cells are empty. This shows whether adding 0.5 to them mattered." } : { state: "off", why: "No cell is empty. Useful as a check when studies are small." }; },
    run: function (c) { var q = exactFit(c); return { nums: put("", q, {}), limit: q.limit, head: HEAD, rows: table4(q), say: [sentence(q, c, "exact counts, nothing added to empty cells")], warn: dropWarn(c).concat(q.limit ? ["The estimated differences between studies ran to a limit (no spread, or a perfect link between sensitivity and specificity), so the intervals are approximate."] : []) }; },
    r: function (c, o, res) { return { code: rExact, checks: keyChecks("", "s[#]", false, exactTol(res.limit)) }; },
    text: function () { return "A bivariate binomial model on the exact counts, without additions to empty cells (Laplace approximation)."; }
  };
  var separate = {
    id: "separate", group: "Main result", title: "Two separate averages", what: "Sensitivity and specificity averaged one at a time, ignoring that they move together.",
    advice: function (d) { return d.k < 2 ? { state: "no", why: "Needs at least two usable studies." } : d.k < MIN ? { state: "on", why: "With " + d.k + " studies the bivariate model cannot be fitted; this simpler one can." } : { state: "off", why: "The bivariate model does the same and also allows for the link between the two." }; },
    options: function (d) { return d.k < MIN ? ccOption(d) : []; },
    run: function (c) { var q = separateFit(c); return { nums: put("", q, {}), head: HEAD, rows: table4(q), say: [sentence(q, c, "each averaged on its own")], warn: dropWarn(c).concat(c.k < 5 ? ["With " + c.k + " studies the differences between studies can hardly be estimated, so the true uncertainty is larger than these intervals show."] : []) }; },
    r: function (c) { return { code: rSeparate(c), checks: keyChecks("", "s[#]") }; },
    text: function (o, c) { return "Separate random-effects averages of logit sensitivity and logit specificity (REML, normal intervals)" + (c.plan.design.emptyCells ? ", adding 0.5 " + (rule(c) === "single" ? "in studies with an empty cell" : "to every cell of every study because some cells are empty") : "") + "."; }
  };
  var PRE = [0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.5, 0.7];
  var patient = {
    id: "patient", group: "Main result", title: "What a result means for a patient", what: "How likely the condition is after a positive and after a negative test, starting from the chance before it.",
    advice: function (d) { return d.k < 2 ? { state: "no", why: "Needs an average from at least two studies." } : { state: "on", why: "Sensitivity and specificity do not answer the patient's question; this does. Set the starting chance to fit your patients." }; },
    options: function () { return [{ id: "pre", label: "Chance of the condition before the test", choices: PRE.map(function (p) { return [p, Math.round(100 * p) + "%"]; }), value: 0.1, why: "10% is only a starting point: use the figure for the people you would test. It is not taken from your data, because study samples often contain more people with the condition than practice does." }]; },
    run: function (c, o) {
      var q = chosen(c), p = o.pre, post = function (lr) { return B().fagan(lr, lr, p).postPos; }, a = q.lrp.map(post), b = q.lrn.map(post), ill = 1000 * p, n = {};
      ["", " lower", " upper"].forEach(function (s, i) { n["after a positive test" + s] = a[i]; n["after a negative test" + s] = b[i]; }); n["ill and found per 1000"] = ill * q.sens[0]; n["ill and missed per 1000"] = ill * expit(-q.mu[0]); n["well but positive per 1000"] = (1000 - ill) * expit(q.mu[1]); finite(n);
      var found = Math.round(n["ill and found per 1000"]), fa = Math.round(n["well but positive per 1000"]); ill = Math.round(ill);
      return { nums: n, limit: q.limit, head: ["", "Chance of the condition (95% interval)"], rows: [["Before the test", pct(p)], ["After a positive test", pCI(a)], ["After a negative test", pCI(b)]], warn: ["The intervals allow for uncertainty about the test, not about the starting chance."].concat(q.lrp[1] <= 1 && q.lrn[2] >= 1 ? ["The likelihood ratios are compatible with a test that tells nothing."] : []),
        say: ["If " + pct(p).replace(".0%", "%") + " have the condition before the test, it is " + pct(a[0]) + " after a positive result and " + pct(b[0]) + " after a negative one.",
          "Per 1000 people tested: " + ill + " have the condition, of whom " + found + " are found and " + (ill - found) + " missed; of the " + (1000 - ill) + " without it, " + fa + " get a false alarm."] };
    },
    r: function (c, o, res) { return { code: chosenR(c).concat(["post <- function(lr) { odds <- " + o.pre + " / (1 - " + o.pre + ") * lr; odds / (1 + odds) }"]), checks: (function () { var ex = c.plan.primary === "exact" ? exactTol(res.limit) : null, L = []; ["", " lower", " upper"].forEach(function (s, i) { L.push(["after a positive test" + s, "post(s[" + (7 + i) + "])"], ["after a negative test" + s, "post(s[" + (10 + i) + "])"]); });
      L.push(["ill and found per 1000", "1000 * " + o.pre + " * s[1]"], ["ill and missed per 1000", "1000 * " + o.pre + " * (1 - s[1])"], ["well but positive per 1000", "1000 * (1 - " + o.pre + ") * (1 - s[4])"]); if (ex) L.forEach(function (l) { l.push(ex); }); return L; })() }; },
    text: function (o) { return "The chance of the condition after a positive and a negative test, for a chance of " + pct(o.pre).replace(".0%", "%") + " before the test."; }
  };

  // ---------- how much do the studies differ ----------
  var DIFFER = "How much do the studies differ?";
  // Rank correlation of the observed proportions, ties sharing their mean rank (R: cor(method = "spearman")). The engine's
  // thresholdSpearman() ranks after adding 0.5, which breaks ties between studies at 100% by their size.
  function spearman(a, b) {
    var rk = function (x) { return x.map(function (v) { var less = 0, eq = 0; x.forEach(function (w) { if (w < v) less++; else if (w === v) eq++; }); return less + (eq + 1) / 2; }); }, u = rk(a), v = rk(b), m = (a.length + 1) / 2, uv = 0, uu = 0, vv = 0;
    u.forEach(function (x, i) { uv += (x - m) * (v[i] - m); uu += (x - m) * (x - m); vv += (v[i] - m) * (v[i] - m); }); return uu > 0 && vv > 0 ? uv / Math.sqrt(uu * vv) : null;
  }
  function lowerTail(a, b, x) { return x <= 0 ? 0 : x >= 1 ? 1 : T()._ibetaXY(a, b, x, 1 - x, Math.log(x), Math.log1p(-x)); }
  function qbeta(p, a, b) { var lo = 0, hi = 1; for (var i = 0; i < 200 && hi - lo > 1e-15; i++) { var m = (lo + hi) / 2; if (lowerTail(a, b, m) < p) lo = m; else hi = m; } return (lo + hi) / 2; }
  function binom(x, n, how) { // mada::madad(method = "wilson" or "clopper-pearson")
    var p = x / n; if (how === "exact") return [p, x === 0 ? 0 : qbeta(0.025, x, n - x + 1), x === n ? 1 : qbeta(0.975, x + 1, n - x)];
    var z2 = Z * Z, a = (x + z2 / 2) / (n + z2), h = Z * Math.sqrt(n) / (n + z2) * Math.sqrt(p * (1 - p) + z2 / (4 * n)); return [p, x === 0 ? 0 : Math.max(0, a - h), x === n ? 1 : Math.min(1, a + h)];
  }
  var each = {
    id: "each", group: DIFFER, title: "Each study's own result", what: "Sensitivity and specificity of every study with its interval, from the counts as entered.",
    advice: function (d) { return d.k < 1 ? { state: "no", why: "No study has all four counts and people both with and without the condition." } : { state: "on", why: "Shows the data behind the averages." }; },
    options: function () { return [{ id: "ci", label: "Interval", choices: [["wilson", "Wilson"], ["exact", "Exact (Clopper-Pearson)"]], value: "wilson", why: "Wilson intervals are on average closest to 95%; exact ones never fall below it but are wider." }]; },
    run: function (c, o) {
      var n = {}, a = [], b = [], rows = c.S.map(function (s, i) { var u = binom(s.tp, s.tp + s.fn, o.ci), v = binom(s.tn, s.fp + s.tn, o.ci); a.push(u[0]); b.push(v[0]);
        ["", " lower", " upper"].forEach(function (w, j) { n[(i + 1) + " sensitivity" + w] = u[j]; n[(i + 1) + " specificity" + w] = v[j]; }); return [s.label, s.tp + " of " + (s.tp + s.fn), pCI(u), s.tn + " of " + (s.fp + s.tn), pCI(v)]; });
      var ra = range(a), rb = range(b); return { nums: finite(n), head: ["Study", "Found", "Sensitivity (95% interval)", "Cleared", "Specificity (95% interval)"], rows: rows, warn: dropWarn(c),
        say: c.k === 1 ? ["Sensitivity is " + pct(a[0]) + " and specificity " + pct(b[0]) + " in the one usable study."] : ["Sensitivity runs from " + pct(ra[0]) + " to " + pct(ra[1]) + " and specificity from " + pct(rb[0]) + " to " + pct(rb[1]) + " across the studies. Part of that is chance."] };
    },
    r: function (c, o) { var L = []; c.S.forEach(function (_, i) { ["sens", "spec"].forEach(function (w) { var nm = (i + 1) + (w === "sens" ? " sensitivity" : " specificity"); L.push([nm, "m$" + w + "$" + w + "[" + (i + 1) + "]"], [nm + " lower", "m$" + w + "$" + w + ".ci[" + (i + 1) + ", 1]"], [nm + " upper", "m$" + w + "$" + w + ".ci[" + (i + 1) + ", 2]"]); }); });
      return { code: ["m <- suppressWarnings(madad(d, correction.control = \"none\", method = \"" + (o.ci === "exact" ? "clopper-pearson" : "wilson") + "\"))"], checks: L }; },
    text: function (o) { return "Each study's sensitivity and specificity with " + (o.ci === "exact" ? "exact (Clopper-Pearson)" : "Wilson") + " 95% intervals."; }
  };
  var het = {
    id: "het", group: DIFFER, title: "Spread between studies and threshold effect", what: "How far the true accuracy varies from study to study, and whether studies seem to have used different cut-offs.",
    advice: function (d) { return d.k < MIN ? { state: "no", why: "Needs at least four studies." } : { state: "on", why: "Always reported next to an average. I-squared is not offered: it treats sensitivity and specificity as if they did not move together." }; },
    run: function (c) {
      var f = mainFit(c), V = f.vcov, h = [0, 1].map(function (i) { return Z * Math.sqrt(f.Psi[i][i] + V[i][i]); }), s = [expit(f.coef[0]), expit(f.coef[0] - h[0]), expit(f.coef[0] + h[0])], t = [expit(-f.coef[1]), expit(-f.coef[1] - h[1]), expit(-f.coef[1] + h[1])];
      var sd = [Math.sqrt(f.Psi[0][0]), Math.sqrt(f.Psi[1][1])], rho = atLimit(f) ? null : f.corRandom, rs = spearman(c.S.map(function (s) { return s.tp / (s.tp + s.fn); }), c.S.map(function (s) { return s.fp / (s.fp + s.tn); }));
      var n = { "SD of logit sensitivity": sd[0], "SD of logit specificity": sd[1], "new study sensitivity lower": s[1], "new study sensitivity upper": s[2], "new study specificity lower": t[1], "new study specificity upper": t[2] }; if (rho !== null) n["link in the model"] = rho; if (rs !== null) n.Spearman = rs; finite(n);
      var said = ["In a new study like these, the true sensitivity would be expected between " + pct(s[1]) + " and " + pct(s[2]) + ", and the true specificity between " + pct(t[1]) + " and " + pct(t[2]) + "."];
      if (rs !== null) said.push("The rank correlation between sensitivity and the false-positive rate is " + fmt(rs, 2) + ". " + (rs > 0.3 ? "Studies that find more cases also tend to raise more false alarms, the pattern expected when studies use different cut-offs. The summary curve then describes the test better than one average." : rs < -0.3 ? "Studies that find more cases tend to raise fewer false alarms. Different cut-offs would do the opposite, so other differences between the studies are more likely at work." : "There is no clear pattern of studies trading missed cases against false alarms."));
      return { nums: n, head: ["", "Sensitivity", "Specificity"], rows: [["Spread of true values (SD, logit scale)", fmt(sd[0]), fmt(sd[1])], ["Expected in a new study (95%)", pct(s[1]) + " to " + pct(s[2]), pct(t[1]) + " to " + pct(t[2])], ["Link with the false-positive rate: rank correlation", rs === null ? "NA" : fmt(rs, 2), ""], ["Link with the false-positive rate: in the model", rho === null ? "at its limit" : fmt(rho, 2), ""]], say: said, warn: footing(f).concat(c.k < 10 ? ["With " + c.k + " studies the correlation is very uncertain."] : []) };
    },
    r: function (c) { return { code: ["f <- " + rBiv(c), "P <- f$Psi; h <- qnorm(0.975) * sqrt(diag(P) + diag(vcov(f))); m <- as.numeric(coef(f))"],
      checks: [["SD of logit sensitivity", "sqrt(P[1, 1])"], ["SD of logit specificity", "sqrt(P[2, 2])"], ["new study sensitivity lower", "plogis(m[1] - h[1])"], ["new study sensitivity upper", "plogis(m[1] + h[1])"], ["new study specificity lower", "plogis(-m[2] - h[2])"], ["new study specificity upper", "plogis(-m[2] + h[2])"], ["link in the model", "P[1, 2] / sqrt(P[1, 1] * P[2, 2])"], ["Spearman", "cor(d$TP / (d$TP + d$FN), d$FP / (d$FP + d$TN), method = \"spearman\")"]] }; },
    text: function () { return "Heterogeneity: the between-study standard deviations, the range expected in a new study, and the rank correlation of sensitivity with the false-positive rate as a sign of different cut-offs."; }
  };
  var AT = [0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
  function fprs(c) { return range(c.S.map(function (s) { return s.fp / (s.fp + s.tn); })); }
  function onCurve(c) { var r = fprs(c); return AT.filter(function (x) { return x >= r[0] && x <= r[1]; }); }
  var roc = {
    id: "roc", group: DIFFER, title: "Summary ROC curve", what: "The trade-off between finding cases and raising false alarms across the studies, with the area under the curve (AUC).",
    advice: function (d) { return d.k < MIN ? { state: "no", why: "Needs at least four studies." } : { state: "on", why: d.k < 10 ? "Shows the studies, their average and the trade-off in one picture; with " + d.k + " studies the shape of the curve is rough." : "Shows the studies, their average and the trade-off in one picture." }; },
    options: function () { return [{ id: "curve", label: "Curve", choices: [["ruttergatsonis", "Rutter-Gatsonis (HSROC)"], ["naive", "Regression of sensitivity on the false-positive rate"]], value: "ruttergatsonis", why: "The Rutter-Gatsonis curve treats the two errors alike and always rises; the regression line can fall when few studies are available." }]; },
    run: function (c, o) {
      var f = mainFit(c), E = B(), q = summary(f.coef, f.vcov), r = fprs(c), n = {}, none = noSpread(f) || !f.auc, wide = r[1] - r[0] > 1e-9, xs = none ? [] : onCurve(c), curve = [], i, x, pair = function (p) { return [p.fpr, p.tpr]; }, at = function (v) { return "sensitivity at " + Math.round(100 * v) + "% false positives"; };
      var out = { nums: n, warn: none ? [] : footing(f), roc: { points: c.S.map(function (s) { return { fpr: s.fp / (s.fp + s.tn), sens: s.tp / (s.tp + s.fn), n: s.tp + s.fp + s.fn + s.tn, label: s.label }; }), curve: curve, summary: { fpr: expit(q.mu[1]), sens: q.sens[0] }, region: E.regionEllipse(f, "confidence").map(pair), prediction: E.regionEllipse(f, "prediction").map(pair) } };
      if (none) { out.say = ["No curve is drawn: in sensitivity, in specificity or in both the studies differ no more than chance explains, so there is no trade-off to trace. The average point is the result."]; return out; }
      var auc = f.auc[o.curve === "naive" ? "naive" : "rg"]; n.AUC = auc[0]; if (wide) n["AUC over the observed range"] = auc[1]; xs.forEach(function (v) { n[at(v)] = E.srocAt(f, v, o.curve); }); finite(n);
      if (wide) for (i = 0; i <= 100; i++) { x = Math.min(0.999, Math.max(0.001, r[0] + (r[1] - r[0]) * i / 100)); curve.push([x, E.srocAt(f, x, o.curve)]); }
      if (xs.length) { out.head = ["If this share of people without the condition may get a false alarm", "the test finds this share of cases"]; out.rows = xs.map(function (v) { return [Math.round(100 * v) + "%", pct(n[at(v)])]; }); }
      out.say = ["Area under the summary curve: " + fmt(auc[0]) + " (0.5 is no better than chance; computed as in the R package mada, where the largest possible value is 0.99)." + (wide ? " Over the false-positive rates the studies actually had (" + pct(r[0]) + " to " + pct(r[1]) + ") the curve's average height is " + fmt(auc[1]) + "." : ""),
        (wide ? "The curve is drawn only where there are studies. " : "All studies have the same false-positive rate, so no curve is drawn. ") + "A single area does not say how the test does at the cut-off you would use."];
      return out;
    },
    r: function (c, o) { var ty = U.rStr(o.curve); return { code: ["f <- " + rBiv(c), "a <- AUC(f, sroc.type = " + ty + ")"], checks: [["AUC", "a$AUC"], ["AUC over the observed range", "a$pAUC"]].concat(onCurve(c).map(function (v) { return ["sensitivity at " + Math.round(100 * v) + "% false positives", "sroc(f, fpr = " + v + ", type = " + ty + ", return_function = FALSE)[1, 2]"]; })) }; },
    text: function (o) { return "A summary ROC curve (" + (o.curve === "naive" ? "regression form" : "Rutter-Gatsonis") + ") with the area under it, drawn over the observed false-positive rates with the 95% confidence region of the average."; }
  };

  // ---------- columns that may explain differences: one analysis per column ----------
  var WHY = "What might explain differences?";
  function modAdvice(d, m) {
    if (m.kind === "group" && m.usable < 2) return { state: "no", why: "Needs at least two groups with four or more studies each." }; if (m.kind === "number" && m.filled < 6) return { state: "no", why: "Needs at least six studies with a value." };
    var ok = d.moderators.filter(function (x) { return x.kind === "number" ? x.filled >= 6 : x.usable >= 2; }), b = Math.floor(d.k / 10), i = ok.indexOf(m);
    return b === 0 ? { state: "caution", why: "Not advised: " + d.k + " studies, and about 10 are usually asked for per characteristic. A chance finding is likely." } : i < b ? { state: "on", why: "Your table has the column \"" + m.name + "\" and " + d.k + " studies allow " + plural(b, "characteristic") + "." } : { state: "caution", why: d.k + " studies allow " + plural(b, "characteristic") + " (about 10 studies each), and one that comes earlier in your table is already ticked. Swap them if this one matters more." };
  }
  // Likelihood ratio test of a model with extra terms against one without, both by maximum likelihood (mada: anova()).
  function lrt(S, cc, X, one) { var a = biv(S, "ml", cc, X), b = biv(S, "ml", cc, one), s = Math.max(0, 2 * (a.logLik - b.logLik)), df = 2 * (X[0].length - 1); return { stat: s, df: df, p: T().pchisqUpper(s, df) }; }
  var ones = function (S) { return S.map(function () { return [1]; }); };
  function at(f, x) { // average at design row x of a regression fit
    var p = x.length, m = [0, 0], V = [[0, 0], [0, 0]], a, b, i, j; for (a = 0; a < 2; a++) for (i = 0; i < p; i++) { m[a] += x[i] * f.coef[a * p + i]; for (b = 0; b < 2; b++) for (j = 0; j < p; j++) V[a][b] += x[i] * x[j] * f.vcov[a * p + i][b * p + j]; }
    return summary(m, V);
  }
  function subgroup(m) { return {
    id: "sub:" + m.name, group: WHY, title: "Compare groups by " + m.name, what: "Average sensitivity and specificity in each group, and a test of whether the groups differ.",
    advice: function (d) { return modAdvice(d, m); },
    options: function () { var few = m.smallest < 10; return [{ id: "spread", label: "Spread between studies", choices: [["common", "The same in all groups"], ["own", "Its own in each group (separate fits)"]], value: few ? "common" : "own", why: few ? "A group here has fewer than 10 studies, too few to estimate its own spread well." : "Lets the groups differ in how consistent they are." }]; },
    pick: function (c) { var q = U.labels(c.col(m.index)), g = q.of, n = {}, L = [], i = []; g.forEach(function (x) { if (x !== null) { if (!n[x]) { n[x] = 0; L.push(x); } n[x]++; } }); var small = L.filter(function (l) { return n[l] < MIN; }); L = L.filter(function (l) { return n[l] >= MIN; }); g.forEach(function (x, j) { if (L.indexOf(x) >= 0) i.push(j); }); return { of: g, notes: q.notes, levels: L, small: small, n: n, i: i, none: g.filter(function (x) { return x === null; }).length }; },
    run: function (c, o) {
      var g = this.pick(c), L = g.levels, n = {}, cc = rule(c), S = g.i.map(function (i) { return c.S[i]; }), X = g.i.map(function (i) { return L.map(function (l) { return g.of[i] === l ? 1 : 0; }); }), w = g.notes.slice(), q; if (L.length < 2) throw new Error("Fewer than two groups have four or more studies.");
      if (o.spread === "own") q = L.map(function (l) { var f = biv(c.S.filter(function (_, i) { return g.of[i] === l; }), method(c), cc); if (footing(f).length) w.push(m.name + " " + l + ": the estimated spread ran to a limit, so its intervals are approximate."); return summary(f.coef, f.vcov); });
      else { var f = biv(S, method(c), cc, X); if (footing(f).length) w.push("The estimated spread ran to a limit, so the intervals are approximate."); q = L.map(function (_, j) { return at(f, L.map(function (_, i) { return i === j ? 1 : 0; })); }); }
      var t = lrt(S, cc, X.map(function (r) { return [1].concat(r.slice(1)); }), ones(S)); q.forEach(function (x, j) { put("group " + (j + 1) + " ", x, n, true); }); n["test statistic"] = t.stat; n.p = t.p; finite(n);
      if (g.small.length) w.push("Left out, with fewer than four studies: " + g.small.join(", ") + "."); if (g.none) w.push(plural(g.none, "study") + (g.none === 1 ? " has" : " have") + " no value in this column.");
      return { nums: n, levels: L, head: [m.name, "Studies", "Sensitivity (95% interval)", "Specificity (95% interval)"], rows: L.map(function (l, j) { return [l, String(g.n[l]), pCI(q[j].sens), pCI(q[j].spec)]; }), warn: w,
        say: ["Difference between the groups in sensitivity, specificity or both: " + pEq(t.p) + " (likelihood ratio test), " + sideWords(t.p) + ". Studies were not randomised to these groups, so a difference may have another cause."] };
    },
    r: function (c, o) { var g = this.pick(c), L = []; g.levels.forEach(function (_, j) { L = L.concat(keyChecks("group " + (j + 1) + " ", "m[#, " + (j + 1) + "]", true)); });
      return { code: ["g <- c(" + g.of.map(function (x) { return x === null ? "NA" : U.rStr(x); }).join(", ") + ")", "L <- c(" + g.levels.map(U.rStr).join(", ") + "); i <- g %in% L; e <- cbind(d[i, ], g = factor(g[i], levels = L))"].concat(o.spread === "own" ? ["m <- sapply(L, function(l) { f <- " + rBiv(c, "d[g %in% l, ]") + "; summ(coef(f), vcov(f)) })"] :
        ["f <- " + rBiv(c, "e", null, "~ g - 1") + "; b <- as.numeric(coef(f)); V <- vcov(f); p <- length(L)", "m <- sapply(1:p, function(j) summ(b[c(j, p + j)], V[c(j, p + j), c(j, p + j)]))"]).concat(["Q <- max(0, 2 * (logLik(" + rBiv(c, "e", "ml", "~ g") + ") - logLik(" + rBiv(c, "e", "ml") + ")))"]), checks: L.concat([["test statistic", "Q"], ["p", "pchisq(Q, 2 * (length(L) - 1), lower.tail = FALSE)"]]) }; },
    text: function (o) { return "Groups by " + m.name + ": average sensitivity and specificity in each group with four or more studies (" + (o.spread === "own" ? "separate fits" : "one model with the same between-study spread in all groups") + "), and a likelihood ratio test for a difference."; } }; }
  function trend(m) { return {
    id: "reg:" + m.name, group: WHY, title: "Trend with " + m.name, what: "Meta-regression: do sensitivity and specificity change as this number goes up?",
    advice: function (d) { return modAdvice(d, m); },
    pick: function (c) { var i = [], x = []; c.col(m.index).forEach(function (v, j) { var q = U.toNum(v === null ? "" : v); if (isFinite(q)) { i.push(j); x.push(q); } }); return { i: i, x: x }; },
    run: function (c) {
      var g = this.pick(c), k = g.x.length; if (k < 6) throw new Error("Fewer than six studies have a number in this column.");
      var mx = g.x.reduce(function (a, b) { return a + b; }, 0) / k, sx = Math.sqrt(g.x.reduce(function (a, b) { return a + (b - mx) * (b - mx); }, 0) / (k - 1)), r = range(g.x); if (!(sx > 0)) throw new Error("Every study has the same value.");
      var S = g.i.map(function (i) { return c.S[i]; }), X = g.x.map(function (x) { return [1, (x - mx) / sx]; }), cc = rule(c), f = biv(S, method(c), cc, X), t = lrt(S, cc, X, ones(S)), lo = at(f, [1, (r[0] - mx) / sx]), hi = at(f, [1, (r[1] - mx) / sx]), n = {};
      put("lowest ", lo, n, true); put("highest ", hi, n, true); n["slope of logit sensitivity"] = f.coef[1] / sx; n["slope of logit specificity"] = -f.coef[3] / sx; n["p for sensitivity"] = f.coefTable[1].p; n["p for specificity"] = f.coefTable[3].p; n["test statistic"] = t.stat; n.p = t.p; finite(n);
      return { nums: n, head: [m.name, "Sensitivity (95% interval)", "Specificity (95% interval)"], rows: [[String(r[0]) + " (lowest)", pCI(lo.sens), pCI(lo.spec)], [String(r[1]) + " (highest)", pCI(hi.sens), pCI(hi.spec)], ["Trend", pEq(n["p for sensitivity"]), pEq(n["p for specificity"])]],
        say: ["Trend in sensitivity, specificity or both: " + pEq(t.p) + " (likelihood ratio test), " + (t.p < 0.05 ? "more than chance would easily give" : "no clear trend, which does not show that there is none") + ".", "This compares studies, not people: a trend across studies need not hold within them."], warn: footing(f).concat(k < c.k ? [(c.k - k) + " of the studies have no number in this column and are left out here."] : []) };
    },
    r: function (c) { var g = this.pick(c); return { code: ["x <- " + U.rVec(g.x), "e <- cbind(d[" + U.rVec(g.i.map(function (i) { return i + 1; })) + ", ], u = (x - mean(x)) / sd(x))", "f <- " + rBiv(c, "e", null, "~ u") + "; b <- as.numeric(coef(f)); V <- vcov(f); z <- b / sqrt(diag(V))",
      "at <- function(v) { A <- rbind(c(1, v, 0, 0), c(0, 0, 1, v)); summ(A %*% b, A %*% V %*% t(A)) }", "lo <- at(min(e$u)); hi <- at(max(e$u))", "Q <- max(0, 2 * (logLik(" + rBiv(c, "e", "ml", "~ u") + ") - logLik(" + rBiv(c, "e", "ml") + ")))"],
      checks: keyChecks("lowest ", "lo[#]", true).concat(keyChecks("highest ", "hi[#]", true), [["slope of logit sensitivity", "b[2] / sd(x)"], ["slope of logit specificity", "-b[4] / sd(x)"], ["p for sensitivity", "2 * pnorm(-abs(z[2]))"], ["p for specificity", "2 * pnorm(-abs(z[4]))"], ["test statistic", "Q"], ["p", "pchisq(Q, 2, lower.tail = FALSE)"]]) }; },
    text: function () { return "Bivariate meta-regression of sensitivity and specificity on " + m.name + ", with a likelihood ratio test."; } }; }

  // ---------- does the answer depend on ... ----------
  var DEPEND = "Does the answer depend on one choice or one study?";
  var loo = {
    id: "loo", group: DEPEND, title: "Leave one study out", what: "Repeats the bivariate model without each study in turn.",
    advice: function (d) { return d.k < MIN + 1 ? { state: "no", why: "Needs at least five studies, because the model needs four." } : { state: "on", why: "Shows whether a single study carries the result." }; },
    run: function (c) {
      var n = {}, a = [], b = [], bad = [], f0 = summary(mainFit(c).coef, mainFit(c).vcov), far = [0, "", 0], rows = c.S.map(function (s, i) {
        var q; try { var f = biv(c.S.filter(function (_, j) { return j !== i; }), method(c), rule(c)); q = summary(f.coef, f.vcov); put("without " + (i + 1) + " ", q, n, true); } catch (e) { bad.push(s.label); return [s.label, "no answer", "no answer"]; }
        a.push(q.sens[0]); b.push(q.spec[0]); [Math.abs(q.sens[0] - f0.sens[0]), Math.abs(q.spec[0] - f0.spec[0])].forEach(function (d) { if (d > far[0]) far = [d, s.label]; }); return [s.label, pCI(q.sens), pCI(q.spec)]; });
      if (!a.length) throw new Error("The model could not be fitted once any study was left out."); var ra = range(a), rb = range(b), w = []; if (bad.length) w.push("The model gave no answer without: " + bad.join(", ") + ".");
      if (rule(c) === "all" && c.S.filter(empty).length === 1) w.push("One study has the only empty cell. Without it, 0.5 is no longer added to the others, so that line changes for two reasons.");
      return { nums: n, head: ["Left out", "Sensitivity (95% interval)", "Specificity (95% interval)"], rows: rows, warn: w, say: [far[0] < 0.0005 ? "Leaving out any one study makes no visible difference to the averages." : "Leaving out one study at a time moves average sensitivity between " + pct(ra[0]) + " and " + pct(ra[1]) + " and average specificity between " + pct(rb[0]) + " and " + pct(rb[1]) + "." + " The largest change, " + fmt(100 * far[0], 1) + " percentage points, comes from leaving out " + far[1].replace(/\.$/, "") + "."] };
    },
    r: function (c) { var L = []; c.S.forEach(function (_, i) { L = L.concat(keyChecks("without " + (i + 1) + " ", "m[#, " + (i + 1) + "]", true)); });
      return { code: ["m <- sapply(1:nrow(d), function(i) tryCatch({ f <- " + rBiv(c, "d[-i, ]") + "; summ(coef(f), vcov(f)) }, error = function(e) rep(NA_real_, 15)))"], checks: L }; },
    text: function () { return "Leave-one-out analyses with the settings of the bivariate model."; }
  };
  var models = {
    id: "models", group: DEPEND, title: "Other ways of fitting the model", what: "The same studies with other estimates of the spread between studies" + ", and with the other rule for empty cells if there are any.",
    advice: function (d) { return d.k < MIN ? { state: "no", why: "Needs at least four studies." } : { state: "on", why: d.emptyCells ? "Shows whether the fitting method or the rule for empty cells matters." : "Shows whether the fitting method matters." }; },
    list: function (c) { var L = []; (c.S.some(empty) ? RULE : [RULE[0]]).forEach(function (r, i, all) { [["reml", "REML"], ["ml", "Maximum likelihood"], ["mm", "Method of moments"]].forEach(function (m) { L.push([m[1] + (all.length > 1 ? (r[0] === "all" ? ", 0.5 added everywhere" : ", 0.5 added only where needed") : ""), m[0], r[0]]); }); }); return L; },
    run: function (c) {
      var n = {}, a = [], b = [], w = [], rows = []; models.list(c).forEach(function (l) { var q; try { var f = biv(c.S, l[1], l[2]); q = summary(f.coef, f.vcov); put(l[0] + " ", q, n, true); } catch (e) { w.push(l[0] + " gave no answer for these studies."); return; } a.push(q.sens[0]); b.push(q.spec[0]); rows.push([l[0], pCI(q.sens), pCI(q.spec)]); });
      if (!a.length) throw new Error("None of the methods gave an answer for these studies."); var ra = range(a), rb = range(b);
      return { nums: n, head: ["Method", "Sensitivity (95% interval)", "Specificity (95% interval)"], rows: rows, warn: w, say: ["Across these choices average sensitivity differs by at most " + fmt(100 * (ra[1] - ra[0]), 1) + " and average specificity by at most " + fmt(100 * (rb[1] - rb[0]), 1) + " percentage points."] };
    },
    r: function (c) { var code = [], L = []; models.list(c).forEach(function (l, i) { code.push("f" + i + " <- biv(d, \"" + l[1] + "\", \"" + l[2] + "\"); m" + i + " <- summ(coef(f" + i + "), vcov(f" + i + "))"); L = L.concat(keyChecks(l[0] + " ", "m" + i + "[#]", true)); }); return { code: code, checks: L }; },
    text: function (o, c) { return "Sensitivity to the fitting method (REML, maximum likelihood, method of moments)" + (c.plan.design.emptyCells ? " and to the rule for empty cells." : "."); }
  };
  var deeks = {
    id: "deeks", group: "Are small or missing studies a problem?", title: "Small-study effects (Deeks' test)", what: "Tests whether small studies make the test look better or worse than large ones do.",
    advice: function (d) { return d.k < 3 ? { state: "no", why: "Needs at least three studies." } : d.k >= 10 ? { state: "on", why: d.k + " studies: enough to look. The usual funnel tests raise false alarms with accuracy data; this one is made for them." } : { state: "caution", why: "Not advised: " + d.k + " of the 10 studies usually asked for. With so few it cannot tell bias from chance." }; },
    run: function (c) {
      var f = B().deeksTest(c.S), se = f && f.slope / f.t, z = c.S.filter(empty).length; if (!f) throw new Error("The studies are all the same size, so there is nothing to test."); if (!isFinite(f.t) || !isFinite(f.p) || Math.abs(f.t) > 1e7) throw new Error("The studies lie exactly on a line, so there is no error to test against.");
      return { nums: finite({ slope: f.slope, "standard error": se, p: f.p }), head: ["Deeks' test", "Slope", "Standard error", "p"], rows: [["Log diagnostic odds ratio against 1 / root of effective sample size", fmt(f.slope), fmt(se), fmtP(f.p)]], warn: !z ? [] : ["0.5 was added to the cells of " + plural(z, "study") + " with an empty cell." + (2 * z >= c.k ? " That is half of the studies or more, so the result may reflect the addition and not the studies." : "")],
        say: ["Deeks' test: " + pEq(f.p) + ". " + (f.p < 0.1 ? "Small studies differ from large ones more than chance would easily give (" + (f.slope > 0 ? "the test looks better" : "the test looks worse") + " in small studies). Missing studies are one explanation; real differences between small and large studies are another." : "No clear sign that small studies differ. That does not show that no studies are missing.") + " The test has little power when studies differ a lot."] };
    },
    r: function () { return { code: ["u <- halves(d, \"single\"); n1 <- d$TP + d$FN; n0 <- d$FP + d$TN; ess <- 4 * n1 * n0 / (n1 + n0) # patients studied, without the 0.5", "s <- coef(summary(lm(log(u$TP * u$TN / (u$FP * u$FN)) ~ I(1 / sqrt(ess)), weights = ess)))"], checks: [["slope", "s[2, 1]"], ["standard error", "s[2, 2]"], ["p", "s[2, 4]"]] }; },
    text: function () { return "Small-study effects: Deeks' regression of the log diagnostic odds ratio on the inverse root of the effective sample size, with p below 0.10 taken as a signal."; }
  };

  var fixed = [main, exact, separate, patient, each, het, roc, loo, models, deeks];
  function expand(d) { return [main, exact, separate, patient, each, het, roc].concat(d.moderators.map(function (m) { return m.kind === "number" ? trend(m) : subgroup(m); }), [loo, models, deeks]); }

  // ---------- R prelude ----------
  function prelude(c) {
    var col = function (r) { return U.rVec(c.S.map(function (s) { return s[r]; })); };
    return ["lab <- c(" + c.lab.map(U.rStr).join(", ") + ")", "d <- data.frame(TP = " + col("tp") + ",", "  FN = " + col("fn") + ",", "  FP = " + col("fp") + ",", "  TN = " + col("tn") + ")",
      "# 0.5 added to every cell of every study if any cell is empty (\"all\"), or only in the studies that have one (\"single\")", "halves <- function(d, rule) d[1:4] + 0.5 * (if (rule == \"all\") any(d[1:4] == 0) else rowSums(d[1:4] == 0) > 0)",
      "biv <- function(d, method, rule, form = ~ 1) suppressWarnings(reitsma(d, formula = update(form, cbind(tsens, tfpr) ~ .), method = method, correction.control = rule))",
      "# estimate, lower and upper limit of sensitivity, specificity, the two likelihood ratios (delta method) and the diagnostic odds ratio",
      "summ <- function(m, V) {", "  m <- as.numeric(m); s <- plogis(m[1]); f <- plogis(m[2]); z <- c(0, -1, 1) * qnorm(0.975)", "  ratio <- function(l, a, b) exp(l + z * sqrt(a^2 * V[1, 1] + b^2 * V[2, 2] - 2 * a * b * V[1, 2]))",
      "  c(plogis(m[1] + z * sqrt(V[1, 1])), plogis(-m[2] + z * sqrt(V[2, 2])), ratio(log(s / f), 1 - s, 1 - f), ratio(log((1 - s) / (1 - f)), s, f), ratio(m[1] - m[2], 1, 1))", "}", ""];
  }

  P.register("dta", {
    design: design, context: context, expand: expand, analyses: fixed, primaryIds: ["main", "exact", "separate"],
    primary: function (d) { return d.k >= MIN ? { id: "main", why: "" } : d.k >= 2 ? { id: "separate", why: "There are fewer than four studies, so sensitivity and specificity are averaged one at a time." } : { id: "each", why: "There are not enough usable studies for an average." }; },
    r: { packages: ["mada", "metafor"], prelude: prelude }
  });
  if (isNode) module.exports = { usable: usable, moderators: moderators, summary: summary, binom: binom, pct: pct };
})(typeof window !== "undefined" ? window : globalThis);
