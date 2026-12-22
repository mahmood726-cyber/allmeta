/* AlmModerators: subgroup analysis and one-moderator meta-regression for Analyse my data.
 * Inputs are the effects built by AlmAnalyse.toEffects (fx.studies[{label,yi,vi,row}]) and a column of the pasted table.
 * Uses AlmMaCore for pooling. Does not touch ma-core.js.
 *
 * subgroups(fx, labelOf): per-group REML pool (Hartung-Knapp CI as the page's main analysis), tau-squared separate per group,
 *   Q-between = weighted squared spread of the group estimates (z-based RE weights, df = groups - 1), refusing groups of one study.
 * metaReg(fx, xOf): REML tau-squared given x (restricted likelihood), Knapp-Hartung t(k-2) test and CI for slope (metafor test="knha"),
 *   QE (FE weights, df k-2) and R-squared = 1 - tau2(x)/tau2(none), floored at 0. */
(function (global) {
  "use strict";
  function core() { return global.AlmMaCore || (typeof require !== "undefined" ? require("./ma-core.js") : null); }
  function num(x) { if (x === undefined || x === null) return NaN; var s = String(x).trim(); if (s === "" || /^(na|n\/a|nan|\.|-)$/i.test(s)) return NaN; return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) ? Number(s) : NaN; }
  // ---- distributions (self-contained) ----
  function lg(z) { var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 1.208650973866179e-3, -5.395239384953e-6], y = z, t = z + 5.5; t -= (z + 0.5) * Math.log(t); var s = 1.000000000190015; for (var j = 0; j < 6; j++) { y++; s += c[j] / y; } return -t + Math.log(2.5066282746310005 * s / z); }
  function bcf(a, b, x) { var FP = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < FP) d = FP; d = 1 / d; var h = d;
    for (var m = 1; m <= 300; m++) { var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-14) break; } return h; }
  function bi(a, b, x) { if (x <= 0) return 0; if (x >= 1) return 1; var bt = Math.exp(lg(a + b) - lg(a) - lg(b) + a * Math.log(x) + b * Math.log(1 - x)); return x < (a + 1) / (a + b + 2) ? bt * bcf(a, b, x) / a : 1 - bt * bcf(b, a, 1 - x) / b; }
  function tTwoSided(t, df) { return bi(df / 2, 0.5, df / (df + t * t)); }
  function chisqUpper(q, df) { // regularised upper incomplete gamma Q(df/2, q/2)
    var a = df / 2, x = q / 2; if (x <= 0) return 1;
    if (x < a + 1) { var s = 1 / a, t = s; for (var n = 1; n < 1000; n++) { t *= x / (a + n); s += t; if (Math.abs(t) < Math.abs(s) * 1e-15) break; } return 1 - s * Math.exp(-x + a * Math.log(x) - lg(a)); }
    var FP = 1e-300, b = x + 1 - a, c = 1 / FP, d = 1 / b, h = d; for (var i = 1; i < 1000; i++) { var an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < FP) d = FP; c = b + an / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-15) break; }
    return Math.exp(-x + a * Math.log(x) - lg(a)) * h;
  }
  function back(v, sc) { return sc === "log" ? Math.exp(v) : sc === "fisher" ? Math.tanh(v) : sc === "logit" ? 1 / (1 + Math.exp(-v)) : v; }

  // ---- column classification ----
  function extraColumns(table, det) {
    var used = {}; Object.keys(det.mapping || {}).forEach(function (k) { if (k !== "year") used[det.mapping[k]] = true; }); // a publication year is a natural moderator
    var out = [];
    table.headers.forEach(function (h, j) {
      if (used[j] || !String(h).trim()) return;
      var vals = table.rows.map(function (r) { return r[j]; }), filled = vals.filter(function (v) { return String(v === undefined ? "" : v).trim() !== ""; });
      if (filled.length < 3) return;
      var nums = filled.map(num), allNum = nums.every(isFinite), distinct = {}; filled.forEach(function (v) { distinct[String(v).trim()] = 1; });
      var nd = Object.keys(distinct).length;
      if (allNum && nd >= 3) out.push({ index: j, name: String(h), kind: "numeric" });
      else if (nd >= 2 && nd <= Math.max(2, Math.floor(filled.length / 2))) out.push({ index: j, name: String(h), kind: "group" });
    });
    return out;
  }

  // ---- subgroup analysis ----
  function subgroups(fx, labelOf) {
    var C = core(), by = {}, order = [], dropped = [];
    fx.studies.forEach(function (s) { var g = String(labelOf(s) === undefined ? "" : labelOf(s)).trim(); if (g === "") { dropped.push(s.label); return; } if (!by[g]) { by[g] = []; order.push(g); } by[g].push(s); });
    var ok = order.filter(function (g) { return by[g].length >= 2; }), single = order.filter(function (g) { return by[g].length < 2; });
    if (ok.length < 2) return { ok: false, error: "Subgroup analysis needs at least two groups with two or more studies each" + (single.length ? " (these groups have one study: " + single.join(", ") + ")" : "") + ".", single: single };
    var groups = ok.map(function (g) {
      var yi = by[g].map(function (s) { return s.yi; }), vi = by[g].map(function (s) { return s.vi; }), kn = by[g].length >= 2;
      var f = C.pool(yi, vi, { method: "REML", knha: kn }), z = C.pool(yi, vi, { method: "REML", knha: false });
      return { name: g, k: by[g].length, mu: f.mu, ciLo: f.ciLo, ciHi: f.ciHi, tau2: f.tau2, I2: f.I2, seZ: z.se,
        shown: { est: back(f.mu, fx.scale), lo: back(f.ciLo, fx.scale), hi: back(f.ciHi, fx.scale) } };
    });
    var sw = 0, swm = 0; groups.forEach(function (g) { var w = 1 / (g.seZ * g.seZ); sw += w; swm += w * g.mu; });
    var mbar = swm / sw, Q = 0; groups.forEach(function (g) { Q += Math.pow(g.mu - mbar, 2) / (g.seZ * g.seZ); });
    var df = groups.length - 1;
    return { ok: true, groups: groups, Qb: Q, df: df, p: chisqUpper(Q, df), single: single, unlabelled: dropped,
      note: "Each group has its own tau-squared. Q-between uses the groups' normal-theory standard errors (no Hartung-Knapp adjustment); the group intervals shown use Hartung-Knapp." };
  }

  // ---- meta-regression (one moderator) ----
  function wls(y, v, x, t2) { // y on [1, x] with weights 1/(v+t2): returns beta, cov, logdetXWX, rss
    var k = y.length, s0 = 0, s1 = 0, s2 = 0, b0 = 0, b1 = 0, w = [];
    for (var i = 0; i < k; i++) { var wi = 1 / (v[i] + t2); w.push(wi); s0 += wi; s1 += wi * x[i]; s2 += wi * x[i] * x[i]; b0 += wi * y[i]; b1 += wi * x[i] * y[i]; }
    var det = s0 * s2 - s1 * s1, beta0 = (s2 * b0 - s1 * b1) / det, beta1 = (s0 * b1 - s1 * b0) / det, rss = 0;
    for (var j = 0; j < k; j++) rss += w[j] * Math.pow(y[j] - beta0 - beta1 * x[j], 2);
    return { b0: beta0, b1: beta1, v00: s2 / det, v11: s0 / det, v01: -s1 / det, det: det, rss: rss, w: w };
  }
  function remlLL(y, v, x, t2) { var f = wls(y, v, x, t2), s = 0; for (var i = 0; i < y.length; i++) s += Math.log(v[i] + t2); return -0.5 * (s + Math.log(f.det) + f.rss); }
  function remlTau2(y, v, x) {
    var k = y.length, m = y.reduce(function (a, b) { return a + b; }, 0) / k, vy = y.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / Math.max(1, k - 1);
    var hi = Math.max(10 * vy, 10 * Math.max.apply(null, v), 1e-6), best = 0, bl = remlLL(y, v, x, 0), N = 400, i;
    for (i = 1; i <= N; i++) { var t = hi * Math.pow(i / N, 3), l = remlLL(y, v, x, t); if (l > bl) { bl = l; best = t; } }
    var lo2 = best === 0 ? 0 : hi * Math.pow(Math.max(0, (Math.round(Math.cbrt(best / hi) * N) - 1)) / N, 3), hi2 = hi * Math.pow(Math.min(N, Math.round(Math.cbrt(best / hi) * N) + 1) / N, 3);
    if (best === 0 && remlLL(y, v, x, hi2) <= bl) return 0;
    var g = (Math.sqrt(5) - 1) / 2, a = lo2, b = hi2, c = b - g * (b - a), d = a + g * (b - a), fc = remlLL(y, v, x, c), fd = remlLL(y, v, x, d);
    for (i = 0; i < 200; i++) { if (fc > fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = remlLL(y, v, x, c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = remlLL(y, v, x, d); } if (b - a < 1e-14 * Math.max(1, b)) break; }
    var t2 = (a + b) / 2; return remlLL(y, v, x, t2) >= bl - 1e-12 ? t2 : best;
  }
  function metaReg(fx, xOf) {
    var C = core(), S = fx.studies.filter(function (s) { return isFinite(xOf(s)); }), k = S.length;
    if (k < 4) return { ok: false, error: "Meta-regression needs at least 4 studies with a moderator value; " + k + " have one." };
    var x = S.map(xOf), y = S.map(function (s) { return s.yi; }), v = S.map(function (s) { return s.vi; });
    if (Math.max.apply(null, x) === Math.min.apply(null, x)) return { ok: false, error: "The moderator has the same value in every study, so there is nothing to regress on." };
    var t2 = remlTau2(y, v, x), f = wls(y, v, x, t2), df = k - 2, s2 = f.rss / df;
    var se = Math.sqrt(s2 * f.v11), se0 = Math.sqrt(s2 * f.v00), tcrit = C._qt(0.975, df), t = f.b1 / se, p = tTwoSided(t, df);
    var fe = wls(y, v, x, 0), t20 = C.pool(y, v, { method: "REML" }).tau2, R2 = t20 > 0 ? Math.max(0, 100 * (t20 - t2) / t20) : 0;
    return { ok: true, k: k, slope: f.b1, se: se, ciLo: f.b1 - tcrit * se, ciHi: f.b1 + tcrit * se, t: t, df: df, p: p, intercept: f.b0, seIntercept: se0, tau2: t2, tau2None: t20, R2: R2, QE: fe.rss, QEp: chisqUpper(fe.rss, df),
      xmin: Math.min.apply(null, x), xmax: Math.max.apply(null, x), points: S.map(function (s, i) { return { label: s.label, x: x[i], y: y[i], v: v[i] }; }),
      note: "Random-effects REML with one moderator; slope test and interval use the Knapp-Hartung adjustment (t with k-2 df). With few studies a moderator effect is easily a chance finding and is observational across studies." };
  }
  var api = { extraColumns: extraColumns, subgroups: subgroups, metaReg: metaReg, _tTwoSided: tTwoSided, _chisqUpper: chisqUpper, _num: num };
  global.AlmModerators = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
