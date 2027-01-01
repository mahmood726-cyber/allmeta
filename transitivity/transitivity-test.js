/* transitivity/transitivity-test.js — a formal (permutation) check of the NMA transitivity assumption.
 *
 * Complements shared/transitivity-v1.js (a CV screen). For each effect modifier it tests whether the
 * STUDY-LEVEL modifier values differ across the network's direct comparisons (groups):
 *   - statistic  T = sum_g k_g (m_g - m)^2, m_g = n-weighted mean of the studies in group g (plain mean
 *                  when sample sizes are not available for every study), m = overall weighted mean;
 *   - null       group labels are exchangeable across studies (modifier unrelated to comparison);
 *   - p-value    EXACT by full enumeration of the distinct label assignments when their number is
 *                <= maxExact (default 200000), otherwise a SEEDED Monte-Carlo p = (1+#{T* >= T})/(B+1);
 *   - Holm adjustment across modifiers; standardised mean differences (SMD) per group pair with a
 *                flag at |SMD| > 0.25 (the SMD uses the pooled between-study SD within groups; the flag is
 *                descriptive and ignores sampling error, so an approximate 95% interval is also returned).
 * This is a screening aid. It tests study-level aggregates only, has low power with few studies, and a
 * non-significant result is not evidence of transitivity. Pairwise intervals are approximate,
 * uncalibrated descriptive summaries, not inferential confidence intervals.
 *
 * Pure, dual-mode (node-testable). Browser global: window.AlmTransitivityTest.
 */
