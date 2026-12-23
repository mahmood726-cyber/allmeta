/* shared/rob-weighted.js — risk of bias linked to the meta-analysis weights (bundle B12).
 *
 * Three things robvis-style plots do not do, from effects the user pastes next to the RoB table:
 *   1. weightedSummary  — share of the random-effects pooled weight at Low / Some concerns / High
 *                         (and Unclear / not assessed) per domain and overall.
 *   2. stratify         — pooled estimate: all studies / excluding high-risk-overall / low-risk only,
 *                         differences from "all", and a random-effects subgroup Q-between test
 *                         (Low vs Some concerns vs High overall; separate tau2 per subgroup).
 *   3. gradeSuggestion  — a SUGGESTION for the GRADE risk-of-bias domain (no / serious / very serious
 *                         concerns) from the high-risk share of weight and whether excluding the
 *                         high-risk studies changes the conclusion. Thresholds are visible and editable
 *                         (DEFAULT_THRESHOLDS). They are this tool's defaults, NOT Cochrane/GRADE
 *                         numbers. The output is advisory; nothing here sets a GRADE rating.
 *
 * Pooling is delegated to shared/ma-core.js (AlmMaCore.pool; DL / REML / PM ... validated vs metafor).
 * Effects are on the analysis scale (log RR / log OR / log HR / SMD / MD); null value 0.
 * UMD: window.RobWeighted and module.exports. Deterministic, no DOM.
 */
