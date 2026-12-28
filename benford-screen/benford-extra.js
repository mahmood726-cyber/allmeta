/* benford-screen/benford-extra.js — honest, calibrated extras for the Benford first-digit screen (bundle B9).
 *
 * Builds on shared/benford-v1.js (first digit, Nigrini MAD, asymptotic chi-square) and adds:
 *   (a) applicability gate     — range of magnitude >= 3 orders and n >= 100, else say so;
 *   (b) exact / Monte-Carlo p  — multinomial exact enumeration (small n) or seeded Monte Carlo instead of
 *                                the asymptotic chi-square, which is off at small n;
 *   (c) second-digit (Benford) and last-digit (uniform) screens, with Holm multiplicity handling;
 *   (d) calibration            — at the user's n, the smallest first-digit deviation (a mixture toward
 *                                uniform digits) the chi-square screen detects with the stated power.
 *
 * Statistics in play: chi-square X2 = sum (O-E)^2/E and Nigrini MAD = mean |O/n - p|. Exact p = total
 * multinomial probability of all tables with statistic >= observed (the standard exact multinomial
 * goodness-of-fit test). Monte Carlo p = (1 + #{sim >= obs}) / (B + 1) (Phipson-Smyth), valid and
 * slightly conservative. All randomness is seeded (mulberry32). Pure + UMD. Browser global:
 * window.AlmBenfordExtra. Base-R numerical checks: tests/r-check.R (no BenfordTests dependency).
 */
