/* shared/missing-outcome.js — sensitivity analysis for missing binary outcome data.
 *
 * Reproduces metasens::metamiss (R) for two-arm trials with a binary outcome where some
 * randomised participants have no outcome:
 *   - informative missingness odds ratio (IMOR; Higgins, White & Wood 2008), with the fixed
 *     strategies that are special cases of it: missing = no event ("0"), missing = event ("1"),
 *     risk of the control arm ("pc"), risk of the experimental arm ("pe"), risk of the own arm
 *     ("p"), best case ("b") and worst case ("w");
 *   - Gamble & Hollis (2005) uncertainty intervals ("GH").
 * Study effects are then pooled by inverse variance (common and random effects) with
 * AlmMaCore, as metamiss does through meta::metagen.
 *
 * Every study row: { label, ee, ne, me, ec, nc, mc }
 *   ee / ec  events among participants WITH an outcome (experimental / control)
 *   ne / nc  participants WITH an outcome
 *   me / mc  participants with a MISSING outcome
 *
 * Where this differs from metasens 1.5-3 (each difference is reported in the result):
 *   - incr = "metasens" (default) uses p = (events + 0.5) / (n + 0.5) in a study with a zero
 *     cell, exactly as metamiss does. With that rule an arm in which everyone had the event
 *     has p = 1, the odds ratio is not finite, and metamiss returns NaN and drops the study
 *     without a message. Here the study is listed as not estimable, with the reason.
 *     incr = "standard" uses (events + 0.5) / (n + 1), which keeps every study.
 *   - An infinite IMOR is taken as the exact limit; metamiss substitutes 1e8.
 *
 * Checked against metasens in missing-outcome-ma/validate/ (R script and saved results).
 * Browser: window.AlmMissingOutcome. Node: module.exports. Needs AlmMaCore (shared/ma-core.js).
 */
