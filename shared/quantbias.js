/* shared/quantbias.js - quantitative (probabilistic) bias analysis for a 2x2 table: selection bias, exposure
 * misclassification and unmeasured confounding, with a seeded Monte Carlo and a deterministic grid summary.
 *
 * Table convention (the one episensr uses): a = exposed cases, b = unexposed cases, c = exposed non-cases,
 * d = unexposed non-cases.  RR = (a/(a+c)) / (b/(b+d)),  OR = (a/b) / (c/d).
 *   selectionAdjust      cell counts divided by the probability of being selected (Lash, Fox & Fink 2009, ch. 4)
 *   exposureMisclassAdjust  Se/Sp of exposure classification among cases and non-cases -> corrected cells (ch. 6)
 *   confoundingAdjust    prevalence of an unmeasured binary confounder in exposed (p1) and unexposed (p0) and its
 *                        confounder-outcome risk ratio rrCD -> bias factor B = (p1(rrCD-1)+1)/(p0(rrCD-1)+1),
 *                        adjusted RR = RR / B (Greenland 1996; Lash, Fox & Fink ch. 5)
 *   monteCarlo           draws the bias parameters from named distributions (constant, uniform, triangular,
 *                        trapezoidal, truncated normal, beta; parameter order as in episensr), applies the
 *                        adjustment, optionally adds random error, and reports median and percentile limits
 *   gridSummary          the same without randomness: every bias parameter is replaced by m mid-quantiles of its
 *                        distribution and the adjustment is evaluated on the full factorial grid
 * What is new in allmeta: the allmeta pages offer E-values only (shared/evalue.js), which say how strong a confounder
 * would have to be but do not propagate assumed bias distributions to an interval.
 * Exposure misclassification is non-differential when seCtrl/spCtrl are omitted (one draw of Se and Sp is used for cases and
 * non-cases, as in episensr), differential when both are given (independent draws).
 * Not implemented: correlated bias parameters, outcome misclassification, differential exposure_pv (PPV/NPV) inputs.
 * Licence: MIT. Written from the published method (Lash, Fox & Fink 2009; Fox, Lash & Greenland 2005); episensr was
 * read only to make the checking conventions identical, no code copied. Browser: window.AlmQuantBias.
 */
