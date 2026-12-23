/* shared/rob-weighted.js — risk of bias linked to the meta-analysis weights (bundle B12).
 *
 * Three things robvis-style plots do not do, from effects the user pastes next to the RoB table:
 *   1. weightedSummary  — share of the random-effects pooled weight at Low / Some concerns / High
 *                         (and Unclear / not assessed) per domain and overall.
 *   2. stratify         — pooled estimate: all studies / excluding high-risk-overall / low-risk only,
 *                         differences from "all", and a random-effects subgroup Q-between test
 *                         (Low vs Some concerns vs High overall; separate tau2 per subgroup).
 *   3. biasContrast     — the quantity that tracks bias: High-risk minus Low-risk (or minus all other)
 *                         studies, from a random-effects meta-regression with ONE common tau2 and a
 *                         Knapp-Hartung variance and t interval (df = n - 2). The separate-tau2 subgroup
 *                         Q-between in stratify() is anti-conservative at tau >= 0.2 (see
 *                         validation/b12-rob-weighted/RESULTS.md); this contrast is the calibrated replacement.
 *   4. gradeSuggestion  — a PROMPT for the reviewer's GRADE risk-of-bias judgement: "do High-risk studies differ
 *                         from Low-risk ones by at least X, with evidence (p < alpha)?" X and alpha are editable
 *                         (DEFAULT_THRESHOLDS) and are this tool's defaults, NOT Cochrane/GRADE numbers. Exposure
 *                         (High-risk share of weight) is reported as context only and does not drive the flag.
 *                         It is NOT a rating: simulation shows low power at k <= 20 (CALIBRATION below).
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
    minDiff: 0.20,             // |High - reference| on the analysis scale at or above which the difference counts
    alpha: 0.05,               // two-sided Knapp-Hartung t-test level for the High-vs-reference contrast
    contrast: "rest",          // "rest": High vs every other study (more power); "low": High vs Low only
    shareSerious: 0.25,        // exposure context only: High-risk share of weight reported as "high exposure" at/above
    shareVerySerious: 0.50,    // ... "very high exposure" at/above
    includeSome: false         // true: count Some-concerns weight together with High in the exposure share
  };
  // Filled from validation/b12-rob-weighted/sim-results.json by sim.cjs; checked against it in the tests.
  var CALIBRATION = {
    rule: "KH DL+floor vs rest: p<.05 & |d|>=0.2",
    maxFalseAlarmPct: 5.2,                                   // worst null scenario, k 6-30, tau 0-0.4
    powerBias04: { k10tau01: 55.7, k20tau01: 91.3, k20tau02: 74.2 },   // % flagged, bias 0.4 on High studies
    powerBias02K20Tau01Pct: 38.9,                            // bias 0.2, k 20, tau 0.1
    minPowerBias04K20Tau02Pct: 16.9,                         // worst k <= 20, tau <= 0.2, bias 0.4
    lowPower: true                                           // false alarms OK (<= 10%) but power < 80% at k <= 20
  };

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

  // Regularised incomplete beta (Numerical Recipes) -> two-sided Student-t p-value.
  function _lgam(z) {
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 1.208650973866179e-3, -5.395239384953e-6];
    var y = z, t = z + 5.5; t -= (z + 0.5) * Math.log(t);
    var s = 1.000000000190015; for (var j = 0; j < 6; j++) { y++; s += c[j] / y; }
    return -t + Math.log(2.5066282746310005 * s / z);
  }
  function _betacf(a, b, x) {
    var F = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < F) d = F; d = 1 / d; var h = d;
    for (var m = 1; m <= 300; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < F) d = F; c = 1 + aa / c; if (Math.abs(c) < F) c = F; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < F) d = F; c = 1 + aa / c; if (Math.abs(c) < F) c = F; d = 1 / d;
      var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-15) break;
    }
    return h;
  }
  function _betai(a, b, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(_lgam(a + b) - _lgam(a) - _lgam(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * _betacf(a, b, x) / a : 1 - bt * _betacf(b, a, 1 - x) / b;
  }
  function _pt2(t, df) { // two-sided p of |T| >= |t|, T ~ t(df)
    if (!(df > 0) || t !== t) return NaN;
    if (!isFinite(t)) return 0;
    return _betai(df / 2, 0.5, df / (df + t * t));
  }
  var _qtMemo = {};
  function _qt975(df, level) {
    var key = df + ":" + level;
    if (!(key in _qtMemo)) _qtMemo[key] = core._qt(1 - (1 - level) / 2, df);
    return _qtMemo[key];
  }

  // High-risk vs reference contrast: y_i = a + d*High_i + u_i + e_i, one common tau2 (DL-regression moment
  // estimator or REML), Knapp-Hartung variance q * (1/S_high + 1/S_ref), q = RSS/(n-2), t interval on n-2 df.
  // opts: { method: "DL"|"REML", contrast: "low"|"rest", level: 0.95, knhaFloor: false }.
  // Returns null when not estimable (no High study, no reference study, or n < 3).
  function biasContrast(studies, domains, opts) {
    opts = opts || {};
    var ov = overallRatings(studies, domains), rest = opts.contrast === "rest";
    var yH = [], vH = [], yR = [], vR = [];
    studies.forEach(function (s, i) {
      var o = ov[i].overall;
      if (o === "high") { yH.push(s.yi); vH.push(s.vi); }
      else if (rest || o === "low") { yR.push(s.yi); vR.push(s.vi); }
    });
    var n = yH.length + yR.length;
    if (!yH.length || !yR.length || n < 3) return null;
    function grp(y, v, t) {
      var S = 0, Sy = 0, S2 = 0, i;
      for (i = 0; i < y.length; i++) { var w = 1 / (v[i] + t); S += w; Sy += w * y[i]; S2 += w * w; }
      var m = Sy / S, rss = 0, w2r2 = 0;
      for (i = 0; i < y.length; i++) { var w2 = 1 / (v[i] + t), r = y[i] - m; rss += w2 * r * r; w2r2 += w2 * w2 * r * r; }
      return { S: S, m: m, rss: rss, w2r2: w2r2, tr: S2 / S, Sw: S };
    }
    function all(t) {
      var h = grp(yH, vH, t), r = grp(yR, vR, t);
      return { h: h, r: r, rss: h.rss + r.rss, w2r2: h.w2r2 + r.w2r2, trP: h.Sw + r.Sw - h.tr - r.tr };
    }
    var t2;
    if (opts.method === "REML") {
      var f = function (t) { var a = all(t); return a.w2r2 - a.trP; };
      if (f(0) <= 0) t2 = 0;
      else { var lo = 0, hi = 1; while (f(hi) > 0 && hi < 1e12) hi *= 2; for (var it = 0; it < 200; it++) { var mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; } t2 = (lo + hi) / 2; }
    } else {
      var a0 = all(0); t2 = Math.max(0, (a0.rss - (n - 2)) / a0.trP);
    }
    var fit = all(t2), df = n - 2, level = opts.level || 0.95;
    var q = fit.rss / df; if (opts.knhaFloor) q = Math.max(1, q);
    var delta = fit.h.m - fit.r.m, se = Math.sqrt(q * (1 / fit.h.S + 1 / fit.r.S));
    var crit = _qt975(df, level), tstat = se > 0 ? delta / se : (delta === 0 ? 0 : Infinity * Math.sign(delta));
    return { contrast: rest ? "rest" : "low", method: opts.method === "REML" ? "REML" : "DL", nHigh: yH.length, nRef: yR.length, n: n, df: df,
      tau2: t2, delta: delta, se: se, seModel: Math.sqrt(1 / fit.h.S + 1 / fit.r.S), q: q, t: tstat, p: _pt2(tstat, df), ciLo: delta - crit * se, ciHi: delta + crit * se, level: level, knhaFloor: !!opts.knhaFloor };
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
    // Knapp-Hartung scale floored at 1 by default here: without the floor, k = 6-10 with a tiny residual
    // scale gives p-values that are too small (see RESULTS.md); with it type I error is about 5%.
    var bo = { method: opts.method, level: opts.level, knhaFloor: opts.knhaFloor !== undefined ? opts.knhaFloor : true };
    var bias = { low: biasContrast(studies, domains, Object.assign({ contrast: "low" }, bo)), rest: biasContrast(studies, domains, Object.assign({ contrast: "rest" }, bo)) };
    var warn = [];
    if (exclHigh && exclHigh.single) warn.push("Excluding high-risk leaves one study; its CI is not a pooled interval.");
    if (lowOnly && lowOnly.single) warn.push("Low-risk-only has one study; its CI is not a pooled interval.");
    if (!lowOnly) warn.push("No study is rated Low overall; low-risk-only estimate unavailable.");
    if (!exclHigh) warn.push("Every study is High overall; nothing remains after excluding them.");
    if (qb && qb.groups >= 2) warn.push("Subgroup Q-between (separate tau\u00b2 per subgroup) is anti-conservative under heterogeneity and has low power with few studies per stratum; prefer the High-vs-Low contrast below. A non-significant test is not evidence of no bias.");
    return { nullValue: nullValue, all: all, exclHigh: exclHigh, lowOnly: lowOnly, diffExclHigh: diff(exclHigh), diffLowOnly: diff(lowOnly), strata: strata, qBetween: qb, bias: bias, warnings: warn, overallDerived: ov.some(function (o) { return o.derived; }) };
  }

  // ---- 4. GRADE risk-of-bias prompt -------------------------------------------------------------
  // flagged = High-vs-reference contrast has p < alpha AND |difference| >= minDiff. Exposure and the
  // "exclusion changes the conclusion" flag do not enter (they did not track bias in simulation).
  function gradeSuggestion(summary, strat, thresholds) {
    var t = {}, k;
    for (k in DEFAULT_THRESHOLDS) t[k] = DEFAULT_THRESHOLDS[k];
    if (thresholds) for (k in thresholds) if (thresholds[k] !== undefined) t[k] = thresholds[k];
    var sh = summary.overall.share, share = sh.high + (t.includeSome ? sh.some : 0), reasons = [];
    var ref = t.contrast === "low" ? "Low-risk studies" : "all other studies";
    var b = strat && strat.bias ? strat.bias[t.contrast === "low" ? "low" : "rest"] : null;
    var flagged = false, status;
    if (!b) {
      status = "not estimable";
      reasons.push("High-risk vs " + ref + " cannot be estimated (needs at least one High-risk and one reference study, and 3 studies in total). No prompt is raised, which is not evidence of no bias.");
    } else {
      var fmt = function (x) { return x.toFixed(3); };
      var pTxt = b.p < 0.001 ? "<0.001" : b.p.toFixed(3);
      reasons.push("High-risk (n = " + b.nHigh + ") minus " + ref + " (n = " + b.nRef + "): difference " + fmt(b.delta) + ", " + (b.level * 100) + "% CI " + fmt(b.ciLo) + " to " + fmt(b.ciHi) + " (Knapp-Hartung t, df = " + b.df + (b.knhaFloor ? ", scale floored at 1" : "") + "), p = " + pTxt + ", common tau\u00b2 = " + b.tau2.toFixed(4) + ".");
      var evid = b.p < t.alpha, big = Math.abs(b.delta) >= t.minDiff;
      flagged = evid && big;
      if (flagged) { status = "difference with evidence"; reasons.push("High-risk studies differ from " + ref + " by at least " + t.minDiff + " (analysis scale) with evidence (p < " + t.alpha + "). Consider whether this reflects bias, and whether to rate down."); }
      else if (evid) { status = "evidence, below minimum difference"; reasons.push("There is evidence of a difference (p < " + t.alpha + ") but it is smaller than the minimum of " + t.minDiff + "."); }
      else if (big) { status = "large difference, no evidence"; reasons.push("The difference is at least " + t.minDiff + " but is not supported (p \u2265 " + t.alpha + "); the interval is wide. This does not show the studies are unbiased."); }
      else { status = "no evidence of a difference"; reasons.push("No evidence of a difference (p \u2265 " + t.alpha + "). With few studies this test has low power: a null result does not show the studies are unbiased."); }
    }
    reasons.push("Exposure (context only; does not drive the prompt): " + (t.includeSome ? "High + Some-concerns" : "High-risk") + " studies carry " + (share * 100).toFixed(1) + "% of the random-effects weight" + (share >= t.shareVerySerious ? " (very high exposure)" : share >= t.shareSerious ? " (high exposure)" : "") + ".");
    var d = strat && strat.diffExclHigh;
    if (d && d.changes) reasons.push("Excluding High-risk studies changes significance or direction (shift " + d.delta.toFixed(3) + "). In simulation this fires as often without bias as with it (loss of precision), so it is not used.");
    var lowPower = !CALIBRATION || CALIBRATION.lowPower !== false || !b;
    return { kind: "prompt", isRating: false, level: null, flagged: flagged, status: status, lowPower: lowPower,
      label: flagged ? "Prompt for judgement, low power: High-risk studies differ from the reference studies" : "Prompt for judgement, low power: no supported High-risk vs reference difference",
      share: share, bias: b, thresholds: t, reasons: reasons, calibration: CALIBRATION,
      advisory: "Suggestion only. The GRADE judgement is the reviewer's; this is a prompt, not a rating." };
  }

  var api = {
    CATS: CATS, DEFAULT_THRESHOLDS: DEFAULT_THRESHOLDS,
    parseEffects: parseEffects, join: join, overallIndex: overallIndex, overallRatings: overallRatings,
    weightedSummary: weightedSummary, stratify: stratify, qBetween: qBetween, biasContrast: biasContrast, gradeSuggestion: gradeSuggestion, CALIBRATION: CALIBRATION,
    _chi2sf: _chi2sf, _pt2: _pt2
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.RobWeighted = api;
})(typeof window !== "undefined" ? window : globalThis);
