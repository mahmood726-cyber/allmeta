/* heterogeneity/robust-het-panel.js -- heterogeneity measures that are less affected by outlying studies
 * (Lin, Chu & Hodges 2017, Biometrics 73:156-166), as R's altmeta::metahet().
 *
 * Beside (never instead of) the page's frozen cards, for the studies of the last analysis:
 *
 *   conventional      Q = sum w (y - mean)^2,       H = sqrt(Q/(k-1)),             I2 = (Q - k + 1)/Q,        tau2 (DL)
 *   mean-based        Qr = sum sqrt(w) |y - mean|,  Hr = sqrt(pi Qr^2/(2k(k-1))),  Ir2 = 1 - 2k(k-1)/(pi Qr^2), tau2_r
 *   median-based      Qm = sum sqrt(w) |y - med|,   Hm = sqrt(pi/2) Qm/k,          Im2 = 1 - 2k^2/(pi Qm^2),   tau2_m
 *
 * w = 1/v, mean = the inverse-variance weighted mean, med = the weighted median (the point where the weights below
 * and above balance). tau2_r and tau2_m solve E[Qr] = Qr and E[Qm] = Qm under the random-effects model. As in R,
 * H, I2 and their robust versions are not truncated (I2 can be negative, H below 1).
 *
 * p-values: Q against chi-square(k-1), and all three statistics against their distribution when the studies share
 * one effect, by simulation (y* ~ N(mean, v), p = (number of simulated values above the observed one + 1)/(B + 1), as
 * metahet). Intervals: percentile bootstrap over studies, as metahet.
 *
 * Where the page goes beyond what R prints (each said on screen):
 *   - metahet's weighted median is the root of a smoothed equation (logistic with scale 0.0001 in the unit of the
 *     effect) found by uniroot() at its default tolerance (0.00012, also absolute). On the usual scales that is
 *     harmless; for effects in small units Qm, Hm, Im2 and tau2_m are off. The page takes the weighted median
 *     itself, which is the limit of R's equation as the smoothing goes to 0 (the midpoint when the weights balance
 *     over a whole gap between two studies).
 *   - tau2_r and tau2_m come from uniroot() at the same absolute tolerance of 0.00012, whatever the size of tau2,
 *     and tau2_m is searched only up to a bound that can lie below the solution (R then prints 0). The page solves
 *     the same equations to full precision. R also writes pi as 3.14159.
 *   - R's p-values and intervals use 1,000 random resamples by default. The page uses 100,000 simulations for the
 *     p-values (with a stated simulation error) and, for the intervals, every one of the k^k possible resamples when
 *     there are at most 6 studies (no simulation error at all) and 10,000 seeded resamples otherwise.
 *   - measuresR() reproduces what metahet.base() prints, step by step (3.14159, the smoothed median, uniroot), so
 *     the page can say how far R's printed value is from the solution.
 *
 * Pure numerics are exported for Node (module.exports) and the browser (window.AlmRobustHet); the DOM panel mounts
 * only in a browser page that has #robusthet-mount.
 */
