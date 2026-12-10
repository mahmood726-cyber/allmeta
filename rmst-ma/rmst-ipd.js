/* rmst-ma/rmst-ipd.js -- per-study RMST from individual patient data, the way survRM2::rmst2 computes it.
 *
 * Input: two-arm IPD per study (time, status 1 = event / 0 = censored, arm 1 = treatment / 0 = control).
 * Per study it returns:
 *   - Kaplan-Meier (product limit) per arm with Greenwood variance, as survival::survfit (S(tau), log CI);
 *   - RMST per arm at tau = area under the KM step function on [0, tau], with survRM2's variance
 *     sum_j A_j^2 d_j / (n_j (n_j - d_j)), A_j = integral of S from event time t_j to tau (0 when n_j = d_j);
 *   - RMST difference (arm1 - arm0) and RMST ratio (arm1 / arm0, CI on the log scale), as rmst2's
 *     unadjusted.result rows "RMST (arm=1)-(arm=0)" and "RMST (arm=1)/(arm=0)";
 *   - log-rank chi-square (survival::survdiff) and Cox log HR (arm1 vs arm0) with Efron ties
 *     (survival::coxph default), SE from the observed information at the MLE.
 * tau is checked as survRM2 checks it: it must not exceed the largest time at which both arms' KM curves
 * are defined (an arm whose last observation is censored has no KM beyond it). A tau beyond that is refused.
 * The Cox fit refuses (hr: null, with a reason) when the MLE is infinite (no events in one arm, or complete
 * separation) or Newton does not converge; RMST is still reported.
 * Pure functions; browser global window.AlmRmstIpd and CommonJS export.
 */
