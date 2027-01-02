/* cumulative-subgroup/subgroup-tests.js: tests of subgroup differences under any tau^2 estimator.
 *
 * Ports, for a single categorical moderator (subgroup), of
 *   meta 8.3  metagen(TE, seTE, subgroup = g, method.tau = m, tau.common = TRUE | FALSE,
 *                     method.random.ci = "classic" | "HK")       -> Q.b.random, TE/seTE/lower/upper.random.w
 *   metafor 4.8  rma(yi, vi, mods = ~ factor(g), method = m, test = "z" | "knha")  -> tau2, QM, QE
 * The page's own subgroup view (PM, separate tau^2 per subgroup, z) is not changed.
 *
 * Common tau^2 (tau.common = TRUE) is the residual tau^2 of the meta-regression on the subgroup factor,
 * so the design is cell means: every quantity reduces to within-subgroup sums. Separate tau^2 uses the
 * audited intercept-only estimators of shared/ma-core.js within each subgroup.
 * Browser: window.AlmSubgroupTests. Node: module.exports (needs globalThis.AlmMaCore).
 */
(function (global) {
  "use strict";
  var METHODS = ["DL", "REML", "ML", "PM", "EB", "HE", "HS", "HSk", "SJ", "EE"];
  var META_METHODS = ["DL", "REML", "ML", "PM", "EB", "HE", "HS", "SJ"]; // method.tau values meta accepts
  var Z975 = 1.959963984540054;
  var finite = function (x) { return typeof x === "number" && isFinite(x); };

  // ---- special functions ----
  var LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1; var a = LANCZOS[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // Regularized upper incomplete gamma Q(a, x).
  function gammaQ(a, x) {
    if (!(x > 0)) return 1;
    var lead = -x + a * Math.log(x) - lgamma(a), i;
    if (x < a + 1) {
      var sum = 1 / a, term = sum, n = a;
      for (i = 0; i < 100000; i++) { n += 1; term *= x / n; sum += term; if (Math.abs(term) < Math.abs(sum) * 1e-17) break; }
      return 1 - sum * Math.exp(lead);
    }
    var tiny = 1e-300, b = x + 1 - a, c = 1 / tiny, d = 1 / b, h = d;
    for (i = 1; i < 100000; i++) {
      var an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < tiny) d = tiny;
      c = b + an / c; if (Math.abs(c) < tiny) c = tiny;
      d = 1 / d; var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return Math.exp(lead) * h;
  }
  // NaN in, NaN out (R: pchisq(NA) is NA); gammaQ alone would read NaN as 0 and return 1.
  function chi2Upper(q, df) { if (q !== q) return NaN; return gammaQ(df / 2, q / 2); }
  function betacf(a, b, x) {
    var tiny = 1e-300, c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < tiny) d = tiny; d = 1 / d; var h = d;
    for (var m = 1; m < 100000; m++) {
      var m2 = 2 * m, an = m * (b - m) * x / ((a + m2 - 1) * (a + m2));
      d = 1 + an * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + an / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; h *= d * c;
      an = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1));
      d = 1 + an * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + an / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d;
      var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  // I_x(a, b), with y = 1 - x supplied separately (no cancellation).
  function ibeta(a, b, x, y) {
    if (x <= 0) return 0; if (y <= 0) return 1;
    var lf = lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(y);
    if (x < (a + 1) / (a + b + 2)) return Math.exp(lf) * betacf(a, b, x) / a;
    return 1 - Math.exp(lf) * betacf(b, a, y) / b;
  }
  // P(F(d1, d2) > f).
  function fUpper(f, d1, d2) {
    if (f !== f) return NaN;
    if (!(f > 0)) return 1;
    var den = d2 + d1 * f;
    return ibeta(d2 / 2, d1 / 2, d2 / den, d1 * f / den);
  }
  // P(T > t), t >= 0.
  function tUpper(t, df) { var den = df + t * t; return 0.5 * ibeta(df / 2, 0.5, df / den, t * t / den); }
  // Upper alpha quantile of t(df), by bisection to the last bit.
  function qtUpper(alpha, df) {
    var lo = 0, hi = 1;
    while (tUpper(hi, df) > alpha) { hi *= 2; if (hi > 1e300) return NaN; }
    for (var i = 0; i < 2000; i++) { var m = (lo + hi) / 2; if (m <= lo || m >= hi) break; if (tUpper(m, df) > alpha) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  // ---- cell-means meta-regression: y ~ factor(g), residual tau^2 ----
  // gi[i] is the subgroup index of study i, G subgroups (all non-empty).
  // same[g] = the subgroup's first effect when every effect in subgroup g is identical up to arithmetic rounding
  // (max - min <= 64 eps max|y|: 0.1 and 0.10000000000000002, Codex #871), else null.
  function sameIn(y, gi, G) {
    var lo = new Array(G).fill(Infinity), hi = new Array(G).fill(-Infinity), first = new Array(G).fill(undefined), i;
    for (i = 0; i < y.length; i++) {
      var g = gi[i];
      if (first[g] === undefined) first[g] = y[i];
      lo[g] = Math.min(lo[g], y[i]); hi[g] = Math.max(hi[g], y[i]);
    }
    return first.map(function (f, g) { return hi[g] - lo[g] <= 64 * EPS * Math.max(Math.abs(lo[g]), Math.abs(hi[g])) ? f : null; });
  }
  var EPS = 2.220446049250313e-16;
  function sums(y, v, gi, G, t2) {
    var S1 = new Array(G).fill(0), S2 = new Array(G).fill(0), Sy = new Array(G).fill(0), i;
    for (i = 0; i < y.length; i++) { var w = 1 / (v[i] + t2); S1[gi[i]] += w; S2[gi[i]] += w * w; Sy[gi[i]] += w * y[i]; }
    var mu = Sy.map(function (s, g) { return s / S1[g]; });
    // Identical effects in a subgroup: their weighted mean is that effect, exactly (the division can be one ulp off,
    // which left rounding noise in the residuals, the knha s2 and the Hartung-Knapp SEs instead of 0).
    var same = sameIn(y, gi, G);
    for (var g0 = 0; g0 < G; g0++) if (same[g0] !== null) mu[g0] = same[g0];
    var rss = 0, wr2 = 0, sw = 0, slog = 0;
    for (i = 0; i < y.length; i++) {
      var w2 = 1 / (v[i] + t2), r = same[gi[i]] !== null ? 0 : y[i] - mu[gi[i]];
      rss += w2 * r * r; wr2 += w2 * w2 * r * r; sw += w2; slog += Math.log(v[i] + t2);
    }
    var trX = 0, logS1 = 0; for (var g = 0; g < G; g++) { trX += S2[g] / S1[g]; logS1 += Math.log(S1[g]); }
    return { S1: S1, mu: mu, rss: rss, wr2: wr2, sw: sw, slog: slog, trP: sw - trX, logS1: logS1 };
  }
  function bisect(fn, lo, hi) { // fn(lo) > 0 >= fn(hi); to the last bit
    for (var i = 0; i < 3000; i++) { var m = (lo + hi) / 2; if (m <= lo || m >= hi) break; if (fn(m) > 0) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  function tau2Likelihood(y, v, gi, G, restricted) {
    var score = function (t) { var s = sums(y, v, gi, G, t); return s.wr2 - (restricted ? s.trP : s.sw); };
    var ll = function (t) { var s = sums(y, v, gi, G, t); return -0.5 * (s.slog + s.rss + (restricted ? s.logS1 : 0)); };
    var ymin = Math.min.apply(null, y), ymax = Math.max.apply(null, y), vmax = Math.max.apply(null, v);
    var hi = 10 * ((ymax - ymin) * (ymax - ymin) + vmax), guard = 0;
    while (score(hi) > 0 && guard++ < 200) hi *= 2;
    var cands = [], n = 600, prev = 0, sPrev = score(0);
    if (!(sPrev > 0)) cands.push(0);
    for (var j = 0; j <= n; j++) {
      var t = hi * Math.pow(10, -14 * (1 - j / n)), s = score(t);
      if (sPrev > 0 && !(s > 0)) cands.push(bisect(score, prev, t));
      prev = t; sPrev = s;
    }
    if (!cands.length) throw new RangeError("no maximum of the likelihood found");
    var best = cands[0], bestLL = ll(best);
    for (var c = 1; c < cands.length; c++) { var L = ll(cands[c]); if (L > bestLL) { best = cands[c]; bestLL = L; } }
    return best;
  }
  function tau2Common(y, v, gi, G, method) {
    var k = y.length, p = G, s0 = sums(y, v, gi, G, 0), t;
    if (method === "EE") return 0;
    if (k - p < 1) throw new RangeError("residual tau^2 needs more studies than subgroups");
    if (method === "DL") return Math.max(0, (s0.rss - (k - p)) / s0.trP);
    if (method === "HS") return Math.max(0, (s0.rss - k) / s0.sw);
    if (method === "HSk") return Math.max(0, (s0.rss * k / (k - p) - k) / s0.sw);
    if (method === "HE") {
      var n = new Array(G).fill(0), sy = new Array(G).fill(0), sv = new Array(G).fill(0), rss = 0, trPV = 0, i;
      for (i = 0; i < k; i++) { n[gi[i]]++; sy[gi[i]] += y[i]; sv[gi[i]] += v[i]; }
      for (i = 0; i < k; i++) { var r = y[i] - sy[gi[i]] / n[gi[i]]; rss += r * r; trPV += v[i]; }
      for (var g = 0; g < G; g++) trPV -= sv[g] / n[g];
      return Math.max(0, (rss - trPV) / (k - p));
    }
    if (method === "SJ") {
      var ybar = 0; for (i = 0; i < k; i++) ybar += y[i]; ybar /= k;
      var t0 = 0; for (i = 0; i < k; i++) t0 += (y[i] - ybar) * (y[i] - ybar); t0 /= k;
      return Math.max(0, t0 * sums(y, v, gi, G, t0).rss / (k - p));
    }
    if (method === "PM" || method === "EB") {
      var df = k - p, Q = function (x) { return sums(y, v, gi, G, x).rss - df; };
      if (!(Q(0) > 0)) return 0;
      var hi = 1, guard = 0;
      while (Q(hi) > 0) { hi *= 2; if (++guard > 1100) throw new RangeError("Paule-Mandel tau^2 could not be bracketed"); }
      return bisect(Q, 0, hi);
    }
    if (method === "REML" || method === "ML") return tau2Likelihood(y, v, gi, G, method === "REML");
    throw new RangeError("unknown estimator " + method);
  }

  function tau2Single(y, v, method) {
    if (y.length < 2 || method === "EE") return 0;
    var core = global.AlmMaCore;
    if (method === "HSk") {
      var k = y.length, s = sums(y, v, y.map(function () { return 0; }), 1, 0);
      return Math.max(0, (s.rss * k / (k - 1) - k) / s.sw);
    }
    if (method === "EB") return core.tau2PM(y, v);
    return core["tau2" + method](y, v);
  }

  // Between-subgroup Q of the subgroup estimates (meta Q.b.random): Q = sum (mu_g - mubar)^2 / se_g^2.
  // A zero SE (Hartung-Knapp with identical effects in a subgroup) is 0/0 for that subgroup. meta 8.3 replaces it
  // by NA ("Zero values in seTE replaced by NAs") and sums Q over the other subgroups, keeping df = G - 1; with no
  // subgroup left Q is NA (NaN here).
  function betweenQ(est, se) {
    var sw = 0, swm = 0, g, n = 0;
    for (g = 0; g < est.length; g++) { if (!(se[g] > 0)) continue; var w = 1 / (se[g] * se[g]); sw += w; swm += w * est[g]; n++; }
    if (!n) return NaN;
    if (n === 1) return 0; // one subgroup left: Q is 0 (meta 8.3 gives 0, p 1), not 1e-33 of rounding
    var m = swm / sw, Q = 0;
    for (g = 0; g < est.length; g++) if (se[g] > 0) Q += (est[g] - m) * (est[g] - m) / (se[g] * se[g]);
    return Q;
  }

  // studies: [{ yi, vi, group }]. opts: { method, tau: "common" | "separate", ci: "classic" | "HK" | "HK-se" }.
  // "HK-se" is meta's adhoc.hakn.ci = "se": the Hartung-Knapp SE of a subgroup is never below its classic SE.
  function analyze(studies, opts) {
    opts = opts || {};
    var method = opts.method, tau = opts.tau, ci = opts.ci;
    if (METHODS.indexOf(method) < 0) throw new RangeError("Choose a tau^2 estimator.");
    if (tau !== "common" && tau !== "separate") throw new RangeError("Choose common or separate tau^2.");
    if (ci !== "classic" && ci !== "HK" && ci !== "HK-se") throw new RangeError("Choose the Wald (z) or Hartung-Knapp method.");
    if (!Array.isArray(studies) || studies.length < 2) throw new RangeError("Need at least 2 studies.");
    studies.forEach(function (s, i) {
      if (!finite(s.yi) || !finite(s.vi) || !(s.vi > 0)) throw new RangeError("Study " + (i + 1) + ": estimate or variance is not usable.");
      if (typeof s.group !== "string" || s.group === "") throw new RangeError("Study " + (i + 1) + " has no subgroup; every study needs one.");
    });
    // Code-point order, as R's sort(method = "radix").
    var levels = Array.from(new Set(studies.map(function (s) { return s.group; }))).sort(function (a, b) { return a < b ? -1 : a > b ? 1 : 0; });
    var G = levels.length, k = studies.length;
    if (G < 2) throw new RangeError("Need at least 2 subgroups.");
    var y = studies.map(function (s) { return s.yi; }), v = studies.map(function (s) { return s.vi; });
    var gi = studies.map(function (s) { return levels.indexOf(s.group); });
    var kg = levels.map(function (_, g) { return gi.filter(function (x) { return x === g; }).length; });
    if (tau === "common" && k - G < 1) throw new RangeError("A common tau^2 needs more studies than subgroups (k = " + k + ", subgroups = " + G + ").");

    var t2g;
    var common = null;
    if (tau === "common") {
      var t2 = tau2Common(y, v, gi, G, method);
      t2g = levels.map(function () { return t2; });
      common = t2;
    } else {
      t2g = levels.map(function (_, g) {
        var yy = [], vv = [];
        for (var i = 0; i < k; i++) if (gi[i] === g) { yy.push(y[i]); vv.push(v[i]); }
        return tau2Single(yy, vv, method);
      });
    }
    if (!t2g.every(function (t) { return finite(t) && t >= 0; })) throw new RangeError("tau^2 could not be estimated.");
    var same = sameIn(y, gi, G);
    var groups = levels.map(function (name, g) {
      var S1 = 0, Sy = 0, i;
      for (i = 0; i < k; i++) if (gi[i] === g) { var w = 1 / (v[i] + t2g[g]); S1 += w; Sy += w * y[i]; }
      // Identical effects: the estimate is that effect exactly, so the Hartung-Knapp SE is exactly 0 (not 1e-17 of
      // rounding, which betweenQ would keep as a subgroup with weight 1e34; R gives NA there, see betweenQ).
      var est = same[g] !== null ? same[g] : Sy / S1, se = Math.sqrt(1 / S1), crit = Z975, df = null;
      // Hartung-Knapp within a subgroup needs k_g >= 2; for a one-study subgroup meta keeps the Wald SE and z.
      if (ci !== "classic" && kg[g] > 1) {
        var rss = 0;
        if (same[g] === null) for (i = 0; i < k; i++) if (gi[i] === g) rss += (y[i] - est) * (y[i] - est) / (v[i] + t2g[g]);
        df = kg[g] - 1; se = ci === "HK-se" ? Math.sqrt(Math.max(1, rss / df) / S1) : Math.sqrt(rss / df / S1); crit = qtUpper(0.025, df);
      }
      return { name: name, k: kg[g], tau2: t2g[g], est: est, se: se, lo: est - crit * se, hi: est + crit * se, df: df };
    });
    var Qb = betweenQ(groups.map(function (x) { return x.est; }), groups.map(function (x) { return x.se; }));
    var out = { method: method, tau: tau, ci: ci, k: k, levels: levels, tau2: common, groups: groups,
      between: { Q: Qb, df: G - 1, p: chi2Upper(Qb, G - 1) }, moderator: null, residual: null };
    if (tau === "common") {
      // metafor rma(yi, vi, mods = ~ factor(g), method, test): QM and the residual-heterogeneity QE.
      var s = sums(y, v, gi, G, common), s0 = sums(y, v, gi, G, 0), seZ = s.S1.map(function (x) { return Math.sqrt(1 / x); });
      var QMz = betweenQ(s.mu, seZ);
      out.residual = { QE: s0.rss, df: k - G, p: chi2Upper(s0.rss, k - G) };
      if (ci === "HK") {
        // s2 = 0 (identical effects within every subgroup): metafor's knha QM and QMp are NA (0/0 or x/0), so F is NaN.
        // metafor sets s2 to 0 when RSS.knha <= .Machine$double.eps (rounding-level residuals), so QM is NA there too.
        var s2 = s.rss <= EPS ? 0 : s.rss / (k - G), F = s2 > 0 ? QMz / s2 / (G - 1) : NaN, tc = qtUpper(0.025, k - G);
        out.moderator = { test: "knha", F: F, df1: G - 1, df2: k - G, p: fUpper(F, G - 1, k - G), s2: s2,
          coef: levels.map(function (name, g) { var se = seZ[g] * Math.sqrt(s2); return { name: name, est: s.mu[g], se: se, lo: s.mu[g] - tc * se, hi: s.mu[g] + tc * se }; }) };
      } else if (ci === "classic") {
        out.moderator = { test: "z", QM: QMz, df: G - 1, p: chi2Upper(QMz, G - 1),
          coef: levels.map(function (name, g) { return { name: name, est: s.mu[g], se: seZ[g], lo: s.mu[g] - Z975 * seZ[g], hi: s.mu[g] + Z975 * seZ[g] }; }) };
      }
    }
    return out;
  }

  // Fisher scoring (REML, ML, EB) climbs to the likelihood peak nearest its start; with common tau^2 the panel takes the
  // highest, so R is started there (Codex #871: REML on 4.7, -3.39, -3.57, -4.37, 0.99 gave tau^2 6.23 and Q 1.59 from
  // R's default start, 0.266 and Q 34.8 from this one). Separate tau^2 has one start per subgroup and is left as it is.
  function initR(studies, opts) {
    if (opts.tau !== "common" || ["REML", "ML", "EB"].indexOf(opts.method) < 0) return "";
    var t; try { t = analyze(studies, opts).tau2; } catch (e) { return ""; }
    return isFinite(t) && t > 0 ? ", tau2.init = " + Number(t.toPrecision(17)) : "";
  }
  // R code that reproduces the analysis (data as parsed by the page).
  function rCode(studies, opts) {
    var f = function (x) { return Number(x).toPrecision(17); };
    var str = function (x) { return '"' + String(x).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r") + '"'; };
    var L = ["library(meta); library(metafor)",
      "yi <- c(" + studies.map(function (s) { return f(s.yi); }).join(", ") + ")",
      "vi <- c(" + studies.map(function (s) { return f(s.vi); }).join(", ") + ")",
      "g  <- c(" + studies.map(function (s) { return str(s.group); }).join(", ") + ")",
      "ctl <- list(threshold = 1e-12, tol = 1e-12, maxiter = 10000" + initR(studies, opts) + ")"];
    var m = opts.method, tc = opts.tau === "common" ? "TRUE" : "FALSE", hk = opts.ci === "HK";
    if (META_METHODS.indexOf(m) >= 0)
      L.push("m <- metagen(yi, sqrt(vi), subgroup = g, method.tau = \"" + m + "\", tau.common = " + tc +
        ", method.random.ci = \"" + (hk ? "HK" : "classic") + "\", control = ctl)",
        "m$Q.b.random; m$pval.Q.b.random; m$TE.random.w; m$seTE.random.w; " + (opts.tau === "common" ? "m$tau2.resid" : "m$tau2.w"));
    else if (m === "EE" && hk) // meta's common-effect model has no Hartung-Knapp; tau^2 fixed at 0 in the random-effects model is EE with HK
      L.push("m <- metagen(yi, sqrt(vi), subgroup = g, tau.preset = 0, tau.common = TRUE, method.random.ci = \"HK\")",
        "m$Q.b.random; m$pval.Q.b.random; m$TE.random.w; m$seTE.random.w  # equal effects (tau^2 = 0), Hartung-Knapp");
    else if (m === "EE")
      L.push("m <- metagen(yi, sqrt(vi), subgroup = g, common = TRUE, random = FALSE)", "m$Q.b.common; m$pval.Q.b.common; m$TE.common.w; m$seTE.common.w");
    else L.push("# meta has no method.tau = \"" + m + "\"; metafor gives the same model:");
    // a one-study subgroup is not "identical effects": it keeps its Wald SE, as in meta and the panel (Codex #871)
    var sameR = "same <- tapply(yi, g, function(x) length(x) > 1 && diff(range(x)) <= 64 * .Machine$double.eps * max(abs(x)))";
    if (hk && (META_METHODS.indexOf(m) >= 0 || m === "EE"))
      L.push("# Hartung-Knapp: a subgroup whose effects are all identical has SE 0; meta replaces it by NA (\"Zero values in",
        "# seTE replaced by NAs\") and leaves it out of Q, keeping df; with every subgroup so, Q and p are NA. meta's own",
        "# SE there can be rounding noise (~1e-17) instead of 0, which it then keeps (Q ~1e31, p 0); the panel uses the",
        "# exact 0, also for effects equal up to rounding. The panel's Q, from meta's subgroup estimates with that rule:",
        sameR + "[m$subgroup.levels]",
        "est <- m$TE.random.w; se <- ifelse(same, 0, m$seTE.random.w); ok <- se > 0",
        "Q <- if (sum(ok) > 1) sum((est[ok] - weighted.mean(est[ok], 1 / se[ok]^2))^2 / se[ok]^2) else if (any(ok)) 0 else NA",
        "c(Q = Q, p = pchisq(Q, length(est) - 1, lower.tail = FALSE))  # the panel's Q");
    if (opts.tau === "common")
      L.push("r <- rma(yi, vi, mods = ~ factor(g), method = \"" + m + "\", test = \"" + (hk ? "knha" : "z") + "\", control = ctl)",
        "r$tau2; r$QM; r$QMdf; r$QMp; r$QE; r$QEp",
        "rma(yi, vi, mods = ~ factor(g) - 1, method = \"" + m + "\", test = \"" + (hk ? "knha" : "z") + "\", control = ctl)  # subgroup means");
    if (opts.tau === "common" && META_METHODS.indexOf(m) < 0 && m !== "EE")
      // meta has no such method.tau, and metafor's knha SEs above use one pooled s2, not each subgroup's own HK factor:
      // the panel's subgroup estimates, SEs and Q, written out with the common tau^2 (Codex #871)
      L.push("# the panel's subgroup results with this common tau^2" + (hk ? " (Hartung-Knapp within each subgroup of 2 or more studies)" : "") + ":",
        (hk ? sameR + "\n" : "") + "t2 <- r$tau2",
        "sub <- sapply(split(seq_along(yi), g), function(i) { w <- 1 / (vi[i] + t2); est <- sum(w * yi[i]) / sum(w); se <- sqrt(1 / sum(w))" +
          (hk ? "\n  if (length(i) > 1) se <- if (same[[g[i[1]]]]) 0 else sqrt(sum(w * (yi[i] - est)^2) / (length(i) - 1) / sum(w))" : "") + "\n  c(est = est, se = se) })",
        "est <- sub[\"est\", ]; se <- sub[\"se\", ]; ok <- se > 0; print(sub)",
        "Q <- if (sum(ok) > 1) sum((est[ok] - weighted.mean(est[ok], 1 / se[ok]^2))^2 / se[ok]^2) else if (any(ok)) 0 else NA",
        "c(Q = Q, p = pchisq(Q, length(est) - 1, lower.tail = FALSE))  # the panel's Q");
    else if (META_METHODS.indexOf(m) < 0)
      L.push("fits <- lapply(split(seq_along(yi), g), function(i) rma(yi[i], vi[i], method = \"" + m + "\"" + (hk ? ", test = \"knha\"" : "") + "))",
        "# between-subgroup Q of the subgroup estimates, as meta's Q.b.random: a subgroup whose SE is 0 (Hartung-Knapp with",
        "# identical effects) is dropped, df stays G - 1, and with none left Q and p are NA (rma(sei = 0) would stop here)",
        (hk ? sameR + "[names(fits)]  # effects identical up to rounding: Hartung-Knapp SE 0 (the panel's rule)\n" : "") +
        "est <- sapply(fits, coef); se <- sapply(fits, function(x) x$se); ok <- se > 0" + (hk ? " & !same" : ""),
        "Q <- if (any(ok)) sum((est[ok] - weighted.mean(est[ok], 1 / se[ok]^2))^2 / se[ok]^2) else NA",
        "c(Q = Q, p = pchisq(Q, length(fits) - 1, lower.tail = FALSE))");
    return L.join("\n") + "\n";
  }

  function csv(res) {
    var cell = function (x) { var t = x == null ? "" : x !== x ? "NA" : String(x); if (/^[=+@\t\r]/.test(t) || (t.charAt(0) === "-" && isNaN(Number(t)))) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
    var rows = [["scope", "name", "k", "tau2", "est", "se", "lower", "upper", "df", "statistic", "stat_df1", "stat_df2", "p", "method", "tau", "ci"]];
    var base = [res.method, res.tau, res.ci];
    res.groups.forEach(function (g) { rows.push(["subgroup", g.name, g.k, g.tau2, g.est, g.se, g.lo, g.hi, g.df, "", "", "", ""].concat(base)); });
    rows.push(["between_Q", "", res.k, res.tau2, "", "", "", "", "", res.between.Q, res.between.df, "", res.between.p].concat(base));
    if (res.moderator) {
      var md = res.moderator;
      md.coef.forEach(function (c) { rows.push(["moderator_coef", c.name, "", res.tau2, c.est, c.se, c.lo, c.hi, md.test === "knha" ? md.df2 : "", "", "", "", ""].concat(base)); });
      rows.push(md.test === "knha" ? ["moderator_F", "", res.k, res.tau2, "", "", "", "", "", md.F, md.df1, md.df2, md.p].concat(base)
        : ["moderator_QM", "", res.k, res.tau2, "", "", "", "", "", md.QM, md.df, "", md.p].concat(base));
      rows.push(["residual_QE", "", res.k, "", "", "", "", "", "", res.residual.QE, res.residual.df, "", res.residual.p].concat(base));
    }
    return rows.map(function (r) { return r.map(cell).join(","); }).join("\r\n") + "\r\n";
  }

  var api = { METHODS: METHODS, META_METHODS: META_METHODS, analyze: analyze, rCode: rCode, csv: csv,
    _internal: { tau2Common: tau2Common, tau2Single: tau2Single, chi2Upper: chi2Upper, fUpper: fUpper, qtUpper: qtUpper } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmSubgroupTests = api;
})(typeof window !== "undefined" ? window : globalThis);
