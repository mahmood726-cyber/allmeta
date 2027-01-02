/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metafor 5.2-1 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* effect-size-converter/correlation-escalc.js -- B8: correlation-type measures of metafor::escalc that the page lacked.
 *
 *   2x2 table (ai bi / ci di; rows = groups, columns = outcome yes / no):
 *     PHI, ZPHI   phi coefficient (and its r-to-z)           vtype ST, LS, CS
 *     YUQ, YUY    Yule's Q and Yule's Y                      (one variance)
 *     RTET, ZTET  tetrachoric correlation (and its r-to-z)   maximum likelihood, iterative
 *   Two groups on a continuous outcome (means/SDs, a t statistic, or d):
 *     RPB, ZPB    point-biserial correlation                 vtype LS (= ST), CS
 *     RBIS, ZBIS  biserial correlation
 *   Correlations:
 *     UCOR        bias-corrected (Olkin-Pratt) correlation   vtype LS, UB
 *     PCOR, ZPCOR partial correlation from a regression t test (or the partial r), with mi predictors
 *     SPCOR, ZSPCOR semi-partial correlation from a regression t test (or the semi-partial r) and the model R^2
 *   (vtype "AV" averages over studies; for a single study it equals LS, so the panel does not offer it.)
 *
 * Formulas follow metafor 4.8-0 escalc line by line (same operation order where it matters).
 * Zero cells: escalc's add / to arguments are honoured (defaults add = 0 for PHI, ZPHI, RTET, ZTET and 1/2 otherwise,
 * to = "only0"; for one table "if0all" is the same as "only0").
 *
 * RTET: escalc maximises the bivariate-normal likelihood with optimize() then optim() (Nelder-Mead) and takes the
 * variance from optim's finite-difference Hessian. The model is saturated (3 parameters, 3 free cell probabilities), so
 * the maximum is exact: thresholds qnorm(margins) and rho solving Phi2(h, k; rho) = ai / ni. This file solves that
 * equation to machine precision (Genz's bivariate normal algorithm, Newton + bisection) and takes vi from the exact
 * information matrix. escalc's Nelder-Mead answer is therefore only close to it (see tests for the stated tolerance).
 *
 * UCOR uses the Gauss hypergeometric 2F1 (escalc calls gsl::hyperg_2F1): power series where it converges quickly,
 * otherwise adaptive Gauss-Kronrod quadrature of a smooth transform of Euler's integral.
 *
 * Refusals: whatever escalc stops on, whatever it scores NA / NaN / Inf, a zero or negative variance (no Wald interval),
 * and RTET tables where escalc's answer is a boundary value (+-1) or a clipped one (|rho| > 0.9999).
 */
(function () {
  "use strict";
  var Z95 = 1.959963984540054;   // qnorm(0.975)

  var LABELS = {
    ai: "Group 1, outcome yes (ai)", bi: "Group 1, outcome no (bi)", ci: "Group 2, outcome yes (ci)", di: "Group 2, outcome no (di)",
    m1i: "Group 1 mean (m1i)", m2i: "Group 2 mean (m2i)", sd1i: "Group 1 SD (sd1i)", sd2i: "Group 2 SD (sd2i)",
    n1i: "Group 1 size (n1i)", n2i: "Group 2 size (n2i)", ti: "t statistic (ti)", dsmd: "Standardized mean difference d (di)",
    ri: "Correlation (ri)", ni: "Sample size (ni)", mi: "Number of predictors in the model (mi)", r2i: "Model R² (r2i)"
  };
  var TAB = ["ai", "bi", "ci", "di"];
  var GRP = { means: ["m1i", "m2i", "sd1i", "sd2i", "n1i", "n2i"], t: ["ti", "n1i", "n2i"], d: ["dsmd", "n1i", "n2i"] };
  var MEASURES = {
    PHI:    { label: "Phi coefficient (2x2 table)", kind: "tab", vtypes: ["ST", "LS", "CS"], add: 0 },
    ZPHI:   { label: "Phi coefficient, r-to-z transformed", kind: "tab", vtypes: ["ST", "LS", "CS"], add: 0 },
    YUQ:    { label: "Yule's Q (2x2 table)", kind: "tab", vtypes: ["LS"], add: 0.5 },
    YUY:    { label: "Yule's Y (2x2 table)", kind: "tab", vtypes: ["LS"], add: 0.5 },
    RTET:   { label: "Tetrachoric correlation (2x2 table, maximum likelihood)", kind: "tab", vtypes: ["LS"], add: 0 },
    ZTET:   { label: "Tetrachoric correlation, r-to-z transformed", kind: "tab", vtypes: ["LS"], add: 0 },
    RPB:    { label: "Point-biserial correlation (two groups)", kind: "grp", vtypes: ["LS", "ST", "CS"] },
    ZPB:    { label: "Point-biserial correlation, r-to-z transformed", kind: "grp", vtypes: ["LS", "ST", "CS"] },
    RBIS:   { label: "Biserial correlation (two groups)", kind: "grp", vtypes: ["LS"] },
    ZBIS:   { label: "Biserial correlation, r-to-z transformed", kind: "grp", vtypes: ["LS"] },
    UCOR:   { label: "Bias-corrected correlation (Olkin-Pratt)", kind: "cor", vtypes: ["LS", "UB"] },
    PCOR:   { label: "Partial correlation (regression t test)", kind: "pcor", vtypes: ["LS"] },
    ZPCOR:  { label: "Partial correlation, r-to-z transformed", kind: "pcor", vtypes: ["LS"] },
    SPCOR:  { label: "Semi-partial correlation (regression t test, model R²)", kind: "spcor", vtypes: ["LS"] },
    ZSPCOR: { label: "Semi-partial correlation, r-to-z transformed", kind: "spcor", vtypes: ["LS"] }
  };
  // Raw-scale measures bounded by -1 and 1, with the advice shown when a Wald limit leaves that range.
  var ZADV = function (z) { return "Use " + z + " and back-transform its limits with tanh for an interval inside the range."; };
  var RANGE_ALT = { PHI: ZADV("ZPHI"), RTET: ZADV("ZTET"), RPB: ZADV("ZPB"), PCOR: ZADV("ZPCOR"), SPCOR: ZADV("ZSPCOR"),
    UCOR: "Use ZCOR (in \"From study data\") and back-transform its limits with tanh for an interval inside the range.", YUQ: "", YUY: "" };
  var SOURCES = { tab: ["table"], grp: ["means", "t", "d"], cor: ["r", "t"], pcor: ["t", "r"], spcor: ["t", "r"] };
  var SOURCE_LABELS = { table: "2x2 counts", means: "Means, SDs and group sizes", t: "t statistic", d: "Standardized mean difference d", r: "Correlation" };

  function refuse(msg) { var e = new RangeError(msg); e.ceRefusal = true; throw e; }
  function fieldsOf(measure, source) {
    var M = MEASURES[measure]; if (!M) return [];
    var s = source || SOURCES[M.kind][0];
    if (M.kind === "tab") return TAB;
    if (M.kind === "grp") return GRP[s] || [];
    if (M.kind === "cor") return s === "t" ? ["ti", "ni"] : ["ri", "ni"];
    var base = s === "t" ? ["ti", "mi", "ni"] : ["ri", "mi", "ni"];
    return M.kind === "spcor" ? base.concat(["r2i"]) : base;
  }

  // ---------- normal distribution ----------
  var SQ2PI = Math.sqrt(2 * Math.PI);
  function dnorm(x) { return Math.exp(-x * x / 2) / SQ2PI; }
  // Standard normal CDF: erf by its all-positive series for |x| / sqrt(2) <= 2.5, erfc by its continued fraction beyond.
  function pnorm(x) {
    if (x === Infinity) return 1; if (x === -Infinity) return 0;
    var t = Math.abs(x) / Math.SQRT2, erfc;
    if (t <= 2.5) {
      var term = t, sum = t, n = 0;
      while (term > sum * 1e-17) { n++; term *= 2 * t * t / (2 * n + 1); sum += term; }
      erfc = 1 - 2 / Math.sqrt(Math.PI) * Math.exp(-t * t) * sum;
    } else {   // modified Lentz
      var tiny = 1e-300, f = t, C = t, D = 0, k;
      for (k = 1; k < 500; k++) {
        var an = k / 2;
        D = t + an * D; D = D === 0 ? tiny : 1 / D;
        C = t + an / C; if (C === 0) C = tiny;
        var delta = C * D; f *= delta;
        if (Math.abs(delta - 1) < 1e-16) break;
      }
      erfc = Math.exp(-t * t) / Math.sqrt(Math.PI) / f;
    }
    return x >= 0 ? 1 - erfc / 2 : erfc / 2;
  }
  function qnorm(p) {
    var A = typeof window !== "undefined" ? window.AlmEffectAccuracy : null;
    if (!A || typeof A.qnorm !== "function") refuse("The normal quantile helper (shared/effect-size-accuracy.js) is not loaded.");
    return A.qnorm(p);
  }

  // Genz (2004) bvnu: P(X > dh, Y > dk) for a standard bivariate normal with correlation r (absolute error ~1e-15).
  var GL = [
    { w: [0.1713244923791705, 0.3607615730481384, 0.4679139345726904], x: [0.9324695142031522, 0.6612093864662647, 0.2386191860831970] },
    { w: [0.04717533638651177, 0.1069393259953183, 0.1600783285433464, 0.2031674267230659, 0.2334925365383547, 0.2491470458134029],
      x: [0.9815606342467191, 0.9041172563704750, 0.7699026741943050, 0.5873179542866171, 0.3678314989981802, 0.1252334085114692] },
    { w: [0.01761400713915212, 0.04060142980038694, 0.06267204833410906, 0.08327674157670475, 0.1019301198172404,
      0.1181945319615184, 0.1316886384491766, 0.1420961093183821, 0.1491729864726037, 0.1527533871307259],
      x: [0.9931285991850949, 0.9639719272779138, 0.9122344282513259, 0.8391169718222188, 0.7463319064601508,
      0.6360536807265150, 0.5108670019508271, 0.3737060887154196, 0.2277858511416451, 0.07652652113349733] }
  ];
  function bvnu(dh, dk, r) {
    if (dh === Infinity || dk === Infinity) return 0;
    if (dh === -Infinity) return dk === -Infinity ? 1 : pnorm(-dk);
    if (dk === -Infinity) return pnorm(-dh);
    if (r === 0) return pnorm(-dh) * pnorm(-dk);
    var tp = 2 * Math.PI, h = dh, k = dk, hk = h * k, bvn = 0, i, g = GL[Math.abs(r) < 0.3 ? 0 : Math.abs(r) < 0.75 ? 1 : 2];
    var xs = [], ws = [];
    for (i = 0; i < g.x.length; i++) { xs.push(1 - g.x[i]); ws.push(g.w[i]); }
    for (i = 0; i < g.x.length; i++) { xs.push(1 + g.x[i]); ws.push(g.w[i]); }
    if (Math.abs(r) < 0.925) {
      var hs = (h * h + k * k) / 2, asr = Math.asin(r) / 2;
      for (i = 0; i < xs.length; i++) { var sn = Math.sin(asr * xs[i]); bvn += ws[i] * Math.exp((sn * hk - hs) / (1 - sn * sn)); }
      bvn = bvn * asr / tp + pnorm(-h) * pnorm(-k);
    } else {
      if (r < 0) { k = -k; hk = -hk; }
      if (Math.abs(r) < 1) {
        var as = 1 - r * r, a = Math.sqrt(as), bs = (h - k) * (h - k), c = (4 - hk) / 8, d = (12 - hk) / 80;
        var asr2 = -(bs / as + hk) / 2;
        if (asr2 > -100) bvn = a * Math.exp(asr2) * (1 - c * (bs - as) * (1 - d * bs) / 3 + c * d * as * as);
        if (hk > -100) {
          var b = Math.sqrt(bs), sp = Math.sqrt(tp) * pnorm(-b / a);
          bvn = bvn - Math.exp(-hk / 2) * sp * b * (1 - c * bs * (1 - d * bs) / 3);
        }
        a = a / 2;
        var acc = 0;
        for (i = 0; i < xs.length; i++) {
          var xx = (a * xs[i]) * (a * xs[i]), asr3 = -(bs / xx + hk) / 2;
          if (!(asr3 > -100)) continue;
          var spp = 1 + c * xx * (1 + 5 * d * xx), rs = Math.sqrt(1 - xx);
          var ep = Math.exp(-(hk / 2) * xx / ((1 + rs) * (1 + rs))) / rs;
          acc += Math.exp(asr3) * (spp - ep) * ws[i];
        }
        bvn = (a * acc - bvn) / tp;
      }
      if (r > 0) bvn = bvn + pnorm(-Math.max(h, k));
      else if (h >= k) bvn = -bvn;
      else { var L = h < 0 ? pnorm(k) - pnorm(h) : pnorm(-h) - pnorm(-k); bvn = L - bvn; }
    }
    return Math.max(0, Math.min(1, bvn));
  }
  // P(X1 < x, X2 < y) and the bivariate normal density.
  function pbvn(x, y, r) { return bvnu(-x, -y, r); }
  function dbvn(x, y, r) { var s = 1 - r * r; return Math.exp(-(x * x - 2 * r * x * y + y * y) / (2 * s)) / (2 * Math.PI * Math.sqrt(s)); }

  // Tetrachoric correlation: exact ML for a 2x2 table with all cells positive.
  function tetrachoric(a, b, c, d) {
    var n = a + b + c + d;
    var row = qnorm((a + b) / n), col = qnorm((a + c) / n), target = a / n;
    // f(rho) = Phi2(col, row; rho) - target, increasing in rho; bracket [-1, 1].
    var lo = -1, hi = 1, rho = 0, i;
    var flo = Math.max(0, pnorm(col) + pnorm(row) - 1) - target, fhi = Math.min(pnorm(col), pnorm(row)) - target;
    if (!(flo < 0 && fhi > 0)) return null;
    // Start from Yule's Y-type cosine approximation.
    rho = Math.cos(Math.PI / (1 + Math.sqrt((a * d) / (b * c))));
    for (i = 0; i < 200; i++) {
      if (!(rho > lo && rho < hi)) rho = (lo + hi) / 2;
      var f = pbvn(col, row, rho) - target;
      if (f === 0) break;
      if (f < 0) lo = rho; else hi = rho;
      var step = f / dbvn(col, row, rho), next = rho - step;
      if (!(next > lo && next < hi) || !Number.isFinite(next)) next = (lo + hi) / 2;
      if (Math.abs(next - rho) < 1e-15 || hi - lo < 1e-15) { rho = next; break; }
      rho = next;
    }
    // Exact information matrix (observed = expected at the saturated MLE), parameters (rho, row cut, col cut).
    var s = Math.sqrt(1 - rho * rho), phi2 = dbvn(col, row, rho);
    var Fr = dnorm(row) * pnorm((col - rho * row) / s), Fc = dnorm(col) * pnorm((row - rho * col) / s);
    var J = [[phi2, Fr, Fc], [-phi2, dnorm(row) - Fr, -Fc], [-phi2, -Fr, dnorm(col) - Fc], [phi2, Fr - dnorm(row), Fc - dnorm(col)]];
    var cnt = [a, b, c, d], I = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (var j = 0; j < 4; j++) {
      var p = cnt[j] / n, wgt = n / p;
      for (var u = 0; u < 3; u++) for (var v = 0; v < 3; v++) I[u][v] += wgt * J[j][u] * J[j][v];
    }
    // (I^-1)[0][0] = cofactor / det
    var cof = I[1][1] * I[2][2] - I[1][2] * I[2][1];
    var det = I[0][0] * cof - I[0][1] * (I[1][0] * I[2][2] - I[1][2] * I[2][0]) + I[0][2] * (I[1][0] * I[2][1] - I[1][1] * I[2][0]);
    return { rho: rho, vi: cof / det };
  }

  // ---------- Gauss hypergeometric 2F1 for UCOR ----------
  function stirS(z) {
    var z2 = 1 / (z * z);
    return (1 / 12 + z2 * (-1 / 360 + z2 * (1 / 1260 + z2 * (-1 / 1680 + z2 * (1 / 1188 + z2 * (-691 / 360360)))))) / z;
  }
  // Gamma(x + 1/2) / Gamma(x), x > 0.
  function gammaRatioHalf(x) {
    var f = 1;
    while (x < 15) { f *= x / (x + 0.5); x += 1; }
    return f * Math.sqrt(x) * Math.exp(x * Math.log1p(0.5 / x) - 0.5 + stirS(x + 0.5) - stirS(x));
  }
  var XGK = [0.991455371120812639, 0.949107912342758525, 0.864864423359769073, 0.741531185599394440,
    0.586087235467691130, 0.405845151377397167, 0.207784955007898468, 0];
  var WGK = [0.022935322010529225, 0.063092092629978553, 0.104790010322250184, 0.140653259715525919,
    0.169004726639267903, 0.190350578064785410, 0.204432940075298892, 0.209482141084727828];
  var WG = [0.129484966168869693, 0.279705391489276668, 0.381830050505118945, 0.417959183673469388];
  function gk15(f, a, b) {
    var c = (a + b) / 2, h = (b - a) / 2, fc = f(c), k = fc * WGK[7], g = fc * WG[3];
    for (var j = 0; j < 7; j++) {
      var dx = h * XGK[j], s = f(c - dx) + f(c + dx);
      k += WGK[j] * s;
      if (j % 2 === 1) g += WG[(j - 1) / 2] * s;
    }
    return { v: k * h, e: Math.abs((k - g) * h) };
  }
  // Adaptive Gauss-Kronrod with an evaluation budget: a sharply peaked integrand must never stall the page.
  // Returns NaN if the budget runs out (callers refuse); the series below handles the peaked (large c) cases.
  function integrate(f, a, b) {
    var total = gk15(f, a, b), tol = 1e-15, calls = 1, BUDGET = 20000, failed = false;
    function rec(lo, hi, depth) {
      if (failed) return NaN;
      if (calls + 2 > BUDGET) { failed = true; return NaN; }
      var m = (lo + hi) / 2, L = gk15(f, lo, m), R = gk15(f, m, hi);
      calls += 2;
      if (depth > 40 || L.e + R.e <= Math.max(tol * Math.abs(total.v), 1e-300)) return L.v + R.v;
      return rec(lo, m, depth + 1) + rec(m, hi, depth + 1);
    }
    var v = rec(a, b, 0);
    return failed ? NaN : v;
  }
  // Power series of 2F1(a, b; c; x), 0 <= x < 1, for (a, b) = (1/2, 1/2) or (1, 1) with c > a + b - 1, where every
  // term ratio (a+k)(b+k)x / ((c+k)(k+1)) is below x; so the tail after a term t is at most t x / (1 - x), a rigorous
  // stopping rule. For large c (large ni) the terms fall like x^k k! / (c)_k and the series ends in a few terms even
  // with x near 1; null if it would need more than 20000 terms (small c with x near 1: use the integral instead).
  function hypSeries(a, b, c, x) {
    if (!(x < 1)) return null;
    var term = 1, sum = 1, bound = x / (1 - x);
    for (var k = 0; k < 20000; k++) {
      term *= (a + k) * (b + k) / ((c + k) * (k + 1)) * x;
      sum += term;
      if (term * bound <= 1e-17 * sum) return sum;
    }
    return null;
  }
  // 2F1(1/2, 1/2; c; 1 - y) for c > 1, 0 <= y <= 1 (y = r^2 so that 1 - x is exact).
  function hypHalf(c, y) {
    var x = 1 - y, s = hypSeries(0.5, 0.5, c, x);
    if (s !== null) return s;
    // Gauss: 2F1(1/2, 1/2; c; 1) = Gamma(c) Gamma(c - 1) / Gamma(c - 1/2)^2 (r = 0; the integrand is sharply peaked for large c).
    // Also when 1 - y rounds to 1 (|r| < 1e-8): the neglected term is O(y) relative, below double precision.
    if (x === 1) return gammaRatioHalf(c - 0.5) / gammaRatioHalf(c - 1);
    // 2 Gamma(c) / (sqrt(pi) Gamma(c - 1/2)) * int_0^(pi/2) cos^(2c-2)(t) / sqrt(cos^2 t + y sin^2 t) dt
    var I = integrate(function (t) { var co = Math.cos(t), si = Math.sin(t); return Math.pow(co, 2 * c - 2) / Math.sqrt(co * co + y * si * si); }, 0, Math.PI / 2);
    return 2 * gammaRatioHalf(c - 0.5) / Math.sqrt(Math.PI) * I;
  }
  // 2F1(1, 1; c; 1 - y) for c > 2, 0 <= y <= 1.
  function hypOne(c, y) {
    var x = 1 - y, s = hypSeries(1, 1, c, x);
    if (s !== null) return s;
    // Gauss: 2F1(1, 1; c; 1) = (c - 1) / (c - 2). Also when 1 - y rounds to 1 and c > 50: the neglected term is
    // O(y) relative (finite derivative for c > 3), below double precision; for small c the integral is smooth.
    if (y === 0 || (x === 1 && c > 50)) return (c - 1) / (c - 2);
    // (c - 1) * int_0^1 2 s^(2c-3) / (y + x s^2) ds
    return (c - 1) * integrate(function (u) { return 2 * Math.pow(u, 2 * c - 3) / (y + x * u * u); }, 0, 1);
  }

  // t / sqrt(t^2 + df). For |t| beyond about 1e154 the square overflows to Infinity and the plain formula returns 0
  // (no association) for the largest possible t; there the limit sign(t) * 1 is returned instead (then refused below:
  // a correlation of exactly 1 has zero sampling variance). Ordinary inputs take the plain formula, unchanged.
  function tToR(t, df) {
    var q = t * t + df;
    return Number.isFinite(q) ? t / Math.sqrt(q) : t / Math.hypot(t, Math.sqrt(df));
  }
  function rtoz(r) { return Math.atanh(r > 1 ? 1 : r < -1 ? -1 : r); }
  function zvar(vi, yi) { var y2 = yi * yi > 1 ? 1 : yi * yi; return vi / ((1 - y2) * (1 - y2)); }

  function compute(measure, values, opts) {
    var M = MEASURES[measure];
    if (!M) refuse("Unknown measure.");
    opts = opts || {};
    var vtype = opts.vtype || M.vtypes[0];
    if (M.vtypes.indexOf(vtype) < 0) refuse("escalc does not accept vtype \"" + vtype + "\" for " + measure + ".");
    var source = opts.source || SOURCES[M.kind][0];
    if (SOURCES[M.kind].indexOf(source) < 0) refuse("Unknown input type for " + measure + ".");
    var v = {}, f = fieldsOf(measure, source), notes = [];
    f.forEach(function (k) {
      if (typeof values[k] !== "number" || !Number.isFinite(values[k])) refuse("Enter a finite number for " + k + ".");
      v[k] = values[k];
    });
    var yi, vi, extra = {};
    if (M.kind === "tab") {
      var add = opts.add === undefined || opts.add === null ? M.add : opts.add, to = opts.to || "only0";
      if (typeof add !== "number" || !Number.isFinite(add) || add < 0) refuse("The value added to cells (add) must be a non-negative number.");
      if (["only0", "all", "if0all", "none"].indexOf(to) < 0) refuse("Unknown 'to' option.");
      var a = v.ai, b = v.bi, c = v.ci, d = v.di;
      if (a < 0 || b < 0 || c < 0 || d < 0) refuse("Counts must be non-negative (escalc stops on negative counts).");
      var has0 = a === 0 || b === 0 || c === 0 || d === 0;
      if (to === "all" || ((to === "only0" || to === "if0all") && has0)) { a += add; b += add; c += add; d += add; }
      extra.add = add; extra.to = to; extra.cells = [a, b, c, d];
      if (has0 && add > 0 && to !== "none") notes.push(add + " was added to every cell (to = \"" + to + "\").");
      var n1 = a + b, n2 = c + d, ni = n1 + n2;
      if (measure === "PHI" || measure === "ZPHI") {
        yi = (a * d - b * c) / Math.sqrt((a + b) * (c + d) * (a + c) * (b + d));
        var p1 = a / n1, p2 = c / n2, q1 = 1 - p1, q2 = 1 - p2;
        if (vtype === "ST") {
          vi = ((n1 + n2) * (n1 + n2) * (4 * Math.pow(n1, 3) * p1 * p1 * p2 * q1 * q1 * q2 +
            4 * Math.pow(n2, 3) * p1 * p2 * p2 * q1 * q2 * q2 +
            n1 * n2 * n2 * p2 * q2 * (p2 * q1 + p1 * q2) * (p2 * q1 + p1 * (4 * q1 + q2)) +
            n1 * n1 * n2 * p1 * q1 * (p2 * q1 + p1 * q2) * (p1 * q2 + p2 * (q1 + 4 * q2)))) /
            (4 * Math.pow(a + c, 3) * Math.pow(b + d, 3));
        } else {
          var r1 = (a + b) / ni, r2 = (c + d) / ni, c1 = (a + c) / ni, c2 = (b + d) / ni;
          vi = 1 / ni * (1 - yi * yi + yi * (1 + 1 / 2 * yi * yi) * (r1 - r2) * (c1 - c2) / Math.sqrt(r1 * r2 * c1 * c2) -
            3 / 4 * yi * yi * ((r1 - r2) * (r1 - r2) / (r1 * r2) + (c1 - c2) * (c1 - c2) / (c1 * c2)));
        }
        if (!Number.isFinite(yi)) refuse("A row or column total is zero, so phi is undefined (escalc gives NaN).");
        if (measure === "ZPHI") { vi = zvar(vi, yi); yi = rtoz(yi); }
      } else if (measure === "YUQ" || measure === "YUY") {
        var or = (a / b) / (c / d);
        yi = measure === "YUQ" ? (or - 1) / (or + 1) : (Math.sqrt(or) - 1) / (Math.sqrt(or) + 1);
        vi = (measure === "YUQ" ? 1 / 4 : 1 / 16) * Math.pow(1 - yi * yi, 2) * (1 / a + 1 / b + 1 / c + 1 / d);
        if (!Number.isFinite(yi) || !Number.isFinite(vi)) refuse("A zero cell makes Yule's " + (measure === "YUQ" ? "Q" : "Y") + " or its variance undefined (escalc gives NaN/Inf); use add > 0.");
      } else {   // RTET, ZTET
        if (a + b === 0 || c + d === 0 || a + c === 0 || b + d === 0)
          refuse("A row or column total is zero: escalc returns rho = 0 with infinite variance, so there is nothing to estimate.");
        if ((b === 0 && c === 0) || (a === 0 && d === 0))
          refuse("Only the diagonal (or only the off-diagonal) is filled: escalc returns rho = " + (b === 0 ? "1" : "-1") + " with zero variance, so no interval exists. Use add > 0 (e.g. 1/2 with to = \"all\") for a finite estimate.");
        if (a === 0 || b === 0 || c === 0 || d === 0)
          refuse("A zero cell puts the tetrachoric correlation on the boundary: escalc reports rho = " + (b === 0 || c === 0 ? "1" : "-1") +
            " with a variance from a numerical Hessian at the boundary, which is not reliable. Use add > 0 (e.g. 1/2) for a finite estimate.");
        var tet = tetrachoric(a, b, c, d);
        if (!tet || !Number.isFinite(tet.rho)) refuse("The tetrachoric correlation could not be estimated for this table.");
        if (Math.abs(tet.rho) > 0.9999) refuse("The tetrachoric correlation is beyond ±0.9999, where escalc clips its search; the estimate is not identified to useful precision. Use add > 0.");
        yi = tet.rho; vi = tet.vi;
        if (measure === "ZTET") { vi = zvar(vi, yi); yi = rtoz(yi); }
        notes.push("Iterative maximum-likelihood estimate (solved exactly here; escalc's Nelder-Mead optimiser lands within about 5e-5 of it).");
      }
    } else if (M.kind === "grp") {
      var g1 = v.n1i, g2 = v.n2i;
      if (!Number.isSafeInteger(g1) || !Number.isSafeInteger(g2) || g1 < 1 || g2 < 1) refuse("Group sizes must be whole numbers of at least 1.");
      if (g1 + g2 < 3) refuse("The two groups need at least 3 people in total (n1i + n2i - 2 degrees of freedom).");
      var mi = g1 + g2 - 2, nn = g1 + g2, dd;
      if (source === "means") {
        if (v.sd1i < 0 || v.sd2i < 0) refuse("SDs must be non-negative (escalc stops on negative SDs).");
        var sdp = Math.sqrt(((g1 - 1) * v.sd1i * v.sd1i + (g2 - 1) * v.sd2i * v.sd2i) / mi);
        if (!(sdp > 0)) refuse("The pooled SD is zero, so the standardized difference is undefined (escalc gives NaN/Inf).");
        dd = (v.m1i - v.m2i) / sdp;
      } else if (source === "t") dd = v.ti * Math.sqrt(1 / g1 + 1 / g2);
      else dd = v.dsmd;
      var hi = mi / g1 + mi / g2;
      yi = tToR(dd, hi);
      extra.di = dd;
      if (measure === "RPB" || measure === "ZPB") {
        if (vtype === "CS") vi = (1 - yi * yi) * (1 - yi * yi) * (nn * yi * yi / (4 * g1 * g2) + (2 - 3 * yi * yi) / (2 * nn));
        else vi = hi * hi / Math.pow(hi + dd * dd, 3) * (1 / g1 + 1 / g2 + dd * dd / (2 * nn));
        if (measure === "ZPB") { vi = zvar(vi, yi); yi = rtoz(yi); }
      } else {
        var pp1 = g1 / nn, pp2 = g2 / nn, zi = -qnorm(pp1), fz = dnorm(zi);
        yi = Math.sqrt(pp1 * pp2) / fz * yi;
        var yt = Math.abs(yi) > 1 ? Math.sign(yi) : yi;
        vi = 1 / (nn - 1) * (pp1 * pp2 / (fz * fz) - (3 / 2 + (1 - pp1 * zi / fz) * (1 + pp2 * zi / fz)) * yt * yt + Math.pow(yt, 4));
        if (Math.abs(yi) > 1) notes.push("The biserial correlation exceeds 1 in absolute value (possible for this estimator); escalc keeps it and computes the variance at ±1.");
        if (measure === "ZBIS") {
          if (Math.abs(yi) >= 1) refuse("The biserial correlation is at or beyond ±1, so its r-to-z transform is infinite (escalc gives Inf).");
          vi = zvar(vi, yi); yi = rtoz(yi);
        }
      }
    } else if (M.kind === "cor") {
      var n = v.ni, r;
      if (!Number.isSafeInteger(n) || n < 1) refuse("Sample size must be a whole number of at least 1.");
      if (n <= 4) refuse("The bias-corrected correlation needs ni > 4 (escalc warns and gives NA when ni <= 4).");
      r = source === "t" ? tToR(v.ti, n - 2) : v.ri;
      if (Math.abs(r) > 1) refuse("Correlations must be between -1 and 1 (escalc stops).");
      var y = r * r;
      yi = r * hypHalf((n - 2) / 2, y);
      if (vtype === "UB") vi = yi * yi - (1 - (n - 3) / (n - 2) * (1 - r * r) * hypOne(n / 2, y));
      else vi = (1 - yi * yi) * (1 - yi * yi) / (n - 1);
      if (!Number.isFinite(yi) || !Number.isFinite(vi)) refuse("The hypergeometric function for the bias-corrected correlation could not be evaluated to full accuracy for these inputs.");
      extra.ri = r;
    } else {   // PCOR family
      var N = v.ni, m = v.mi, rr, isS = M.kind === "spcor";
      if (!Number.isSafeInteger(N) || N < 1) refuse("Sample size must be a whole number of at least 1.");
      if (!Number.isSafeInteger(m) || m < 1) refuse("The number of predictors (mi) must be a whole number of at least 1 (escalc stops on mi <= 0).");
      if (N - m - 1 <= 0) refuse("Residual degrees of freedom ni - mi - 1 must be positive (escalc stops).");
      if (isS && (v.r2i < 0 || v.r2i > 1)) refuse("R² must be between 0 and 1 (escalc stops).");
      if (source === "t") rr = isS ? v.ti * Math.sqrt(1 - v.r2i) / Math.sqrt(N - m - 1) : tToR(v.ti, N - m - 1);
      else rr = v.ri;
      if (Math.abs(rr) > 1) refuse("The " + (isS ? "semi-" : "") + "partial correlation is beyond ±1 (escalc stops)" + (isS && source === "t" ? ": the t statistic is too large for this R² and df." : "."));
      extra.ri = rr;
      if (measure === "PCOR") { yi = rr; vi = (1 - yi * yi) * (1 - yi * yi) / (N - m); }
      else if (measure === "ZPCOR") {
        if (N - m - 2 <= 0) refuse("ZPCOR's variance 1/(ni - mi - 2) needs ni - mi - 2 > 0.");
        yi = rtoz(rr); vi = 1 / (N - m - 2);
      } else {
        var R2 = v.r2i; yi = rr;
        // A predictor's squared semi-partial correlation is the R² it adds, so it cannot exceed the model R².
        // escalc computes anyway; the numbers are kept and the inconsistency is said.
        if (rr * rr > R2 * (1 + 1e-9) + 1e-12)
          notes.push("Check the inputs: the squared semi-partial correlation (" + (rr * rr).toPrecision(4) + ") is larger than the model R² (" +
            R2.toPrecision(4) + "), which is impossible for a predictor in that model. escalc still computes, so the numbers are shown.");
        vi = (R2 * R2 - 2 * R2 + (R2 - yi * yi) + 1 - (R2 - yi * yi) * (R2 - yi * yi)) / N;
        if (measure === "ZSPCOR") { vi = zvar(vi, yi); yi = rtoz(yi); }
      }
    }
    if (!Number.isFinite(yi) || !Number.isFinite(vi)) refuse("The estimate or its variance is not finite for these inputs (escalc gives NA/NaN/Inf).");
    if (!(vi > 0)) refuse("The sampling variance is zero or negative for these inputs, so no Wald interval exists.");
    var sei = Math.sqrt(vi), lb = yi - Z95 * sei, ub = yi + Z95 * sei;
    // A Wald interval on the raw scale can run past the measure's limits of -1 and 1. The numbers are escalc's and are
    // kept; the page says so and names the transformed measure whose back-transformed interval stays inside.
    if (RANGE_ALT.hasOwnProperty(measure) && (lb < -1 || ub > 1))
      notes.push("The Wald 95% " + (lb < -1 && ub > 1 ? "limits are below -1 and above 1" : ub > 1 ? "upper limit is above 1" : "lower limit is below -1") +
        ", outside the possible range of this measure: the normal approximation is poor " +
        (lb < -1 && ub > 1 ? "with so little data." : "this close to the boundary.") + (RANGE_ALT[measure] ? " " + RANGE_ALT[measure] : ""));
    return { measure: measure, vtype: vtype, source: source, inputs: v, yi: yi, vi: vi, sei: sei, lb: lb, ub: ub,
      extra: extra, notes: notes };
  }

  function rnum(x) { return Number.isFinite(x) ? String(x) : "NA"; }
  var RARG = { dsmd: "di" };
  // R code that re-runs escalc on these inputs.
  function rCall(res) {
    var M = MEASURES[res.measure], note = "";
    var args = fieldsOf(res.measure, res.source).map(function (k) {
      var x = res.inputs[k];
      // escalc squares t and d: beyond about 1e154 that overflows and R returns 0. 1e150 gives the page's result.
      if ((k === "ti" || k === "dsmd") && Number.isFinite(x) && Math.abs(x) > 1e150) {
        note = "# " + (RARG[k] || k) + " = " + rnum(x) + " overflows in R, which then returns 0; 1e150 has the same result\n";
        x = x < 0 ? -1e150 : 1e150;
      }
      return (RARG[k] || k) + " = " + rnum(x);
    });
    if (M.kind === "tab") args.push("add = " + rnum(res.extra.add), 'to = "' + res.extra.to + '"');
    if (M.vtypes.length > 1) args.push('vtype = "' + res.vtype + '"');
    return note + 'metafor::escalc(measure = "' + res.measure + '", ' + args.join(", ") + ")";
  }

  var api = { compute: compute, rCall: rCall, MEASURES: MEASURES, SOURCES: SOURCES, fieldsOf: fieldsOf, result: null,
    _bvnu: bvnu, _pnorm: pnorm, _hypHalf: hypHalf, _hypOne: hypOne, _tetrachoric: tetrachoric };

  function init() {
    var root = typeof document !== "undefined" && document.getElementById && document.getElementById("corr-escalc");
    if (!root) return;
    // Constant developer-owned markup; every value and message below is set with textContent.
    root.innerHTML = '<h2>Correlation-type measures (escalc)</h2>' +
      '<p class="hint">metafor escalc PHI, ZPHI, YUQ, YUY, RTET, ZTET (2x2 table), RPB, ZPB, RBIS, ZBIS (two groups), UCOR, PCOR, ZPCOR, SPCOR and ZSPCOR, ' +
      'with the variance types (vtype) escalc accepts. Wald 95% intervals on the scale of the measure.</p>' +
      '<div class="grid-2"><label><span class="lbl">Measure</span><select id="ce-measure"></select></label>' +
      '<label><span class="lbl">Input</span><select id="ce-source"></select></label>' +
      '<label><span class="lbl">Variance type (vtype)</span><select id="ce-vtype"></select></label>' +
      '<label><span class="lbl">Add to cells (add)</span><input id="ce-add" type="number" step="any" min="0"></label>' +
      '<label><span class="lbl">Add to (to)</span><select id="ce-to"><option value="only0">only0: tables with a zero cell</option>' +
      '<option value="all">all: every table</option><option value="none">none</option></select></label></div>' +
      '<div id="ce-inputs" class="grid-2"></div><button type="button" id="ce-compute" class="primary">Compute correlation measure</button>' +
      '<p id="ce-message" role="status" aria-live="polite"></p><div id="ce-output"></div><pre id="ce-rcode" class="hint"></pre>';
    var el = function (id) { return document.getElementById(id); }, sel = el("ce-measure");
    Object.keys(MEASURES).forEach(function (k) {
      var o = document.createElement("option"); o.value = k; o.textContent = k + " \u2014 " + MEASURES[k].label; sel.appendChild(o);
    });
    sel.value = Object.keys(MEASURES)[0];
    function clear(msg) {
      api.result = null; el("ce-output").textContent = ""; el("ce-rcode").textContent = "";
      el("ce-message").className = "note"; el("ce-message").textContent = msg;
    }
    function fill(selectEl, values, labels) {
      selectEl.textContent = "";
      values.forEach(function (t) { var o = document.createElement("option"); o.value = t; o.textContent = labels ? labels[t] : t; selectEl.appendChild(o); });
      selectEl.value = values[0];
      selectEl.disabled = values.length < 2;
    }
    function renderFields() {
      el("ce-inputs").textContent = "";
      fieldsOf(sel.value, el("ce-source").value).forEach(function (k) {
        var label = document.createElement("label"), span = document.createElement("span"), input = document.createElement("input");
        span.className = "lbl"; span.textContent = LABELS[k]; input.id = "ce-" + k; input.type = "number";
        input.step = ["ni", "n1i", "n2i", "mi"].indexOf(k) >= 0 ? "1" : "any";
        label.appendChild(span); label.appendChild(input); el("ce-inputs").appendChild(label);
      });
    }
    function renderMeasure() {
      var M = MEASURES[sel.value];
      fill(el("ce-source"), SOURCES[M.kind], SOURCE_LABELS);
      fill(el("ce-vtype"), M.vtypes);
      var tab = M.kind === "tab";
      el("ce-add").disabled = !tab; el("ce-to").disabled = !tab;
      el("ce-add").value = tab ? String(M.add) : "";
      renderFields();
    }
    sel.addEventListener("change", function () { clear("Measure changed: enter data and compute."); renderMeasure(); });
    el("ce-source").addEventListener("change", function () { clear("Input type changed: enter data and compute."); renderFields(); });
    root.addEventListener("input", function () { clear("Inputs changed: compute again."); });
    ["ce-vtype", "ce-to"].forEach(function (id) { el(id).addEventListener("change", function () { clear("Option changed: compute again."); }); });
    el("ce-compute").addEventListener("click", function () {
      clear("");
      try {
        var src = el("ce-source").value, v = {};
        fieldsOf(sel.value, src).forEach(function (k) { var e = el("ce-" + k); v[k] = e.value.trim() === "" || e.validity.badInput ? NaN : Number(e.value); });
        var M = MEASURES[sel.value], opts = { vtype: el("ce-vtype").value, source: src };
        if (M.kind === "tab") {
          var av = el("ce-add").value.trim();
          opts.add = av === "" ? NaN : Number(av); opts.to = el("ce-to").value;
        }
        var r = compute(sel.value, v, opts);
        api.result = r;
        var rows = [["Estimate yi", r.yi, "yi"], ["Variance vi", r.vi, "vi"], ["SE", r.sei, "sei"], ["95% lower", r.lb, "ci.lb"], ["95% upper", r.ub, "ci.ub"]];
        var t = document.createElement("table"), body = document.createElement("tbody");
        rows.forEach(function (row) {
          var tr = document.createElement("tr"), th = document.createElement("th"), td = document.createElement("td");
          th.scope = "row"; th.textContent = row[0]; td.textContent = row[1].toPrecision(8); td.dataset.q = row[2]; td.dataset.value = String(row[1]);
          tr.appendChild(th); tr.appendChild(td); body.appendChild(tr);
        });
        t.appendChild(body); el("ce-output").appendChild(t);
        el("ce-message").textContent = (r.notes.length ? r.notes.join(" ") + " " : "") + "Reproduce in R with the call below.";
        el("ce-rcode").textContent = rCall(r);
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        clear("Refused: " + e.message); el("ce-message").className = "note err";
      }
    });
    renderMeasure();
  }
  api.init = init;
  if (typeof window !== "undefined") window.AlmCorrEscalc = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document !== "undefined" && document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