(function (root) {
  "use strict";

  function qnorm(p) {
    if (root.AlmRmstQnorm && root.AlmRmstQnorm.qnorm) return root.AlmRmstQnorm.qnorm(p);
    if (typeof require === "function") return require("./qnorm-as241.js").qnorm(p);
    throw new Error("qnorm-as241.js not loaded");
  }
  // Upper tail of N(0,1): erf series for z < 3, Lentz continued fraction for the Mills ratio beyond
  // (relative accuracy ~1e-13, ample for displayed p-values).
  function pnormUpper(z) {
    if (z !== z) return NaN; // undefined statistic (e.g. 0/0 with no events): no p-value, never 2 * 1
    if (!isFinite(z)) return z > 0 ? 0 : 1;
    if (z < 0) return 1 - pnormUpper(-z);
    if (z < 3) { // series for erf
      var x = z / Math.SQRT2, sum = x, term = x, n = 0;
      while (Math.abs(term) > 1e-17 * Math.abs(sum)) { n++; term *= -x * x / n; sum += term / (2 * n + 1); if (n > 200) break; }
      return 0.5 - sum / Math.sqrt(Math.PI);
    }
    // Lentz continued fraction for the Mills ratio
    var tiny = 1e-300, f = z, C = z, D = 0, i;
    for (i = 1; i < 500; i++) {
      D = z + i * D; D = Math.abs(D) < tiny ? tiny : D; D = 1 / D;
      C = z + i / C; C = Math.abs(C) < tiny ? tiny : C;
      var del = C * D; f *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI) / f;
  }
  // Two-sided Wald p; NaN (not 2) when the SE is 0 or not finite, i.e. the test is undefined.
  function waldP(est, se) { return se > 0 && isFinite(se) && isFinite(est) ? 2 * pnormUpper(Math.abs(est / se)) : NaN; }
  function pchisq1Upper(x) { return x > 0 ? 2 * pnormUpper(Math.sqrt(x)) : 1; }

  // ---------- Kaplan-Meier (survfit-style table over all distinct observed times) ----------
  function km(time, status) {
    var n = time.length, idx = [], i;
    for (i = 0; i < n; i++) idx.push(i);
    idx.sort(function (a, b) { return time[a] - time[b]; });
    var out = { time: [], nRisk: [], nEvent: [], nCensor: [], surv: [], gw: [] };
    var atRisk = n, s = 1, g = 0, k = 0;
    while (k < n) {
      var t = time[idx[k]], d = 0, c = 0;
      while (k < n && time[idx[k]] === t) { if (status[idx[k]] === 1) d++; else c++; k++; }
      if (d > 0) { s *= 1 - d / atRisk; g += atRisk > d ? d / (atRisk * (atRisk - d)) : Infinity; }
      out.time.push(t); out.nRisk.push(atRisk); out.nEvent.push(d); out.nCensor.push(c); out.surv.push(s); out.gw.push(g);
      atRisk -= d + c;
    }
    return out;
  }

  function survAt(fit, t) { // right-continuous step function S(t) and Greenwood sum at t
    var s = 1, g = 0;
    for (var j = 0; j < fit.time.length && fit.time[j] <= t; j++) { s = fit.surv[j]; g = fit.gw[j]; }
    return { surv: s, greenwood: g };
  }

  // ---------- RMST for one arm (survRM2::rmst1) ----------
  function rmst1(time, status, tau, alpha) {
    alpha = alpha == null ? 0.05 : alpha;
    var fit = km(time, status), z = qnorm(1 - alpha / 2);
    var ts = [], ss = [], vs = [];
    for (var j = 0; j < fit.time.length && fit.time[j] <= tau; j++) {
      ts.push(fit.time[j]); ss.push(fit.surv[j]);
      var nr = fit.nRisk[j], ne = fit.nEvent[j];
      vs.push(nr - ne === 0 ? 0 : ne / (nr * (nr - ne)));
    }
    // areas[0] = t_1 * 1; areas[j] = (t_{j+1} - t_j) * S(t_j), last interval ends at tau
    var areas = [], prev = 0, sPrev = 1;
    for (j = 0; j < ts.length; j++) { areas.push((ts[j] - prev) * sPrev); prev = ts[j]; sPrev = ss[j]; }
    areas.push((tau - prev) * sPrev);
    var est = 0; for (j = 0; j < areas.length; j++) est += areas[j];
    // A_j = sum of areas after time t_j (integral of S from t_j to tau)
    var v = 0, tail = 0;
    for (j = ts.length - 1; j >= 0; j--) { tail += areas[j + 1]; v += tail * tail * vs[j]; }
    var se = Math.sqrt(v), sa = survAt(fit, tau);
    var seS = sa.surv * Math.sqrt(sa.greenwood);
    return {
      n: time.length, events: fit.nEvent.reduce(function (a, b) { return a + b; }, 0),
      rmst: est, var: v, se: se, lo: est - z * se, hi: est + z * se,
      rmtl: tau - est, rmtlLo: tau - est - z * se, rmtlHi: tau - est + z * se,
      survTau: sa.surv, seSurvTau: seS,
      survTauLo: sa.surv > 0 ? sa.surv * Math.exp(-z * Math.sqrt(sa.greenwood)) : NaN,
      survTauHi: sa.surv > 0 ? Math.min(1, sa.surv * Math.exp(z * Math.sqrt(sa.greenwood))) : NaN,
      km: fit
    };
  }

  // Largest tau survRM2 allows: an arm that ends censored has no KM beyond its last time.
  function tauMax(armTimes, armStatus) {
    var lims = [], maxes = [];
    for (var a = 0; a < 2; a++) {
      var tmax = -Infinity, smin = 1, i, t = armTimes[a], s = armStatus[a];
      for (i = 0; i < t.length; i++) if (t[i] > tmax) tmax = t[i];
      for (i = 0; i < t.length; i++) if (t[i] === tmax && s[i] < smin) smin = s[i];
      maxes.push(tmax); if (smin === 0) lims.push(tmax);
    }
    return lims.length ? Math.min.apply(null, lims) : Math.max.apply(null, maxes);
  }

  // ---------- log-rank (survdiff) and Cox PH with Efron ties, one binary covariate ----------
  function riskTable(time, status, x) {
    var n = time.length, idx = [], i;
    for (i = 0; i < n; i++) idx.push(i);
    idx.sort(function (a, b) { return time[b] - time[a]; }); // descending: accumulate risk sets
    var groups = [], k = 0, r0 = 0, r1 = 0;
    while (k < n) {
      var t = time[idx[k]], d0 = 0, d1 = 0;
      while (k < n && time[idx[k]] === t) {
        if (x[idx[k]] === 1) r1++; else r0++;
        if (status[idx[k]] === 1) { if (x[idx[k]] === 1) d1++; else d0++; }
        k++;
      }
      if (d0 + d1 > 0) groups.push({ t: t, r0: r0, r1: r1, d0: d0, d1: d1 });
    }
    return groups;
  }

  function logrank(groups) {
    var o1 = 0, e1 = 0, v = 0;
    groups.forEach(function (g) {
      var n = g.r0 + g.r1, d = g.d0 + g.d1;
      o1 += g.d1; e1 += d * g.r1 / n;
      if (n > 1) v += d * (n - d) * g.r1 * g.r0 / (n * n * (n - 1));
    });
    var chisq = v > 0 ? (o1 - e1) * (o1 - e1) / v : NaN;
    var out = { observed1: o1, expected1: e1, var: v, chisq: chisq, p: isFinite(chisq) ? pchisq1Upper(chisq) : NaN };
    if (!isFinite(chisq)) out.reason = groups.length ? "the log-rank variance is 0 (every event time has a single subject at risk)" : "no events: the log-rank test is undefined";
    return out;
  }

  // Efron log partial likelihood, score and information for one 0/1 covariate.
  function efron(groups, b) {
    var eb = Math.exp(b), ll = 0, U = 0, I = 0;
    groups.forEach(function (g) {
      var d = g.d0 + g.d1;
      var S0 = g.r0 + g.r1 * eb, S1 = g.r1 * eb;          // risk-set sums of exp(xb) and x exp(xb) (x^2 = x)
      var D0 = g.d0 + g.d1 * eb, D1 = g.d1 * eb;          // same over the tied events
      ll += g.d1 * b; U += g.d1;
      for (var l = 0; l < d; l++) {
        var f = l / d, a0 = S0 - f * D0, a1 = S1 - f * D1;  // a2 = a1 because x is 0/1
        ll -= Math.log(a0);
        var m = a1 / a0; U -= m; I += m - m * m;
      }
    });
    return { ll: ll, U: U, I: I };
  }

  function coxEfron(groups) {
    var d1 = 0, d0 = 0;
    groups.forEach(function (g) { d1 += g.d1; d0 += g.d0; });
    if (d1 === 0 || d0 === 0) return { ok: false, reason: "no events in " + (d1 === 0 ? "arm 1" : "arm 0") + ": the Cox MLE is infinite" };
    var b = 0, cur = efron(groups, 0), ll0 = cur.ll, it, conv = false;
    for (it = 0; it < 50; it++) {
      if (!(cur.I > 0)) break;
      var step = cur.U / cur.I, nb = b + step, nxt = efron(groups, nb), h = 0;
      while (nxt.ll < cur.ll - 1e-12 * Math.abs(cur.ll) && h < 30) { step /= 2; nb = b + step; nxt = efron(groups, nb); h++; }
      b = nb; var old = cur; cur = nxt;
      if (Math.abs(step) < 1e-12 * (1 + Math.abs(b)) || Math.abs(cur.ll - old.ll) < 1e-15 * (1 + Math.abs(cur.ll)) && Math.abs(step) < 1e-9) { conv = true; break; }
    }
    if (!conv || !isFinite(b) || Math.abs(b) > 20 || !(cur.I > 1e-10)) return { ok: false, reason: "the Cox fit did not converge to a finite estimate (separation or too few events)" };
    var se = 1 / Math.sqrt(cur.I);
    return { ok: true, logHR: b, se: se, iter: it + 1, loglik0: ll0, loglik: cur.ll, wald: (b / se) * (b / se) };
  }

  // ---------- one study: survRM2::rmst2-style output ----------
  function rmst2(arm, time, status, tau, alpha) {
    alpha = alpha == null ? 0.05 : alpha;
    var z = qnorm(1 - alpha / 2), A = [[], []], S = [[], []], i;
    for (i = 0; i < time.length; i++) { A[arm[i]].push(time[i]); S[arm[i]].push(status[i]); }
    if (!A[0].length || !A[1].length) throw new Error("each study needs subjects in both arm 0 and arm 1");
    if (!(tau > 0) || !isFinite(tau)) throw new Error("tau must be a positive number");
    var tmax = tauMax(A, S);
    if (tau > tmax) throw new Error("tau = " + tau + " is beyond the largest time at which both arms' Kaplan-Meier curves are defined (" + tmax + "); survRM2::rmst2 refuses this tau too");
    var r1 = rmst1(A[1], S[1], tau, alpha), r0 = rmst1(A[0], S[0], tau, alpha);
    var diff = r1.rmst - r0.rmst, seD = Math.sqrt(r1.var + r0.var);
    var lr = Math.log(r1.rmst / r0.rmst), seR = Math.sqrt(r1.var / (r1.rmst * r1.rmst) + r0.var / (r0.rmst * r0.rmst));
    var groups = riskTable(time, status, arm), cox = coxEfron(groups), lrk = logrank(groups);
    var out = {
      tau: tau, tauMax: tmax, arm1: r1, arm0: r0,
      diff: { est: diff, se: seD, lo: diff - z * seD, hi: diff + z * seD, p: waldP(diff, seD) },
      ratio: { est: Math.exp(lr), logEst: lr, seLog: seR, lo: Math.exp(lr - z * seR), hi: Math.exp(lr + z * seR), p: waldP(lr, seR) },
      logrank: lrk, cox: cox
    };
    if (!(seD > 0)) out.diff.reason = out.ratio.reason = "SE is 0 (no events before tau in either arm): the Wald test is undefined";
    if (cox.ok) { out.cox.hr = Math.exp(cox.logHR); out.cox.lo = Math.exp(cox.logHR - z * cox.se); out.cox.hi = Math.exp(cox.logHR + z * cox.se); }
    delete out.arm1.km; delete out.arm0.km;
    return out;
  }

  // ---------- parser: "study, arm, time, status" (one subject per line) ----------
  function strictNum(c) { return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(c) ? Number(c) : NaN; }
  // Missing-value tokens (R/Stata/SAS/spreadsheet spellings). A cell holding one of these is a missing value,
  // never a column name, so a first row such as "A,0,NA,NA" is data (excluded and named), not a header.
  var MISSING = /^(|na|n\/a|nan|\.|-|--|\?|null|none|missing|nil|#n\/a)$/i;
  function isMissing(c) { return MISSING.test(String(c == null ? "" : c).trim()); }
  // Header test for the first non-comment line only: some numeric column (arm, time, status) holds text that
  // is neither a number nor a missing token, e.g. "study,arm,time,status". Returns null (data), "header" or
  // "ambiguous" (header, but some numeric columns hold numbers, so it may have been a mistyped data row).
  function headerKind(f) {
    var text = 0, num = 0;
    for (var j = 1; j <= 3 && j < f.length; j++) {
      if (!isNaN(strictNum(f[j]))) num++;
      else if (!isMissing(f[j])) text++;
    }
    if (f.length === 1 && /[A-Za-z]/.test(f[0]) && !isMissing(f[0]) && /\b(time|status|arm|study)\b/i.test(f[0])) return "header";
    if (!text) return null;
    return num ? "ambiguous" : "header";
  }
  function parseIpd(text, rejected) {
    rejected = rejected || [];
    var studies = {}, order = [], first = true;
    String(text || "").split(/\r?\n/).forEach(function (line, i) {
      var t = line.trim();
      if (!t || t.charAt(0) === "#") return;
      var f = t.split(/\s*[,;\t]\s*/);
      function refuse(reason) { rejected.push({ line: i + 1, text: t, reason: reason }); }
      if (first) {
        first = false;
        var hk = headerKind(f);
        if (hk === "header") { rejected.push({ line: i + 1, text: t, reason: "read as column names (header)", header: true }); return; }
        if (hk === "ambiguous") { rejected.push({ line: i + 1, text: t, reason: "read as column names (header), but it mixes numbers and text: if it was a data row, correct it", header: true, ambiguous: true }); return; }
      }
      if (f.length !== 4) return refuse("needs exactly 4 fields: study, arm, time, status (found " + f.length + ")");
      var arm = strictNum(f[1]), tm = strictNum(f[2]), st = strictNum(f[3]);
      if (!f[0] || isMissing(f[0])) return refuse("missing study label");
      var miss = [];
      if (isMissing(f[1])) miss.push("arm"); if (isMissing(f[2])) miss.push("time"); if (isMissing(f[3])) miss.push("status");
      if (miss.length) return refuse("missing " + miss.join(", ") + " (excluded)");
      if (arm !== 0 && arm !== 1) return refuse("arm must be 0 (control) or 1 (treatment), got '" + f[1] + "'");
      if (st !== 0 && st !== 1) return refuse("status must be 1 (event) or 0 (censored), got '" + f[3] + "'");
      if (!(tm >= 0) || !isFinite(tm)) return refuse("time must be a non-negative number, got '" + f[2] + "'");
      if (!studies[f[0]]) { studies[f[0]] = { label: f[0], arm: [], time: [], status: [] }; order.push(f[0]); }
      var s = studies[f[0]]; s.arm.push(arm); s.time.push(tm); s.status.push(st);
    });
    return order.map(function (k) { return studies[k]; });
  }

  // All studies at one tau. Studies that cannot be analysed are returned with an error (never dropped silently).
  function analyse(text, tau, alpha) {
    var rejected = [], studies = parseIpd(text, rejected);
    var used = studies.reduce(function (a, s) { return a + s.time.length; }, 0);
    return {
      rejected: rejected,
      counts: { used: used, notUsed: rejected.filter(function (r) { return !r.header; }).length, header: rejected.filter(function (r) { return r.header; }).length },
      studies: studies.map(function (s) {
        try { var r = rmst2(s.arm, s.time, s.status, tau, alpha); r.label = s.label; r.n = s.time.length; return r; }
        catch (e) { return { label: s.label, n: s.time.length, error: e && e.message || String(e) }; }
      })
    };
  }

  // Rows for the existing "label, RMST difference, SE" box (full precision so the pooled result is exact).
  // A study is written only when it was analysed at this tau and its SE is positive; every other study is named
  // in a comment line (the Studies parser skips "#" lines), so the box never holds a result from another tau.
  var ROWS_MARK = "# per-study RMST differences (arm 1 - arm 0) at tau = ";
  function writable(s) { return !s.error && s.diff.se > 0 && isFinite(s.diff.se); }
  function toStudyRows(res, tau) {
    var lines = [ROWS_MARK + tau + ", from IPD (survRM2::rmst2 method)"];
    res.studies.forEach(function (s) {
      if (writable(s)) lines.push(String(s.label).replace(/[,;\t]/g, " ") + ", " + String(s.diff.est) + ", " + String(s.diff.se));
    });
    res.studies.forEach(function (s) {
      if (!writable(s)) lines.push("# not included at tau = " + tau + ": " + String(s.label).replace(/[\r\n]/g, " ") + " (" + (s.error || s.diff.reason) + ")");
    });
    if (!res.studies.some(writable)) lines.push("# no study could be analysed at tau = " + tau + ": nothing to pool");
    return lines.join("\n");
  }
  // True when the Studies box text was written by toStudyRows (any tau).
  function isIpdRows(text) { return String(text || "").replace(/^\s+/, "").indexOf(ROWS_MARK) === 0; }

  var api = { km: km, rmst1: rmst1, rmst2: rmst2, tauMax: tauMax, riskTable: riskTable, logrank: logrank, efron: efron,
    coxEfron: coxEfron, waldP: waldP, parseIpd: parseIpd, isMissing: isMissing, analyse: analyse, toStudyRows: toStudyRows, isIpdRows: isIpdRows, writable: writable, pnormUpper: pnormUpper };
  root.AlmRmstIpd = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