(function (global) {
  "use strict";

  var B1 = (typeof module !== "undefined" && module.exports) ? require("../shared/benford-v1.js") : global.AlmBenford;

  var LN10 = Math.LN10;
  var BENFORD_FIRST = [];
  var d, k;
  for (d = 1; d <= 9; d++) BENFORD_FIRST.push(Math.log(1 + 1 / d) / LN10);
  // P(second digit = d) = sum_{k=1..9} log10(1 + 1/(10k + d)), d = 0..9
  var BENFORD_SECOND = [];
  for (d = 0; d <= 9; d++) { var s2 = 0; for (k = 1; k <= 9; k++) s2 += Math.log(1 + 1 / (10 * k + d)) / LN10; BENFORD_SECOND.push(s2); }
  var UNIFORM10 = []; for (d = 0; d < 10; d++) UNIFORM10.push(0.1);
  var UNIFORM9 = []; for (d = 0; d < 9; d++) UNIFORM9.push(1 / 9);

  // ---------------------------------------------------------------- digit extraction
  // Significant digits of the shortest round-trip decimal (same convention as benford-v1 firstDigit).
  function sigDigits(v) {
    v = Math.abs(+v);
    if (!isFinite(v) || v === 0) return null;
    return v.toExponential().split("e")[0].replace(".", "");
  }
  function secondDigit(v) {
    var s = sigDigits(v);
    if (s === null) return null;
    if (s.length > 1) return +s.charAt(1);
    // one significant digit: 50 or 7000 really have second digit 0; a bare 5 or 0.5 has none (excluded)
    return (Number.isInteger(Math.abs(+v)) && Math.abs(+v) >= 10) ? 0 : null;
  }
  // Last significant digit. Integers keep their trailing zeros (1200 -> 0); a parsed JS number cannot keep
  // the trailing zero of a decimal ("12.50" is 12.5), so for decimals a terminal 0 is unobservable and the
  // test is on the last NON-ZERO digit (uniform on 1..9): opts.dropZeros strips trailing zeros from integers
  // too. Values with fewer than minSig significant digits are excluded. Returns null when excluded.
  function lastDigit(v, minSig, dropZeros) {
    minSig = minSig == null ? 3 : minSig;
    v = Math.abs(+v);
    if (!isFinite(v) || v === 0) return null;
    var str;
    // Beyond the safe-integer limit the units digit is not recoverable from a Number.
    if (Number.isInteger(v) && !Number.isSafeInteger(v)) return null;
    if (Number.isInteger(v)) str = String(v);
    else str = v.toExponential().split("e")[0].replace(".", "");
    if (dropZeros) str = str.replace(/0+$/, "");
    if (str.length < minSig || !str.length) return null;
    return +str.charAt(str.length - 1);
  }

  // ---------------------------------------------------------------- (a) applicability gate
  function applicability(values, opts) {
    opts = opts || {};
    var minOrders = opts.minOrders == null ? 3 : opts.minOrders;
    var minN = opts.minN == null ? 100 : opts.minN;
    var lo = Infinity, hi = 0, n = 0, dropped = 0;
    (values || []).forEach(function (x) {
      var a = Math.abs(+x);
      if (!isFinite(a) || a === 0) { dropped++; return; }
      n++; if (a < lo) lo = a; if (a > hi) hi = a;
    });
    // Subtract logs to avoid overflow of hi/lo; allow only roundoff at the boundary.
    var orders = n ? Math.log10(hi) - Math.log10(lo) : 0;
    var rangeOk = n > 0 && orders + 1e-12 >= minOrders, nOk = n >= minN;
    var messages = [];
    if (!n) messages.push("No usable values (need finite, non-zero numbers).");
    if (n && !rangeOk) messages.push("Values span only " + orders.toFixed(1) + " orders of magnitude (need \u2265 " + minOrders + "). Benford's law is not expected to hold, so a first- or second-digit deviation is NOT evidence of fabrication.");
    if (n && !nOk) messages.push("Only " + n + " values (need \u2265 " + minN + "). The asymptotic chi-square is unreliable here; the exact/Monte-Carlo p-value is used, and power is low (see calibration).");
    return {
      n: n, dropped: dropped, minAbs: n ? lo : null, maxAbs: n ? hi : null, orders: orders,
      minOrders: minOrders, minN: minN, rangeOk: rangeOk, nOk: nOk, pass: rangeOk && nOk,
      level: !n ? "fail" : !rangeOk ? "fail" : !nOk ? "warn" : "ok", messages: messages
    };
  }

  // ---------------------------------------------------------------- statistics
  function chiSq(counts, probs) {
    var n = 0, i, x = 0; for (i = 0; i < counts.length; i++) n += counts[i];
    for (i = 0; i < counts.length; i++) { var e = n * probs[i]; x += (counts[i] - e) * (counts[i] - e) / e; }
    return x;
  }
  function madStat(counts, probs) {
    var n = 0, i, x = 0; for (i = 0; i < counts.length; i++) n += counts[i];
    for (i = 0; i < counts.length; i++) x += Math.abs(counts[i] / n - probs[i]);
    return x / counts.length;
  }
  function statFn(name) { return name === "mad" ? madStat : chiSq; }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function checkProbs(probs) {
    var s = 0;
    probs.forEach(function (p) { if (!(p > 0)) throw new Error("cell probabilities must be > 0"); s += p; });
    if (Math.abs(s - 1) > 1e-9) throw new Error("cell probabilities must sum to 1");
  }

  function numCompositions(n, kk) { // C(n + kk - 1, kk - 1), as a float
    var r = 1, i, m = kk - 1;
    for (i = 1; i <= m; i++) r = r * (n + i) / i;
    return r;
  }

  // ---------------------------------------------------------------- (b) exact and Monte-Carlo p
  // Exact multinomial goodness-of-fit p: sum of P(table) over all tables of n draws with stat >= observed.
  function exactP(counts, probs, opts) {
    opts = opts || {};
    checkProbs(probs);
    var kk = counts.length, n = 0, i;
    for (i = 0; i < kk; i++) n += counts[i];
    var maxEnum = opts.maxEnum == null ? 3e6 : opts.maxEnum;
    var nTables = numCompositions(n, kk);
    if (nTables > maxEnum) return null;
    var sf = statFn(opts.stat);
    var obs = sf(counts, probs), thr = obs - 1e-9 * (1 + Math.abs(obs));
    var lf = [0]; for (i = 1; i <= n; i++) lf.push(lf[i - 1] + Math.log(i));
    var lp = probs.map(Math.log), lfn = lf[n];
    var chi = opts.stat !== "mad";
    var ex = probs.map(function (p) { return n * p; });
    var pTail = 0, mass = 0;
    function rec(cell, rem, st, lg) {
      var c, v, g;
      if (cell === kk - 1) {
        c = rem;
        v = chi ? st + (c - ex[cell]) * (c - ex[cell]) / ex[cell] : st + Math.abs(c / n - probs[cell]);
        g = Math.exp(lfn + lg + c * lp[cell] - lf[c]);
        mass += g;
        if ((chi ? v : v / kk) >= thr) pTail += g;
        return;
      }
      for (c = 0; c <= rem; c++) {
        v = chi ? st + (c - ex[cell]) * (c - ex[cell]) / ex[cell] : st + Math.abs(c / n - probs[cell]);
        rec(cell + 1, rem - c, v, lg + c * lp[cell] - lf[c]);
      }
    }
    rec(0, n, 0, 0);
    return { p: Math.min(1, pTail), n: n, tables: nTables, mass: mass, observed: obs, method: "exact" };
  }

  function sampleCounts(n, cum, rng, out) {
    var kk = cum.length, j, t, u;
    for (j = 0; j < kk; j++) out[j] = 0;
    for (t = 0; t < n; t++) {
      u = rng();
      for (j = 0; j < kk - 1; j++) if (u < cum[j]) break;
      out[j]++;
    }
    return out;
  }
  function cumulative(probs) { var c = [], s = 0; probs.forEach(function (p) { s += p; c.push(s); }); return c; }

  function mcP(counts, probs, opts) {
    opts = opts || {};
    checkProbs(probs);
    var kk = counts.length, n = 0, i;
    for (i = 0; i < kk; i++) n += counts[i];
    var B = opts.B == null ? 9999 : opts.B, rng = mulberry32(opts.seed == null ? 1 : opts.seed);
    var sf = statFn(opts.stat), obs = sf(counts, probs), thr = obs - 1e-9 * (1 + Math.abs(obs));
    var cum = cumulative(probs), buf = new Array(kk), ge = 0;
    for (i = 0; i < B; i++) { sampleCounts(n, cum, rng, buf); if (sf(buf, probs) >= thr) ge++; }
    return { p: (1 + ge) / (B + 1), n: n, B: B, observed: obs, method: "mc" };
  }

  // Asymptotic chi-square(df = k-1) p (the benford-v1 approach), for comparison.
  function asymptoticP(counts, probs) { return B1._chi2sf(chiSq(counts, probs), counts.length - 1); }

  // method: "auto" = exact when enumerable (<= maxEnum tables), else Monte Carlo up to mcMaxN, else asymptotic.
  function pValue(counts, probs, opts) {
    opts = opts || {};
    var method = opts.method || "auto", n = 0, i;
    for (i = 0; i < counts.length; i++) n += counts[i];
    var out, mcMaxN = opts.mcMaxN == null ? 300 : opts.mcMaxN;
    if (method === "exact" || method === "auto") {
      out = exactP(counts, probs, opts);
      if (out) return out;
      if (method === "exact") throw new Error("too many tables to enumerate; use method 'mc'");
    }
    if (method === "mc" || (method === "auto" && (n <= mcMaxN || opts.stat === "mad"))) return mcP(counts, probs, opts);
    return { p: asymptoticP(counts, probs), n: n, method: "asymptotic", observed: chiSq(counts, probs) };
  }

  // ---------------------------------------------------------------- multiplicity
  function holm(ps) {
    var m = ps.length, idx = ps.map(function (p, i) { return i; }).sort(function (a, b) { return ps[a] - ps[b]; });
    var adj = new Array(m), run = 0;
    idx.forEach(function (i, r) { var v = Math.min(1, (m - r) * ps[i]); run = Math.max(run, v); adj[i] = run; });
    return adj;
  }

  // ---------------------------------------------------------------- (d) calibration
  function chi2Crit(alpha, df) { // upper-alpha quantile by bisection on the survival function
    var lo = 0, hi = 1; while (B1._chi2sf(hi, df) > alpha) hi *= 2;
    for (var i = 0; i < 100; i++) { var mid = (lo + hi) / 2; if (B1._chi2sf(mid, df) > alpha) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  // power of the chi-square(df) test with noncentrality lambda: Poisson(lambda/2) mixture of central chi-squares
  function ncChi2Power(lambda, df, crit) {
    var mu = lambda / 2, j, w = Math.exp(-mu), tot = 0, cum = 0, jmax = Math.ceil(mu + 12 * Math.sqrt(mu + 1) + 40);
    for (j = 0; j <= jmax; j++) {
      if (j > 0) w *= mu / j;
      tot += w * B1._chi2sf(crit, df + 2 * j); cum += w;
      if (cum > 1 - 1e-14) break;
    }
    return tot;
  }
  function lambdaForPower(df, alpha, power) {
    var crit = chi2Crit(alpha, df), lo = 0, hi = 1;
    while (ncChi2Power(hi, df, crit) < power) hi *= 2;
    for (var i = 0; i < 80; i++) { var mid = (lo + hi) / 2; if (ncChi2Power(mid, df, crit) < power) lo = mid; else hi = mid; }
    return { lambda: (lo + hi) / 2, crit: crit };
  }
  // Smallest first-digit deviation detected with the stated power: the alternative is the mixture
  // p = (1 - pi) * Benford + pi * Uniform (pi = share of "invented" digits). Noncentrality = n * pi^2 * S,
  // S = sum (u - b)^2 / b. Asymptotic (chi-square) calibration: approximate at small n.
  function calibrate(n, opts) {
    opts = opts || {};
    var alpha = opts.alpha == null ? 0.05 : opts.alpha, power = opts.power == null ? 0.8 : opts.power;
    var base = opts.base || BENFORD_FIRST, alt = opts.alt || UNIFORM9, df = base.length - 1, i, S = 0, madU = 0;
    for (i = 0; i < base.length; i++) { S += (alt[i] - base[i]) * (alt[i] - base[i]) / base[i]; madU += Math.abs(alt[i] - base[i]); }
    madU /= base.length;
    var lc = lambdaForPower(df, alpha, power);
    var pi = Math.sqrt(lc.lambda / (n * S));
    var detectable = pi <= 1;
    return {
      n: n, alpha: alpha, power: power, df: df, crit: lc.crit, lambda: lc.lambda,
      w: Math.sqrt(lc.lambda / n), // Cohen's w at the detection limit
      piMin: pi, detectable: detectable, madAtPiMin: pi * madU,
      statement: detectable
        ? "At n = " + n + " an asymptotic first-digit chi-square model (alpha " + alpha.toFixed(4) + ") estimates " + Math.round(power * 100) + "% power when about " + (pi * 100).toFixed(0) + "% of Benford leading digits are replaced by uniformly random ones (MAD \u2248 " + (pi * madU).toFixed(3) + "). Smaller deviations have lower power."
        : "At n = " + n + " the asymptotic first-digit model cannot reach " + Math.round(power * 100) + "% power even if every leading digit were uniformly random. A non-significant result does not rule out deviations."
    };
  }

  // Monte-Carlo power (no asymptotics): critical value from simulated null, power under an alternative.
  function mcPower(n, p0, p1, opts) {
    opts = opts || {};
    var alpha = opts.alpha == null ? 0.05 : opts.alpha, B0 = opts.B0 || 4000, B1n = opts.B1 || 2000;
    var rng = mulberry32(opts.seed == null ? 7 : opts.seed), sf = statFn(opts.stat);
    var cum0 = cumulative(p0), cum1 = cumulative(p1), buf = new Array(p0.length), sims = [], i;
    for (i = 0; i < B0; i++) { sampleCounts(n, cum0, rng, buf); sims.push(sf(buf, p0)); }
    sims.sort(function (a, b) { return a - b; });
    var crit = sims[Math.min(B0 - 1, Math.ceil((1 - alpha) * B0) - 1)], rej = 0;
    for (i = 0; i < B1n; i++) { sampleCounts(n, cum1, rng, buf); if (sf(buf, p0) > crit + 1e-12) rej++; }
    return { power: rej / B1n, crit: crit, n: n };
  }

  // ---------------------------------------------------------------- screen (all together)
  function tally(vals, fn, kk, offset) {
    var counts = new Array(kk).fill(0), n = 0;
    vals.forEach(function (v) { var dg = fn(v); if (dg !== null && dg !== undefined) { var j = dg - offset; if (j >= 0 && j < kk) { counts[j]++; n++; } } });
    return { counts: counts, n: n };
  }

  function screen(values, opts) {
    opts = opts || {};
    var alpha = opts.alpha == null ? 0.05 : opts.alpha, seed = opts.seed == null ? 20261221 : opts.seed;
    var pOpts = { B: opts.B == null ? 4000 : opts.B, mcMaxN: opts.mcMaxN, maxEnum: opts.maxEnum };
    var vals = values || [];
    var gate = applicability(vals, opts);
    var allInt = vals.every(function (v) { var a = Math.abs(+v); return !isFinite(a) || a === 0 || Number.isInteger(a); });
    var specs = [
      { id: "first", label: "First digit (Benford)", probs: BENFORD_FIRST, tally: tally(vals, B1.firstDigit, 9, 1), needsBenford: true },
      { id: "second", label: "Second digit (Benford)", probs: BENFORD_SECOND, tally: tally(vals, secondDigit, 10, 0), needsBenford: true },
      allInt ? { id: "last", label: "Last digit (uniform 0-9)", probs: UNIFORM10, tally: tally(vals, function (v) { return lastDigit(v, opts.minSig); }, 10, 0), needsBenford: false }
        : { id: "last", label: "Last non-zero digit (uniform 1-9; decimals lose trailing zeros)", probs: UNIFORM9, tally: tally(vals, function (v) { return lastDigit(v, opts.minSig, true); }, 9, 1), needsBenford: false }
    ];
    var tests = specs.map(function (s, j) {
      var t = { id: s.id, label: s.label, n: s.tally.n, counts: s.tally.counts, probs: s.probs, needsBenford: s.needsBenford };
      t.evaluable = s.tally.n >= 5;
      t.interpretable = t.evaluable && (!s.needsBenford || gate.rangeOk);
      if (t.evaluable) {
        t.chi2 = chiSq(s.tally.counts, s.probs); t.mad = madStat(s.tally.counts, s.probs); t.df = s.probs.length - 1;
        t.pAsymptotic = asymptoticP(s.tally.counts, s.probs);
        var r = pValue(s.tally.counts, s.probs, { B: pOpts.B, mcMaxN: pOpts.mcMaxN, maxEnum: pOpts.maxEnum, seed: seed + j });
        t.p = r.p; t.method = r.method; t.B = r.B;
      }
      return t;
    });
    var fam = tests.filter(function (t) { return t.interpretable; });
    var adj = holm(fam.map(function (t) { return t.p; }));
    fam.forEach(function (t, i) { t.pHolm = adj[i]; t.flag = adj[i] < alpha; });
    var flagged = fam.filter(function (t) { return t.flag; }).map(function (t) { return t.id; });
    var cal = calibrate(Math.max(1, tests[0].n), { alpha: alpha / Math.max(1, fam.length), power: opts.power });
    var verdict;
    if (!gate.n) verdict = "No usable values.";
    else if (!fam.length) verdict = "No digit test is interpretable here. " + gate.messages.join(" ");
    else if (flagged.length) verdict = "Digit screen flags: " + flagged.join(", ") + " (Holm-adjusted p < " + alpha + " across " + fam.length + " tests). A prompt to look, not proof."
      + (gate.pass ? "" : " Gate warning: " + gate.messages.join(" "));
    else verdict = "No digit test is significant after Holm adjustment across " + fam.length + " tests." + (gate.pass ? "" : " Gate warning: " + gate.messages.join(" ")) + " Not a clean bill of health: see the detection limit.";
    return { ok: gate.n > 0, gate: gate, tests: tests, familySize: fam.length, flagged: flagged, calibration: cal, verdict: verdict, alpha: alpha };
  }

  var api = {
    BENFORD_FIRST: BENFORD_FIRST, BENFORD_SECOND: BENFORD_SECOND,
    sigDigits: sigDigits, secondDigit: secondDigit, lastDigit: lastDigit,
    applicability: applicability, chiSq: chiSq, madStat: madStat, mulberry32: mulberry32,
    numCompositions: numCompositions, exactP: exactP, mcP: mcP, asymptoticP: asymptoticP, pValue: pValue,
    holm: holm, chi2Crit: chi2Crit, ncChi2Power: ncChi2Power, calibrate: calibrate, mcPower: mcPower, screen: screen
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmBenfordExtra = api;
})(typeof window !== "undefined" ? window : globalThis);