(function (global) {
  "use strict";

  var core = (typeof require === "function" && typeof module !== "undefined" && module.exports)
    ? require("./ma-core.js") : global.AlmMaCore;

  var CATS = ["low", "some", "high", "unclear", "na"];
  var DEFAULT_THRESHOLDS = {
    shareSerious: 0.25,        // high-risk share of weight at or above which -> "serious"
    shareVerySerious: 0.50,    // ... at or above which -> "very serious"
    escalateMinShare: 0.10,    // a conclusion change on exclusion escalates one level only if share >= this
    includeSome: false         // true: count Some-concerns weight together with High in the share
  };
  var LEVELS = ["no serious concerns", "serious concerns", "very serious concerns"];

  // ---- parsing -------------------------------------------------------------------------------
  // "label, effect, SE" per line (# comments, blank lines ignored). SE must be > 0.
  function parseEffects(text) {
    var rows = [], warnings = [];
    String(text || "").split(/\r?\n/).forEach(function (raw, i) {
      var line = raw.trim();
      if (!line || line.charAt(0) === "#") return;
      var p = line.split(/\s*,\s*/);
      var yi = Number(p[1]), se = Number(p[2]);
      if (p.length < 3 || p[1] === "" || p[2] === "" || !isFinite(yi) || !isFinite(se) || !(se > 0)) {
        warnings.push("Effects line " + (i + 1) + ": need \"label, effect, SE\" with a finite effect and SE > 0 (\"" + line + "\").");
        return;
      }
      rows.push({ label: p[0], yi: yi, sei: se, vi: se * se, line: i + 1 });
    });
    return { rows: rows, warnings: warnings };
  }

  function _key(s) { return String(s).trim().toLowerCase(); }

  // Join RoB rows ({label, ratings[]}) to effect rows by label (case-insensitive).
  function join(robRows, effectRows) {
    var studies = [], warnings = [], eff = {}, used = {};
    effectRows.forEach(function (e) {
      var k = _key(e.label);
      if (eff[k]) warnings.push("Effects: duplicate label \"" + e.label + "\" — first row used.");
      else eff[k] = e;
    });
    robRows.forEach(function (r) {
      var k = _key(r.label), e = eff[k];
      if (!e) { warnings.push("No effect/SE row for RoB study \"" + r.label + "\" — left out of the weighted analyses."); return; }
      if (used[k]) { warnings.push("RoB: duplicate label \"" + r.label + "\" — first row used."); return; }
      used[k] = true;
      studies.push({ label: r.label, ratings: r.ratings.slice(), yi: e.yi, vi: e.vi });
    });
    effectRows.forEach(function (e) {
      if (!used[_key(e.label)]) warnings.push("Effects row \"" + e.label + "\" has no matching RoB row — left out.");
    });
    return { studies: studies, warnings: warnings };
  }

  function overallIndex(domains) {
    for (var i = domains.length - 1; i >= 0; i--) if (/^overall$/i.test(String(domains[i]).trim())) return i;
    return -1;
  }

  // Overall judgement per study: the Overall column when present; otherwise (or if blank) the worst
  // domain (any high -> high; else any some/unclear -> some; else all low -> low). `derived` flags the latter.
  function overallRatings(studies, domains) {
    var oi = overallIndex(domains);
    return studies.map(function (s) {
      var v = oi >= 0 ? s.ratings[oi] : null;
      if (v && v !== "na") return { overall: v, derived: false };
      var any = { high: 0, some: 0, unclear: 0, low: 0 };
      s.ratings.forEach(function (r, j) { if (j !== oi && r in any) any[r]++; });
      var o = any.high ? "high" : (any.some || any.unclear) ? "some" : any.low ? "low" : "unclear";
      return { overall: o, derived: true };
    });
  }

  // ---- pooling -------------------------------------------------------------------------------
  function _poolSet(ys, vs, opts) {
    var k = ys.length;
    if (k === 0) return null;
    if (k === 1) {
      var se1 = Math.sqrt(vs[0]);
      return { k: 1, mu: ys[0], se: se1, ciLo: ys[0] - 1.959963984540054 * se1, ciHi: ys[0] + 1.959963984540054 * se1, tau2: 0, Q: 0, single: true };
    }
    var f = core.pool(ys, vs, { method: opts.method || "DL", knha: !!opts.knha });
    f.single = false;
    return f;
  }
  function _sig(f, nullValue) { return f.ciLo > nullValue || f.ciHi < nullValue; }

  // ---- 1. weighted summary -------------------------------------------------------------------
  // Weights: w_i = 1/(v_i + tau2_all), tau2 from the all-studies fit. Share = category weight / total weight
  // over every study that has an effect. Rating missing -> "na" (not assessed).
  function weightedSummary(studies, domains, opts) {
    opts = opts || {};
    var fit = _poolSet(studies.map(function (s) { return s.yi; }), studies.map(function (s) { return s.vi; }), opts);
    if (!fit) return null;
    var w = studies.map(function (s) { return 1 / (s.vi + fit.tau2); });
    var tot = w.reduce(function (a, b) { return a + b; }, 0);
    var per = domains.map(function (name, j) {
      var share = { low: 0, some: 0, high: 0, unclear: 0, na: 0 }, n = { low: 0, some: 0, high: 0, unclear: 0, na: 0 };
      studies.forEach(function (s, i) {
        var c = s.ratings[j]; if (!c || !(c in share)) c = "na";
        share[c] += w[i] / tot; n[c]++;
      });
      return { name: name, share: share, n: n };
    });
    var ov = overallRatings(studies, domains);
    var oshare = { low: 0, some: 0, high: 0, unclear: 0, na: 0 }, on = { low: 0, some: 0, high: 0, unclear: 0, na: 0 };
    studies.forEach(function (s, i) { var c = ov[i].overall; oshare[c] += w[i] / tot; on[c]++; });
    return {
      method: opts.method || "DL", tau2: fit.tau2, k: studies.length, weights: w, totalWeight: tot,
      weightShare: w.map(function (x) { return x / tot; }),
      perDomain: per, overall: { share: oshare, n: on, derived: overallIndex(domains) < 0 || ov.some(function (o) { return o.derived; }) }
    };
  }

  // ---- 2. stratified sensitivity + subgroup Q-between ----------------------------------------
  function _chi2sf(x, df) { // upper tail of chi-square: regularised upper incomplete gamma Q(df/2, x/2)
    if (!(x > 0)) return 1;
    var a = df / 2, xx = x / 2;
    function lg(z) {
      var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 1.208650973866179e-3, -5.395239384953e-6];
      var y = z, t = z + 5.5; t -= (z + 0.5) * Math.log(t);
      var s = 1.000000000190015; for (var j = 0; j < 6; j++) { y++; s += c[j] / y; }
      return -t + Math.log(2.5066282746310005 * s / z);
    }
    if (xx < a + 1) { // series for P, return 1-P
      var ap = a, sum = 1 / a, del = sum;
      for (var n = 0; n < 500; n++) { ap++; del *= xx / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-16) break; }
      return Math.max(0, 1 - sum * Math.exp(-xx + a * Math.log(xx) - lg(a)));
    }
    var b = xx + 1 - a, c2 = 1 / 1e-300, d = 1 / b, h = d; // continued fraction for Q
    for (var i = 1; i < 500; i++) {
      var an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c2 = b + an / c2; if (Math.abs(c2) < 1e-300) c2 = 1e-300;
      d = 1 / d; var del2 = d * c2; h *= del2;
      if (Math.abs(del2 - 1) < 1e-15) break;
    }
    return Math.exp(-xx + a * Math.log(xx) - lg(a)) * h;
  }

  // Q-between over fitted subgroup estimates: sum_g (mu_g - mubar)^2 / se_g^2, mubar = precision-weighted mean.
  function qBetween(groups) {
    var g = groups.filter(function (x) { return x && isFinite(x.mu) && x.se > 0; });
    if (g.length < 2) return null;
    var sw = 0, swm = 0;
    g.forEach(function (x) { var w = 1 / (x.se * x.se); sw += w; swm += w * x.mu; });
    var mb = swm / sw, Q = 0;
    g.forEach(function (x) { Q += (x.mu - mb) * (x.mu - mb) / (x.se * x.se); });
    var df = g.length - 1;
    return { Q: Q, df: df, p: _chi2sf(Q, df), groups: g.length };
  }

  function stratify(studies, domains, opts) {
    opts = opts || {};
    var ov = overallRatings(studies, domains);
    var nullValue = typeof opts.nullValue === "number" ? opts.nullValue : 0;
    function sub(pred) {
      var ys = [], vs = [], idx = [];
      studies.forEach(function (s, i) { if (pred(ov[i].overall)) { ys.push(s.yi); vs.push(s.vi); idx.push(i); } });
      var f = _poolSet(ys, vs, opts);
      if (f) { f.sig = _sig(f, nullValue); f.idx = idx; }
      return f;
    }
    var all = sub(function () { return true; });
    var exclHigh = sub(function (o) { return o !== "high"; });
    var lowOnly = sub(function (o) { return o === "low"; });
    function diff(f) {
      if (!f || !all) return null;
      var signFlip = (f.mu > nullValue) !== (all.mu > nullValue);
      return { delta: f.mu - all.mu, sigChange: f.sig !== all.sig, signFlip: signFlip, changes: f.sig !== all.sig || signFlip };
    }
    var strata = { low: sub(function (o) { return o === "low"; }), some: sub(function (o) { return o === "some"; }), high: sub(function (o) { return o === "high"; }) };
    var qb = qBetween([strata.low, strata.some, strata.high]);
    var warn = [];
    if (exclHigh && exclHigh.single) warn.push("Excluding high-risk leaves one study; its CI is not a pooled interval.");
    if (lowOnly && lowOnly.single) warn.push("Low-risk-only has one study; its CI is not a pooled interval.");
    if (!lowOnly) warn.push("No study is rated Low overall; low-risk-only estimate unavailable.");
    if (!exclHigh) warn.push("Every study is High overall; nothing remains after excluding them.");
    if (qb && qb.groups >= 2) warn.push("Subgroup Q-between has low power with few studies per stratum; a non-significant test is not evidence of no bias.");
    return { nullValue: nullValue, all: all, exclHigh: exclHigh, lowOnly: lowOnly, diffExclHigh: diff(exclHigh), diffLowOnly: diff(lowOnly), strata: strata, qBetween: qb, warnings: warn, overallDerived: ov.some(function (o) { return o.derived; }) };
  }

  // ---- 3. GRADE risk-of-bias suggestion --------------------------------------------------------
  function gradeSuggestion(summary, strat, thresholds) {
    var t = {}, k;
    for (k in DEFAULT_THRESHOLDS) t[k] = DEFAULT_THRESHOLDS[k];
    if (thresholds) for (k in thresholds) if (thresholds[k] !== undefined) t[k] = thresholds[k];
    var sh = summary.overall.share;
    var share = sh.high + (t.includeSome ? sh.some : 0);
    var level = share >= t.shareVerySerious ? 2 : share >= t.shareSerious ? 1 : 0;
    var reasons = ["Share of random-effects weight from " + (t.includeSome ? "High + Some-concerns" : "High-risk") + " studies = " + (share * 100).toFixed(1) + "% (serious at \u2265 " + (t.shareSerious * 100) + "%, very serious at \u2265 " + (t.shareVerySerious * 100) + "%)."];
    var d = strat && strat.diffExclHigh;
    if (d) {
      if (d.changes) {
        reasons.push("Excluding High-risk studies changes the conclusion (" + (d.signFlip ? "direction reverses" : "statistical significance changes") + "; shift " + d.delta.toFixed(3) + ").");
        if (share >= t.escalateMinShare && level < 2) { level++; reasons.push("Escalated one level (High-risk share \u2265 " + (t.escalateMinShare * 100) + "%)."); }
        else if (share < t.escalateMinShare) reasons.push("Not escalated: High-risk share is below " + (t.escalateMinShare * 100) + "%, so the change is more likely loss of precision than bias.");
      } else reasons.push("Excluding High-risk studies does not change the conclusion (shift " + d.delta.toFixed(3) + ").");
    } else reasons.push("Exclusion sensitivity not available (no High-risk studies, or none left).");
    return { level: level, label: LEVELS[level], share: share, thresholds: t, reasons: reasons, advisory: "Suggestion only. The GRADE judgement is the reviewer's." };
  }

  var api = {
    CATS: CATS, DEFAULT_THRESHOLDS: DEFAULT_THRESHOLDS, LEVELS: LEVELS,
    parseEffects: parseEffects, join: join, overallIndex: overallIndex, overallRatings: overallRatings,
    weightedSummary: weightedSummary, stratify: stratify, qBetween: qBetween, gradeSuggestion: gradeSuggestion,
    _chi2sf: _chi2sf
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.RobWeighted = api;
})(typeof window !== "undefined" ? window : globalThis);
