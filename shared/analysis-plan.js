/* shared/analysis-plan.js -- AlmPlan: from pasted data to an analysis plan that can be read, ticked, changed and run.
 *
 *   design(table, det, measure)  what the plan is allowed to know: kind of data, number of studies, columns, empty cells
 *   propose(design)              every analysis that fits the data, each with a tick, its options and the reason
 *   setOn / setOption / setPrimary   the reader's changes, each kept in plan.log
 *   run(plan, table, det)        runs what is ticked; every number is also produced by
 *   rScript(plan, ...) and rCheckScript(plan, ...), which redo the same analyses in R (metafor and base R)
 *   protocolText(plan)           the plan in words, with what was changed and whether that was before or after the results
 *
 * THE RULE: a proposal never depends on the results. propose() receives only the design object, which holds no effect
 * estimate, direction, p-value or heterogeneity statistic, so data with every effect reversed get the same plan
 * (tested in unit/analysis-plan.test.mjs).
 *
 * Other kinds of data plug in with register(type, family); see analysis-plan-dta.js, -network.js, -dose.js. A family is
 *   { design(table, det, measure), analyses: [..], context(table, det, plan), primaryIds, r: { packages, prelude(ctx) } }
 * and an analysis is
 *   { id, group, title, what, advice(design) -> { state: "on" | "off" | "caution" | "no", why },
 *     options(design) -> [{ id, label, choices: [[value, label]], value, why }],
 *     run(ctx, opts) -> { est: [{ label, mu, lo, hi }], head, rows, say: [], nums: {}, warn: [] },
 *     r(ctx, opts) -> { code: [R lines], checks: [[name, R expression]] }, text(opts, ctx) -> a sentence for the protocol }
 * where nums and checks share their names. est is on the analysis scale (log for ratios).
 */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  function dep(name, file) { var g = global[name]; if (g) return g; if (isNode) return require("./" + file); throw new Error(name + " is not loaded"); }
  function A() { return dep("AlmAnalyse", "analyse-my-data.js"); }
  function MA() { return dep("AlmMaCore", "ma-core.js"); }
  function T() { return dep("AlmTail", "upper-tail.js"); }
  var families = {};

  // ---------- numbers and words ----------
  function fmt(x, d) {
    if (x === null || x === undefined || !isFinite(x)) return "NA";
    var a = Math.abs(x);
    if (d === undefined) d = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : a >= 0.1 || a === 0 ? 3 : Math.min(8, 1 - Math.floor(Math.log10(a)) + 1);
    return x.toFixed(d);
  }
  function fmtP(p) { return !isFinite(p) ? "NA" : p < 0.001 ? "<0.001" : p.toFixed(3); }
  function back(v, sc) { return sc === "log" ? Math.exp(v) : sc === "fisher" ? Math.tanh(v) : sc === "logit" ? 1 / (1 + Math.exp(-v)) : v; }
  function nullValue(sc) { return sc === "log" ? 1 : sc === "logit" ? null : 0; }
  function ci(e, sc) { return fmt(back(e.mu, sc)) + " (" + fmt(back(e.lo, sc)) + " to " + fmt(back(e.hi, sc)) + ")"; }
  function plural(n, w) { return n + " " + (n === 1 ? w : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + "ies" : w + "s"); }
  function blank(x) { return String(x === undefined || x === null ? "" : x).trim() === ""; }
  // The cells of a grouping column as group names. "raw", "Raw " and "RAW" are one group, written as it is
  // most often spelled; "NA" and "N/A" mean no value, as R reads them. Both changes are reported in notes.
  function labels(cells) {
    var of = cells.map(function (x) { return blank(x) ? null : String(x).normalize("NFC").trim().replace(/\s+/g, " "); }), seen = Object.create(null), na = 0, notes = [];
    of = of.map(function (x) { if (x !== null && /^(na|n\/a)$/i.test(x)) { na++; return null; } return x; });
    of.forEach(function (x) { if (x === null) return; var k = x.toLowerCase(), g = seen[k] || (seen[k] = Object.create(null)); g[x] = (g[x] || 0) + 1; });
    Object.keys(seen).forEach(function (k) {
      var forms = Object.keys(seen[k]), use = forms.reduce(function (a, b) { return seen[k][b] > seen[k][a] ? b : a; });
      if (forms.length > 1) notes.push("Read as one group, \"" + use + "\": " + forms.map(function (f) { return "\"" + f + "\""; }).join(", ") + ".");
      seen[k] = use;
    });
    if (na) notes.push("\"NA\" in " + plural(na, "cell") + " is read as no value. If it is a name (North America, for example), write it in full.");
    return { of: of.map(function (x) { return x === null ? null : seen[x.toLowerCase()]; }), notes: notes };
  }
  function toNum(x) { var s = String(x === undefined ? "" : x).trim(); return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) ? Number(s) : NaN; }

  // ---------- weighted regression with between-study variance (REML), several moderators ----------
  function solve(M) { // inverse and log-determinant of a small symmetric positive definite matrix
    var n = M.length, a = M.map(function (r, i) { return r.concat(r.map(function (_, j) { return i === j ? 1 : 0; })); }), ld = 0;
    for (var c = 0; c < n; c++) {
      var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
      if (!(Math.abs(a[p][c]) > 1e-12 * Math.abs(M[p][p] || 1))) return null;
      var t = a[c]; a[c] = a[p]; a[p] = t; var d = a[c][c]; ld += Math.log(Math.abs(d));
      for (var j = 0; j < 2 * n; j++) a[c][j] /= d;
      for (r = 0; r < n; r++) if (r !== c) { var f = a[r][c]; if (f) for (j = 0; j < 2 * n; j++) a[r][j] -= f * a[c][j]; }
    }
    return { inv: a.map(function (r) { return r.slice(n); }), logdet: ld };
  }
  function wls(y, v, X, t2) {
    var p = X[0].length, k = y.length, M = [], b = [], i, j, l;
    for (j = 0; j < p; j++) { M.push([]); b.push(0); for (l = 0; l < p; l++) M[j].push(0); }
    for (i = 0; i < k; i++) { var w = 1 / (v[i] + t2); for (j = 0; j < p; j++) { b[j] += w * X[i][j] * y[i]; for (l = 0; l < p; l++) M[j][l] += w * X[i][j] * X[i][l]; } }
    var S = solve(M); if (!S) return null;
    var beta = S.inv.map(function (r) { return r.reduce(function (s, x, q) { return s + x * b[q]; }, 0); }), rss = 0, slv = 0, trP = 0, trW = 0, yPPy = 0;
    for (i = 0; i < k; i++) {
      var e = y[i], wi = 1 / (v[i] + t2), h = 0; for (j = 0; j < p; j++) { e -= X[i][j] * beta[j]; for (l = 0; l < p; l++) h += X[i][j] * S.inv[j][l] * X[i][l]; }
      rss += wi * e * e; slv += Math.log(v[i] + t2); trW += wi; trP += wi - wi * wi * h; yPPy += wi * wi * e * e;
    }
    return { beta: beta, V: S.inv, rss: rss, trP: trP, ll: -0.5 * (slv + S.logdet + rss), score: 0.5 * (yPPy - trP), ml: -0.5 * (slv + rss), mlScore: 0.5 * (yPPy - trW) };
  }
  function likX(y, v, X, full) { // tau-squared maximising the restricted (or, if full, the ordinary) likelihood; the score is solved by bisection
    function at(t) { var f = wls(y, v, X, t); return f && full ? { ll: f.ml, score: f.mlScore } : f; }
    var k = y.length, m = y.reduce(function (s, x) { return s + x; }, 0) / k, s2 = y.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / Math.max(1, k - 1);
    var top = Math.max(20 * s2, 5 * Math.max.apply(null, v)), N = 120, g = [0], best = 0, i; if (!at(0)) return null;
    for (i = 1; i <= N; i++) g.push(top * Math.pow(i / N, 4));
    var fits = g.map(at); fits.forEach(function (q, j) { if (q.ll > fits[best].ll) best = j; });
    var cand = [{ t: 0, ll: fits[0].ll }];
    for (i = Math.max(1, best - 1); i <= Math.min(N, best + 1); i++) if (fits[i - 1].score > 0 && fits[i].score <= 0) {
      var lo = g[i - 1], hi = g[i]; for (var it = 0; it < 200 && hi - lo > 1e-15 * hi; it++) { var mid = (lo + hi) / 2; if (at(mid).score > 0) lo = mid; else hi = mid; }
      cand.push({ t: (lo + hi) / 2, ll: at((lo + hi) / 2).ll });
    }
    cand.sort(function (a, b) { return b.ll - a.ll || a.t - b.t; }); return cand[0].t;
  }
  // The between-study variance left over around the columns of X, by the estimators of metafor's rma().
  function tauX(y, v, X, method) {
    if (method === "FE") return 0; if (!method || method === "REML" || method === "ML") return likX(y, v, X, method === "ML");
    var k = y.length, df = k - X[0].length, f = wls(y, v, X, 0); if (!f) return null;
    if (method === "DL") return Math.max(0, (f.rss - df) / f.trP);
    if (method === "SJ") { var m = y.reduce(function (s, x) { return s + x; }, 0) / k, t0 = y.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / k; return t0 > 0 ? t0 * wls(y, v, X, t0).rss / df : 0; }
    if (method !== "PM") throw new Error("Unknown estimator " + method + "."); if (f.rss <= df) return 0; // PM: the value at which the generalised Q equals its degrees of freedom
    var lo = 0, hi = Math.max.apply(null, v), i; for (i = 0; i < 200 && wls(y, v, X, hi).rss > df; i++) { lo = hi; hi *= 2; } for (i = 0; i < 200 && hi - lo > 1e-15 * hi; i++) { var mid = (lo + hi) / 2; if (wls(y, v, X, mid).rss > df) lo = mid; else hi = mid; } return (lo + hi) / 2;
  }
  // rma(yi, vi, mods, method = "REML" (default), "ML", "DL", "PM", "SJ" or "FE", test = "knha" | "adhoc" | "z")
  function regress(y, v, X, o) {
    var k = y.length, p = X[0].length, df = k - p; if (df < 1) return null;
    var t2 = o.method !== "FE" && o.tau2 !== undefined ? o.tau2 : tauX(y, v, X, o.method); if (t2 === null) return null;
    var f = wls(y, v, X, t2), hk = o.test === "hk" || o.test === "floor", s = hk ? f.rss / df : 1; if (o.test === "floor") s = Math.max(1, s);
    var c = hk ? MA()._qt(0.975, df) : 1.959963984540054;
    return { k: k, df: df, tau2: t2, beta: f.beta, hk: hk, se: f.beta.map(function (_, j) { return Math.sqrt(s * f.V[j][j]); }), crit: c, QE: wls(y, v, X, 0).rss,
      // omnibus test of every coefficient but the first
      omnibus: function () { var q = p - 1, V = f.V.slice(1).map(function (r) { return r.slice(1); }), I = solve(V).inv, b = f.beta.slice(1), Q = 0; b.forEach(function (bi, i) { b.forEach(function (bj, j) { Q += bi * I[i][j] * bj; }); });
        return hk ? { stat: Q / s / q, df1: q, df2: df, p: T().pfUpper(Q / s / q, q, df) } : { stat: Q, df1: q, df2: null, p: T().pchisqUpper(Q, q) }; } };
  }

  // ---------- the plan object ----------
  function register(type, fam) { [].concat(type).forEach(function (t) { families[t] = fam; }); }
  function family(type) { return families[type] || null; }
  function listOf(fam, d) { return fam.expand ? fam.expand(d) : fam.analyses; }
  function propose(d) {
    var fam = families[d.type]; if (!fam) return null;
    var items = listOf(fam, d).map(function (a) {
      var adv = a.advice(d), opts = adv.state === "no" || !a.options ? [] : a.options(d);
      return { id: a.id, group: a.group, title: a.title, what: a.what, state: adv.state, why: adv.why, on: adv.state === "on", advised: adv.state === "on",
        options: opts.map(function (o) { return { id: o.id, label: o.label, choices: o.choices, value: o.value, advised: o.value, why: o.why || "" }; }) };
    });
    var pr = fam.primary ? fam.primary(d) : { id: items[0].id, why: "" };
    return { version: 1, type: d.type, measure: d.measure, design: d, items: items, primary: pr.id, advisedPrimary: pr.id, primaryWhy: pr.why, primaryIds: (fam.primaryIds || [items[0].id]).filter(function (id) { return items.some(function (i) { return i.id === id && i.state !== "no"; }); }),
      log: [], seen: false };
  }
  function item(plan, id) { return plan.items.filter(function (i) { return i.id === id; })[0]; }
  // One line per thing changed. A change made after a result was seen is listed only once an analysis has actually been run
  // with it (ran), so a setting that was clicked and never run is not reported as part of the analysis; changing it back
  // before running removes it.
  function note(plan, key, text, undone) {
    var after = !!plan.seen, kept = plan.log.filter(function (l) { return l.key === key && l.after === after && l.ran; }), earlier = plan.log.some(function (l) { return l.key === key && l.after !== after; });
    plan.log = plan.log.filter(function (l) { return !(l.key === key && l.after === after && !l.ran); });
    // Only once the page has run the plan does a later change wait for its own run; while only the quick result has been seen, the plan is
    // still to be run, so each change belongs to it as before.
    if (after) { var waits = !!plan.hasRun; if (!waits) { plan.log.push({ key: key, after: true, text: text, ran: true }); return; }
      if (!undone || kept.length || earlier) plan.log.push({ key: key, after: true, text: text, ran: false }); return; } // undone with nothing run under the changed setting: no trace
    if (!undone) plan.log.push({ key: key, after: after, text: text });
  }
  function setOn(plan, id, on) {
    var i = item(plan, id); if (!i || i.state === "no" || i.on === !!on) return false; if (!on && plan.primary === id) return false;
    i.on = !!on; note(plan, "on:" + id, (on ? "added: " : "removed: ") + i.title, i.on === i.advised); return true;
  }
  function setOption(plan, id, opt, value) {
    var i = item(plan, id), o = i && i.options.filter(function (x) { return x.id === opt; })[0]; if (!o) return false;
    var c = o.choices.filter(function (x) { return String(x[0]) === String(value); })[0]; if (!c || o.value === c[0]) return false;
    var was = o.choices.filter(function (x) { return x[0] === o.value; })[0]; o.value = c[0];
    note(plan, "opt:" + id + ":" + opt, i.title + ", " + o.label.toLowerCase() + ": " + c[1] + (o.value === o.advised ? " (the suggested setting)" : " (instead of the suggested " + o.choices.filter(function (x) { return x[0] === o.advised; })[0][1] + ")"), o.value === o.advised); return true;
  }
  function setPrimary(plan, id) {
    var i = item(plan, id); if (!i || plan.primary === id || plan.primaryIds.indexOf(id) < 0) return false;
    plan.primary = id; if (!i.on) { i.on = true; note(plan, "on:" + id, "added: " + i.title, i.on === i.advised); } // it stays ticked if another main analysis is chosen later
    note(plan, "primary", "main analysis: " + i.title + " (instead of " + item(plan, plan.advisedPrimary).title + ")", id === plan.advisedPrimary); return true;
  }
  // An analysis was run with the settings as they now are: changes made since the last run now belong to the record.
  function markRun(plan) { plan.hasRun = true; plan.log.forEach(function (l) { if (l.after) l.ran = true; }); }
  function markSeen(plan, why) { if (!plan.seen) { plan.seen = why || true; } }
  function valuesOf(i) { var o = {}; i.options.forEach(function (x) { o[x.id] = x.value; }); return o; }
  function defs(plan) { var m = {}; listOf(families[plan.type], plan.design).forEach(function (a) { m[a.id] = a; }); return m; }

  // ---------- run ----------
  function context(plan, table, det) { var c = families[plan.type].context(table, det, plan); c.plan = plan; c.get = function (id) { var i = item(plan, id); return i ? valuesOf(i) : {}; }; return c; }
  function run(plan, table, det) {
    var ctx = context(plan, table, det), D = defs(plan), order = plan.items.filter(function (i) { return i.on; });
    order.sort(function (a, b) { return (b.id === plan.primary) - (a.id === plan.primary); });
    var res = order.map(function (i) {
      var r; try { r = D[i.id].run(ctx, valuesOf(i)); } catch (e) { r = { error: e.message }; }
      r.id = i.id; r.title = i.title; r.group = i.group; r.primary = i.id === plan.primary; r.est = r.est || []; r.say = r.say || []; r.warn = r.warn || []; r.nums = r.nums || {}; return r;
    });
    return { scale: ctx.scale, measure: ctx.measure, k: ctx.k, name: ctx.name, results: res, overview: overview(plan, res, ctx), ctx: ctx };
  }
  function side(e, sc) { var n = sc === "logit" ? null : 0; return n === null ? null : e.lo > n ? 1 : e.hi < n ? -1 : 0; }
  // Every alternative estimate of the same quantity next to the primary one.
  function overview(plan, res, ctx) {
    var pr = res.filter(function (r) { return r.primary; })[0], out = { rows: [], say: [] }; if (!pr || pr.error || !pr.est.length) return out;
    var p = pr.est[0], s0 = side(p, ctx.scale); out.rows.push({ id: pr.id, label: pr.title, mu: p.mu, lo: p.lo, hi: p.hi, primary: true });
    res.forEach(function (r) { if (r === pr) return; r.est.forEach(function (e) { if (e.compare !== false) out.rows.push({ id: r.id, label: e.label, mu: e.mu, lo: e.lo, hi: e.hi }); }); });
    var alt = out.rows.slice(1); if (!alt.length || s0 === null) return out;
    var same = alt.filter(function (e) { return side(e, ctx.scale) === s0; }), flip = alt.filter(function (e) { return e.mu * p.mu < 0; });
    out.same = same.length; out.total = alt.length;
    out.say.push((same.length === alt.length ? "All " + alt.length : same.length + " of " + alt.length) + " alternative analyses leave the interval on the same side as the main analysis (" + (s0 === 0 ? "it includes no effect" : "it excludes no effect") + ").");
    var differ = alt.filter(function (e) { return side(e, ctx.scale) !== s0; }); if (differ.length) out.say.push("Different: " + differ.slice(0, 6).map(function (e) { return e.label; }).join("; ") + (differ.length > 6 ? "; and " + (differ.length - 6) + " more" : "") + ".");
    if (flip.length) out.say.push(flip.length + " of them " + (flip.length === 1 ? "has" : "have") + " the estimate on the other side of no effect.");
    return out;
  }

  // ---------- R ----------
  function rNum(x) { return x === Infinity ? "Inf" : x === -Infinity ? "-Inf" : isFinite(x) ? String(x) : "NA"; }
  function rVec(a) { return "c(" + a.map(rNum).join(", ") + ")"; }
  function rStr(s) { return JSON.stringify(String(s)).replace(/[\u007f-\uffff]/g, function (c) { return "\\u" + ("000" + c.charCodeAt(0).toString(16)).slice(-4); }); }
  function blocks(plan, out, check) {
    var D = defs(plan), L = [];
    out.results.forEach(function (r) {
      if (r.error || !D[r.id].r) { L.push("# " + r.title.replace(/[^\x20-\x7e]/g, "?") + ": " + (r.error ? "not run on the page (" + r.error.replace(/[^\x20-\x7e]/g, "?") + ")" : "no R counterpart written"), ""); return; }
      var q = D[r.id].r(out.ctx, out.ctx.get(r.id), r), ck = q.checks.filter(function (c) { return r.nums[c[0]] !== undefined; });
      L.push("# ---- " + r.title.replace(/[^\x20-\x7e]/g, "?") + " ----", check ? "tryCatch(local({" : "local({"); q.code.forEach(function (l) { L.push("  " + l); });
      if (check) ck.forEach(function (c) { L.push("  chk(" + rStr(r.id + ": " + c[0]) + ", " + c[1] + ", " + rNum(r.nums[c[0]]) + (c[2] ? ", " + c[2] : "") + ")"); });
      else L.push("  show(" + rStr(r.title) + ", c(" + ck.map(function (c) { return rStr(c[0]) + " = " + "one(" + c[1] + ")"; }).join(", ") + "))");
      L.push(check ? "}), error = function(e) { oks <<- c(oks, FALSE); cat(" + rStr(r.id) + ", ': R stopped:', substr(conditionMessage(e), 1, 200), '\\n') })" : "})", "");
    });
    return L;
  }
  function rBase(plan, out) { var f = families[plan.type].r, S = plan.design.countText && out.ctx.S, note = S && A().independenceText(S); return (note ? ["# " + A().countText(S) + ". " + note] : []).concat((f.packages || []).map(function (p) { return "suppressPackageStartupMessages(library(" + p + "))"; }).concat(["one <- function(x) if (length(x)) as.numeric(x)[1] else NA_real_"], f.prelude(out.ctx))); }
  function rScript(plan, out) {
    return ["# Analysis plan as run on the Ahmadmeta page 'Analyse my data': the same analyses in R.", "# Run with: Rscript --vanilla plan.R"].concat(rBase(plan, out),
      ["show <- function(title, x) { cat('\\n==', title, '==\\n'); print(round(x, 6)) }", ""], blocks(plan, out, false)).join("\n") + "\n";
  }
  // Prints each number next to the page's and ends with MATCH n/n or MISMATCH.
  function rCheckScript(plan, out) {
    return rBase(plan, out).concat(["oks <- logical(0)",
      "chk <- function(name, r, page, tol = 1e-5) { r <- one(r); d <- abs(r - page) / max(1, abs(page)); ok <- isTRUE(is.finite(d) && d <= tol) || (is.na(r) && is.na(page)); oks <<- c(oks, ok); cat(sprintf('%-60s R = %-14s page = %-14s %s\\n', name, formatC(r, digits = 8, format = 'g'), formatC(page, digits = 8, format = 'g'), if (ok) 'ok' else 'DIFFERS')) }", ""],
      blocks(plan, out, true), ["if (length(oks) && all(oks)) cat(sprintf('MATCH %d/%d\\n', sum(oks), length(oks))) else cat(sprintf('MISMATCH %d/%d agree\\n', sum(oks), length(oks)))"]).join("\n") + "\n";
  }

  // ---------- the plan in words ----------
  function protocolText(plan, table, det) {
    var ctx = context(plan, table, det), D = defs(plan), L = [], pr = item(plan, plan.primary), said = function (i) { return D[i.id].text ? D[i.id].text(valuesOf(i), ctx) : i.title + "."; };
    var only = table.reading && table.reading.rows.length ? table.reading.rows.map(function (f) { return A().rowChoice(f,table.headers); }) : [];
    if (only.length) L.push("Data used. Only the rows of the table with " + only.join(" and ") + ".");
    L.push("Main analysis. " + said(pr));
    if (plan.design.countText && ctx.S && A().independenceText(ctx.S)) L.push("Data used. " + A().countText(ctx.S) + ". " + A().independenceText(ctx.S));
    var rest = plan.items.filter(function (i) { return i.on && i !== pr; }); if (rest.length) L.push("Also planned. " + rest.map(said).join(" "));
    var off = plan.items.filter(function (i) { return !i.on && i.advised; }); if (off.length) L.push("Suggested by the page but left out: " + off.map(function (i) { return i.title.toLowerCase(); }).join("; ") + ".");
    L.push("How the plan was made. The page proposed it from the kind of data, the number of studies, the columns and the presence of empty cells, not from any result. " + changesText(plan));
    return L;
  }
  function changesText(plan) {
    var b = plan.log.filter(function (l) { return !l.after; }), a = plan.log.filter(function (l) { return l.after && l.ran !== false; });
    var t = b.length ? "Changed before the page showed results: " + b.map(function (l) { return l.text; }).join("; ") + ". " : plan.seen === "quick" && !a.length ? "" : "Nothing in the proposal was changed before results were shown. ";
    if (plan.seen === "quick") t = "The pooled result had already been shown on the page when the plan was made. " + t;
    if (a.length) t += "Changed after results had been seen (treat these as exploratory): " + a.map(function (l) { return l.text; }).join("; ") + ".";
    return t.trim();
  }

  // ---------- save and reuse ----------
  function save(plan) {
    return JSON.stringify({ format: "allmeta-analysis-plan", version: 1, type: plan.type, measure: plan.measure, studies: plan.design.k, countText: plan.design.countText, studiesMeaning: plan.design.countText ? "effect rows (legacy field); see countText for distinct study labels" : undefined, primary: plan.primary, seen: plan.seen, log: plan.log,
      items: plan.items.filter(function (i) { return i.state !== "no"; }).map(function (i) { return { id: i.id, on: i.on, options: valuesOf(i) }; }) }, null, 1);
  }
  // Where the plan now differs from what the page proposed.
  function differences(plan) {
    var L = []; if (plan.primary !== plan.advisedPrimary) L.push({ key: "primary", text: "main analysis: " + item(plan, plan.primary).title + " (instead of " + item(plan, plan.advisedPrimary).title + ")" });
    plan.items.forEach(function (i) {
      if (i.on !== i.advised) L.push({ key: "on:" + i.id, text: (i.on ? "added: " : "removed: ") + i.title });
      if (i.on) i.options.forEach(function (o) { if (o.value === o.advised) return; var name = function (v) { return o.choices.filter(function (c) { return c[0] === v; })[0][1]; }; L.push({ key: "opt:" + i.id + ":" + o.id, text: i.title + ", " + o.label.toLowerCase() + ": " + name(o.value) + " (instead of " + name(o.advised) + ")" }); });
    }); return L;
  }
  // Applies a saved plan to a fresh proposal (for example after new studies were added). If results of these data have been
  // seen, the caller passes seen and log on in the fresh proposal. What cannot be applied is listed, not dropped in silence.
  function load(text, plan) {
    var s; try { s = JSON.parse(text); } catch (e) { throw new Error("This is not a saved plan (the file is not JSON)."); }
    if (!s || s.format !== "allmeta-analysis-plan" || !Array.isArray(s.items)) throw new Error("This is not a plan saved by this page.");
    if (s.type !== plan.type) throw new Error("The saved plan is for another kind of data (" + s.type + "; this is " + plan.type + ").");
    var missing = [], inFile = {}, seenHere = !!plan.seen, was = seenHere ? plan.log : [];
    s.items.forEach(function (x) {
      inFile[x.id] = true; var i = item(plan, x.id);
      if (!i || i.state === "no") { if (x.on) missing.push((i ? i.title : x.id) + (i ? ": " + i.why : ": not available for these data")); return; }
      i.on = !!x.on;
      Object.keys(x.options || {}).forEach(function (k) { var o = i.options.filter(function (q) { return q.id === k; })[0], c = o && o.choices.filter(function (q) { return q[0] === x.options[k]; })[0]; if (c) o.value = c[0]; else if (x.on) missing.push(i.title + ": the choice \"" + x.options[k] + "\" is not available here"); });
    });
    plan.items.forEach(function (i) { if (!inFile[i.id]) i.on = false; });
    var p = item(plan, s.primary); if (p && plan.primaryIds.indexOf(s.primary) >= 0) { plan.primary = s.primary; } item(plan, plan.primary).on = true;
    var fromFile = (Array.isArray(s.log) ? s.log : []).filter(function (l) { return l && typeof l.text === "string"; }).map(function (l) { return { key: String(l.key), after: !!l.after, text: l.text }; });
    // Results of these data already seen: what the file changes is a change after seeing them, whenever the file was made, and what was logged here stays.
    plan.log = seenHere ? was.concat([{ key: "load", after: true, text: "a saved plan was applied" }]) : fromFile;
    differences(plan).forEach(function (l) { if (!plan.log.some(function (q) { return q.key === l.key && (!seenHere || q.text === l.text); })) plan.log.push({ key: l.key, after: seenHere, text: l.text + " (from the saved plan)" }); });
    plan.seen = plan.seen || s.seen || false;
    var loaded = { missing: missing, studiesThen: s.studies };
    if (s.countText || plan.design.countText) loaded.countThen = s.countText || s.studies + " effect rows (study count not recorded)";
    return loaded;
  }

  // The R packages the check script loads.
  function packages(plan, out) { var seen = {}, m, re = /library\((\w+)\)/g, s = rCheckScript(plan, out); while ((m = re.exec(s))) seen[m[1]] = true; return Object.keys(seen).sort(); }

  var api = { packages: packages, design: function (table, det, measure) { var f = families[det.type]; return f ? f.design(table, det, measure) : null; }, propose: propose, item: item, setOn: setOn, setOption: setOption, setPrimary: setPrimary, markSeen: markSeen, markRun: markRun, markRun: markRun, run: run,
    rScript: rScript, rCheckScript: rCheckScript, protocolText: protocolText, changesText: changesText, save: save, load: load, register: register, family: family,
    u: { fmt: fmt, fmtP: fmtP, back: back, nullValue: nullValue, ci: ci, plural: plural, blank: blank, labels: labels, toNum: toNum, rVec: rVec, rNum: rNum, rStr: rStr, regress: regress, side: side, dep: dep } };
  global.AlmPlan = api;
  if (isNode) { module.exports = api; ["pairwise", "dta", "network", "dose"].forEach(function (f) { try { require.resolve("./analysis-plan-" + f + ".js"); } catch (e) { return; } require("./analysis-plan-" + f + ".js"); }); }
})(typeof window !== "undefined" ? window : globalThis);