(function (global) {
  "use strict";

  // ---- Distribution functions (self-contained; checked against R to 1e-12) ----
  // lgamma: Lanczos (g = 7, 9 terms). Incomplete gamma and beta by series / Lentz continued fraction.
  var _LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1; var a = _LG[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += _LG[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // Regularised upper incomplete gamma Q(a, x).
  function gammq(a, x) {
    if (!(x > 0)) return 1;
    if (x === Infinity) return 0;
    var gln = lgamma(a), i;
    if (x < a + 1) {
      var ap = a, sum = 1 / a, del = sum;
      for (i = 0; i < 100000; i++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-17) break; }
      return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
    }
    var b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (i = 1; i < 100000; i++) {
      var an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; var dl = d * c; h *= dl; if (Math.abs(dl - 1) < 1e-16) break;
    }
    return Math.exp(-x + a * Math.log(x) - gln) * h;
  }
  function pchisqUpper(x, df) { return x <= 0 ? 1 : gammq(df / 2, x / 2); }
  function pnorm(z) {
    if (z !== z) return NaN;
    if (z === 0) return 0.5;
    var q = 0.5 * gammq(0.5, 0.5 * z * z);       // upper tail of |z|
    return z > 0 ? 1 - q : q;
  }
  function pnormUpper(z) { return z > 0 ? 0.5 * gammq(0.5, 0.5 * z * z) : 1 - 0.5 * gammq(0.5, 0.5 * z * z); }
  function qnorm0(p) {
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    var q = p - 0.5;
    if (Math.abs(q) <= 0.425) {
      var r = 0.180625 - q * q;
      return q * (((((((2509.0809287301226727 * r + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608)
        / (((((((5226.495278852854561 * r + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
    }
    var rr = q < 0 ? p : 1 - p;
    var u = Math.sqrt(-Math.log(rr));
    var z;
    if (u <= 5) {
      u -= 1.6;
      z = (((((((0.00077454501427834140764 * u + 0.0227238449892691845833) * u + 0.24178072517745061177) * u + 1.27045825245236838258) * u + 3.64784832476320460504) * u + 5.7694972214606914055) * u + 4.6303378461565452959) * u + 1.42343711074968357734)
        / (((((((1.05075007164441684324e-9 * u + 0.0005475938084995344946) * u + 0.0151986665636164571966) * u + 0.14810397642748007459) * u + 0.68976733498510000455) * u + 1.6763848301838038494) * u + 2.05319162663775882187) * u + 1);
    } else {
      u -= 5;
      z = (((((((2.01033439929228813265e-7 * u + 0.0000271155556874348757815) * u + 0.0012426609473880784386) * u + 0.026532189526576123093) * u + 0.29656057182850489123) * u + 1.7848265399172913358) * u + 5.4637849111641143699) * u + 6.6579046435011037772)
        / (((((((2.04426310338993978564e-15 * u + 1.4215117583164458887e-7) * u + 1.8463183175100546818e-5) * u + 0.0007868691311456132591) * u + 0.0148753612908506148525) * u + 0.13692988092273580531) * u + 0.59983220655588793769) * u + 1);
    }
    return q < 0 ? -z : z;
  }

  // AS241 start, then one Newton step on the exact tail probability.
  function qnorm(p) {
    if (!(p > 0)) return p === 0 ? -Infinity : NaN;
    if (!(p < 1)) return p === 1 ? Infinity : NaN;
    var z = qnorm0(p);
    var e = p < 0.5 ? pnorm(z) - p : (1 - p) - pnormUpper(z);
    var dens = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
    if (dens > 0 && isFinite(e)) z -= (p < 0.5 ? e : -e) / dens;
    return z;
  }
  function betacf(a, b, x) {
    var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap, FP = 1e-300;
    if (Math.abs(d) < FP) d = FP; d = 1 / d; var h = d;
    for (var m = 1; m <= 100000; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d;
      var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  function betai(a, b, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  // Two-sided tail of Student t: P(|T| > |t|).
  function ptTwo(t, df) { if (df === Infinity) return 2 * pnormUpper(Math.abs(t)); return betai(df / 2, 0.5, df / (df + t * t)); }
  function qt(p, df) {
    if (df === Infinity) return qnorm(p);
    if (p === 0.5) return 0;
    var up = p > 0.5, tail = up ? 1 - p : p;                 // tail probability, one-sided
    var z = -qnorm(tail), t = z + (z * z * z + z) / (4 * df) + (5 * Math.pow(z, 5) + 16 * z * z * z + 3 * z) / (96 * df * df);
    if (!(t > 0) || !isFinite(t)) t = 1;
    var lc = lgamma((df + 1) / 2) - lgamma(df / 2) - 0.5 * Math.log(df * Math.PI);
    var lo = 0, hi = Infinity;
    for (var i = 0; i < 200; i++) {
      var f = 0.5 * ptTwo(t, df) - tail;                     // decreasing in t
      if (f > 0) lo = t; else hi = t;
      var dens = Math.exp(lc - (df + 1) / 2 * Math.log(1 + t * t / df));
      var tn = t + f / dens;
      if (!(tn > lo) || !(tn < hi) || !isFinite(tn)) tn = hi === Infinity ? 2 * t : 0.5 * (lo + hi);
      if (Math.abs(tn - t) <= 1e-15 * Math.abs(t)) { t = tn; break; }
      t = tn;
    }
    return up ? t : -t;
  }
  function qchisq(p, df) {                                    // lower-tail quantile
    if (p <= 0) return 0; if (p >= 1) return Infinity;
    var z = qnorm(p), x = df * Math.pow(1 - 2 / (9 * df) + z * Math.sqrt(2 / (9 * df)), 3);
    if (!(x > 0)) x = 1e-3;
    var lo = 0, hi = Infinity, lg = lgamma(df / 2);
    for (var i = 0; i < 300; i++) {
      var f = (1 - p) - pchisqUpper(x, df);                   // >0 means x too large
      if (f > 0) hi = x; else lo = x;
      var dens = Math.exp((df / 2 - 1) * Math.log(x) - x / 2 - (df / 2) * Math.log(2) - lg);
      var xn = x - f / dens;
      if (!(xn > lo) || !(xn < hi) || !isFinite(xn)) xn = hi === Infinity ? 2 * x : 0.5 * (lo + hi);
      if (Math.abs(xn - x) <= 1e-15 * x) { x = xn; break; }
      x = xn;
    }
    return x;
  }

  var METHODS = ["IMOR", "0", "1", "pc", "pe", "p", "b", "w", "GH"];
  var METHOD_LABEL = {
    "IMOR": "Informative missingness odds ratio (chosen values)",
    "0": "Missing = no event",
    "1": "Missing = event",
    "pc": "Missing have the risk of the control arm",
    "pe": "Missing have the risk of the experimental arm",
    "p": "Missing have the risk of their own arm",
    "b": "Best case for the experimental arm",
    "w": "Worst case for the experimental arm",
    "GH": "Gamble-Hollis uncertainty intervals"
  };

  function isCount(x) { return typeof x === "number" && isFinite(x) && x >= 0 && Math.floor(x) === x; }

  // Returns a list of reasons why the rows cannot be analysed (empty = fine).
  function validate(studies) {
    var bad = [];
    (studies || []).forEach(function (s, i) {
      var id = s && s.label ? s.label : "row " + (i + 1);
      if (!s) { bad.push("row " + (i + 1) + ": empty"); return; }
      var names = { ee: "events (experimental)", ne: "observed (experimental)", me: "missing (experimental)", ec: "events (control)", nc: "observed (control)", mc: "missing (control)" };
      for (var key in names) if (!isCount(s[key])) { bad.push(id + ": " + names[key] + " must be a whole number of 0 or more"); return; }
      if (s.ne < 1 || s.nc < 1) { bad.push(id + ": each arm needs at least one participant with an outcome"); return; }
      if (s.ee > s.ne) bad.push(id + ": events exceed the participants with an outcome (experimental)");
      if (s.ec > s.nc) bad.push(id + ": events exceed the participants with an outcome (control)");
    });
    return bad;
  }

  function zeroCell(s) { return s.ee === 0 || s.ec === 0 || s.ne === s.ee || s.nc === s.ec; }

  // Study effect and standard error as meta::metabin reports them (incr = 0.5 in studies with a zero cell).
  function binaryEffect(ee, ne, ec, nc, sm) {
    // meta::metabin excludes uninformative trials before applying continuity correction.
    if ((sm === "OR" || sm === "RR") && ee === 0 && ec === 0)
      return { te: NaN, se: NaN, incr: 0, reason: "neither arm has an observed event" };
    if (sm === "OR" && ee === ne && ec === nc)
      return { te: NaN, se: NaN, incr: 0, reason: "both arms have only observed events" };
    var i = (ee === 0 || ec === 0 || ne === ee || nc === ec) ? 0.5 : 0, te, v;
    if (sm === "OR") {
      te = Math.log((ee + i) * (nc - ec + i) / ((ne - ee + i) * (ec + i)));
      v = 1 / (ee + i) + 1 / (ne - ee + i) + 1 / (ec + i) + 1 / (nc - ec + i);
    } else if (sm === "RR") {
      te = Math.log(((ee + i) / (ne + i)) / ((ec + i) / (nc + i)));
      // metabin omits the event-count increment in the variance when BOTH arms are all-event.
      var eventIncr = ee === ne && ec === nc ? 0 : i;
      v = 1 / (ee + eventIncr) - 1 / (ne + i) + 1 / (ec + eventIncr) - 1 / (nc + i);
    } else {
      te = ee / ne - ec / nc;
      v = (ee + i) * (ne - ee + i) / Math.pow(ne + 2 * i, 3) + (ec + i) * (nc - ec + i) / Math.pow(nc + 2 * i, 3);
    }
    return { te: te, se: Math.sqrt(v), incr: i };
  }

  // Risk in all randomised participants and its variance for one arm (Higgins 2008, as coded in metamiss).
  // imor may be Infinity (exact limit).
  function armStar(p, n, m, imor) {
    var pm = m / (n + m), frac, dfrac, jump;
    if (imor === Infinity) {
      frac = p > 0 ? 1 : 0;            // risk in the missing
      dfrac = 0;                       // d(risk in missing)/dp
      jump = p > 0 ? 1 - p : 0;        // risk in missing minus risk in observed
    } else {
      var den = p * imor + 1 - p;
      frac = p * imor / den;
      dfrac = imor / (den * den);
      jump = p * (1 - p) * (imor - 1) / den;
    }
    var ps = p * (1 - pm) + frac * pm;
    var v = p * (1 - p) / n * Math.pow(1 - pm + pm * dfrac, 2) + pm * (1 - pm) / (n + m) * jump * jump;
    return { pStar: ps, varStar: v, pMiss: pm };
  }

  function resolveImor(method, small, pe, pc, imorE, imorC) {
    var good = small !== "undesirable";   // small values (few events) are desirable
    switch (method) {
      case "IMOR": return [imorE, imorC];
      case "0": return [0, 0];
      case "1": return [Infinity, Infinity];
      case "pc": return [pc * (1 - pe) / ((1 - pc) * pe), 1];
      case "pe": return [1, pe * (1 - pc) / ((1 - pe) * pc)];
      case "p": return [1, 1];
      case "b": return good ? [0, Infinity] : [Infinity, 0];
      case "w": return good ? [Infinity, 0] : [0, Infinity];
    }
    throw new Error("Unknown method: " + method);
  }

  function pick(v, i) { return Array.isArray(v) ? v[i] : v; }

  // Per-study effects under one missing-data strategy.
  // opts: { sm: "OR"|"RR"|"RD", method, imorE, imorC, smallValues: "desirable"|"undesirable",
  //         incr: "metasens"|"standard", level }
  function studyEffects(studies, opts) {
    opts = opts || {};
    var sm = opts.sm || "OR", method = opts.method || "IMOR", level = opts.level || 0.95;
    if (["OR", "RR", "RD"].indexOf(sm) < 0) throw new Error("Summary measure must be OR, RR or RD");
    if (METHODS.indexOf(method) < 0) throw new Error("Unknown method: " + method);
    var bad = validate(studies);
    if (bad.length) { var e = new Error(bad[0]); e.issues = bad; throw e; }
    if (method === "IMOR") {
      studies.forEach(function (s, i) {
        var a = pick(opts.imorE, i), b = pick(opts.imorC == null ? opts.imorE : opts.imorC, i);
        if (!(a >= 0) || !(b >= 0)) throw new Error("IMOR values must be 0 or more");
      });
    }
    var zc = qnorm(1 - (1 - level) / 2), Z95 = qnorm(0.975);
    return studies.map(function (s, idx) {
      var row = { label: s.label, ee: s.ee, ne: s.ne, me: s.me, ec: s.ec, nc: s.nc, mc: s.mc, estimable: true, reason: "" };
      if (method === "GH") {
        var ac = binaryEffect(s.ee, s.ne, s.ec, s.nc, sm);
        var lo = binaryEffect(s.ee, s.ne + s.me, s.ec + s.mc, s.nc + s.mc, sm);
        var hi = binaryEffect(s.ee + s.me, s.ne + s.me, s.ec, s.nc + s.mc, sm);
        // The uncertainty interval joins the 95% limits of the two extreme analyses, whatever level is
        // asked for the pooled result (Gamble & Hollis define it at 95%; metamiss does the same).
        row.te = ac.te; row.lower = lo.te - Z95 * lo.se; row.upper = hi.te + Z95 * hi.se;
        row.se = (row.upper - row.lower) / (2 * Z95); row.incr = ac.incr;
      } else {
        var corr = zeroCell(s) ? 0.5 : 0, addN = opts.incr === "standard" ? 2 * corr : corr;
        var pe = (s.ee + corr) / (s.ne + addN), pc = (s.ec + corr) / (s.nc + addN);
        var im = resolveImor(method, opts.smallValues, pe, pc, pick(opts.imorE, idx), pick(opts.imorC == null ? opts.imorE : opts.imorC, idx));
        var E = armStar(pe, s.ne, s.me, im[0]), C = armStar(pc, s.nc, s.mc, im[1]), v;
        if (sm === "RD") { row.te = E.pStar - C.pStar; v = E.varStar + C.varStar; }
        else if (sm === "RR") { row.te = Math.log(E.pStar / C.pStar); v = E.varStar / (E.pStar * E.pStar) + C.varStar / (C.pStar * C.pStar); }
        else {
          row.te = Math.log((E.pStar / (1 - E.pStar)) / (C.pStar / (1 - C.pStar)));
          v = E.varStar / Math.pow(E.pStar * (1 - E.pStar), 2) + C.varStar / Math.pow(C.pStar * (1 - C.pStar), 2);
        }
        row.se = Math.sqrt(v); row.incr = corr;
        row.pE = pe; row.pC = pc; row.imorE = im[0]; row.imorC = im[1];
        row.pMissE = E.pMiss; row.pMissC = C.pMiss; row.pStarE = E.pStar; row.pStarC = C.pStar;
        row.varStarE = E.varStar; row.varStarC = C.varStar;
        row.lower = row.te - zc * row.se; row.upper = row.te + zc * row.se;
      }
      if (!isFinite(row.te) || !(row.se > 0) || !isFinite(row.se)) {
        row.estimable = false;
        row.reason = method === "GH" ? (ac.reason || "the effect or its interval is not finite")
          : (opts.incr === "standard" ? "the effect is not finite under this assumption"
            : "the effect is not finite: an arm has risk 0 or 1 after the metasens zero-cell correction (metasens returns NaN and leaves the study out)");
      }
      return row;
    });
  }

  function core() {
    var c = global.AlmMaCore || (typeof require === "function" ? require("./ma-core.js") : null);
    if (!c) throw new Error("AlmMaCore (shared/ma-core.js) is required");
    return c;
  }

  // Inverse-variance pooling of a list of { te, se } (meta::metagen).
  // opts: { tau2Method: "REML"|"DL"|"PM"|"ML"|"SJ"|"HE"|"HS"|"EB", hk: false, level }
  function pool(rows, opts) {
    opts = opts || {};
    var level = opts.level || 0.95, used = rows.filter(function (r) { return r.estimable !== false; });
    var y = used.map(function (r) { return r.te; }), v = used.map(function (r) { return r.se * r.se; });
    var k = y.length, out = { k: k, kExcluded: rows.length - k, level: level, tau2Method: opts.tau2Method || "REML", hk: !!opts.hk };
    if (k < 1) return out;
    var M = core(), zc = qnorm(1 - (1 - level) / 2);
    var fe = M.pool(y, v, { method: "FE", level: level });
    out.common = { te: fe.mu, se: fe.se, lower: fe.mu - zc * fe.se, upper: fe.mu + zc * fe.se, z: fe.mu / fe.se, p: 2 * pnormUpper(Math.abs(fe.mu / fe.se)) };
    out.Q = fe.Q; out.df = k - 1; out.pQ = k > 1 ? pchisqUpper(fe.Q, k - 1) : null;
    out.I2 = k > 1 ? (fe.Q === 0 ? 0 : Math.max(0, (fe.Q - (k - 1)) / fe.Q)) : null;   // Q-based, as meta reports it
    if (k > 1) {
      var re = M.pool(y, v, { method: out.tau2Method, level: level });
      var sw = 0, swy = 0, i;
      for (i = 0; i < k; i++) { sw += 1 / (v[i] + re.tau2); swy += y[i] / (v[i] + re.tau2); }
      var mu = swy / sw, se = Math.sqrt(1 / sw), crit = zc, df = null;
      if (opts.hk) {
        var q = 0; for (i = 0; i < k; i++) q += (y[i] - mu) * (y[i] - mu) / (v[i] + re.tau2);
        se = Math.sqrt(q / (k - 1) / sw); df = k - 1; crit = qt(1 - (1 - level) / 2, df);
      }
      var stat = mu / se;
      out.random = { te: mu, se: se, lower: mu - crit * se, upper: mu + crit * se, statistic: stat, df: df,
        p: df == null ? 2 * pnormUpper(Math.abs(stat)) : ptTwo(stat, df), tau2: re.tau2, tau: Math.sqrt(re.tau2) };
      // Prediction interval: t with k - 1 degrees of freedom on sqrt(tau2 + SE^2) (meta's default, method.predict = "V").
      // It uses the classic random-effects SE, also when the Hartung-Knapp interval is shown.
      var seClassic = Math.sqrt(1 / sw), tq = qt(1 - (1 - level) / 2, k - 1), sp = Math.sqrt(re.tau2 + seClassic * seClassic);
      out.prediction = { lower: mu - tq * sp, upper: mu + tq * sp, df: k - 1, se: sp };
    }
    return out;
  }

  function analyse(studies, opts) {
    var rows = studyEffects(studies, opts), res = pool(rows, opts);
    res.rows = rows; res.sm = (opts && opts.sm) || "OR"; res.method = (opts && opts.method) || "IMOR";
    res.methodLabel = METHOD_LABEL[res.method];
    res.notEstimable = rows.filter(function (r) { return !r.estimable; }).map(function (r) { return r.label; });
    res.corrected = rows.filter(function (r) { return r.incr > 0; }).map(function (r) { return r.label; });
    return res;
  }

  // Available-case analysis: participants with a missing outcome are left out (meta::metabin study
  // effects, pooled by inverse variance).
  function availableCase(studies, opts) {
    opts = opts || {};
    var bad = validate(studies);
    if (bad.length) { var e = new Error(bad[0]); e.issues = bad; throw e; }
    var zc = qnorm(1 - (1 - (opts.level || 0.95)) / 2);
    var rows = studies.map(function (s) {
      var b = binaryEffect(s.ee, s.ne, s.ec, s.nc, opts.sm || "OR");
      return { label: s.label, te: b.te, se: b.se, incr: b.incr, lower: b.te - zc * b.se, upper: b.te + zc * b.se, estimable: isFinite(b.te) && b.se > 0 && isFinite(b.se), reason: b.reason || "" };
    });
    var res = pool(rows, opts); res.rows = rows; res.sm = opts.sm || "OR"; res.method = "AC"; res.methodLabel = "Available cases (missing left out)";
    return res;
  }

  // One row per strategy: the table a reader needs to see how far the pooled result moves.
  function sensitivity(studies, opts) {
    opts = opts || {};
    var list = [availableCase(studies, opts)];
    ["0", "1", "pc", "pe", "p", "b", "w", "GH"].forEach(function (m) {
      var o = {}; for (var key in opts) o[key] = opts[key]; o.method = m;
      list.push(analyse(studies, o));
    });
    if (opts.imorE != null) { var o2 = {}; for (var k2 in opts) o2[k2] = opts[k2]; o2.method = "IMOR"; list.push(analyse(studies, o2)); }
    return list;
  }

  // Pooled estimate over a grid of IMORs (experimental x control), on the log scale.
  function imorGrid(studies, opts, logValues) {
    var cells = [];
    logValues.forEach(function (le) {
      logValues.forEach(function (lc) {
        var o = {}; for (var key in opts) o[key] = opts[key];
        o.method = "IMOR"; o.imorE = Math.exp(le); o.imorC = Math.exp(lc);
        var r = analyse(studies, o);
        cells.push({ logImorE: le, logImorC: lc, common: r.common || null, random: r.random || null, k: r.k });
      });
    });
    return cells;
  }

  var api = {
    METHODS: METHODS, METHOD_LABEL: METHOD_LABEL, validate: validate, binaryEffect: binaryEffect,
    studyEffects: studyEffects, pool: pool, analyse: analyse, availableCase: availableCase,
    sensitivity: sensitivity, imorGrid: imorGrid,
    _dist: { qnorm: qnorm, pnormUpper: pnormUpper, qt: qt, ptTwo: ptTwo, pchisqUpper: pchisqUpper }
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmMissingOutcome = api;
})(typeof window !== "undefined" ? window : globalThis);