(function (global) {
  "use strict";

  /* ---- seeded RNG: splitmix32 -> xoshiro128** ---- */
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    function sm() { s = (s + 0x9e3779b9) | 0; var t = s ^ (s >>> 16); t = Math.imul(t, 0x21f0aaad); t ^= t >>> 15; t = Math.imul(t, 0x735a2d97); return (t ^ (t >>> 15)) >>> 0; }
    var a = sm(), b = sm(), c = sm(), d = sm();
    function next() {
      var r = Math.imul(b, 5); r = ((r << 7) | (r >>> 25)); r = Math.imul(r, 9);
      var t = b << 9; c ^= a; d ^= b; b ^= c; a ^= d; c ^= t; d = (d << 11) | (d >>> 21);
      return r >>> 0;
    }
    function u() { return ((next() >>> 5) * 67108864 + (next() >>> 6) + 0.5) / 9007199254740992; }   // (0,1), 53 bits
    var spare = null;
    function norm() { if (spare !== null) { var z = spare; spare = null; return z; } var r = Math.sqrt(-2 * Math.log(u())), th = 2 * Math.PI * u(); spare = r * Math.sin(th); return r * Math.cos(th); }
    return { u: u, norm: norm };
  }

  /* ---- special functions ---- */
  function lgamma(x) {   // Lanczos, g = 7
    var c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1; var a = c[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += c[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function pnorm(x) {   // erfc by series / continued fraction, ~1e-15
    var z = Math.abs(x) / Math.SQRT2, e;
    if (z < 2.5) { var sum = z, term = z, n = 0; do { n++; term *= -z * z / n; sum += term / (2 * n + 1); } while (Math.abs(term) > 1e-18 * Math.abs(sum) && n < 200); e = 1 - 2 / Math.sqrt(Math.PI) * sum; }
    else { var f = 0; for (var k = 60; k >= 1; k--) f = k / 2 / (z + f); e = Math.exp(-z * z) / (Math.sqrt(Math.PI) * (z + f)); }
    return x >= 0 ? 1 - e / 2 : e / 2;
  }
  function qnorm(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    var lo = -40, hi = 40, x = 0;
    for (var i = 0; i < 200; i++) { x = 0.5 * (lo + hi); if (pnorm(x) < p) lo = x; else hi = x; if (hi - lo < 1e-15 * Math.max(1, Math.abs(x))) break; }
    return 0.5 * (lo + hi);
  }
  function ibeta(x, a, b) {   // regularised incomplete beta, continued fraction (Lentz)
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    function cf(x, a, b) {
      var tiny = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
      if (Math.abs(d) < tiny) d = tiny; d = 1 / d; var h = d;
      for (var m = 1; m <= 500; m++) {
        var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
        d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; h *= d * c;
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
        d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d;
        var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
      }
      return h;
    }
    return x < (a + 1) / (a + b + 2) ? bt * cf(x, a, b) / a : 1 - bt * cf(1 - x, b, a) / b;
  }
  function qbeta(u, a, b) { var lo = 0, hi = 1; for (var i = 0; i < 200; i++) { var m = 0.5 * (lo + hi); if (ibeta(m, a, b) < u) lo = m; else hi = m; if (hi - lo < 1e-16) break; } return 0.5 * (lo + hi); }

  /* ---- distributions, episensr parameter order ---- */
  function qdist(spec, u) {
    var d = spec.dist, p = spec.parms;
    if (d === "constant") return p[0];
    if (d === "uniform") return p[0] + u * (p[1] - p[0]);
    if (d === "triangular") {          // c(lower, upper, mode)
      var lo = p[0], hi = p[1], m = p[2], Fm = (m - lo) / (hi - lo);
      return u < Fm ? lo + Math.sqrt(u * (hi - lo) * (m - lo)) : hi - Math.sqrt((1 - u) * (hi - lo) * (hi - m));
    }
    if (d === "trapezoidal") {         // c(min, lower mode, upper mode, max)
      var a = p[0], b = p[1], c = p[2], e = p[3], h = 2 / (e + c - a - b), Fb = h * (b - a) / 2, Fc = Fb + h * (c - b);
      if (u < Fb) return a + Math.sqrt(2 * u * (b - a) / h);
      if (u <= Fc) return b + (u - Fb) / h;
      return e - Math.sqrt(2 * (1 - u) * (e - c) / h);
    }
    if (d === "normal") {              // truncated: c(lower, upper, mean, sd)
      var pl = pnorm((p[0] - p[2]) / p[3]), ph = pnorm((p[1] - p[2]) / p[3]);
      return p[2] + p[3] * qnorm(pl + u * (ph - pl));
    }
    if (d === "beta") return qbeta(u, p[0], p[1]);
    if (d === "log-normal") return Math.exp(p[0] + p[1] * qnorm(u));   // c(meanlog, sdlog), as rlnorm
    throw new Error("unknown distribution: " + d);
  }
  function validateSpec(spec, name, unit) {
    if (!spec || typeof spec.dist !== "string" || !Array.isArray(spec.parms)) throw new Error(name + ": give {dist, parms}");
    var n = { constant: 1, uniform: 2, triangular: 3, trapezoidal: 4, normal: 4, beta: 2, "log-normal": 2 }[spec.dist];
    if (!n) throw new Error(name + ": unknown distribution " + spec.dist);
    if (spec.parms.length !== n) throw new Error(name + ": " + spec.dist + " needs " + n + " parameters");
    spec.parms.forEach(function (v) { if (!isFinite(v)) throw new Error(name + ": parameters must be finite"); });
    var p = spec.parms;
    if (spec.dist === "uniform" && !(p[0] < p[1])) throw new Error(name + ": uniform needs lower < upper");
    if (spec.dist === "triangular" && !(p[0] <= p[2] && p[2] <= p[1] && p[0] < p[1])) throw new Error(name + ": triangular is c(lower, upper, mode) with lower <= mode <= upper");
    if (spec.dist === "trapezoidal" && !(p[0] <= p[1] && p[1] <= p[2] && p[2] <= p[3] && p[0] < p[3])) throw new Error(name + ": trapezoidal is c(min, lower mode, upper mode, max), ascending");
    if (spec.dist === "normal" && !(p[0] < p[1] && p[3] > 0)) throw new Error(name + ": truncated normal is c(lower, upper, mean, sd)");
    if (spec.dist === "beta" && !(p[0] > 0 && p[1] > 0)) throw new Error(name + ": beta needs alpha, beta > 0");
    if (spec.dist === "log-normal" && !(p[1] > 0)) throw new Error(name + ": log-normal needs sdlog > 0");
    if (unit === "prob") {
      if (spec.dist === "log-normal") throw new Error(name + ": a probability cannot be log-normal (it has no upper limit); use beta, or a truncated normal within [0, 1]");
      var lo = spec.dist === "beta" ? 0 : spec.dist === "normal" ? Math.max(p[0], 0) : Math.min.apply(null, p), hi = spec.dist === "beta" ? 1 : spec.dist === "normal" ? Math.min(p[1], 1) : Math.max.apply(null, p);
      if (lo < 0 || hi > 1) throw new Error(name + ": must lie in [0, 1]");
    }
    return spec;
  }

  /* ---- the three adjustments (deterministic given the bias parameters) ---- */
  function checkTab(t) {
    ["a", "b", "c", "d"].forEach(function (k) { if (!(t[k] >= 0) || !isFinite(t[k])) throw new Error("table cell " + k + " must be a non-negative number"); });
    if (!(t.a > 0 && t.b > 0 && t.c > 0 && t.d > 0)) throw new Error("all four cells must be > 0 for RR/OR");
    return t;
  }
  function measures(a, b, c, d) { return { rr: (a / (a + c)) / (b / (b + d)), or: (a * d) / (b * c) }; }
  function observed(t, alpha) {
    checkTab(t); var m = measures(t.a, t.b, t.c, t.d), z = qnorm(1 - (alpha == null ? 0.05 : alpha) / 2);
    var seRR = Math.sqrt(1 / t.a + 1 / t.b - 1 / (t.a + t.c) - 1 / (t.b + t.d)), seOR = Math.sqrt(1 / t.a + 1 / t.b + 1 / t.c + 1 / t.d);
    return { rr: m.rr, seLogRR: seRR, rrLo: Math.exp(Math.log(m.rr) - z * seRR), rrHi: Math.exp(Math.log(m.rr) + z * seRR),
             or: m.or, seLogOR: seOR, orLo: Math.exp(Math.log(m.or) - z * seOR), orHi: Math.exp(Math.log(m.or) + z * seOR) };
  }

  function selectionAdjust(t, p) {   // p = {caseExp, caseNexp, ncaseExp, ncaseNexp}: selection probabilities for a, b, c, d
    checkTab(t);
    var A = t.a / p.caseExp, B = t.b / p.caseNexp, C = t.c / p.ncaseExp, D = t.d / p.ncaseNexp, m = measures(A, B, C, D);
    return { cells: { a: A, b: B, c: C, d: D }, rr: m.rr, or: m.or, valid: A > 0 && B > 0 && C > 0 && D > 0 && isFinite(m.rr) };
  }

  function exposureMisclassAdjust(t, p) {   // p = {seCase, seCtrl, spCase, spCtrl}; non-differential: pass the same values
    checkTab(t);
    var A1 = (t.a - (1 - p.spCase) * (t.a + t.b)) / (p.seCase - (1 - p.spCase)), B1 = (t.a + t.b) - A1;
    var C1 = (t.c - (1 - p.spCtrl) * (t.c + t.d)) / (p.seCtrl - (1 - p.spCtrl)), D1 = (t.c + t.d) - C1;
    // here a,b are the case row (exposed, unexposed) and c,d the non-case row, as in episensr's probsens()
    // Se + Sp <= 1 is no better than chance: both signs flip and the cells look valid with the exposure labels swapped
    var ok = p.seCase + p.spCase > 1 && p.seCtrl + p.spCtrl > 1 && A1 > 0 && B1 > 0 && C1 > 0 && D1 > 0, m = ok ? measures(A1, B1, C1, D1) : { rr: NaN, or: NaN };
    return { cells: { a: A1, b: B1, c: C1, d: D1 }, rr: m.rr, or: m.or, valid: ok };
  }

  function confoundingAdjust(t, p) {   // p = {p1, p0, rrCD}
    var o = observed(t), B = (p.p1 * (p.rrCD - 1) + 1) / (p.p0 * (p.rrCD - 1) + 1), N1 = t.a + t.c, N0 = t.b + t.d;
    // reallocate cases and non-cases between confounder strata so that, within each exposure group, confounder-positive
    // cases carry risk rrCD times that of confounder-negative cases (same risk ratio for non-cases is not assumed)
    var a1 = p.rrCD * N1 * p.p1 * t.a / (p.rrCD * N1 * p.p1 + N1 * (1 - p.p1)), b1 = p.rrCD * N0 * p.p0 * t.b / (p.rrCD * N0 * p.p0 + N0 * (1 - p.p0));
    var c1 = N1 * p.p1 - a1, d1 = N0 * p.p0 - b1, s0 = { a: t.a - a1, b: t.b - b1, c: t.c - c1, d: t.d - d1 }, s1 = { a: a1, b: b1, c: c1, d: d1 };
    var ok = a1 > 0 && b1 > 0 && c1 > 0 && d1 > 0 && s0.a > 0 && s0.b > 0 && s0.c > 0 && s0.d > 0;
    var res = { biasFactor: B, rr: o.rr / B, valid: ok && isFinite(B) && B > 0, strata: { confounderPresent: s1, confounderAbsent: s0 } };
    if (ok) {
      var n1 = s1.a + s1.b + s1.c + s1.d, n0 = s0.a + s0.b + s0.c + s0.d;
      res.rrMH = (s1.a * (s1.b + s1.d) / n1 + s0.a * (s0.b + s0.d) / n0) / (s1.b * (s1.a + s1.c) / n1 + s0.b * (s0.a + s0.c) / n0);
      res.orMH = (s1.a * s1.d / n1 + s0.a * s0.d / n0) / (s1.b * s1.c / n1 + s0.b * s0.c / n0);
    }
    return res;
  }

  /* ---- random error: exp(log(estimate) - z * se), z a standard normal draw ---- */
  function totalErrorLog(est, se, z) { return Math.exp(Math.log(est) - z * se); }

  /* ---- Monte Carlo ---- */
  function binom(r, n, p) { if (!(p >= 0 && p <= 1)) return NaN; var k = 0; for (var i = 0; i < n; i++) if (r.u() < p) k++; return k; }
  function gammaDraw(r, shape) {   // Marsaglia-Tsang
    if (shape < 1) return gammaDraw(r, shape + 1) * Math.pow(r.u(), 1 / shape);
    var d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) { var x, v; do { x = r.norm(); v = 1 + c * x; } while (v <= 0); v = v * v * v; var u = r.u(); if (Math.log(u) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v; }
  }
  function betaDraw(r, a, b) { if (!(a > 0 && b > 0)) return NaN; var x = gammaDraw(r, a), y = gammaDraw(r, b); return x / (x + y); }
  function quantile7(sorted, p) { var n = sorted.length; if (!n) return NaN; var h = (n - 1) * p, lo = Math.floor(h), hi = Math.ceil(h); return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]); }
  function summarise(v) { var s = v.filter(isFinite).sort(function (x, y) { return x - y; }); return { n: s.length, median: quantile7(s, 0.5), lo: quantile7(s, 0.025), hi: quantile7(s, 0.975) }; }

  var SPECS = {
    selection: ["caseExp", "caseNexp", "ncaseExp", "ncaseNexp"],
    exposure: ["seCase", "spCase", "seCtrl", "spCtrl"],      // seCtrl / spCtrl optional: omitted = non-differential (the same draw is used)
    confounding: ["p1", "p0", "rrCD"]
  };

  function prepare(kind, t, specs) {
    if (!SPECS[kind]) throw new Error("kind must be selection, exposure or confounding");
    checkTab(t);
    SPECS[kind].forEach(function (k) {
      if (!specs[k]) { if (kind === "exposure" && (k === "seCtrl" || k === "spCtrl")) return; throw new Error("missing bias parameter: " + k); }
      validateSpec(specs[k], k, k === "rrCD" ? "any" : "prob");
    });
    if (kind === "exposure" && !!specs.seCtrl !== !!specs.spCtrl) throw new Error("give both seCtrl and spCtrl (differential) or neither (non-differential)");
  }
  function active(kind, specs) { return SPECS[kind].filter(function (k) { return !!specs[k]; }); }
  function fillPar(kind, specs, p) { if (kind === "exposure" && !specs.seCtrl) { p.seCtrl = p.seCase; p.spCtrl = p.spCase; } return p; }
  function adjust(kind, t, p) { return kind === "selection" ? selectionAdjust(t, p) : kind === "exposure" ? exposureMisclassAdjust(t, p) : confoundingAdjust(t, p); }

  function monteCarlo(kind, t, specs, opts) {
    opts = opts || {}; prepare(kind, t, specs);
    var reps = opts.reps == null ? 10000 : opts.reps | 0, r = rng(opts.seed == null ? 1 : opts.seed), names = active(kind, specs), obs = observed(t, opts.alpha);
    var sysRR = [], sysOR = [], totRR = [], totOR = [], discarded = 0, draws = [];
    for (var i = 0; i < reps; i++) {
      var p = {}; names.forEach(function (k) { p[k] = qdist(specs[k], r.u()); }); fillPar(kind, specs, p);
      var adj = adjust(kind, t, p);
      if (!adj.valid) { discarded++; continue; }
      var z = r.norm();
      if (kind === "exposure") {
        // random error: prevalence of exposure in each row ~ beta(A1, B1) / beta(C1, D1), PPV/NPV, then binomial reclassification
        var A1 = adj.cells.a, B1 = adj.cells.b, C1 = adj.cells.c, D1 = adj.cells.d;
        var pc = betaDraw(r, A1, B1), pn = betaDraw(r, C1, D1);
        var ppvc = p.seCase * pc / (p.seCase * pc + (1 - p.spCase) * (1 - pc)), ppvn = p.seCtrl * pn / (p.seCtrl * pn + (1 - p.spCtrl) * (1 - pn));
        var npvc = p.spCase * (1 - pc) / ((1 - p.seCase) * pc + p.spCase * (1 - pc)), npvn = p.spCtrl * (1 - pn) / ((1 - p.seCtrl) * pn + p.spCtrl * (1 - pn));
        var ab = binom(r, t.a, ppvc) + binom(r, t.b, 1 - npvc), cb = binom(r, t.c, ppvn) + binom(r, t.d, 1 - npvn), bb = (t.a + t.b) - ab, db = (t.c + t.d) - cb;
        if (!(ab > 0 && bb > 0 && cb > 0 && db > 0)) { discarded++; continue; }
        var rr = (ab / (ab + cb)) / (bb / (bb + db)), orr = (ab / cb) / (bb / db);
        totRR.push(totalErrorLog(rr, Math.sqrt(1 / ab + 1 / bb - 1 / (ab + cb) - 1 / (bb + db)), z));
        totOR.push(totalErrorLog(orr, Math.sqrt(1 / ab + 1 / bb + 1 / cb + 1 / db), z));
      } else {
        totRR.push(totalErrorLog(adj.rr, obs.seLogRR, z)); totOR.push(totalErrorLog(kind === "confounding" ? (adj.orMH == null ? NaN : adj.orMH) : adj.or, obs.seLogOR, z));
      }
      sysRR.push(kind === "confounding" ? adj.rr : adj.rr); sysOR.push(kind === "confounding" ? (adj.orMH == null ? NaN : adj.orMH) : adj.or);
      if (opts.keepDraws) draws.push({ params: p, adj: adj, z: z });
    }
    return { kind: kind, observed: obs, reps: reps, discarded: discarded, seed: opts.seed == null ? 1 : opts.seed,
      rrSystematic: summarise(sysRR), orSystematic: summarise(sysOR), rrTotal: summarise(totRR), orTotal: summarise(totOR), draws: opts.keepDraws ? draws : undefined };
  }

  function gridSummary(kind, t, specs, opts) {
    opts = opts || {}; prepare(kind, t, specs);
    var m = opts.m == null ? 9 : opts.m | 0, names = active(kind, specs), axes = names.map(function (k) {
      if (specs[k].dist === "constant") return [specs[k].parms[0]];
      var v = []; for (var j = 0; j < m; j++) v.push(qdist(specs[k], (j + 0.5) / m)); return v;
    });
    var rr = [], or = [], total = 0, idx = names.map(function () { return 0; });
    for (;;) {
      var p = {}; names.forEach(function (k, i) { p[k] = axes[i][idx[i]]; }); fillPar(kind, specs, p);
      total++; var adj = adjust(kind, t, p);
      if (adj.valid) { rr.push(adj.rr); or.push(kind === "confounding" ? adj.orMH : adj.or); }
      var i = names.length - 1; while (i >= 0 && ++idx[i] === axes[i].length) { idx[i] = 0; i--; }
      if (i < 0) break;
    }
    return { kind: kind, m: m, points: total, invalid: total - rr.length, rr: summarise(rr), or: summarise(or), axes: axes };
  }

  var api = { observed: observed, qdist: qdist, validateSpec: validateSpec, selectionAdjust: selectionAdjust, exposureMisclassAdjust: exposureMisclassAdjust,
    confoundingAdjust: confoundingAdjust, monteCarlo: monteCarlo, gridSummary: gridSummary, totalErrorLog: totalErrorLog,
    _internal: { qnorm: qnorm, pnorm: pnorm, qbeta: qbeta, ibeta: ibeta, rng: rng, quantile7: quantile7 } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.AlmQuantBias = api;
})(typeof window !== "undefined" ? window : globalThis);
