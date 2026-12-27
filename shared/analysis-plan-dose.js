/* shared/analysis-plan-dose.js -- the analyses AlmPlan can propose for dose-response data: one row per study and dose, with
 * an effect against a reference dose (standard error or limits), or events and totals, or mean, SD and n.
 *
 * Estimation is shared/dose-response.js (fitDR: slope of each study by generalised least squares, restricted cubic splines by
 * REML taken to the exact optimum) and shared/ma-core.js (pooling the slopes). Restricted cubic splines and their knots at the
 * 10, 50 and 90% (5, 35, 65 and 95%) points of the doses: Harrell, Regression Modeling Strategies. Two-stage and one-stage
 * dose-response models: Greenland and Longnecker 1992; Orsini 2006; Crippa 2019. How many studies are "enough" for a curve is
 * this page's own judgement, and the reason text says why.
 *
 * COVARIANCE. All effects of a study are measured against the same reference group, so they are correlated. The correlation is
 * settled here, not in the engine, because the engine follows dosresmeta 2.2.0, whose rebuilt counts are wrong for risks
 * (Greenland-Longnecker solves the odds equation) and, with the Hamling method, for rates and risks:
 *   counts, means      exact: the covariance of two effects is the variance of the reference group
 *   effect + counts    Greenland-Longnecker, solved for the kind of data (odds, risks or rates)
 *   effect only        a stated correlation (0.5 = groups of equal size), or none
 * The engine is then given counts whose own covariance is exactly that one (see pseudo()).
 */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var P = global.AlmPlan || require("./analysis-plan.js"), U = P.u, dep = U.dep, fmt = U.fmt, fmtP = U.fmtP, plural = U.plural, toNum = U.toNum;
  var MA = function () { return dep("AlmMaCore", "ma-core.js"); }, T = function () { return dep("AlmTail", "upper-tail.js"); }, DR = function () { return dep("AlmDoseResponse", "dose-response.js"); };
  var EST = [["REML", "REML"], ["DL", "DerSimonian-Laird"], ["PM", "Paule-Mandel"], ["ML", "Maximum likelihood"], ["SJ", "Sidik-Jonkman"]];
  var CI = [["cochrane", "Hartung-Knapp; Wald if tau-squared is 0 or 2 studies (Cochrane)"], ["hk", "Hartung-Knapp always"], ["floor", "Hartung-Knapp, never narrower than Wald"], ["wald", "Wald (normal) always"]];
  var Z = 1.959963984540054, TINY = 1e-6, YES = [["yes", "Yes"], ["no", "No"]], PCT = { 3: [0.1, 0.5, 0.9], 4: [0.05, 0.35, 0.65, 0.95] };
  var NAMES = { OR: "odds ratio", RR: "risk ratio", HR: "hazard ratio", IRR: "rate ratio", ratio: "ratio", MD: "mean difference", effect: "effect" };
  function mean(a) { return a.reduce(function (s, x) { return s + x; }, 0) / a.length; }
  function max(a) { return Math.max.apply(null, a); }
  function min(a) { return Math.min.apply(null, a); }
  function sorted(a) { return a.slice().sort(function (x, y) { return x - y; }); }
  function distinct(a) { return sorted(a).filter(function (x, i, s) { return i === 0 || x !== s[i - 1]; }); }
  function norm(h) { return String(h).toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function pText(p) { return "p " + fmtP(p).replace(/^(\d)/, "= $1"); }
  function num(x) { return Number(x.toPrecision(12)); } // 0.1 * 3 is shown as 0.3
  function some(list, n) { return list.slice(0, n || 4).join("; ") + (list.length > (n || 4) ? "; and " + (list.length - (n || 4)) + " more" : ""); }
  // Enough decimals for the interval: a ratio of 1.0043 per gram is not shown as 1.00.
  function ciText(e, sc) {
    var b = [e.mu, e.lo, e.hi].map(function (v) { return U.back(v, sc); }); if (sc === "log" && e.hi - e.lo > 4) return sig(b[0]) + " (" + sig(b[1]) + " to " + sig(b[2]) + ")";
    var w = 2 * Math.min(b[0] - b[1], b[2] - b[0]), d = w > 0 && isFinite(w) ? Math.max(max(b.map(Math.abs)) < 10 ? 2 : 0, Math.min(8, 1 - Math.floor(Math.log(w) / Math.LN10))) : 2;
    return fmt(b[0], d) + " (" + fmt(b[1], d) + " to " + fmt(b[2], d) + ")";
  }
  function sig(x) { return x < 0.001 ? "below 0.001" : x > 1000 ? "above 1000" : fmt(x); } // for intervals too wide to need decimals

  // ---------- reading the table ----------
  function measureOf(h) {
    h = norm(h); var log = /^(log|ln)/.test(h), s = h.replace(/^(log|ln)/, "").replace(/(log|ln)$/, "");
    var m = /^(or|oddsratio)$/.test(s) ? "OR" : /^(rr|riskratio)$/.test(s) ? "RR" : /^(hr|hazardratio)$/.test(s) ? "HR" : /^(irr|rateratio)$/.test(s) ? "IRR" : s === "ratio" ? "ratio" : null;
    return { measure: m || (log ? "ratio" : "effect"), log: log, ratio: !!m && !log, scale: m || log ? "log" : "identity" };
  }
  function kindOf(x) { x = norm(x); return /^(cc|casecontrol)$/.test(x) ? "cc" : /^(ci|cumulativeincidence|risk)$/.test(x) ? "ci" : /^(ir|incidencerate|rate)$/.test(x) ? "ir" : null; }
  function layoutOf(m, total) { return m.dose === undefined || m.label === undefined ? null : m.est !== undefined && (m.se !== undefined || m.vi !== undefined || (m.lo !== undefined && m.hi !== undefined)) ? "effect" : m.events !== undefined && total !== undefined ? "counts" : m.mean !== undefined && m.sd !== undefined && total !== undefined ? "means" : null; }
  // Studies with one reference row and at least one other dose. What cannot be used is named in out[] with the reason.
  function read(table, det) {
    var m = det.mapping, H = table.headers, total = m.total !== undefined ? m.total : m.n, pers = false, kind = -1, wide = {}, by = {}, order = [], used = {};
    Object.keys(m).forEach(function (r) { used[m[r]] = true; });
    if (total === undefined || /^(peryears?|personyears?|pyears|pyrs?|py|persontime|followup)$/.test(norm(H[total]))) H.forEach(function (h, j) { if (/^(peryears?|personyears?|pyears|pyrs?|py|persontime|followup)$/.test(norm(h)) && (!used[j] || j === total)) { total = j; pers = true; } });
    H.forEach(function (h, j) { if (used[j] || !/^(type|design|studytype|studydesign)$/.test(norm(h))) return; var v = table.rows.map(function (r) { return r[j]; }).filter(function (x) { return !U.blank(x) && norm(x) !== "na"; }); if (v.length && v.every(kindOf)) kind = j; });
    var L = layoutOf(m, total), em = L === "effect" ? measureOf(det.effectIs || H[m.est]) : null, sc = L === "effect" ? em.scale : L === "means" ? "identity" : "log";
    var o = { layout: L, scale: sc, measure: em ? em.measure : L === "means" ? "MD" : null, doseName: m.dose === undefined ? "dose" : String(H[m.dose]).trim(), persons: pers, studies: [], out: [], notes: [], lost: 0 };
    if (!L) return o;
    (table.widthErrors || []).forEach(function (w) { wide[w.row] = true; });
    var bad = [], ignored = [], guessed = [];
    table.rows.forEach(function (r, i) {
      var name = U.blank(r[m.label]) ? "" : String(r[m.label]).trim(), g = function (j) { return j === undefined ? NaN : toNum(r[j]); }, q = { row: i + 1, dose: g(m.dose) };
      if (wide[i + 1] || !name) { o.lost++; bad.push("row " + (i + 1) + (wide[i + 1] ? " (wrong number of cells)" : " (no study name)")); return; }
      if (!by[name]) { by[name] = { label: name, rows: [], type: null, broken: false }; order.push(name); } var s = by[name];
      if (kind >= 0 && !s.type) s.type = kindOf(r[kind] === undefined ? "" : r[kind]);
      if (!isFinite(q.dose)) { o.lost++; bad.push("row " + (i + 1) + " (no dose)"); return; }
      q.cases = g(L === "means" ? undefined : m.events); q.n = g(total); q.ok = true;
      if (L === "counts") q.ok = q.cases >= 0 && q.n > 0 && (pers || q.cases <= q.n) && isFinite(q.n);
      else if (L === "means") { q.mean = g(m.mean); q.sd = g(m.sd); q.ok = isFinite(q.mean) && q.sd > 0 && q.n >= 2 && isFinite(q.n); }
      else {
        var e = g(m.est), noE = U.blank(r[m.est]) || /^(na|n\/a|nan|\.|-|ref\.?|reference)$/i.test(String(r[m.est]).trim()), se = g(m.se), lo = g(m.lo), hi = g(m.hi);
        if (!(se > 0) && g(m.vi) > 0) se = Math.sqrt(g(m.vi));
        q.y = noE ? null : em.ratio ? (e > 0 ? Math.log(e) : NaN) : e; q.raw = noE ? null : e;
        if (!(se > 0) && isFinite(lo) && isFinite(hi) && hi > lo && (!em.ratio || lo > 0)) { se = em.ratio ? (Math.log(hi) - Math.log(lo)) / (2 * Z) : (hi - lo) / (2 * Z); q.lim = [lo, hi]; }
        q.v = se > 0 && isFinite(se) ? se * se : null; q.se = q.v === null ? null : se; q.zero = q.y === 0;
        q.ok = q.zero || (q.v !== null && isFinite(q.y) && q.y !== null); if (q.y === null && q.v === null) { q.blank = true; q.ok = true; }
      }
      if (!q.ok) { o.lost++; bad.push("row " + (i + 1) + " of " + name + (L === "effect" ? (q.v === null ? " (standard error missing or zero)" : " (effect missing or not a possible value)") : L === "counts" ? " (events or total missing or impossible)" : " (mean, SD or n missing or impossible)")); return; }
      s.rows.push(q);
    });
    order.forEach(function (name) {
      var s = by[name], R = s.rows, ref = null, c;
      function no(why) { o.out.push({ label: name, why: why }); o.lost += R.length; }
      if (L === "effect") {
        c = R.filter(function (q) { return q.zero && q.v === null; });
        if (!c.length) { c = R.filter(function (q) { return q.zero; }); if (c.length === 1) ignored.push(name); }
        if (!c.length) { c = R.filter(function (q) { return q.blank; }); if (c.length === 1 && c[0].dose === min(R.map(function (q) { return q.dose; }))) guessed.push(name); else if (c.length === 1) c = []; }
        if (c.length > 1) return no("more than one row could be the reference (effect 0, or ratio 1)");
        if (!c.length) return no("no reference row: add the row of the dose the others are compared with (effect " + (em.ratio ? "1" : "0") + ", standard error left empty)");
        ref = c[0]; o.lost += R.filter(function (q) { return q.blank && q !== ref; }).length; R = R.filter(function (q) { return !q.blank || q === ref; });
      } else { if (!R.length) return no("no usable row"); ref = R.reduce(function (a, b) { return b.dose < a.dose ? b : a; }); }
      if (R.length < 2) return no("only one usable dose, so there is nothing to compare it with");
      if (distinct(R.map(function (q) { return q.dose; })).length < R.length) return no("two rows have the same dose");
      s.rows = [ref].concat(R.filter(function (q) { return q !== ref; })); s.counted = s.rows.every(function (q) { return q.cases >= 0 && q.n > 0; }); o.studies.push(s);
    });
    var own = o.studies.map(function (s) { return s.label; }); ignored = ignored.filter(function (x) { return own.indexOf(x) >= 0; }); guessed = guessed.filter(function (x) { return own.indexOf(x) >= 0; });
    if (ignored.length) o.notes.push("In " + plural(ignored.length, "study") + " (" + some(ignored) + ") the reference row has a standard error. It is not used: an effect of a dose against itself is 0 without error. If your standard errors belong to each group on its own, and not to the comparison with the reference, this analysis does not fit your data.");
    if (guessed.length) o.notes.push("In " + plural(guessed.length, "study") + " (" + some(guessed) + ") the lowest dose has no effect and no standard error; it is taken as the reference.");
    if (bad.length) o.notes.push("Not used: " + some(bad) + ".");
    if (o.out.length) o.notes.push(plural(o.out.length, "study") + " left out: " + some(o.out.map(function (x) { return x.label + " (" + x.why + ")"; }), 3) + ".");
    o.kinds = o.studies.map(function (s) { return s.type; }).filter(function (t, i, a) { return t && a.indexOf(t) === i; });
    return o;
  }

  // ---------- numbers chosen from the doses alone ----------
  function pretty(x) { // the largest of 1, 2, 5, 10, 20 ... not above x
    var b = 0, j = Math.floor(Math.log(x) / Math.LN10); for (var e = j - 1; e <= j + 1; e++) [1, 2, 5].forEach(function (f) { var v = num(f * Math.pow(10, e)); if (v <= x * (1 + 1e-9) && v > b) b = v; }); return b;
  }
  function quantile(s, p) { var h = (s.length - 1) * p, l = Math.floor(h); return s[l] + (h - l) * (s[Math.min(l + 1, s.length - 1)] - s[l]); }
  function knotsOf(doses, nk) { // percentiles of all doses; when several fall on the same dose, percentiles of the different doses
    function ok(k) { return k.every(function (x, i) { return i === 0 || x > k[i - 1]; }); }
    var k = PCT[nk].map(function (p) { return quantile(sorted(doses), p); }), u = distinct(doses); if (ok(k)) return { at: k, all: true };
    k = PCT[nk].map(function (p) { return quantile(u, p); }); return u.length >= nk && ok(k) ? { at: k, all: false } : null;
  }
  function curvePossible(studies, nk) { // can the doses given tell the curve apart from a line? (rank of the design)
    var all = []; studies.forEach(function (s) { s.rows.forEach(function (q) { all.push(q.dose); }); }); var kn = distinct(all).length >= nk && knotsOf(all, nk); if (!kn) return false;
    var X = []; studies.forEach(function (s) { var b0 = DR().rcsBasis(s.rows[0].dose, kn.at); s.rows.slice(1).forEach(function (q) { X.push(DR().rcsBasis(q.dose, kn.at).map(function (v, j) { return v - b0[j]; })); }); });
    if (X.length <= nk - 1) return false; try { DR()._internal.qrLS(X, X.map(function () { return 0; })); return true; } catch (e) { return false; }
  }
  function points(d) { // round doses spread over the range, without the reference
    var st = pretty((d.doseMax - d.doseMin) / 4), a = []; for (var i = Math.ceil(d.doseMin / st - 1e-9); i * st <= d.doseMax * (1 + 1e-12) && a.length < 12; i++) a.push(num(i * st)); return a;
  }

  // ---------- design: what the proposal may look at ----------
  function design(table, det, measure) {
    var r = read(table, det), S = r.studies, all = [], span = [], lev = []; S.forEach(function (s) { var x = s.rows.map(function (q) { all.push(q.dose); return q.dose; }); span.push(max(x) - min(x)); lev.push(x.length); });
    var d = { type: det.type, layout: r.layout, measure: r.measure, scale: r.scale, k: S.length, dropped: r.lost, moderators: [], doseName: r.doseName, rows: all.length, out: r.out, counted: S.filter(function (s) { return s.counted; }).length, kinds: r.kinds || [], persons: r.persons };
    if (r.layout === "counts") d.measure = r.persons || (d.kinds.length === 1 && d.kinds[0] === "ir") ? "IRR" : /^(OR|RR|IRR)$/.test(measure || "") ? measure : d.kinds.length === 1 && d.kinds[0] === "ci" ? "RR" : "OR";
    d.distinct = distinct(all).length; d.levels = lev; d.three = lev.filter(function (n) { return n >= 3; }).length;
    if (S.length) { d.doseMin = min(all); d.doseMax = max(all); d.span = quantile(sorted(span), 0.5); d.gapRatio = max(span) / min(span); d.gaps = [min(span), max(span)];
      var refs = S.map(function (s) { return s.rows[0].dose; }); d.refs = distinct(refs); d.commonRef = d.refs.reduce(function (a, b) { var n = function (x) { return refs.filter(function (y) { return y === x; }).length; }; return n(b) > n(a) ? b : a; }); }
    d.curve3 = curvePossible(S, 3); d.four = lev.filter(function (n) { return n >= 4; }).length;
    // how curves differ between studies: a covariance matrix of 2 (3) numbers per study, seen only in studies with 3 (4) doses; needs one study more than that
    d.free3 = d.three >= 3; d.curve4 = curvePossible(S, 4) && d.four >= 4;
    d.problem = !r.layout ? "Not possible with these columns. Give one row per study and dose, with a study name, the dose, and one of: the effect and its standard error or limits; events and total; mean, SD and n."
      : S.length < 2 ? "Needs at least two usable studies" + (S.length ? "; found 1" : "") + "." + (r.out.length ? " Not usable: " + some(r.out.map(function (x) { return x.label + " (" + x.why + ")"; }), 3) + "." : "") : null;
    d.short = !r.layout ? "Not possible with these columns; see the linear trend." : "Needs at least two usable studies; see the linear trend."; return d;
  }
  function stepChoices(d) { var top = pretty(d.span / 4), a = []; for (var e = -2; e <= 1; e++) [1, 2, 5].forEach(function (f) { var v = num(f * Math.pow(10, Math.floor(Math.log(top) / Math.LN10) + e)); if (v >= top / 10 * 0.999 && v <= d.span * 1.000001) a.push(v); }); if (a.indexOf(1) < 0 && d.span >= 1 && d.span <= 1000) a.push(1); return { list: distinct(a), value: d.span >= 2 && d.span <= 10 ? 1 : top }; } // 1 cup, 1 glass: easier to read than 0.5 or 2
  function covChoices(d) {
    var rho = [["r0.5", "Correlation 0.5 between effects of one study"], ["r0.3", "Correlation 0.3"], ["r0.7", "Correlation 0.7"], ["indep", "None (treat the effects as unrelated)"]];
    if (d.layout !== "effect") return { list: [["exact", "Worked out from the " + (d.layout === "means" ? "SD and n" : "counts") + " of the reference group"], ["indep", "None (treat the effects as unrelated)"]], value: "exact", why: "Every dose of a study is compared with the same reference group. Your columns give the size of that shared part exactly." };
    if (d.scale === "log" && d.counted) return { list: [["gl", "Rebuilt from cases and totals (Greenland-Longnecker)"]].concat(rho), value: "gl", why: "Every dose of a study is compared with the same reference group. Your cases and totals show how large the shared part is." + (d.counted < d.k ? " " + plural(d.k - d.counted, "study") + " without them " + (d.k - d.counted === 1 ? "gets" : "get") + " the correlation 0.5." : "") };
    return { list: rho, value: "r0.5", why: "Every dose of a study is compared with the same reference group, so its effects go up and down together. Without cases and totals the strength of that link has to be assumed; 0.5 is what groups of equal size give." };
  }

  // ---------- effects and their covariance ----------
  // Greenland-Longnecker: counts that keep the totals and give the reported ratios. Odds: one equation in the log odds of the
  // reference group, solved by bisection; risks and rates: closed form.
  function glParts(rows, type) {
    var tot = 0, N = 0, A; rows.forEach(function (q) { tot += q.cases; N += q.n; }); if (!(tot > 0) || (type !== "ir" && !(tot < N))) return null;
    var y = rows.map(function (q, i) { return i ? q.y : 0; });
    if (type === "cc") { var lo = -80 - max(y.map(Math.abs)), hi = -lo, f = function (t) { return rows.reduce(function (s, q, i) { return s + q.n / (1 + Math.exp(-t - y[i])); }, 0); };
      for (var it = 0; it < 200; it++) { var mid = (lo + hi) / 2; if (f(mid) < tot) lo = mid; else hi = mid; } A = rows.map(function (q, i) { return q.n / (1 + Math.exp(-lo - y[i])); }); }
    else { var w = rows.map(function (q, i) { return q.n * Math.exp(y[i]); }), sw = w.reduce(function (a, b) { return a + b; }, 0); A = w.map(function (x) { return tot * x / sw; }); }
    var s = A.map(function (a, i) { return type === "cc" ? 1 / a + 1 / (rows[i].n - a) : type === "ci" ? 1 / a - 1 / rows[i].n : 1 / a; }); return s.every(function (x) { return x > 0 && isFinite(x); }) ? s : null;
  }
  // One study: y and v against its reference, and parts: part[0] is the reference group's share, part[i] the other group's.
  // The correlation of effects i and j is part[0] / sqrt((part[0] + part[i]) (part[0] + part[j])); null means unrelated.
  function effects(s, L, o, notes) {
    var R = s.rows, e = { label: s.label, dose: R.map(function (q) { return q.dose; }), row: R[0].row }, a, n;
    if (L === "counts") {
      var ir = o.measure === "IRR", add = R.some(function (q) { return q.cases === 0 || (!ir && q.cases === q.n); }) ? 0.5 : 0; a = R.map(function (q) { return q.cases + add; }); n = R.map(function (q) { return ir ? q.n : q.n + 2 * add; }); if (add) notes.zero.push(s.label);
      var g = a.map(function (x, i) { return o.measure === "OR" ? Math.log(x / (n[i] - x)) : Math.log(x / n[i]); }); e.y = g.map(function (x) { return x - g[0]; });
      e.part = a.map(function (x, i) { return o.measure === "OR" ? 1 / x + 1 / (n[i] - x) : o.measure === "RR" ? 1 / x - 1 / n[i] : 1 / x; });
    } else if (L === "means") { e.y = R.map(function (q) { return q.mean - R[0].mean; }); e.part = R.map(function (q) { return q.sd * q.sd / q.n; }); }
    if (L !== "effect") { e.v = e.part.map(function (p, i) { return i ? p + e.part[0] : 0; }); if (o.cov === "indep") e.part = null; return e; }
    e.y = R.map(function (q, i) { return i ? q.y : 0; }); e.v = R.map(function (q, i) { return i ? q.v : 0; }); if (o.cov === "indep") { e.part = null; return e; }
    var rho = o.cov === "gl" ? 0.5 : Number(o.cov.slice(1)); e.part = R.map(function (_, i) { return i ? 1 / rho - 1 : 1; });
    if (o.cov === "gl") { var p = s.counted ? glParts(R, o.ctype === "column" ? s.type || o.other : o.ctype) : null; if (p) { e.part = p; e.gl = true; } else if (R.length > 2) notes[s.counted ? "unmatched" : "uncounted"].push(s.label); }
    return e;
  }
  function cov(e, i, j) { return i === 0 || j === 0 ? 0 : i === j ? e.v[i] : e.part ? Math.sqrt(e.v[i] * e.v[j]) * e.part[0] / Math.sqrt((e.part[0] + e.part[i]) * (e.part[0] + e.part[j])) : 0; }
  // Rows for fitDR. Rates with A = 1 / part cases, and person-time that gives exactly the effect y, reproduce the correlation above:
  // the engine's Greenland-Longnecker step starts at its solution. y is divided by f so that mean differences do not overflow exp().
  function pseudo(list, f) { return list.map(function (e, k) { return { id: String(k + 1), rows: e.dose.map(function (x, i) { var A = e.part ? 1 / e.part[i] : 1, y = e.y[i] / f; return { dose: x, cases: A, n: A * Math.exp(-y), logrr: i ? y : 0, se: i ? Math.sqrt(e.v[i]) / f : null, type: "ir" }; }) }; }); }
  function engine(list, opts) {
    var f = Math.max(1, max([].concat.apply([], list.map(function (e) { return e.y.map(Math.abs); })))), none = !list[0].part;
    opts.covariance = none ? "indep" : "gl"; opts.type = "ir"; var r = DR().fitDR(pseudo(list, f), opts); if (!r.ok) throw new Error("The model could not be fitted: " + r.error + "."); r.f = f; return r;
  }
  function slopes(list) { var r = engine(list, { model: "linear", proc: "2stage", method: "fixed" }); return r.perStudy.map(function (p) { return { b: p.beta[0] * r.f, v: p.cov[0][0] * r.f * r.f }; }); }

  function mainOptions(plan) { var o = {}; P.item(plan, "main").options.forEach(function (x) { o[x.id] = x.value; }); return o; }
  function context(table, det, plan) {
    var r = read(table, det), d = plan.design, o = mainOptions(plan), c = { table: table, det: det, read: r, d: d, scale: r.scale, measure: o.measure || d.measure, k: r.studies.length, step: o.step || 1, doseName: r.doseName, notes: r.notes.slice() };
    c.name = NAMES[c.measure] || "effect"; c.effects = function (covariance) { var n = { zero: [], unmatched: [], uncounted: [] }, L = r.studies.map(function (s) { return effects(s, r.layout, { measure: c.measure, cov: covariance || o.cov, ctype: o.ctype, other: other(d) }, n); }); L.notes = n; return L; };
    if (d.problem || !o.cov) { c.S = c.y = c.v = c.lab = c.E = []; return c; }
    c.E = c.effects(); var n = c.E.notes;
    if (n.zero.length) c.notes.push("No events" + (c.measure === "IRR" ? "" : ", or only events,") + " at some dose in " + plural(n.zero.length, "study") + " (" + some(n.zero) + "): 0.5 was added to the counts at every dose of " + (n.zero.length === 1 ? "that study" : "those studies") + ".");
    if (n.uncounted.length) c.notes.push("No usable cases and totals in " + plural(n.uncounted.length, "study") + " (" + some(n.uncounted) + "): a correlation of 0.5 between the effects is assumed there.");
    if (n.unmatched.length) c.notes.push("In " + plural(n.unmatched.length, "study") + " (" + some(n.unmatched) + ") no counts fit both the totals and the reported ratios: a correlation of 0.5 between the effects is assumed there. Check whether the option for the kind of counts is right.");
    c.S = slopes(c.E).map(function (s, i) { return { label: c.E[i].label, yi: s.b * c.step, vi: s.v * c.step * c.step, row: c.E[i].row }; });
    c.y = c.S.map(function (s) { return s.yi; }); c.v = c.S.map(function (s) { return s.vi; }); c.lab = c.S.map(function (s) { return s.label; });
    c.doses = []; c.E.forEach(function (e) { c.doses = c.doses.concat(e.dose); }); c.per = fmtDose(c.step) + (c.step === 1 ? " unit" : " units") + " of " + c.doseName; return c;
  }
  function fmtDose(x) { return String(num(Number(x.toPrecision(4)))); }

  // ---------- pooling with the plan's settings ----------
  function pool(y, v, o) {
    var method = o.model === "common" ? "FE" : o.estimator, C = MA(), u = Math.sqrt(mean(v)), hk = false; // u: slopes per gram can be tiny, and the search stops at a fixed distance
    y = y.map(function (x) { return x / u; }); v = v.map(function (x) { return x / (u * u); }); var f = C.pool(y, v, { method: method, knha: false });
    if (method !== "FE" && y.length > 1) { hk = o.ci === "hk" || o.ci === "floor" || (o.ci === "cochrane" && y.length > 2 && f.tau2 > TINY * mean(v)); if (hk) f = C.pool(y, v, { method: method, knha: true, knhaFloor: o.ci === "floor" }); }
    return { mu: f.mu * u, se: f.se * u, lo: f.ciLo * u, hi: f.ciHi * u, tau2: f.tau2 * u * u, I2: f.I2, Q: f.Q, hk: hk, k: y.length };
  }
  function rOpts(o) { return U.rStr(o.model === "common" ? "FE" : o.estimator) + ", " + U.rStr(o.ci); }
  function settings(o) { return o.model === "common" ? "common-effect model" : (o.estimator + ", " + ({ cochrane: "Cochrane interval rule", hk: "Hartung-Knapp", floor: "Hartung-Knapp with floor", wald: "Wald interval" })[o.ci]); }
  function nums(prefix, f, o) { o = o || {}; o[prefix + "estimate"] = f.mu; o[prefix + "lower"] = f.lo; o[prefix + "upper"] = f.hi; return o; }
  function checks(prefix, r) { return [[prefix + "estimate", r + "$b"], [prefix + "lower", r + "$ci.lb"], [prefix + "upper", r + "$ci.ub"]]; }
  function sideText(f, sc) { var n = U.nullValue(sc); return U.side(f, sc) === 0 ? " The interval includes " + n + " (no relation with dose), which does not show that there is none." : " The interval excludes " + n + " (no relation with dose)."; }
  function twoUp(d, n, f) { return d.problem ? { state: "no", why: d.short } : d.k < n ? { state: "no", why: "Needs at least " + (n === 3 ? "three" : n) + " studies." } : f(); }

  // ---------- the curve ----------
  function curveFit(c, o) {
    var key = o.knots + o.model; c.curves = c.curves || {}; if (c.curves[key]) return c.curves[key];
    var kn = knotsOf(c.doses, Number(o.knots)); if (!kn) throw new Error("Too few different doses for " + o.knots + " knots.");
    // one-stage REML: the same likelihood as pooling the curves of the studies, and studies with a single dose still count
    var r = engine(c.E, { model: "rcs", knots: kn.at, proc: "1stage", method: o.model === "common" ? "fixed" : "reml", polish: true });
    if (!r.waldNonlin) throw new Error("The doses given cannot tell a curve from a line.");
    r.kn = kn; r.at = function (x, ref) { return r.predict([x], ref).map(function (p) { return { mu: p.logRR * r.f, lo: p.ciLo * r.f, hi: p.ciHi * r.f }; })[0]; }; return (c.curves[key] = r);
  }
  function lineFit(c) { var f = pool(c.y, c.v, c.get("main")); f.at = function (x, ref) { var m = (x - ref) / c.step, a = f.lo * m, b = f.hi * m; return { mu: f.mu * m, lo: Math.min(a, b), hi: Math.max(a, b) }; }; return f; }
  // Data for the figure. A study whose reference dose is not the one of the figure is moved along the fitted line or curve.
  function figure(c, f, ref) {
    var q = { x: [], mu: [], lo: [], hi: [], ref: ref, points: [], doseName: c.doseName, note: "" }, a = c.d.doseMin, b = c.d.doseMax, xs = distinct(c.doses.concat([ref])); for (var i = 0; i <= 80; i++) xs.push(a + (b - a) * i / 80);
    distinct(xs).forEach(function (x) { var p = f.at(x, ref); q.x.push(x); q.mu.push(p.mu); q.lo.push(p.lo); q.hi.push(p.hi); });
    c.E.forEach(function (e) { var up = f.at(e.dose[0], ref).mu; if (e.dose[0] !== ref) q.note = "Studies with another reference dose than " + fmtDose(ref) + " are moved up or down to meet the fitted relation at their own reference dose."; e.dose.forEach(function (x, j) { if (j) q.points.push({ x: x, y: e.y[j] + up, se: Math.sqrt(e.v[j]), study: e.label }); }); }); return q;
  }
  function refDose(c) { var p = c.get("predict"); return p.ref === undefined ? c.d.commonRef : p.ref; }

  // ---------- analyses ----------
  function ctypeOptions(d) {
    var L = [["cc", "Odds ratios (cases among cases and controls)"], ["ci", "Risk ratios (cases among people)"], ["ir", "Rate or hazard ratios (cases per person-time)"]]; if (d.kinds.length) L.unshift(["column", "As your study type column says"]);
    return { list: L, value: d.kinds.length ? "column" : other(d) };
  }
  function other(d) { return d.persons || d.measure === "HR" || d.measure === "IRR" ? "ir" : d.measure === "OR" ? "cc" : "ci"; }
  var main = {
    id: "main", group: "Main result", title: "Linear trend", what: "How much the outcome changes for each step up in dose, averaged over the studies. A straight line through each study's reference dose.",
    advice: function (d) { return d.problem ? { state: "no", why: d.problem } : twoUp(d, 2, function () { return { state: "on", why: d.k + " studies with " + d.distinct + " different doses from " + fmtDose(d.doseMin) + " to " + fmtDose(d.doseMax) + ". A straight line needs the least from the data and gives one number to report." }; }); },
    options: function (d) {
      var o = [], st = stepChoices(d), cv = covChoices(d), ct = ctypeOptions(d);
      if (d.layout === "counts") o.push({ id: "measure", label: "Effect measure", choices: d.persons ? [["IRR", "Rate ratio"]] : [["OR", "Odds ratio"], ["RR", "Risk ratio"], ["IRR", "Rate ratio (total is person-time)"]], value: d.measure, why: d.persons ? "Your totals are person-time." : "Odds ratios also fit case-control studies; risk ratios are easier to read but need people followed over time." });
      o.push({ id: "step", label: "Show the effect per", choices: st.list.map(function (v) { return [v, fmtDose(v) + (v === 1 ? " unit" : " units") + " of dose"]; }), value: st.value, why: "Chosen from the doses: in half of the studies the doses span " + fmtDose(d.span) + " or more. It changes the way the result is shown, not the test." });
      o.push({ id: "cov", label: "Link between effects of the same study", choices: cv.list, value: cv.value, why: cv.why });
      if (cv.value === "gl") o.push({ id: "ctype", label: "What the counts belong to", choices: ct.list, value: ct.value, why: ct.value === "column" ? "Your table says so for each study." : "Taken from the column names; change it if it is wrong." });
      o.push({ id: "model", label: "Model", choices: [["random", "Random effects"], ["common", "Common effect"]], value: "random", why: "Different studies rarely have exactly the same relation with dose." });
      o.push({ id: "estimator", label: "Between-study variance", choices: EST, value: "REML", why: "REML is the method Cochrane recommends." });
      o.push({ id: "ci", label: "Interval", choices: CI, value: "cochrane", why: "Cochrane's rule: Hartung-Knapp allows for tau-squared being estimated; it can misbehave with two studies or when tau-squared is 0." });
      o.push({ id: "pi", label: "Prediction interval", choices: YES, value: d.k >= 5 ? "yes" : "no", why: d.k >= 5 ? "Shows how much the trend may differ in a new setting." : "Too uncertain with fewer than 5 studies." }); return o;
    },
    run: function (c, o) {
      var inc = fmtDose(c.step) + " in " + c.doseName, f = lineFit(c), sc = c.scale, n0 = nums("", f), out = { est: [{ label: "Linear trend", mu: f.mu, lo: f.lo, hi: f.hi }], say: [], nums: n0, warn: c.notes.slice(), studies: c.S, curve: figure(c, f, refDose(c)) };
      n0.tau2 = f.tau2; if (o.model !== "common") n0.I2 = f.I2; c.E.forEach(function (_, i) { n0["study " + (i + 1) + " slope"] = c.y[i]; n0["study " + (i + 1) + " SE"] = Math.sqrt(c.v[i]); });
      out.say.push((sc === "log" ? "Each increase of " + inc + " multiplies the " + c.name + " by " + ciText(f, sc) : "Each increase of " + inc + " changes the " + c.name + (c.name === "effect" ? "" : " from the reference") + " by " + ciText(f, sc)) + ", from " + f.k + " studies (" + settings(o) + (o.model !== "common" && o.ci === "cochrane" ? ": " + (f.hk ? "Hartung-Knapp used" : "Wald used, because " + (f.k === 2 ? "there are two studies" : "tau-squared is 0")) : "") + ")." + sideText(f, sc));
      if (o.model !== "common" && o.pi === "yes" && f.k > 2) { var p = MA().predictionInterval({ mu: f.mu, se: f.se, tau2: f.tau2, k: f.k }); n0["prediction lower"] = p.lo; n0["prediction upper"] = p.hi; out.pi = p; out.say.push("95% prediction interval " + ciText({ mu: f.mu, lo: p.lo, hi: p.hi }, sc).replace(/^.*\(|\)$/g, "") + ": the range expected for the true trend in a new study."); }
      out.say.push("This assumes that every step has the same effect, at low and at high doses.");
      if (o.cov === "indep") out.warn.push("The effects of a study share a reference group. Treating them as unrelated is known to be wrong for such data; use it only for comparison."); else if (/^r/.test(o.cov) && c.d.three) out.warn.push("The correlation of " + o.cov.slice(1) + " between effects of the same study is an assumption, not something read from your data.");
      if (o.model === "common") out.warn.push("A common-effect model assumes the same trend in every study; the interval leaves out differences between studies.");
      out.head = ["Study", "Doses (reference first)", (sc === "log" ? c.name.charAt(0).toUpperCase() + c.name.slice(1) : "Change") + " per " + fmtDose(c.step) + " (95% interval)"]; out.rows = c.S.map(function (s, i) { var h = Z * Math.sqrt(s.vi); return [s.label, c.E[i].dose.map(fmtDose).join(", "), ciText({ mu: s.yi, lo: s.yi - h, hi: s.yi + h }, sc)]; }); return out;
    },
    r: function (c, o) { var ch = checks("", "r").concat([["tau2", "r$tau2"], ["I2", "r$I2", "1e-4"], ["prediction lower", "r$b - half"], ["prediction upper", "r$b + half"]]); c.E.forEach(function (_, i) { ch.push(["study " + (i + 1) + " slope", "yi[" + (i + 1) + "]"], ["study " + (i + 1) + " SE", "sqrt(vi[" + (i + 1) + "])"]); });
      return { code: ["r <- fit(yi, vi, " + rOpts(o) + ")", "half <- qt(0.975, r$k - 1) * sqrt(r$tau2 + r$se^2)"], checks: ch }; },
    text: function (o, c) { return c.d.problem ? "No dose-response analysis can be planned: " + c.d.problem : "We will fit a straight line through the reference dose of each study by generalised least squares, " + ({ exact: "with the covariance of the effects worked out from the reference group", gl: "with the covariance of the effects rebuilt from cases and totals (Greenland and Longnecker)", indep: "treating the effects of a study as unrelated" }[o.cov] || "assuming a correlation of " + o.cov.slice(1) + " between the effects of a study") + ", and pool the slopes (" + c.name + " per " + fmtDose(c.step) + " of " + c.doseName + ") " + (o.model === "common" ? "with a common-effect model." : "with a random-effects model, " + o.estimator + " between-study variance, and " + ({ cochrane: "a Hartung-Knapp interval, or a Wald-type interval if there are two studies or tau-squared is zero (the Cochrane rule)", hk: "a Hartung-Knapp interval", floor: "a Hartung-Knapp interval that is never narrower than the Wald-type one", wald: "a Wald-type interval" })[o.ci] + (o.pi === "yes" ? ", with a 95% prediction interval." : ".")); }
  };

  function curveAdvice(d) {
    if (d.problem) return { state: "no", why: d.short };
    if (d.distinct < 3) return { state: "no", why: "A curve needs at least 3 different doses; there are " + d.distinct + "." };
    if (!d.curve3) return { state: "no", why: "The doses overlap too little between and within studies to tell a curve from a line." };
    var few = (d.three ? plural(d.three, "study") : "no study") + (d.three > 1 ? " have" : " has") + " three or more doses";
    if (d.three < 3) return { state: "caution", why: "Not advised: " + few + ". A bend is seen within a study only from three doses, the reference included." };
    if (d.k < 5) return { state: "caution", why: "Not advised with " + d.k + " studies: how much curves differ between studies takes several numbers to describe, and fewer than 5 studies say little about them." };
    return { state: "on", why: few + ", with " + d.distinct + " different doses in all, so the straight line can be checked." };
  }
  var curve = {
    id: "curve", group: "Is it a straight line?", title: "Curved relation", what: "A smooth curve (restricted cubic spline: bends in the middle, straight at both ends) and a test of whether it departs from a straight line.",
    advice: curveAdvice,
    options: function (d) { return [{ id: "knots", label: "Knots (points where the curve may bend)", choices: [["3", "3, at the 10, 50 and 90% points of the doses"]].concat(d.curve4 ? [["4", "4, at the 5, 35, 65 and 95% points of the doses"]] : []), value: "3", why: d.curve4 ? "Three describe most dose relations; four can follow one more bend but ask more of the data." : "Four would need at least four studies with four or more doses each." },
      { id: "model", label: "Model", choices: (d.free3 ? [["random", "Random effects (every study its own curve)"]] : []).concat([["common", "Common effect (one curve for all)"]]), value: d.free3 ? "random" : "common", why: d.free3 ? "Different studies rarely have exactly the same curve." : "How curves differ between studies can only be estimated from three or more studies with three or more doses each." }]; },
    run: function (c, o) {
      var f = curveFit(c, o), w = f.waldNonlin, n = { "chi-square of the bend": w.chi2, "p of the bend": w.p }, ref = refDose(c); f.kn.at.forEach(function (x, i) { n["knot " + (i + 1)] = x; });
      return { nums: n, curve: figure(c, f, ref), warn: (f.kn.all ? [] : ["Several studies share the same doses, so the knots were placed by the different doses and not by how often each occurs."]).concat(o.model === "common" ? ["One curve for all studies: the intervals and the p-value leave out differences between studies, so both look more certain than they are if studies differ."] : [], c.k < 5 && o.model !== "common" ? ["With " + c.k + " studies the differences between curves are estimated very poorly; read the band with care."] : []),
        head: ["Test", "Chi-square", "Degrees of freedom", "p"], rows: [["Departure from a straight line", fmt(w.chi2), String(w.df), fmtP(w.p)]],
        say: ["Test of departure from a straight line: " + pText(w.p) + ", " + (w.p < 0.05 ? "more bend than chance would easily give, so read the curve and not only the linear trend." : "no clear sign of a bend. That does not show that the relation is straight; a few studies can hide one."), "Knots at " + f.kn.at.map(fmtDose).join(", ") + " (" + c.doseName + "). The band is a normal (Wald) interval" + (o.model === "common" ? "." : " from a random-effects model (REML)."), "Beyond the outer knots the curve is a straight line by construction, so its ends rest on few data."] };
    },
    r: function (c, o) { var ch = [["chi-square of the bend", "drop(crossprod(b, solve(V, b)))"], ["p of the bend", "pchisq(drop(crossprod(b, solve(V, b))), length(b), lower.tail = FALSE)"]]; for (var i = 1; i <= Number(o.knots); i++) ch.push(["knot " + i, "m$kn[" + i + "]"]); return { code: ["m <- curve_fit(" + o.knots + ", " + U.rStr(o.model) + ")", "b <- m$b[-1]; V <- m$V[-1, -1, drop = FALSE]"], checks: ch }; },
    text: function (o) { return "A curved relation by restricted cubic splines with " + o.knots + " knots at fixed percentiles of the doses (" + (o.model === "common" ? "one curve for all studies" : "random effects, REML") + "), with a Wald test of departure from a straight line."; }
  };

  var predict = {
    id: "predict", group: "Main result", title: "Effect at chosen doses", what: "What the fitted relation says at a few doses, each against the same reference dose.",
    advice: function (d) { return d.problem ? { state: "no", why: d.short } : { state: "on", why: "Easier to use than a slope: shows the size of the effect at doses people actually meet." }; },
    options: function (d) { var a = curveAdvice(d), v = a.state === "on" ? "curve" : "line", R = distinct(d.refs.slice(0, 5).concat([d.commonRef, d.doseMin]));
      return [{ id: "from", label: "Read from", choices: [["line", "The linear trend"]].concat(a.state === "no" ? [] : [["curve", "The curve"]]), value: v, why: v === "curve" ? "The data can show a curve, and a curve does not force every step to have the same effect." : "The data are thin for a curve." },
        { id: "ref", label: "Reference dose", choices: R.map(function (x) { return [x, fmtDose(x)]; }), value: d.commonRef, why: d.refs.length === 1 ? "The reference dose of every study." : "The reference dose used most often by the studies." }]; },
    run: function (c, o) {
      var f = o.from === "curve" ? curveFit(c, curveOpts(c)) : lineFit(c), n = {}, X = points(c.d).filter(function (x) { return x !== o.ref; }), lo = c.E.map(function (e) { return min(e.dose); }), hi = c.E.map(function (e) { return max(e.dose); }), thin = [], vague = [];
      var rows = X.map(function (x) { var p = f.at(x, o.ref), k = lo.filter(function (l, i) { return l <= x && hi[i] >= x; }).length; if (k < 2) thin.push(fmtDose(x)); if (c.scale === "log" && p.hi - p.lo > Math.log(100)) vague.push(fmtDose(x)); nums("dose " + x + " ", p, n); return [fmtDose(x), ciText(p, c.scale), String(k)]; });
      return { nums: n, head: [c.doseName.charAt(0).toUpperCase() + c.doseName.slice(1), c.name.charAt(0).toUpperCase() + c.name.slice(1) + " against " + fmtDose(o.ref) + " (95% interval)", "Studies whose doses reach it"], rows: rows, curve: figure(c, f, o.ref), warn: (vague.length ? ["At " + c.doseName + " " + vague.join(", ") + " the interval runs over more than a hundredfold: the data do not settle the " + (o.from === "curve" ? "curve" : "line") + " there, and the estimate should not be used."] : []).concat(thin.length ? ["Fewer than two studies cover " + c.doseName + " " + thin.join(", ") + "; there the result rests on the shape assumed."] : []),
        say: ["Read from the " + (o.from === "curve" ? "curve" : "straight line") + ", each dose against " + fmtDose(o.ref) + "."] };
    },
    r: function (c, o) { var X = points(c.d).filter(function (x) { return x !== o.ref; }), ch = [], q = curveOpts(c); X.forEach(function (x, i) { ["estimate", "lower", "upper"].forEach(function (n, j) { ch.push(["dose " + x + " " + n, "p[" + (i + 1) + ", " + (j + 1) + "]"]); }); });
      return { code: ["x <- " + U.rVec(X) + "; ref <- " + U.rNum(o.ref)].concat(o.from === "curve" ? ["m <- curve_fit(" + q.knots + ", " + U.rStr(q.model) + ")", "D <- sweep(rcs(x, m$kn), 2, rcs(ref, m$kn))", "est <- drop(D %*% m$b); se <- sqrt(rowSums((D %*% m$V) * D))", "p <- cbind(est, est - qnorm(0.975) * se, est + qnorm(0.975) * se)"]
        : ["r <- fit(yi, vi, " + rOpts(c.get("main")) + "); m <- (x - ref) / step", "p <- cbind(m * c(r$b), pmin(m * r$ci.lb, m * r$ci.ub), pmax(m * r$ci.lb, m * r$ci.ub))"]), checks: ch }; },
    text: function (o, c) { return "Effects at round doses over the range studied against " + fmtDose(o.ref) + " (" + c.doseName + "), read from the " + (o.from === "curve" ? "curve" : "linear trend") + "."; }
  };
  function curveOpts(c) { var o = c.get("curve"); return o.knots ? o : { knots: "3", model: c.d.free3 ? "random" : "common" }; }

  var het = {
    id: "het", group: "How much do the studies differ?", title: "Heterogeneity of the trend", what: "How far the true slopes of the studies spread, with an interval for that spread.",
    advice: function (d) { return twoUp(d, 3, function () { return { state: "on", why: d.k < 5 ? "Always reported; with " + d.k + " studies expect a very wide interval." : "Always reported next to a pooled effect." }; }); },
    run: function (c) {
      var o = c.get("main"), f = pool(c.y, c.v, { model: "random", estimator: "REML", ci: "wald" }), q = dep("AlmHetCI", "heterogeneity-ci.js").qProfileCI(c.S.map(function (s) { return { est: s.yi, v: s.vi }; })), p = T().pchisqUpper(f.Q, c.k - 1), per = " for " + c.per + (c.scale === "log" ? " on the log scale" : "");
      return { nums: { Q: f.Q, "p of Q": p, tau2: f.tau2, "tau2 lower": q.tau2Lo, "tau2 upper": q.tau2Hi, I2: f.I2, "I2 lower": q.I2Lo, "I2 upper": q.I2Hi }, head: ["", "Estimate", "95% interval"],
        rows: [["tau (SD of the true slopes" + per + ")", fmt(Math.sqrt(f.tau2)), fmt(Math.sqrt(q.tau2Lo)) + " to " + fmt(Math.sqrt(q.tau2Hi))], ["I-squared (share of the variation not due to chance)", fmt(f.I2, 0) + "%", fmt(q.I2Lo, 0) + "% to " + fmt(q.I2Hi, 0) + "%"], ["Q test", fmt(f.Q) + " on " + (c.k - 1) + " df", pText(p)]],
        say: ["The true slopes are estimated to vary with a standard deviation of " + fmt(Math.sqrt(f.tau2)) + per + "; the data are compatible with anything from " + fmt(Math.sqrt(q.tau2Lo)) + " to " + fmt(Math.sqrt(q.tau2Hi)) + "."].concat(o.model === "common" ? ["The main analysis uses a common-effect model, which ignores this spread."] : []) };
    },
    r: function () { return { code: ["u <- sqrt(mean(vi)); r <- one_fit(yi / u, vi / u^2, \"REML\", \"z\")", "q <- confint(r, control = list(tol = 1e-12, maxiter = 10000, tau2.max = 1e4 * max(vi, var(yi)) / u^2))$random"], checks: [["Q", "r$QE"], ["p of Q", "r$QEp"], ["tau2", "r$tau2 * u^2"], ["tau2 lower", "q[\"tau^2\", \"ci.lb\"] * u^2"], ["tau2 upper", "q[\"tau^2\", \"ci.ub\"] * u^2"], ["I2", "r$I2", "1e-4"], ["I2 lower", "q[\"I^2(%)\", \"ci.lb\"]", "1e-4"], ["I2 upper", "q[\"I^2(%)\", \"ci.ub\"]", "1e-4"]] }; },
    text: function () { return "Heterogeneity of the slopes: tau-squared (REML) and I-squared with Q-profile intervals, and Cochran's Q."; }
  };

  var DEP = "Does the answer depend on one choice or one study?";
  var loo = {
    id: "loo", group: DEP, title: "Leave one study out", what: "Repeats the linear trend without each study in turn.",
    advice: function (d) { return twoUp(d, 3, function () { return { state: "on", why: "Shows whether a single study carries the result." }; }); },
    run: function (c) {
      var o = c.get("main"), n = {}, s0 = U.side(pool(c.y, c.v, o), c.scale), diff = [], rows = [], est = c.S.map(function (s, i) { var keep = function (_, j) { return j !== i; }, f = pool(c.y.filter(keep), c.v.filter(keep), o); nums("without " + (i + 1) + " ", f, n); rows.push([s.label, ciText(f, c.scale), o.model === "common" ? "" : fmt(f.I2, 0) + "%"]); if (U.side(f, c.scale) !== s0) diff.push(s.label); return { label: "Without " + s.label, mu: f.mu, lo: f.lo, hi: f.hi }; });
      var a = est.reduce(function (x, y) { return y.mu < x.mu ? y : x; }), b = est.reduce(function (x, y) { return y.mu > x.mu ? y : x; }), show = function (e) { return ciText(e, c.scale).replace(/ \(.*/, ""); };
      return { est: est, nums: n, head: ["Left out", c.name.charAt(0).toUpperCase() + c.name.slice(1) + " per " + fmtDose(c.step) + " (95% interval)", "I-squared"], rows: rows, say: ["Leaving out one study at a time moves the " + c.name + " per " + c.per + " between " + show(a) + " and " + show(b) + "." + (diff.length ? " Whether the interval includes no effect changes without: " + diff.join(", ") + "." : " Whether the interval includes no effect does not hang on any single study.")] };
    },
    r: function (c) { var ch = []; c.S.forEach(function (_, i) { ["estimate", "lower", "upper"].forEach(function (n, j) { ch.push(["without " + (i + 1) + " " + n, "m[" + (j + 1) + ", " + (i + 1) + "]"]); }); }); return { code: ["m <- sapply(seq_along(yi), function(i) { r <- fit(yi[-i], vi[-i], " + rOpts(c.get("main")) + "); c(r$b, r$ci.lb, r$ci.ub) })"], checks: ch }; },
    text: function () { return "Leave-one-out analyses of the linear trend with the same settings."; }
  };
  var covs = {
    id: "covs", group: DEP, title: "Other assumptions about the shared reference group", what: "Repeats the linear trend with other values for the link between effects of the same study.",
    advice: function (d) { return twoUp(d, 2, function () { return d.layout !== "effect" ? { state: "off", why: "The link is worked out from your numbers, not assumed." } : d.three === 0 ? { state: "no", why: "Every study has a single effect, so there is no link to assume." } : d.scale === "log" && d.counted === d.k ? { state: "off", why: "The link is rebuilt from your cases and totals; useful as a check." } : { state: "on", why: "Without cases and totals the link is an assumption, so its weight should be shown." }; }); },
    list: function (d) { return covChoices(d).list.filter(function (x) { return x[0] !== "gl"; }).sort(function (a, b) { return (a[0] === "indep" ? "r0" : a[0]) < (b[0] === "indep" ? "r0" : b[0]) ? -1 : 1; }); },
    run: function (c) {
      var o = c.get("main"), n = {}, rows = [], est = covs.list(c.d).map(function (l) { var s = slopes(c.effects(l[0])), f = pool(s.map(function (x) { return x.b * c.step; }), s.map(function (x) { return x.v * c.step * c.step; }), o), name = l[0] === "indep" ? "No link" : l[0] === "exact" ? "From the reference group" : "Correlation " + l[0].slice(1); nums(l[0] + " ", f, n); rows.push([name, ciText(f, c.scale)]); return { label: name, mu: f.mu, lo: f.lo, hi: f.hi }; }), sd = est.map(function (e) { return U.side(e, c.scale); });
      return { est: est, nums: n, head: ["Link between effects of a study", c.name.charAt(0).toUpperCase() + c.name.slice(1) + " per " + fmtDose(c.step) + " (95% interval)"], rows: rows, say: [sd.every(function (x) { return x === sd[0]; }) ? "Whether the interval includes no effect is the same under all of them." : "Whether the interval includes no effect depends on this assumption."] };
    },
    r: function (c) { var ch = []; return { code: covs.list(c.d).map(function (l, i) { ch = ch.concat(checks(l[0] + " ", "r" + i)); return "s" + i + " <- slopes(" + U.rStr(l[0]) + "); r" + i + " <- fit(s" + i + "[1, ], s" + i + "[2, ], " + rOpts(c.get("main")) + ")"; }), checks: ch }; },
    text: function () { return "The linear trend repeated under other assumptions about the correlation between effects of the same study."; }
  };
  var highlow = {
    id: "highlow", group: DEP, title: "Highest against lowest dose", what: "Takes only the highest and the lowest dose of each study and pools that comparison in the ordinary way.",
    advice: function (d) { return twoUp(d, 2, function () { return d.gapRatio > 2 ? { state: "off", why: "The distance between the highest and lowest dose runs from " + fmtDose(d.gaps[0]) + " to " + fmtDose(d.gaps[1]) + " across the studies, so the average mixes unlike comparisons. The doses in between are not used." } : { state: "on", why: "The studies span similar distances in dose, so the comparison means much the same in each. It assumes no shape, but does not use the doses in between." }; }); },
    run: function (c) {
      var o = c.get("main"), n = {}, S = highlow.pairs(c), f = pool(S.map(function (s) { return s.yi; }), S.map(function (s) { return s.vi; }), o); nums("", f, n); n.tau2 = f.tau2;
      return { est: [{ label: "Highest against lowest dose", mu: f.mu, lo: f.lo, hi: f.hi, compare: false }], nums: n, studies: S, head: ["Study", "Comparison", c.name.charAt(0).toUpperCase() + c.name.slice(1) + " (95% interval)"], rows: S.map(function (s) { var h = Z * Math.sqrt(s.vi); return [s.label, s.high + " against " + s.low, ciText({ mu: s.yi, lo: s.yi - h, hi: s.yi + h }, c.scale)]; }),
        say: ["Pooled " + c.name + " for the highest against the lowest dose of each study: " + ciText(f, c.scale) + " (" + settings(o) + "). \"Highest\" is a different dose in each study, so this number belongs to no particular dose."] };
    },
    pairs: function (c) { return c.E.map(function (e) { var H = e.dose.indexOf(max(e.dose)), L = e.dose.indexOf(min(e.dose)); return { label: e.label, yi: e.y[H] - e.y[L], vi: e.v[H] + e.v[L] - 2 * cov(e, H, L), high: fmtDose(e.dose[H]), low: fmtDose(e.dose[L]), row: e.row }; }); },
    r: function (c) { return { code: ["h <- sapply(st, function(s) { H <- which.max(s$dose); L <- which.min(s$dose); V <- rbind(0, cbind(0, covar(s, " + U.rStr(c.get("main").cov) + "))); c(s$y[H] - s$y[L], V[H, H] + V[L, L] - 2 * V[H, L]) })", "r <- fit(h[1, ], h[2, ], " + rOpts(c.get("main")) + ")"], checks: checks("", "r").concat([["tau2", "r$tau2"]]) }; },
    text: function () { return "The highest against the lowest dose of each study, pooled with the settings of the main analysis."; }
  };

  // ---------- R prelude: the same steps written out in R, without dosresmeta ----------
  function prelude(c) {
    if (c.d.problem) return ["# no dose-response analysis: " + c.d.problem.replace(/[^\x20-\x7e]/g, "?")]; var o = c.get("main"), L = c.read.layout, S = c.read.studies, all = [], id = []; S.forEach(function (s, i) { s.rows.forEach(function (q) { all.push(q); id.push(i + 1); }); });
    var col = function (k) { return U.rVec(all.map(function (q) { return q[k] === null || q[k] === undefined ? NaN : q[k]; })); }, q = ["# the reference dose is the first row of each study", "lab <- c(" + S.map(function (s) { return U.rStr(s.label); }).join(", ") + ")", "id <- " + U.rVec(id), "dose <- " + col("dose"), "step <- " + U.rNum(c.step) + "   # effects are shown per this many units of dose"];
    if (L === "means") q.push("m <- " + col("mean"), "sd <- " + col("sd"), "n <- " + col("n"), "study <- function(i) { k <- which(id == i); part <- sd[k]^2 / n[k]; list(dose = dose[k], y = m[k] - m[k][1], v = c(0, part[-1] + part[1]), part = part) }");
    else if (L === "counts") q.push("cases <- " + col("cases"), "n <- " + col("n"), "study <- function(i) {", "  k <- which(id == i); a <- cases[k]; N <- n[k]", c.measure === "IRR" ? "  if (any(a == 0)) a <- a + 0.5   # no events at some dose" : "  if (any(a == 0 | a == N)) { a <- a + 0.5; N <- N + 1 }   # no events, or only events, at some dose",
      "  g <- " + (c.measure === "OR" ? "log(a / (N - a)); part <- 1 / a + 1 / (N - a)" : c.measure === "RR" ? "log(a / N); part <- 1 / a - 1 / N" : "log(a / N); part <- 1 / a"), "  list(dose = dose[k], y = g - g[1], v = c(0, part[-1] + part[1]), part = part)", "}");
    else {
      var gl = o.cov === "gl", ratio = measureOf(c.table.headers[c.det.mapping.est]).ratio;
      q.push("est <- " + U.rVec(all.map(function (x, i) { return i === 0 || id[i] !== id[i - 1] ? (ratio ? 1 : 0) : x.raw; })), "yi_all <- " + (ratio ? "log(est)" : "est"), "se <- " + U.rVec(all.map(function (x, i) { return i === 0 || id[i] !== id[i - 1] ? 0 : x.se; })) + (all.some(function (x) { return x.lim; }) ? "   # from the limits: (upper - lower) / (2 * qnorm(0.975))" + (ratio ? ", on the log scale" : "") : ""));
      if (gl) q.push("cases <- " + col("cases"), "n <- " + col("n"), "type <- c(" + S.map(function (s) { return U.rStr(o.ctype === "column" ? s.type || other(c.d) : o.ctype); }).join(", ") + ")",
        "# Greenland-Longnecker: counts that keep the totals and give the reported ratios (odds: one root; risks, rates: closed form)", "gl <- function(y, a, N, type) {", "  if (anyNA(a) || anyNA(N) || sum(a) <= 0 || (type != \"ir\" && sum(a) >= sum(N))) return(NULL)",
        "  A <- if (type == \"cc\") N * plogis(uniroot(function(t) sum(N * plogis(t + y)) - sum(a), c(-1, 1) * (80 + max(abs(y))), tol = 1e-14, maxiter = 10000)$root + y) else sum(a) * N * exp(y) / sum(N * exp(y))", "  p <- switch(type, cc = 1 / A + 1 / (N - A), ci = 1 / A - 1 / N, ir = 1 / A); if (all(p > 0)) p else NULL", "}");
      q.push("study <- function(i) { k <- which(id == i); list(dose = dose[k], y = yi_all[k], v = se[k]^2" + (gl ? ", part = gl(yi_all[k], cases[k], n[k], type[i])" : "") + ") }");
    }
    return q.concat(["st <- lapply(seq_along(lab), study)", "# covariance of the effects of one study; the reference group is shared, so they are correlated", "covar <- function(s, how) {", "  v <- s$v[-1]; m <- length(v); if (how == \"indep\") return(diag(v, m))",
      "  p <- s$part; if (substr(how, 1, 1) == \"r\" || is.null(p)) R <- matrix(if (substr(how, 1, 1) == \"r\") as.numeric(substring(how, 2)) else 0.5, m, m) else R <- p[1] / sqrt(tcrossprod(p[1] + p[-1]))", "  diag(R) <- 1; R * sqrt(tcrossprod(v))", "}",
      "# slope of a line through the reference dose, by generalised least squares; row 1 slopes, row 2 variances", "slopes <- function(how) sapply(st, function(s) { x <- s$dose[-1] - s$dose[1]; W <- solve(covar(s, how)); v <- 1 / sum(x * (W %*% x)); c(v * sum(x * (W %*% s$y[-1])) * step, v * step^2) })",
      "s0 <- slopes(" + U.rStr(o.cov) + "); yi <- s0[1, ]; vi <- s0[2, ]", "ctl <- list(threshold = 1e-10, tol = 1e-12, maxiter = 5000)", "one_fit <- function(y, v, method, test) tryCatch(rma(y, v, method = method, test = test, control = ctl), error = function(e) rma(y, v, method = method, test = test, control = list(threshold = 1e-8, stepadj = 0.5, maxiter = 10000)))",
      "# ci: Cochrane's rule = Hartung-Knapp if there are more than two studies and tau-squared is above zero, else Wald", "fit <- function(y, v, method, ci) {", "  u <- sqrt(mean(v)); r <- one_fit(y / u, v / u^2, method, \"z\")   # u: a common scale for the search, undone below",
      "  if (!(method == \"FE\" || length(y) < 2 || ci == \"wald\" || (ci == \"cochrane\" && (length(y) < 3 || r$tau2 <= 1e-6 * mean(v / u^2))))) r <- one_fit(y / u, v / u^2, method, if (ci == \"floor\") \"adhoc\" else \"knha\")", "  list(b = c(r$b) * u, ci.lb = r$ci.lb * u, ci.ub = r$ci.ub * u, se = r$se * u, tau2 = r$tau2 * u^2, I2 = r$I2, k = r$k)", "}"],
      c.plan.items.some(function (i) { return i.on && (i.id === "curve" || (i.id === "predict" && i.options.some(function (q) { return q.id === "from" && q.value === "curve"; }))); }) ? CURVE.concat(["how <- " + U.rStr(o.cov)]) : [], [""]);
  }
  var CURVE = ["# restricted cubic spline with knots kn (Harrell): x itself, then one column for each extra bend", "rcs <- function(x, kn) {", "  K <- length(kn); p <- function(u) pmax(u, 0)^3; a <- kn[K - 1]; z <- kn[K]",
    "  cbind(x, matrix(sapply(seq_len(K - 2), function(j) (p(x - kn[j]) - p(x - a) * (z - kn[j]) / (z - a) + p(x - z) * (a - kn[j]) / (z - a)) / (z - kn[1])^2), length(x)))", "}",
    "done <- new.env()   # a curve used twice is fitted once", "curve_fit <- function(nk, model) {", "  key <- paste(nk, model); if (!is.null(done[[key]])) return(done[[key]])", "  at <- if (nk == 3) c(0.1, 0.5, 0.9) else c(0.05, 0.35, 0.65, 0.95)", "  kn <- unname(quantile(dose, at)); if (anyDuplicated(kn)) kn <- unname(quantile(unique(dose), at))",
    "  X <- do.call(rbind, lapply(st, function(s) sweep(rcs(s$dose[-1], kn), 2, rcs(s$dose[1], kn))))", "  S <- lapply(st, covar, how = how); u <- sqrt(mean(unlist(lapply(S, diag)))); y <- unlist(lapply(st, function(s) s$y[-1])) / u; S <- lapply(S, function(q) q / u^2)",
    "  g <- rep(seq_along(st), sapply(st, function(s) length(s$dose) - 1)); B <- solve(chol(crossprod(X) / nrow(X))); Z <- X %*% B   # B: columns on one scale for the search",
    "  if (model == \"common\") { W <- as.matrix(Matrix::bdiag(lapply(S, solve))); V <- solve(t(Z) %*% W %*% Z); b <- V %*% t(Z) %*% W %*% y }",
    "  else {   # the likelihood can have more than one top, and mixmeta can stop at a lower one: start from several places and keep the best", "    try1 <- function(ctl) tryCatch(mixmeta(y ~ 0 + Z, random = ~ 0 + Z | g, data = data.frame(g = sprintf(\"%05d\", g)), method = \"reml\", control = c(list(addSlist = S, maxiter = 2000, reltol = 1e-14), ctl)), error = function(e) NULL)",
    "    fits <- c(list(try1(list())), lapply(c(0.01, 1, 100, 10000), function(z) try1(list(initPsi = diag(z, nk - 1), igls.inititer = 0))))", "    fits <- Filter(Negate(is.null), fits); r <- fits[[which.max(sapply(fits, function(f) c(logLik(f))))]]; b <- coef(r); V <- vcov(r) }",
    "  done[[key]] <- list(kn = kn, b = drop(B %*% b) * u, V = B %*% V %*% t(B) * u^2)", "  done[[key]]", "}"];

  // Slopes and variances are often far below 1, where the default check (1e-5 in absolute size) would be too easy: here the
  // tolerance is 1e-5 of the number itself (1e-4 for variances and curves, which come from a search in both programs).
  [main, predict, curve, het, loo, covs, highlow].forEach(function (a) {
    var r = a.r; a.r = function (c, o, res) { var q = r(c, o, res); q.checks.forEach(function (k) { var v = res && Math.abs(res.nums[k[0]]), t = /tau2/.test(k[0]) || a.id === "curve" || (a.id === "predict" && o.from === "curve") ? 1e-4 : 1e-5; if (!k[2] && v < 1) k[2] = String(Number(Math.max(t * v, 1e-9).toPrecision(3))); else if (!k[2] && t > 1e-5) k[2] = "1e-4"; }); return q; };
  });

  P.register("dose-response", {
    design: design, context: context, analyses: [main, predict, curve, het, loo, covs, highlow], primaryIds: ["main"],
    primary: function () { return { id: "main", why: "" }; }, r: { packages: ["metafor", "mixmeta"], prelude: prelude }
  });
  if (isNode) module.exports = { read: read, knotsOf: knotsOf, glParts: glParts, pretty: pretty, effects: effects, cov: cov };
})(typeof window !== "undefined" ? window : globalThis);