(function (global) {
  "use strict";
  var isNum = function (v) { return typeof v === "number" && isFinite(v); };

  function mulberry32(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // groups: {label: [{value, n?}]} -> flat arrays; weights only if every study has a valid n.
  function flatten(groups) {
    // Stable pair orientation even when modifiers have different missing studies.
    var labels = [], vals = [], ns = [], allN = true, names = Object.keys(groups).sort();
    names.forEach(function (g, gi) {
      (groups[g] || []).forEach(function (s) {
        if (!s || !isNum(s.value)) return;
        labels.push(gi); vals.push(s.value);
        var n = s.n; if (isNum(n) && n > 0) ns.push(n); else { allN = false; ns.push(1); }
      });
    });
    return { names: names, labels: labels, vals: vals, ws: allN && vals.length ? ns : vals.map(function () { return 1; }), weighted: allN && vals.length > 0 && ns.some(function (n) { return n !== 1; }) };
  }
  function countsOf(labels, ng) { var c = Array(ng).fill(0); labels.forEach(function (l) { c[l]++; }); return c; }

  function statistic(vals, ws, labels, ng) {
    var sw = 0, sx = 0, i;
    for (i = 0; i < vals.length; i++) { sw += ws[i]; sx += ws[i] * vals[i]; }
    var mbar = sx / sw, W = Array(ng).fill(0), X = Array(ng).fill(0), K = Array(ng).fill(0);
    for (i = 0; i < vals.length; i++) { var g = labels[i]; W[g] += ws[i]; X[g] += ws[i] * vals[i]; K[g]++; }
    var t = 0;
    for (var j = 0; j < ng; j++) if (K[j]) { var d = X[j] / W[j] - mbar; t += K[j] * d * d; }
    return t;
  }
  function nAssignments(counts) { // N!/prod(k!) as a float (may be huge)
    var N = counts.reduce(function (a, b) { return a + b; }, 0), lg = 0, i;
    var lf = function (n) { var s = 0; for (var x = 2; x <= n; x++) s += Math.log(x); return s; };
    lg = lf(N); counts.forEach(function (k) { lg -= lf(k); });
    return Math.exp(lg);
  }

  // Permutation test for one modifier. opts: {maxExact, nPerm, seed}
  function permutationTest(groups, opts) {
    opts = opts || {};
    var maxExact = opts.maxExact != null ? opts.maxExact : 200000;
    var B = opts.nPerm != null ? opts.nPerm : 9999, seed = opts.seed != null ? opts.seed : 1;
    var f = flatten(groups), ng = f.names.length, N = f.vals.length;
    var counts = countsOf(f.labels, ng), used = counts.filter(function (c) { return c > 0; }).length;
    if (used < 2 || N < 3) return { status: "na", p: null, stat: null, method: null, nPerm: 0, weighted: f.weighted, nStudies: N, nGroups: used };
    // Relative tolerance: changing the modifier's units must not turn every draw into a tie.
    var obs = statistic(f.vals, f.ws, f.labels, ng), tol = 1e-9 * Math.abs(obs);
    var total = nAssignments(counts), ge = 0, p, method, nPerm, minP;
    if (total <= maxExact + 0.5) {
      var rem = counts.slice(), cur = Array(N), cnt = 0, mx = -1, nMx = 0;
      (function rec(i) {
        if (i === N) {
          cnt++; var tv = statistic(f.vals, f.ws, cur, ng);
          if (tv >= obs - tol) ge++;
          if (tv > mx + 1e-9 * Math.abs(mx)) { mx = tv; nMx = 1; } else if (tv >= mx - 1e-9 * Math.abs(mx)) nMx++;
          return;
        }
        for (var g = 0; g < ng; g++) if (rem[g] > 0) { rem[g]--; cur[i] = g; rec(i + 1); rem[g]++; }
      })(0);
      p = ge / cnt; method = "exact"; nPerm = cnt; minP = nMx / cnt;
    } else {
      var rng = mulberry32(seed), lab = f.labels.slice();
      for (var b = 0; b < B; b++) {
        for (var i = N - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)), t = lab[i]; lab[i] = lab[j]; lab[j] = t; }
        if (statistic(f.vals, f.ws, lab, ng) >= obs - tol) ge++;
      }
      p = (1 + ge) / (B + 1); method = "monte-carlo"; nPerm = B;
    }
    return { status: "ok", p: p, stat: obs, method: method, nPerm: nPerm, weighted: f.weighted, nStudies: N, nGroups: used, minP: method === "exact" ? minP : 1 / (B + 1) };
  }

  function holm(ps) {
    var idx = [];
    ps.forEach(function (p, i) { if (isNum(p)) idx.push(i); });
    idx.sort(function (a, b) { return ps[a] - ps[b]; });
    var m = idx.length, out = ps.map(function (p) { return isNum(p) ? p : null; }), run = 0;
    idx.forEach(function (i, r) { run = Math.max(run, Math.min(1, (m - r) * ps[i])); out[i] = run; });
    return out;
  }

  // SMD per group pair: (weighted mean diff) / pooled within-group SD of the study values.
  function smdMatrix(groups) {
    var f = flatten(groups), ng = f.names.length, W = Array(ng).fill(0), X = Array(ng).fill(0), K = Array(ng).fill(0), i;
    for (i = 0; i < f.vals.length; i++) { var g = f.labels[i]; W[g] += f.ws[i]; X[g] += f.ws[i] * f.vals[i]; K[g]++; }
    var means = f.names.map(function (_, j) { return K[j] ? X[j] / W[j] : null; });
    var ss = 0, df = 0, um = f.names.map(function (_, j) { var s = 0; f.vals.forEach(function (v, q) { if (f.labels[q] === j) s += v; }); return K[j] ? s / K[j] : 0; });
    for (i = 0; i < f.vals.length; i++) { var d = f.vals[i] - um[f.labels[i]]; ss += d * d; }
    f.names.forEach(function (_, j) { if (K[j] > 1) df += K[j] - 1; });
    var sd = df > 0 ? Math.sqrt(ss / df) : null;
    if (!(sd > 0)) { // all groups single-study (or zero spread): fall back to the overall SD of study values
      var m = f.vals.reduce(function (a, b) { return a + b; }, 0) / (f.vals.length || 1), v = 0;
      f.vals.forEach(function (x) { v += (x - m) * (x - m); });
      sd = f.vals.length > 1 ? Math.sqrt(v / (f.vals.length - 1)) : null;
    }
    var pairs = [];
    for (var a = 0; a < ng; a++) for (var b2 = a + 1; b2 < ng; b2++) if (K[a] && K[b2]) {
      var diff = means[b2] - means[a];
      var smd = sd > 0 ? diff / sd : null;
      // approximate SE of a standardised mean difference between two groups of k_a, k_b study values
      var se = smd == null ? null : Math.sqrt(1 / K[a] + 1 / K[b2] + smd * smd / (2 * (K[a] + K[b2])));
      pairs.push({ a: f.names[a], b: f.names[b2], diff: diff, smd: smd, smdLo: se == null ? null : smd - 1.96 * se, smdHi: se == null ? null : smd + 1.96 * se });
    }
    return { pooledSd: sd, means: Object.fromEntries(f.names.map(function (n, j) { return [n, means[j]]; })), pairs: pairs };
  }

  // input: {trials:[{node, n?, mods:{id:value}}], modifiers:[{id,name}], alpha?, smdFlag?, nPerm?, seed?, maxExact?}
  // `node` is the comparison/design label of the trial (e.g. "A vs B").
  function assessTransitivityTest(input) {
    input = input || {};
    var trials = input.trials || [], modifiers = input.modifiers || [];
    var alpha = input.alpha != null ? input.alpha : 0.05, smdFlag = input.smdFlag != null ? input.smdFlag : 0.25;
    var seed = input.seed != null ? input.seed : 1;
    var rows = modifiers.map(function (mod, mi) {
      var groups = Object.create(null);
      trials.forEach(function (t) {
        if (!t || t.node == null) return;
        var v = (t.mods || {})[mod.id]; if (!isNum(v)) return;
        (groups[t.node] = groups[t.node] || []).push({ value: v, n: t.n });
      });
      var r = permutationTest(groups, { nPerm: input.nPerm, seed: seed + mi, maxExact: input.maxExact });
      var row = { id: mod.id, name: mod.name, status: r.status, p: r.p, pHolm: null, stat: r.stat, method: r.method, nPerm: r.nPerm,
        weighted: r.weighted, nStudies: r.nStudies, nGroups: r.nGroups, minP: r.minP == null ? null : r.minP,
        maxAbsSmd: null, maxPair: null, smds: [], flag: false };
      if (r.status === "ok") {
        var s = smdMatrix(groups); row.smds = s.pairs; row.pooledSd = s.pooledSd;
        s.pairs.forEach(function (q) { if (q.smd != null && (row.maxAbsSmd == null || Math.abs(q.smd) > row.maxAbsSmd)) { row.maxAbsSmd = Math.abs(q.smd); row.maxPair = [q.a, q.b]; } });
      }
      return row;
    });
    var adj = holm(rows.map(function (r) { return r.p; }));
    rows.forEach(function (r, i) { r.pHolm = adj[i]; r.flag = adj[i] != null && adj[i] < alpha; r.underpowered = r.status === "ok" && r.minP >= alpha; });
    var pairMap = Object.create(null);
    rows.forEach(function (r) {
      if (r.status !== "ok") return;
      r.smds.forEach(function (q) {
        if (q.smd == null) return;
        var key = JSON.stringify([q.a, q.b]), e = pairMap[key] || (pairMap[key] = { pair: [q.a, q.b], maxAbsSmd: 0, modifier: null, smd: null, smdLo: null, smdHi: null });
        if (Math.abs(q.smd) >= e.maxAbsSmd) { e.maxAbsSmd = Math.abs(q.smd); e.modifier = r.name; e.smd = q.smd; e.smdLo = q.smdLo; e.smdHi = q.smdHi; }
      });
    });
    var pairs = Object.keys(pairMap).map(function (k) { var e = pairMap[k]; e.flag = e.maxAbsSmd > smdFlag; return e; })
      .sort(function (a, b) { return b.maxAbsSmd - a.maxAbsSmd; });
    var nOk = rows.filter(function (r) { return r.status === "ok"; }).length, nFlag = rows.filter(function (r) { return r.flag; }).length;
    var nUnder = rows.filter(function (r) { return r.underpowered; }).length;
    var verdict = !nOk ? "Not enough study-level data (need at least 2 comparisons and 3 studies with the modifier) for a formal check."
      : nFlag ? nFlag + " of " + nOk + " modifier" + (nOk === 1 ? "" : "s") + " differ across comparisons (Holm-adjusted permutation p < " + alpha + "): the comparisons may not be exchangeable on these modifiers."
        : "No modifier shows a statistically detectable difference across comparisons" + (nUnder ? " (" + nUnder + " cannot reach p < " + alpha + " with this few studies, so this is weak reassurance)" : "") + ". This is not evidence that transitivity holds.";
    return { modifiers: rows, pairs: pairs, alpha: alpha, smdFlag: smdFlag, nFlag: nFlag, assessed: nOk, verdict: verdict,
      note: "Screening aid on study-level aggregates; low power with few studies; pairwise flags and approximate intervals are descriptive and uncalibrated." };
  }

  var api = { permutationTest: permutationTest, holm: holm, smdMatrix: smdMatrix, assessTransitivityTest: assessTransitivityTest, mulberry32: mulberry32 };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmTransitivityTest = api;
})(typeof window !== "undefined" ? window : globalThis);