(function (global) {
  "use strict";

  var PI_R = 3.14159, UNIROOT_TOL = Math.pow(2.220446049250313e-16, 0.25);
  var ci = global.AlmTau2CI;
  if (!ci && typeof require === "function") { try { ci = require("./tau2-ci-panel.js"); } catch (e) { /* browser */ } }
  function fail(msg) { var e = new Error(msg); e.refusal = true; throw e; }
  function check(yi, vi) {
    if (!yi || !vi || yi.length !== vi.length) fail("Estimates and variances must have the same length.");
    if (yi.length < 2) fail("At least 2 studies are needed.");
    for (var i = 0; i < yi.length; i++) {
      if (!isFinite(yi[i])) fail("Study " + (i + 1) + ": the estimate is not a finite number.");
      if (!(vi[i] > 0) || !isFinite(vi[i])) fail("Study " + (i + 1) + ": the variance must be a positive, finite number.");
    }
  }

  // ---------------------------------------------------------------- exact measures
  /* Root of f(t) = sum sqrt(a_i + c_i t) - C on t >= 0 (a_i > 0 or c_i > 0, c_i >= 0). f is increasing and concave, so
   * Newton's method started at 0 moves up to the root without ever passing it; 0 when f(0) >= 0. */
  function concaveRoot(a, c, C) {
    var n = a.length, i, f0 = -C;
    for (i = 0; i < n; i++) f0 += Math.sqrt(a[i]);
    if (!(f0 < 0)) return 0;
    var t = 0;
    for (var it = 0; it < 500; it++) {
      var f = -C, d = 0;
      for (i = 0; i < n; i++) { var s = Math.sqrt(a[i] + c[i] * t); f += s; if (c[i] > 0) d += s > 0 ? c[i] / (2 * s) : Infinity; }
      if (!(f < 0) || !(d > 0)) break;
      var step = isFinite(d) ? -f / d : 0, next;
      if (!isFinite(d)) {                                   // a_i = 0 at t = 0: f behaves like sqrt(t); start from the bound of that term
        var sc = 0; for (i = 0; i < n; i++) sc += Math.sqrt(c[i]);
        next = Math.pow(-f0 / sc, 2) * 1e-6;
      } else next = t + step;
      if (!(next > t)) break;
      t = next;
    }
    return t;
  }
  function weightedMedian(y, w) {
    var n = y.length, idx = [], i, W = 0;
    for (i = 0; i < n; i++) { idx.push(i); W += w[i]; }
    idx.sort(function (p, q) { return y[p] - y[q]; });
    var cum = 0, half = W / 2, tol = 1e-12 * W;
    for (i = 0; i < n; i++) {
      cum += w[idx[i]];
      if (Math.abs(cum - half) <= tol && i < n - 1) return { median: (y[idx[i]] + y[idx[i + 1]]) / 2, lower: y[idx[i]], upper: y[idx[i + 1]] };
      if (cum > half) return { median: y[idx[i]], lower: y[idx[i]], upper: y[idx[i]] };
    }
    return { median: y[idx[n - 1]], lower: y[idx[n - 1]], upper: y[idx[n - 1]] };
  }
  function measuresCore(y, v, pi, wantTau) {
    var n = y.length, i, W = 0, S2 = 0, sy = 0, w = new Array(n);
    for (i = 0; i < n; i++) { w[i] = 1 / v[i]; W += w[i]; S2 += w[i] * w[i]; sy += w[i] * y[i]; }
    var mean = sy / W, Q = 0, Qr = 0;
    for (i = 0; i < n; i++) { var dv = y[i] - mean; Q += w[i] * dv * dv; Qr += Math.sqrt(w[i]) * Math.abs(dv); }
    var med = weightedMedian(y, w), Qm = 0;
    for (i = 0; i < n; i++) Qm += Math.sqrt(w[i]) * Math.abs(y[i] - med.median);
    var out = { k: n, mean: mean, median: med.median, medianLower: med.lower, medianUpper: med.upper,
      Q: Q, H: Math.sqrt(Q / (n - 1)), I2: (Q - n + 1) / Q, tau2DL: Math.max(0, (Q - n + 1) / (W - S2 / W)),
      Qr: Qr, Hr: Math.sqrt(pi * Qr * Qr / (2 * n * (n - 1))), Ir2: (Qr * Qr - 2 * n * (n - 1) / pi) / (Qr * Qr),
      Qm: Qm, Hm: Math.sqrt(pi / 2) * Qm / n, Im2: (Qm * Qm - 2 * n * n / pi) / (Qm * Qm) };
    if (wantTau !== false) {
      var a = new Array(n), c = new Array(n), ones = new Array(n);
      for (i = 0; i < n; i++) { a[i] = Math.max(0, 1 - w[i] / W); c[i] = Math.max(0, w[i] - 2 * w[i] * w[i] / W + w[i] * S2 / (W * W)); ones[i] = 1; }
      out.tau2r = concaveRoot(a, c, Qr * Math.sqrt(pi / 2));
      out.tau2m = concaveRoot(ones, w, Qm * Math.sqrt(pi / 2));
    }
    return out;
  }
  function measures(yi, vi) { check(yi, vi); return measuresCore(yi, vi, Math.PI); }

  // ---------------------------------------------------------------- what altmeta::metahet.base() prints
  function measuresR(yi, vi) {
    check(yi, vi);
    if (!ci) fail("The root finder of tau2-ci-panel.js is not loaded.");
    var n = yi.length, i, W = 0, S2 = 0, sy = 0, w = new Array(n), pi = PI_R, notes = [];
    for (i = 0; i < n; i++) { w[i] = 1 / vi[i]; W += w[i]; S2 += w[i] * w[i]; sy += w[i] * yi[i]; }
    var mean = sy / W, Q = 0, Qr = 0;
    for (i = 0; i < n; i++) { var dv = yi[i] - mean; Q += w[i] * dv * dv; Qr += Math.sqrt(w[i]) * Math.abs(dv); }
    var fr = function (t) { var s = 0; for (var j = 0; j < n; j++) s += Math.sqrt(1 - w[j] / W + t * (w[j] - 2 * w[j] * w[j] / W + w[j] * S2 / (W * W))); return s - Qr * Math.sqrt(pi / 2); };
    var sc = 0; for (i = 0; i < n; i++) sc += Math.sqrt(w[i] - 2 * w[i] * w[i] / W + w[i] * S2 / (W * W));
    var tauUpp = Qr * Math.sqrt(pi / 2) / sc, t2upp = tauUpp * tauUpp, tau2r;
    if (fr(0) * fr(t2upp) > 0) tau2r = 0; else { tau2r = ci.uniroot(fr, 0, t2upp, UNIROOT_TOL); if (tau2r === null) tau2r = NaN; }
    var expit = function (x) { return x >= 0 ? 1 / (1 + Math.exp(-x / 0.0001)) : Math.exp(x / 0.0001) / (1 + Math.exp(x / 0.0001)); };
    var psi = function (x) { var s = 0; for (var j = 0; j < n; j++) s += w[j] * (expit(x - yi[j]) - 0.5); return s; };
    var lo = Math.min.apply(null, yi) - 0.001, hi = Math.max.apply(null, yi) + 0.001, med = ci.uniroot(psi, lo, hi, UNIROOT_TOL);
    if (med === null) { med = NaN; notes.push("uniroot() stops with an error in the weighted median."); }
    var Qm = 0; for (i = 0; i < n; i++) Qm += Math.sqrt(w[i]) * Math.abs(yi[i] - med);
    var fm = function (t) { var s = 0; for (var j = 0; j < n; j++) s += Math.sqrt(1 + w[j] * t); return s - Qm * Math.sqrt(pi / 2); };
    var sinv = 0; for (i = 0; i < n; i++) sinv += 1 / w[i];
    var mUpp = Math.max(sinv * (Qm * Qm / n * 2 / pi - 1), 0.01), tau2m;
    if (!isFinite(Qm)) tau2m = NaN;
    else if (fm(0) * fm(mUpp) > 0) tau2m = 0; else { tau2m = ci.uniroot(fm, 0, mUpp, UNIROOT_TOL); if (tau2m === null) tau2m = NaN; }
    return { k: n, mean: mean, median: med, Q: Q, H: Math.sqrt(Q / (n - 1)), I2: (Q - n + 1) / Q, tau2DL: Math.max(0, (Q - n + 1) / (W - S2 / W)),
      Qr: Qr, Hr: Math.sqrt(pi * Qr * Qr / (2 * n * (n - 1))), Ir2: (Qr * Qr - 2 * n * (n - 1) / pi) / (Qr * Qr), tau2r: tau2r,
      Qm: Qm, Hm: Math.sqrt(pi / 2) * Qm / n, Im2: (Qm * Qm - 2 * n * n / pi) / (Qm * Qm), tau2m: tau2m, tau2mBound: mUpp, notes: notes };
  }

  // ---------------------------------------------------------------- seeded random numbers
  function rng(seed) {                                      // xoshiro128**, seeded through splitmix32
    var s = new Uint32Array(4), z = (seed >>> 0) || 0x9e3779b9;
    for (var i = 0; i < 4; i++) { z = (z + 0x9e3779b9) >>> 0; var t = z ^ (z >>> 16); t = Math.imul(t, 0x21f0aaad); t ^= t >>> 15; t = Math.imul(t, 0x735a2d97); t ^= t >>> 15; s[i] = t >>> 0; }
    function next() {
      var r = Math.imul(s[1], 5); r = ((r << 7) | (r >>> 25)) >>> 0; r = Math.imul(r, 9) >>> 0;
      var t2 = s[1] << 9; s[2] ^= s[0]; s[3] ^= s[1]; s[1] ^= s[2]; s[0] ^= s[3]; s[2] ^= t2; s[3] = ((s[3] << 11) | (s[3] >>> 21)) >>> 0;
      return r;
    }
    var spare = null;
    var api = {
      unif: function () { return ((next() >>> 5) * 67108864 + (next() >>> 6)) / 9007199254740992; },
      normal: function () {
        if (spare !== null) { var v = spare; spare = null; return v; }
        var u, v2, q;
        do { u = 2 * api.unif() - 1; v2 = 2 * api.unif() - 1; q = u * u + v2 * v2; } while (q >= 1 || q === 0);
        var f = Math.sqrt(-2 * Math.log(q) / q); spare = v2 * f; return u * f;
      },
      int: function (n) { return Math.floor(api.unif() * n); }
    };
    return api;
  }

  // ---------------------------------------------------------------- p-values
  function pValues(yi, vi, o) {
    check(yi, vi);
    o = Object.assign({ B: 100000, seed: 20261216 }, o || {});
    if (!(o.B >= 100 && o.B <= 5e6 && Math.floor(o.B) === o.B)) fail("The number of simulations must be a whole number from 100 to 5,000,000.");
    var obs = measuresCore(yi, vi, Math.PI, false), n = yi.length, sd = vi.map(Math.sqrt), g = rng(o.seed), y = new Array(n), cQ = 0, cR = 0, cM = 0;
    for (var b = 0; b < o.B; b++) {
      for (var i = 0; i < n; i++) y[i] = obs.mean + sd[i] * g.normal();
      var s = measuresCore(y, vi, Math.PI, false);
      if (s.Q > obs.Q) cQ++; if (s.Qr > obs.Qr) cR++; if (s.Qm > obs.Qm) cM++;
    }
    var p = function (c) { return (c + 1) / (o.B + 1); }, se = function (c) { var q = p(c); return Math.sqrt(q * (1 - q) / o.B); };
    return { B: o.B, seed: o.seed, pQtheory: pchisqUpper(obs.Q, n - 1), pQ: p(cQ), pQr: p(cR), pQm: p(cM), seQ: se(cQ), seQr: se(cR), seQm: se(cM) };
  }
  // chi-square distribution function by the regularised incomplete gamma function (series / continued fraction)
  function lgamma(x) {
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5], y = x, t = x + 5.5, s = 1.000000000190015;
    t -= (x + 0.5) * Math.log(t); for (var j = 0; j < 6; j++) s += c[j] / ++y; return -t + Math.log(2.5066282746310005 * s / x);
  }
  function lgammaExact(a) {                                 // half-integers and integers exactly (a = df/2)
    var twice = Math.round(2 * a); if (Math.abs(2 * a - twice) > 1e-12 || twice < 1) return lgamma(a);
    var s = twice % 2 ? 0.5 * Math.log(Math.PI) : 0, x = twice % 2 ? 0.5 : 1;
    while (x < a - 1e-9) { s += Math.log(x); x += 1; }
    return s;
  }
  function pchisqUpper(q, df) {                             // P(chi-square(df) > q), accurate in the far tail
    if (!(q > 0)) return 1;
    var a = df / 2, x = q / 2, lg = lgammaExact(a), i;
    if (x < a + 1) { var sum = 1 / a, term = sum, ap = a; for (i = 0; i < 5000; i++) { ap += 1; term *= x / ap; sum += term; if (Math.abs(term) < Math.abs(sum) * 1e-17) break; } return 1 - sum * Math.exp(-x + a * Math.log(x) - lg); }
    var b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (i = 1; i < 5000; i++) { var an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break; }
    return Math.exp(-x + a * Math.log(x) - lg) * h;
  }

  // ---------------------------------------------------------------- bootstrap intervals
  var KEYS = ["Q", "tau2DL", "H", "I2", "Qr", "tau2r", "Hr", "Ir2", "Qm", "tau2m", "Hm", "Im2"];
  function quantile7(sorted, p) {                           // R's quantile(type = 7) on a sorted array
    var n = sorted.length, index = (n - 1) * p, lo = Math.floor(index), hi = Math.ceil(index), qs = sorted[lo];
    if (index > lo && sorted[hi] !== qs) { var h = index - lo; qs = (1 - h) * qs + h * sorted[hi]; }
    return qs;
  }
  function bootstrap(yi, vi, o) {
    check(yi, vi);
    o = Object.assign({ B: 10000, seed: 20261216, level: 0.95, exactUpTo: 6 }, o || {});
    if (!(o.level > 0 && o.level < 1)) fail("The confidence level must be between 0 and 1.");
    if (!(o.B >= 100 && o.B <= 1e6 && Math.floor(o.B) === o.B)) fail("The number of resamples must be a whole number from 100 to 1,000,000.");
    var n = yi.length, exact = n <= o.exactUpTo, total = exact ? Math.pow(n, n) : o.B, store = {}, y = new Array(n), v = new Array(n), i, b;
    KEYS.forEach(function (k) { store[k] = new Float64Array(total); });
    function one(pick) { for (i = 0; i < n; i++) { y[i] = yi[pick[i]]; v[i] = vi[pick[i]]; } var m = measuresCore(y, v, Math.PI); KEYS.forEach(function (k) { store[k][b] = m[k]; }); }
    var pick = new Array(n);
    if (exact) {
      for (i = 0; i < n; i++) pick[i] = 0;
      for (b = 0; b < total; b++) { one(pick); for (i = 0; i < n; i++) { if (++pick[i] < n) break; pick[i] = 0; } }
    } else {
      var g = rng(o.seed);
      for (b = 0; b < total; b++) { for (i = 0; i < n; i++) pick[i] = g.int(n); one(pick); }
    }
    var out = { exact: exact, resamples: total, level: o.level, seed: exact ? null : o.seed, intervals: {} }, a = (1 - o.level) / 2;
    KEYS.forEach(function (k) {
      var arr = Array.prototype.slice.call(store[k]), nan = arr.some(function (x) { return x !== x; });
      if (nan) { out.intervals[k] = { lower: NaN, upper: NaN }; return; }
      arr.sort(function (p, q) { return p - q; });
      out.intervals[k] = { lower: quantile7(arr, a), upper: quantile7(arr, 1 - a) };
    });
    return out;
  }

  // ---------------------------------------------------------------- everything for the panel
  function compute(studies, o) {
    if (!ci) fail("The helper file tau2-ci-panel.js is not loaded.");
    var d = ci.prep(studies);
    o = Object.assign({ level: 0.95, seed: 20261216, simulations: 100000, resamples: 10000 }, o || {});
    var m = measures(d.yi, d.vi), r = measuresR(d.yi, d.vi), p = pValues(d.yi, d.vi, { B: o.simulations, seed: o.seed }), bs = bootstrap(d.yi, d.vi, { B: o.resamples, seed: o.seed + 1, level: o.level });
    var notes = [], rel = function (x, y) { return x === y ? 0 : Math.abs(x - y) / Math.max(Math.abs(x), Math.abs(y), 1e-300); };
    if (m.medianLower !== m.medianUpper) notes.push("The weights balance over the whole gap from " + m.medianLower + " to " + m.medianUpper + ", so every point in it is a weighted median; the midpoint is used. R's search can stop anywhere in the gap.");
    var differs = ["Qm", "Hm", "Im2", "tau2r", "tau2m"].filter(function (k) { return !(rel(m[k], r[k]) <= 1e-3) && !(Math.abs(m[k] - r[k]) <= 5e-7); });
    if (differs.length) notes.push("For these data altmeta's metahet() prints values that differ from the solution of its own equations by more than 1 in 1,000: " + differs.map(function (k) { return LABEL[k] + " " + fmt(r[k]) + " (here " + fmt(m[k]) + ")"; }).join("; ") + ". The cause is its fixed search tolerance of 0.00012 and smoothing scale of 0.0001, which do not follow the unit of the effect" + (r.tau2m === 0 && m.tau2m > 0 ? ", and for τ²m a search bound that lies below the solution" : "") + ".");
    if (m.I2 < 0 || m.Ir2 < 0 || m.Im2 < 0) notes.push("A negative I² (or robust I²) means less spread than expected by chance; it is shown as R prints it, read it as 0.");
    return { k: m.k, yi: d.yi, vi: d.vi, measures: m, r: r, p: p, boot: bs, notes: notes, options: o };
  }
  var LABEL = { Q: "Q", tau2DL: "τ² (DL)", H: "H", I2: "I²", Qr: "Qr", tau2r: "τ²r", Hr: "Hr", Ir2: "Ir²", Qm: "Qm", tau2m: "τ²m", Hm: "Hm", Im2: "Im²" };
  function fmt(x) {
    if (x == null || x !== x) return "NA";
    if (!isFinite(x)) return x > 0 ? "Inf" : "-Inf";
    if (x === 0) return "0";
    var a = Math.abs(x);
    return a >= 1e5 || a < 1e-4 ? x.toExponential(3) : String(Number(x.toPrecision(5)));
  }
  function r17(x) { return String(Number(x.toPrecision(17))); }
  function rScript(res) {
    return "# Robust heterogeneity measures, as on the page\nlibrary(altmeta)\ny <- c(" + res.yi.map(r17).join(", ") + ")\ns2 <- c(" + res.vi.map(r17).join(", ") + ")\n"
      + "set.seed(" + res.options.seed + ")\nmetahet(y, s2, n.resam = 1000)   # p-values and intervals are random; more resamples give steadier values\n"
      + "# metahet() finds the weighted median, tau2.r and tau2.m with uniroot() at its default tolerance (about 0.00012,\n# absolute): on effects in small units the printed Qm, Hm, Im2, tau2.r and tau2.m are approximate.\n";
  }
  function num(x) { return x == null || x !== x ? "NA" : !isFinite(x) ? (x > 0 ? "Inf" : "-Inf") : String(x); }
  function toCSV(res) {
    var q = function (s) { return '"' + String(s).replace(/"/g, '""') + '"'; }, m = res.measures, bi = res.boot.intervals, p = res.p;
    var lines = ["measure,value,ci_lower,ci_upper,p_value,p_simulation_error,value_printed_by_altmeta"];
    KEYS.forEach(function (k) {
      var pv = k === "Q" ? p.pQ : k === "Qr" ? p.pQr : k === "Qm" ? p.pQm : null, se = k === "Q" ? p.seQ : k === "Qr" ? p.seQr : k === "Qm" ? p.seQm : null;
      lines.push([k, num(m[k]), num(bi[k].lower), num(bi[k].upper), pv === null ? "" : num(pv), se === null ? "" : num(se), num(res.r[k])].join(","));
    });
    lines.push(["p_Q_chi_square", num(p.pQtheory), "", "", "", "", ""].join(","));
    lines.push(["weighted_mean", num(m.mean), "", "", "", "", num(res.r.mean)].join(","));
    lines.push(["weighted_median", num(m.median), "", "", "", "", num(res.r.median)].join(","));
    lines.push(["interval_method", q(res.boot.exact ? "all " + res.boot.resamples + " possible resamples of the studies (exact percentile bootstrap)" : res.boot.resamples + " resamples of the studies, seed " + res.boot.seed), "", "", "", "", ""].join(","));
    lines.push(["p_value_method", q(p.B + " simulations under one common effect, seed " + p.seed), "", "", "", "", ""].join(","));
    lines.push(["confidence_level", num(res.boot.level), "", "", "", "", ""].join(","));
    res.notes.forEach(function (n2) { lines.push(["note", q(n2), "", "", "", "", ""].join(",")); });
    res.yi.forEach(function (y, i) { lines.push(["study " + (i + 1), r17(y), "", "", "", "", q("variance " + r17(res.vi[i]))].join(",")); });
    return lines.join("\n") + "\n";
  }

  var api = { measures: measures, measuresR: measuresR, pValues: pValues, bootstrap: bootstrap, compute: compute, rScript: rScript, toCSV: toCSV,
    KEYS: KEYS, LABEL: LABEL, _weightedMedian: weightedMedian, _concaveRoot: concaveRoot, _quantile7: quantile7, _pchisqUpper: pchisqUpper, _rng: rng };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmRobustHet = api;
  if (typeof document === "undefined") return;

  // ---------------------------------------------------------------- DOM panel
  function el(tag, text, attrs) {
    var n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function mount() {
    var host = document.getElementById("robusthet-mount");
    if (!host || host.dataset.ready) return;
    host.dataset.ready = "1";
    var sec = el("section", null, { "class": "robusthet-panel", "data-alm-noautosave": "", "aria-labelledby": "robusthet-title", style: "margin-top:1rem;border-top:1px solid var(--border,#ccc);padding-top:0.6rem" });
    sec.append(el("h3", "Heterogeneity measures less affected by outlying studies (Qr, Hr, Ir², Qm, Hm, Im²)", { id: "robusthet-title", style: "margin:0 0 0.3rem" }));
    sec.append(el("p", "Q squares each study's distance from the pooled estimate, so one outlying study can dominate it. Qr adds the absolute distances from the weighted mean and Qm from the weighted median (Lin, Chu and Hodges 2017; R: altmeta::metahet). Uses the studies of the last analysis run; the cards above are unchanged.", { "class": "hint" }));
    var lab = el("label"), sel = el("select", null, { id: "rh-level", "aria-label": "Confidence level of the bootstrap intervals" });
    lab.append(el("span", "Bootstrap interval ", { "class": "lbl" }));
    [["0.95", "95% (R's level)"], ["0.9", "90%"], ["0.99", "99%"]].forEach(function (o) { sel.append(el("option", o[1], { value: o[0] })); });
    lab.append(sel);
    var lab2 = el("label"), seed = el("input", null, { id: "rh-seed", type: "number", min: "1", max: "2147483646", step: "1", value: "20261216", "aria-label": "Seed of the simulations", style: "width:8rem" });
    lab2.append(el("span", " Seed ", { "class": "lbl" })); lab2.append(seed);
    var runBtn = el("button", "Compute robust heterogeneity measures", { type: "button", id: "rh-run" }), csvBtn = el("button", "Download robust measures CSV", { type: "button", id: "rh-csv" });
    csvBtn.disabled = true;
    sec.append(lab, lab2, document.createTextNode(" "), runBtn, document.createTextNode(" "), csvBtn);
    var status = el("div", "", { id: "rh-status", role: "status", "aria-live": "polite", "class": "hint" }), out = el("div", null, { id: "rh-out" });
    sec.append(status, out); host.append(sec);
    var last = null;
    function clear(msg) { last = null; out.replaceChildren(); csvBtn.disabled = true; status.textContent = msg || ""; }
    function current() {
      var stale = document.getElementById("analysis-stale");
      if (stale && !stale.hidden) return null;
      if (!window._almLastFE || !window._almLastFE()) return null;
      return window._almLastStudies ? window._almLastStudies() : null;
    }
    function cell(tr, text, key, value) { var td = el("td", text, { "data-key": key }); if (value !== undefined && value === value) td.setAttribute("data-value", String(value)); tr.append(td); return td; }
    function run() {
      var studies = current();
      if (!studies || studies.length < 2) { clear("Run the analysis first (at least 2 valid studies)."); return; }
      var sd = Number(seed.value);
      if (!(sd >= 1 && sd <= 2147483646 && Math.floor(sd) === sd)) { clear("The seed must be a whole number from 1 to 2147483646."); return; }
      var res;
      try { res = compute(studies, { level: Number(sel.value), seed: sd }); } catch (e) { clear("Could not compute: " + (e.message || e)); return; }
      last = res;
      var m = res.measures, bi = res.boot.intervals, p = res.p, pct = Math.round(res.boot.level * 100);
      var wrap = el("div", null, { style: "overflow-x:auto", role: "region", tabindex: "0", "aria-label": "Robust heterogeneity measures" });
      var table = el("table", null, { "class": "rh-table", id: "rh-table" });
      table.append(el("caption", "Heterogeneity measures for " + res.k + " studies, each with a " + pct + "% percentile bootstrap interval; p-values of Q, Qr and Qm under one common effect."));
      var hr = el("tr"); ["Based on", "Statistic", "p-value (simulation error)", "τ²", "H", "I²"].forEach(function (h) { hr.append(el("th", h, { scope: "col" })); });
      var thead = el("thead"); thead.append(hr); table.append(thead);
      var tb = el("tbody", null, { id: "rh-body" });
      var pf = function (x) { return x < 1e-4 ? "< 0.0001" : x.toFixed(4); };
      var withCi = function (k) { return fmt(m[k]) + " (" + fmt(bi[k].lower) + " to " + fmt(bi[k].upper) + ")"; };
      [["Squared distances from the weighted mean (conventional)", "Q", "tau2DL", "H", "I2", p.pQ, p.seQ], ["Absolute distances from the weighted mean", "Qr", "tau2r", "Hr", "Ir2", p.pQr, p.seQr], ["Absolute distances from the weighted median", "Qm", "tau2m", "Hm", "Im2", p.pQm, p.seQm]].forEach(function (r) {
        var tr = el("tr", null, { "data-stat": r[1] });
        tr.append(el("th", r[0], { scope: "row" }));
        [r[1]].forEach(function (k) { var td = cell(tr, LABEL[k] + " = " + withCi(k), k, m[k]); td.setAttribute("data-lower", String(bi[k].lower)); td.setAttribute("data-upper", String(bi[k].upper)); });
        cell(tr, pf(r[5]) + " (± " + Number(r[6].toPrecision(2)) + ")" + (r[1] === "Q" ? "; chi-square " + (p.pQtheory < 1e-4 ? p.pQtheory.toExponential(2) : p.pQtheory.toFixed(4)) : ""), "p" + r[1], r[5]);
        [r[2], r[3], r[4]].forEach(function (k) { var td = cell(tr, withCi(k), k, m[k]); td.setAttribute("data-lower", String(bi[k].lower)); td.setAttribute("data-upper", String(bi[k].upper)); });
        tb.append(tr);
      });
      table.append(tb); wrap.append(table);
      var how = el("p", (res.boot.exact ? "Intervals: all " + res.boot.resamples.toLocaleString("en-GB") + " possible resamples of the " + res.k + " studies were evaluated, so the percentile intervals carry no simulation error." : "Intervals: " + res.boot.resamples.toLocaleString("en-GB") + " resamples of the studies (seed " + res.boot.seed + "); R's default is 1,000.")
        + " p-values: " + p.B.toLocaleString("en-GB") + " simulations (seed " + p.seed + "); R's default is 1,000. Weighted mean " + fmt(m.mean) + ", weighted median " + fmt(m.median) + ".", { "class": "hint", id: "rh-how" });
      how.setAttribute("data-exact", res.boot.exact ? "1" : "0"); how.setAttribute("data-median", String(m.median));
      var notes = el("p", res.notes.join(" "), { "class": "hint", id: "rh-notes" }); notes.hidden = !res.notes.length;
      var det = el("details"), pre = el("pre", rScript(res), { id: "rh-rcall" });
      det.append(el("summary", "R call"), pre);
      out.replaceChildren(wrap, how, notes, det);
      csvBtn.disabled = false;
      status.textContent = "Robust heterogeneity measures computed for " + res.k + " studies.";
    }
    runBtn.addEventListener("click", function () { status.textContent = "Computing…"; setTimeout(run, 0); });
    csvBtn.addEventListener("click", function () {
      if (!last) return;
      var blob = new Blob([toCSV(last)], { type: "text/csv" });
      var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "robust-heterogeneity-measures.csv";
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    });
    // Results belong to the inputs they were computed from: any change clears them.
    [sel, seed].forEach(function (c) { ["input", "change"].forEach(function (t) { c.addEventListener(t, function () { clear(); }); }); });
    ["input", "change"].forEach(function (type) {
      document.addEventListener(type, function (e) { if (e.target && e.target.id && /^f-/.test(e.target.id)) clear(); }, true);
    });
    var stats = document.getElementById("stats-wrap");
    if (stats && window.MutationObserver) new MutationObserver(function () { clear(); }).observe(stats, { childList: true, subtree: true, characterData: true });
    window.__almRobustHetLast = function () { return last; };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})(typeof window !== "undefined" ? window : globalThis);
