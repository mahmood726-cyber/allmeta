/* cinema/cinema-data.js: the CINeMA domain judgements that can be worked out from the network's own data.
 *
 * Rules: Nikolakopoulou et al., PLOS Med 2020;17:e1003082 (the framework) and Papakonstantinou et al., Campbell
 * Syst Rev 2020;16:e1080 (the rules programmed in the CINeMA web application, its Tables 4 and 5).
 *
 *  Within-study bias, indirectness   Each study carries the reviewer's rating (1 low, 2 moderate, 3 high). The
 *      percentage contribution matrix (Papakonstantinou 2018; netmeta netcontrib(method = "shortestpath",
 *      study = TRUE)) gives the share of each network estimate that comes from each study. The shares per rating are
 *      turned into a level by one of the web application's three rules: "majority" (the rating with the largest
 *      share), "average" (share-weighted mean of 1, 2, 3, rounded) or "highest" (the worst rating with any share).
 *      Without a rating for every contributing study the domain is NOT assessed.
 *  Reporting bias                    The papers give no rule ("no rule for reporting bias is implemented"). Never
 *      assessed from data: the reviewer rates it and writes why.
 *  Imprecision                       Needs the clinically important difference d (analysis scale). With the 95% CI
 *      mirrored so the point estimate is >= 0: entirely inside (-d, d) = no concerns; otherwise count the limits of
 *      the interval (-d, 0) that the CI crosses: 0 = no concerns, 1 (no effect only) = some, 2 (also -d) = major.
 *  Heterogeneity                     Same count for the CI and for the prediction interval (random effects);
 *      Papakonstantinou Table 4: level = crossings of the prediction interval minus crossings of the CI.
 *  Incoherence                       Comparison with direct and indirect evidence: SIDE by back-calculation (netmeta
 *      netsplit); p > 0.10 = no concerns; otherwise the number of the three areas (below -d, inside, above d) on
 *      which the direct and the indirect 95% CI agree (both reach it or both do not): 3 = none, 2 = some, 0 or 1 =
 *      major (Table 5). Only direct or only
 *      indirect evidence: design-by-treatment test, p < 0.05 major, 0.05 to 0.10 some, above none; no closed loop
 *      (test not estimable) = major.
 *
 * Every result carries the numbers it was read from, as text, so the judgement can be checked by eye. A domain that
 * cannot be worked out returns assessed: false and says what is missing; the page then asks the reviewer.
 *
 * Input rows as on the nma page: study, treatment A, treatment B, estimate (B minus A), standard error, and two
 * optional columns: risk of bias and indirectness of the study. Estimates are on the analysis scale (log for ratios).
 * Comparisons are reported as "A vs B" with A before B in sorted order and the effect A minus B, as netmeta's
 * TE.random[A, B].
 *
 * Browser: window.AlmCinemaData (needs AlmNmaMultiarm and AlmNmaDisplays). Node: module.exports.
 */
(function (global) {
  "use strict";
  var TINY = 1e-12, TOL_DIRECT = 5e-4;   // netsplit(tol.direct = 5e-04)
  var RATING = { "1": 1, low: 1, l: 1, "2": 2, moderate: 2, some: 2, "some concerns": 2, m: 2, "3": 3, high: 3, h: 3 };
  var RATING_NAME = [null, "low", "moderate", "high"], LEVEL = [null, "none", "some", "major"];
  var RULES = ["majority", "average", "highest"];
  function deps() {
    var E = global.AlmNmaMultiarm, D = global.AlmNmaDisplays;
    if (!E || !D) throw new Error("shared/nma-multiarm-v1.js and nma/displays-panel.js must be loaded first.");
    return { E: E, D: D };
  }
  var num = function (x, d) { return Number(x).toFixed(d === undefined ? 3 : d); };
  var pct = function (x) { return (100 * x).toFixed(1) + "%"; };

  // ---- reading the rows ----
  function splitLine(line) {
    var sep = line.indexOf("\t") >= 0 ? "\t" : line.indexOf(";") >= 0 && line.indexOf(",") < 0 ? ";" : ",";
    return line.split(sep).map(function (s) { return s.trim(); });
  }
  function readRating(token) {
    var t = String(token == null ? "" : token).trim().toLowerCase();
    if (t === "" || t === "na") return { value: null };
    if (Object.prototype.hasOwnProperty.call(RATING, t)) return { value: RATING[t] };
    return { error: true };
  }
  /* A field that was meant as a number or as a missing value ("0;5", "O.5"-style slips that keep a digit, "NA", "-"), so its line
   * is a study and not a header. */
  function meantAsValue(t) { return /^[^A-Za-z]*\d/.test(t) || /^[-+]?[O.]+\d/i.test(t) || /^(na|n\/a|nan|nr|inf|-inf|[-?.*]*)$/i.test(t); }
  /* text -> { rows, errors, hasRob, hasIndirect }. A first line whose estimate AND standard error are both words is taken as a
   * header; otherwise it is a study with a typing error, and is reported, not skipped. */
  function parseRows(text) {
    var lines = String(text == null ? "" : text).split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l && l.charAt(0) !== "#"; });
    var rows = [], errors = [], byStudy = Object.create(null);
    lines.forEach(function (line, k) {
      var f = splitLine(line), where = "Row " + (k + 1) + ": ";
      if (k === 0 && f.length >= 5 && !isFinite(Number(f[3])) && !isFinite(Number(f[4])) && !meantAsValue(f[3]) && !meantAsValue(f[4])) return;  // header
      if (f.length < 5) { errors.push(where + "needs study, treatment A, treatment B, estimate, standard error."); return; }
      if (f.length > 7) { errors.push(where + "has " + f.length + " fields; at most 7 are read (quote nothing, use no commas in names)."); return; }
      var est = f[3] === "" ? NaN : Number(f[3]), se = f[4] === "" ? NaN : Number(f[4]);
      if (!f[0] || !f[1] || !f[2]) { errors.push(where + "study and both treatments must be named."); return; }
      if (f[1] === f[2]) { errors.push(where + "the two treatments are the same."); return; }
      if (!isFinite(est)) { errors.push(where + "the estimate is not a number."); return; }
      if (!(isFinite(se) && se > 0)) { errors.push(where + "the standard error must be a number above 0."); return; }
      var rob = readRating(f[5]), ind = readRating(f[6]);
      if (rob.error) { errors.push(where + 'risk of bias "' + f[5] + '" is not 1/low, 2/moderate or 3/high.'); return; }
      if (ind.error) { errors.push(where + 'indirectness "' + f[6] + '" is not 1/low, 2/moderate or 3/high.'); return; }
      var s = byStudy[f[0]] || (byStudy[f[0]] = { rob: null, indirect: null });
      [["rob", rob.value, "risk of bias"], ["indirect", ind.value, "indirectness"]].forEach(function (q) {
        if (q[1] === null) return;
        if (s[q[0]] !== null && s[q[0]] !== q[1]) errors.push(where + "study " + f[0] + " has two different " + q[2] + " ratings; a study has one.");
        else s[q[0]] = q[1];
      });
      rows.push({ study: f[0], t1: f[1], t2: f[2], est: est, se: se, v: se * se });
    });
    if (!rows.length && !errors.length) errors.push("No rows.");
    rows.forEach(function (r) { r.rob = byStudy[r.study].rob; r.indirect = byStudy[r.study].indirect; });
    var any = function (key) { return rows.some(function (r) { return r[key] !== null; }); };
    return { rows: rows, errors: errors, hasRob: any("rob"), hasIndirect: any("indirect") };
  }

  // ---- the rules ----
  /* Crossings of the interval between no effect and the clinically important value on the side opposite to the point
   * estimate: 0, 1 (no effect) or 2 (also the clinically important value). A limit exactly on a boundary does not
   * cross it. */
  function crossings(est, lower, upper, d) {
    var lo = est >= 0 ? lower : -upper;
    return (lo < 0 ? 1 : 0) + (lo < -d ? 1 : 0);
  }
  function insideEquivalence(lower, upper, d) { return lower > -d && upper < d; }
  function imprecision(est, lower, upper, d) {
    if (!(d > 0)) return { assessed: false, text: "Set the clinically important difference to assess imprecision." };
    var ci = "95% CI " + num(lower) + " to " + num(upper) + "; clinically important difference " + num(d) + ". ";
    if (insideEquivalence(lower, upper, d)) return { assessed: true, level: "none", crossings: crossings(est, lower, upper, d), text: ci + "The interval lies entirely between the two clinically important values." };
    var c = crossings(est, lower, upper, d);
    return { assessed: true, level: LEVEL[c + 1], crossings: c, text: ci + (c === 0 ? "The interval lies on one side of no effect."
      : c === 1 ? "The interval crosses no effect but not the clinically important value in the opposite direction."
        : "The interval reaches clinically important effects in both directions.") };
  }
  function heterogeneity(est, lower, upper, piLower, piUpper, d) {
    if (!(d > 0)) return { assessed: false, text: "Set the clinically important difference to assess heterogeneity." };
    if (piLower === null || piUpper === null) return { assessed: false, text: "No prediction interval (common effect model, heterogeneity not estimable, or insufficient df for the selected prediction-interval rule)." };
    var cc = crossings(est, lower, upper, d), cp = crossings(est, piLower, piUpper, d), diff = Math.max(0, cp - cc);
    return { assessed: true, level: LEVEL[diff + 1], ciCrossings: cc, piCrossings: cp,
      text: "95% CI " + num(lower) + " to " + num(upper) + ", 95% prediction interval " + num(piLower) + " to " + num(piUpper) + "; clinically important difference " + num(d) + ". " +
        (diff === 0 ? "The prediction interval leads to the same conclusion as the confidence interval."
          : "The prediction interval crosses " + (cp === 2 ? "no effect and the opposite clinically important value" : "no effect") + "; the confidence interval " + (cc === 0 ? "crosses neither" : "crosses no effect only") + ".") };
  }
  // Areas a (below -d), b (inside), c (above d) that an interval touches.
  function areas(lower, upper, d) { return [lower < -d, upper > -d && lower < d, upper > d]; }
  function incoherence(c, global_, d) {
    var gtxt = global_.df > 0 ? "Design-by-treatment test: Q = " + num(global_.Q, 2) + " on " + global_.df + " df, p = " + num(global_.p, 4) + "." : "The network has no closed loop: the design-by-treatment test cannot be computed.";
    if (!(c.hasDirect && c.hasIndirect)) {
      var only = c.hasDirect ? "Only direct evidence. " : "Only indirect evidence. ";
      if (!(global_.df > 0)) return { assessed: true, level: "major", basis: "global", text: only + gtxt };
      var p = global_.p;
      return { assessed: true, level: p < 0.05 ? "major" : p <= 0.10 ? "some" : "none", basis: "global", text: only + gtxt };
    }
    var s = c.side, stxt = "Direct " + num(s.direct) + " (" + num(s.directLower) + " to " + num(s.directUpper) + "), indirect " + num(s.indirect) + " (" + num(s.indirectLower) + " to " + num(s.indirectUpper) + "), difference p = " + num(s.p, 4) + " (SIDE, back-calculation). ";
    if (s.p > 0.10) return { assessed: true, level: "none", basis: "side", text: stxt + "p above 0.10." };
    if (!(d > 0)) return { assessed: false, text: stxt + "p is not above 0.10: set the clinically important difference to compare the two intervals." };
    var a = areas(s.directLower, s.directUpper, d), b = areas(s.indirectLower, s.indirectUpper, d), common = 0;
    // "Common areas" (Table 5): areas on which the two intervals agree, both reaching the area or both staying out
    // of it. Both intervals below -d agree on all 3 (Nikolakopoulou Fig 3, incoherence scenario 1: no concerns).
    for (var i = 0; i < 3; i++) if (a[i] === b[i]) common++;
    return { assessed: true, level: common === 3 ? "none" : common === 2 ? "some" : "major", basis: "side", commonAreas: common,
      text: stxt + "Of the 3 areas set by the clinically important difference " + num(d) + " (below, within, above), the two intervals agree on " + common + "." };
  }
  /* shares: { low, moderate, high, unrated } adding to 1. rule: majority | average | highest. */
  function contributionLevel(shares, rule, what) {
    if (RULES.indexOf(rule) < 0) throw new RangeError("Unknown rule " + rule + ".");
    var txt = "Contribution of studies at low / moderate / high " + what + ": " + pct(shares.low) + " / " + pct(shares.moderate) + " / " + pct(shares.high);
    if (shares.unrated > TINY) return { assessed: false, shares: shares, text: pct(shares.unrated) + " of this estimate comes from studies with no " + what + " rating." };
    var s = [shares.low, shares.moderate, shares.high], k;
    if (rule === "majority") { k = 0; for (var i = 1; i < 3; i++) if (s[i] >= s[k] - TINY) k = i; }   // a tie goes to the worse rating
    else if (rule === "average") k = Math.min(2, Math.max(0, Math.round(s[0] + 2 * s[1] + 3 * s[2]) - 1));
    else k = s[2] > TINY ? 2 : s[1] > TINY ? 1 : 0;
    return { assessed: true, level: LEVEL[k + 1], shares: shares, rule: rule,
      score: s[0] + 2 * s[1] + 3 * s[2], text: txt + " (" + rule + " rule" + (rule === "average" ? ", score " + num(s[0] + 2 * s[1] + 3 * s[2], 2) : "") + ")." };
  }

  // ---- the network ----
  /* rows: parseRows(...).rows. opts: { model "random" (default) | "common", delta (analysis scale; null = not set),
   *   robRule, indirectRule "majority" | "average" (default) | "highest", method "DL" | "REML" | "ML",
   *   piDfRule "residual" (default, unchanged netmeta intervals) | "k-2" | "k-1" | "z",
   *   piDf: explicit finite number >= 1, overrides the rule. k counts studies, not comparison rows. } */
  function assess(rows, opts) {
    opts = opts || {};
    var X = deps(), E = X.E, D = X.D;
    var model = opts.model === "common" ? "common" : "random", d = opts.delta > 0 && isFinite(opts.delta) ? Number(opts.delta) : null;
    var robRule = opts.robRule || "average", indRule = opts.indirectRule || "average";
    var piDfRule = opts.piDfRule == null ? "residual" : opts.piDfRule, overrideDf = opts.piDf != null;
    if (["residual", "k-2", "k-1", "z"].indexOf(piDfRule) < 0) throw new RangeError("piDfRule must be residual, k-2, k-1 or z.");
    if (overrideDf && !(typeof opts.piDf === "number" && isFinite(opts.piDf) && opts.piDf >= 1)) throw new RangeError("piDf must be a finite number at least 1.");
    // nma page convention: estimate = treatment B minus treatment A (t2 - t1)
    var a = E.analyse(rows, { method: opts.method || "DL" });
    if (!a.ok) return { ok: false, error: a.error || "The network could not be analysed." };
    var trts = a.treatments, n = trts.length, tau2 = model === "random" && a.tau2 !== null ? a.tau2 : 0, L = model === "random" ? a.random : a.common;
    var defaultPi = piDfRule === "residual" && !overrideDf;
    var piDf = overrideDf ? opts.piDf : piDfRule === "residual" ? a.df : piDfRule === "k-2" ? a.k - 2 : piDfRule === "k-1" ? a.k - 1 : Infinity;
    var usePi = model === "random" && a.tau2 !== null && (defaultPi ? !!a.predict : piDf >= 1);
    var tq = usePi ? (piDf === Infinity ? D.Z975 : E._dist.qtUpper(0.025, piDf)) : null;
    var obs = D.prepare(rows, trts, tau2), hat = D.hatMatrix(obs, trts), C = D.contribution(hat, "shortestpath");
    var colOf = Object.create(null); hat.direct.forEach(function (p, c) { colOf[p[0] + ":" + p[1]] = c; });
    // direct pooled estimates (netmeta TE.direct: inverse variance at the standard errors as entered, plus tau^2;
    // not the weights reduced for multi-arm studies), orientation i - j with i < j
    var sw = Object.create(null), swy = Object.create(null), kd = Object.create(null), wcol = hat.direct.map(function () { return 0; });
    // Split of a comparison's contribution among its studies, as netmeta getStudyContribution(): weight
    // 1 / (seTE.adj^2 + tau^2), seTE.adj being the standard error reduced for multi-arm studies under the COMMON
    // effect model. With two-arm studies only this is the usual random effects weight. With multi-arm studies under
    // random effects it is not the weight the hat matrix uses (reduced after adding tau^2); netmeta's value is kept.
    var obs0 = tau2 > 0 ? D.prepare(rows, trts, 0) : obs;
    obs.forEach(function (o, k) {
      var key = o.i + ":" + o.j, w0 = 1 / (o.se * o.se + tau2), sa = obs0[k].seAdj;
      o.wSplit = isFinite(sa) ? 1 / (sa * sa + tau2) : 0;
      sw[key] = (sw[key] || 0) + w0; swy[key] = (swy[key] || 0) + w0 * o.TE; kd[key] = (kd[key] || 0) + 1; wcol[colOf[key]] += o.wSplit;
    });
    var studies = []; obs.forEach(function (o) { if (studies.indexOf(o.study) < 0) studies.push(o.study); });
    var ratingOf = Object.create(null); rows.forEach(function (r) { ratingOf[String(r.study)] = { rob: r.rob == null ? null : r.rob, indirect: r.indirect == null ? null : r.indirect }; });
    // two treatments only: no designs to compare, so no decomposition of Q (a.decomp is null)
    var glob = a.decomp ? { Q: a.decomp.Q[2], df: a.decomp.df[2], p: a.decomp.pval[2] } : { Q: 0, df: 0, p: null };
    var Z = D.Z975, pnorm2 = function (z) { return 2 * E._dist.pnormUpper(Math.abs(z)); };
    var comparisons = hat.all.map(function (pair, r) {
      var i = pair[0], j = pair[1], key = i + ":" + j, est = L.TE[i][j], se = L.seTE[i][j], lower = L.lower[i][j], upper = L.upper[i][j];
      var halfPi = usePi ? tq * Math.sqrt(tau2 + se * se) : null;
      var piLower = !usePi ? null : defaultPi ? a.predict.lower[i][j] : est - halfPi;
      var piUpper = !usePi ? null : defaultPi ? a.predict.upper[i][j] : est + halfPi;
      // study contributions: the contribution of each direct comparison, split by the studies' weights in it
      var rowSum = C.w[r].reduce(function (s, x) { return s + x; }, 0), byStudy = Object.create(null);
      obs.forEach(function (o) { var c = colOf[o.i + ":" + o.j]; if (wcol[c] > 0 && rowSum > 0) byStudy[o.study] = (byStudy[o.study] || 0) + C.w[r][c] / rowSum * o.wSplit / wcol[c]; });
      var shares = function (field) {
        var s = { low: 0, moderate: 0, high: 0, unrated: 0 };
        studies.forEach(function (id) { var q = ratingOf[id][field], w = byStudy[id] || 0; s[q === null ? "unrated" : RATING_NAME[q]] += w; });
        return s;
      };
      var hasDirect = sw[key] > 0, c = { label: trts[i] + " vs " + trts[j], t1: trts[i], t2: trts[j], est: est, se: se, lower: lower, upper: upper, piLower: piLower, piUpper: piUpper,
        kDirect: kd[key] || 0, hasDirect: hasDirect, hasIndirect: true, propDirect: 0, side: null,
        studyContribution: studies.map(function (id) { return { study: id, share: byStudy[id] || 0 }; }) };
      if (hasDirect) {
        var teD = swy[key] / sw[key], seD = Math.sqrt(1 / sw[key]), P = se * se / (seD * seD);
        c.propDirect = P; c.hasIndirect = P < 1 - TOL_DIRECT;
        if (c.hasIndirect) {
          var teI = (est - P * teD) / (1 - P), seI = Math.sqrt(se * se / (1 - P)), seDiff = Math.sqrt(seD * seD + seI * seI), z = (teD - teI) / seDiff;
          c.side = { direct: teD, seDirect: seD, directLower: teD - Z * seD, directUpper: teD + Z * seD, indirect: teI, seIndirect: seI, indirectLower: teI - Z * seI, indirectUpper: teI + Z * seI,
            diff: teD - teI, seDiff: seDiff, z: z, p: pnorm2(z) };
        }
      }
      c.domains = {
        within: contributionLevel(shares("rob"), robRule, "risk of bias"),
        reporting: { assessed: false, text: "CINeMA has no rule for reporting bias; rate it and write the reason." },
        indirect: contributionLevel(shares("indirect"), indRule, "indirectness"),
        imprecision: d === null ? imprecision(est, lower, upper, NaN) : imprecision(est, lower, upper, d),
        hetero: heterogeneity(est, lower, upper, piLower, piUpper, d === null ? NaN : d),
        incoherence: incoherence(c, glob, d === null ? NaN : d),
      };
      return c;
    });
    return { ok: true, model: model, method: a.method, delta: d, robRule: robRule, indirectRule: indRule, treatments: trts, studies: studies, k: a.k, m: a.m,
      tau2: a.tau2, Q: a.Q, df: a.df, piDfRule: piDfRule, piDf: piDf, tq: tq, global: glob, contribution: { method: "shortestpath", rows: C.rows, cols: C.cols, w: C.w }, comparisons: comparisons,
      unratedRob: studies.filter(function (id) { return ratingOf[id].rob === null; }), unratedIndirect: studies.filter(function (id) { return ratingOf[id].indirect === null; }) };
  }

  /* The same comparison read the other way round ("B vs A" for "A vs B"): every effect changes sign and every interval is mirrored.
   * The levels do not depend on the direction; the texts that quote the numbers are written again. res: what assess() returned. */
  function reversed(c, res) {
    var neg = function (x) { return x === null || x === undefined ? x : x === 0 ? 0 : -x; }, d = res.delta === null ? NaN : res.delta, s = c.side;
    var out = Object.assign({}, c, { label: c.t2 + " vs " + c.t1, t1: c.t2, t2: c.t1, est: neg(c.est), lower: neg(c.upper), upper: neg(c.lower), piLower: neg(c.piUpper), piUpper: neg(c.piLower),
      side: s && Object.assign({}, s, { direct: neg(s.direct), directLower: neg(s.directUpper), directUpper: neg(s.directLower), indirect: neg(s.indirect), indirectLower: neg(s.indirectUpper), indirectUpper: neg(s.indirectLower), diff: neg(s.diff), z: neg(s.z) }) });
    out.domains = Object.assign({}, c.domains, { imprecision: imprecision(out.est, out.lower, out.upper, d), hetero: heterogeneity(out.est, out.lower, out.upper, out.piLower, out.piUpper, d), incoherence: incoherence(out, res.global, d) });
    return out;
  }

  var api = { reversed: reversed, parseRows: parseRows, assess: assess, imprecision: imprecision, heterogeneity: heterogeneity, incoherence: incoherence, contributionLevel: contributionLevel, crossings: crossings, RULES: RULES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmCinemaData = api;
})(typeof window !== "undefined" ? window : globalThis);
