/* effect-size-converter/es-plus.js -- "From study data": one study's effect size and sampling variance from its raw
 * data, as metafor::escalc computes them with its defaults (vtype "LS"; correct = TRUE; drop00 = FALSE; add = 1/2 and
 * to = "only0", except add = 0 for AS, PHI, ZPHI, IRSD, PAS, PFT, IRS and IRFT, as escalc sets when `add` is not given),
 * with summary.escalc's Wald 95% limits and, where the scale has a standard inverse, the back-transformed point and limits.
 *
 * Measures: OR, RR, RD, PETO, AS, PHI, ZPHI, YUQ, YUY, PBIT, OR2DN, OR2DL (2x2 counts); IRR, IRD, IRSD (events and
 * person-time, two groups); MD, ROM, SMDH, SMD1, SMD1H, VR, CVR (means, SDs, n); COR, ZCOR (r, n); PR, PLN, PLO, PRZ,
 * PAS, PFT (events, n, one group); IR, IRLN, IRS, IRFT (events, person-time, one group); SMD (Hedges' g from
 * means, SDs, n); MNLN, CVLN, SDLN (mean, SD, n, one group; added in B8, checked against metafor 4.4.0 escalc). Independent of the conversion
 * table above: it neither reads nor changes it.
 *
 * Refusals: every input escalc rejects or scores as NA/Inf is refused here. Three cases escalc does score are refused
 * on purpose and say so: a zero sampling variance (no Wald interval exists), a non-integer sample size for the means
 * measures and COR/ZCOR, and a 2x2 group with no participants.
 * Formulas follow the escalc source (Viechtbauer, metafor 5.2-1); validated against R (lanes p20par, p20par2).
 */
(function () {
  "use strict";

  var Z95 = 1.959963984540054;   // qnorm(0.975)

  var FAMILIES = {
    "2x2": { fields: [["ai", "Group 1 events (ai)"], ["bi", "Group 1 non-events (bi)"],
                      ["ci", "Group 2 events (ci)"], ["di", "Group 2 non-events (di)"]] },
    rate: { fields: [["x1i", "Group 1 events (x1i)"], ["t1i", "Group 1 person-time (t1i)"],
                     ["x2i", "Group 2 events (x2i)"], ["t2i", "Group 2 person-time (t2i)"]] },
    means: { fields: [["m1i", "Group 1 mean (m1i)"], ["sd1i", "Group 1 SD (sd1i)"], ["n1i", "Group 1 n (n1i)"],
                      ["m2i", "Group 2 mean (m2i)"], ["sd2i", "Group 2 SD (sd2i)"], ["n2i", "Group 2 n (n2i)"]] },
    cor: { fields: [["ri", "Correlation (ri)"], ["ni", "Sample size (ni)"]] },
    prop: { fields: [["xi", "Events (xi)"], ["ni", "Sample size (ni)"]] },
    single: { fields: [["mi", "Mean (mi)"], ["sdi", "SD (sdi)"], ["ni", "Sample size (ni)"]] },
    irate: { fields: [["xi", "Events (xi)"], ["ti", "Person-time (ti)"]] },
  };
  // use: the escalc arguments the measure needs, when not every field of its family (escalc ignores the others).
  var MEASURES = {
    OR:    { fam: "2x2",   label: "Log odds ratio",                  scale: "ln(OR)",  bt: "exp",  btScale: "OR" },
    RR:    { fam: "2x2",   label: "Log risk ratio",                  scale: "ln(RR)",  bt: "exp",  btScale: "RR" },
    RD:    { fam: "2x2",   label: "Risk difference",                 scale: "RD" },
    PETO:  { fam: "2x2",   label: "Peto log odds ratio",             scale: "ln(OR) Peto", bt: "exp", btScale: "OR (Peto)" },
    AS:    { fam: "2x2",   label: "Arcsine square-root risk difference", scale: "AS", add0: true },
    PHI:   { fam: "2x2",   label: "Phi coefficient",                 scale: "phi", add0: true },
    ZPHI:  { fam: "2x2",   label: "Phi coefficient, r-to-z transformed", scale: "z (phi)", add0: true, bt: "tanh", btScale: "phi (from z)" },
    YUQ:   { fam: "2x2",   label: "Yule's Q",                        scale: "Q" },
    YUY:   { fam: "2x2",   label: "Yule's Y",                        scale: "Y" },
    PBIT:  { fam: "2x2",   label: "Probit risk difference",          scale: "probit diff." },
    OR2DN: { fam: "2x2",   label: "Log odds ratio to SMD, normal (ln(OR) / 1.65)", scale: "d (normal)" },
    OR2DL: { fam: "2x2",   label: "Log odds ratio to SMD, logistic (ln(OR) x sqrt(3) / pi)", scale: "d (logistic)" },
    IRR:   { fam: "rate",  label: "Log incidence rate ratio",        scale: "ln(IRR)", bt: "exp",  btScale: "IRR" },
    IRD:   { fam: "rate",  label: "Incidence rate difference",       scale: "IRD" },
    IRSD:  { fam: "rate",  label: "Square-root incidence rate difference", scale: "sqrt-rate diff.", add0: true },
    SMD:   { fam: "means", label: "Standardised mean difference (Hedges' g; exact J; LS variance)", scale: "g" },
    MD:    { fam: "means", label: "Mean difference (unequal variances, vtype LS)", scale: "MD" },
    ROM:   { fam: "means", label: "Log ratio of means (bias-corrected, Lajeunesse 2015)", scale: "ln(ROM)", bt: "exp",  btScale: "ROM" },
    SMDH:  { fam: "means", label: "SMD, heteroscedastic (Bonett 2008; Hedges' J exact)", scale: "SMDH" },
    SMD1:  { fam: "means", label: "SMD standardised by the group 2 SD (Glass; Hedges' J exact; variance assumes equal SDs)", scale: "SMD1",
             use: ["m1i", "n1i", "m2i", "sd2i", "n2i"] },
    SMD1H: { fam: "means", label: "SMD standardised by the group 2 SD, heteroscedastic variance", scale: "SMD1H" },
    VR:    { fam: "means", label: "Log variability ratio (bias-corrected)", scale: "ln(VR)", bt: "exp", btScale: "VR",
             use: ["sd1i", "n1i", "sd2i", "n2i"] },
    CVR:   { fam: "means", label: "Log coefficient-of-variation ratio (bias-corrected)", scale: "ln(CVR)", bt: "exp", btScale: "CVR" },
    COR:   { fam: "cor",   label: "Pearson correlation",             scale: "r" },
    ZCOR:  { fam: "cor",   label: "Fisher r-to-z",                   scale: "z",       bt: "tanh", btScale: "r (from z)" },
    PR:    { fam: "prop",  label: "Raw proportion",                  scale: "p" },
    PLN:   { fam: "prop",  label: "Log proportion",                  scale: "ln(p)",   bt: "exp",  btScale: "p" },
    PLO:   { fam: "prop",  label: "Logit proportion",                scale: "logit(p)", bt: "ilogit", btScale: "p" },
    PRZ:   { fam: "prop",  label: "Probit proportion",               scale: "probit(p)", bt: "iprobit", btScale: "p" },
    PAS:   { fam: "prop",  label: "Arcsine square-root proportion",  scale: "asin(sqrt(p))", add0: true, bt: "iarcsin", btScale: "p" },
    PFT:   { fam: "prop",  label: "Freeman-Tukey double arcsine proportion", scale: "FT(p)", add0: true, bt: "ipft", btScale: "p (Miller inverse, ni)" },
    MNLN:  { fam: "single", label: "Log mean", scale: "ln(mean)", bt: "exp", btScale: "mean" },
    CVLN:  { fam: "single", label: "Log coefficient of variation (bias-corrected)", scale: "ln(CV)", bt: "exp", btScale: "CV" },
    SDLN:  { fam: "single", label: "Log standard deviation (bias-corrected)", scale: "ln(SD)", bt: "exp", btScale: "SD",
             use: ["sdi", "ni"] },
    IR:    { fam: "irate", label: "Incidence rate",                  scale: "rate" },
    IRLN:  { fam: "irate", label: "Log incidence rate",              scale: "ln(rate)", bt: "exp", btScale: "rate" },
    IRS:   { fam: "irate", label: "Square-root incidence rate",      scale: "sqrt(rate)", add0: true, bt: "isqrt", btScale: "rate" },
    IRFT:  { fam: "irate", label: "Freeman-Tukey incidence rate",    scale: "FT(rate)", add0: true, bt: "iirft", btScale: "rate (ti)" },
  };

  function refuse(msg) { var e = new RangeError(msg); e.espRefusal = true; throw e; }

  function fieldsOf(measure) {
    var M = MEASURES[measure], all = FAMILIES[M.fam].fields;
    return M.use ? all.filter(function (f) { return M.use.indexOf(f[0]) >= 0; }) : all;
  }

  function qnorm(p) {
    var A = window.AlmEffectAccuracy;
    if (!A || typeof A.qnorm !== "function") refuse("The normal quantile helper (shared/effect-size-accuracy.js) is not loaded.");
    return A.qnorm(p);
  }
  // A power of two near the largest finite |value| (1 if there is none): dividing by it is exact and keeps squares in range.
  function unitScale(xs) {
    var mx = 0;
    for (var i = 0; i < xs.length; i++) { var a = Math.abs(xs[i]); if (Number.isFinite(a) && a > mx) mx = a; }
    return mx > 0 ? Math.pow(2, Math.min(1023, Math.floor(Math.log2(mx)))) : 1;
  }
  function hedgesJ(df) {   // metafor::cmicalc(mi, "exact"); NA (refused) for mi <= 1
    var A = window.AlmEffectAccuracy;
    if (!A || typeof A.hedgesJ !== "function") refuse("The Hedges' J helper (shared/effect-size-accuracy.js) is not loaded.");
    try { return A.hedgesJ(df); }
    catch (_) { refuse("Hedges' correction needs at least 2 degrees of freedom (escalc gives NA here)."); }
  }
  // Standard normal CDF (R pnorm): erf by its all-positive series for |x| <= 3, erfc by its continued fraction beyond;
  // absolute error below 1e-15; relative error below about 1e-13 (worst just inside x = -3, by cancellation in 1 - erf).
  function pnorm(x) {
    if (Number.isNaN(x)) return NaN;
    if (x === Infinity) return 1;
    if (x === -Infinity) return 0;
    var t = Math.abs(x) / Math.SQRT2, erfc;
    if (t <= 3 / Math.SQRT2 * 1.0001) {
      var term = t, sum = t, k = 0;
      while (Math.abs(term) > 1e-17 * Math.abs(sum)) { k++; term *= 2 * t * t / (2 * k + 1); sum += term; }
      erfc = 1 - 2 / Math.sqrt(Math.PI) * Math.exp(-t * t) * sum;
    } else {   // modified Lentz: erfc(t) = exp(-t^2)/sqrt(pi) * 1/(t + (1/2)/(t + 1/(t + (3/2)/(t + ...))))
      var tiny = 1e-300, f = t, C = t, D = 0;
      for (var j = 1; j < 500; j++) {
        var a = j / 2;
        D = t + a * D; if (D === 0) D = tiny; D = 1 / D;
        C = t + a / C; if (C === 0) C = tiny;
        var delta = C * D; f *= delta;
        if (Math.abs(delta - 1) < 1e-16) break;
      }
      erfc = Math.exp(-t * t) / Math.sqrt(Math.PI) / f;
    }
    return x < 0 ? erfc / 2 : 1 - erfc / 2;
  }
  function pft(p, n) { var x = p * n; return 0.5 * (Math.asin(Math.sqrt(x / (n + 1))) + Math.asin(Math.sqrt((x + 1) / (n + 1)))); }
  var EPS = 2.220446049250313e-16;   // .Machine$double.eps
  // metafor back-transformations (transf.*), element by element as in R.
  var BTF = {
    exp: Math.exp,
    tanh: Math.tanh,
    ilogit: function (x) { return 1 / (1 + Math.exp(-x)); },
    iprobit: pnorm,
    iarcsin: function (x) { var z = Math.pow(Math.sin(x), 2); if (x < 0) z = 0; if (x > Math.asin(1)) z = 1; return z; },
    ipft: function (x, v) {
      var n = v.ni, s = Math.sin(2 * x);
      var z = 0.5 * (1 - Math.sign(Math.cos(2 * x)) * Math.sqrt(1 - Math.pow(s + (s - 1 / s) / n, 2)));
      if (Number.isNaN(z)) z = NaN;
      if (x > pft(1, n)) z = 1;
      if (x < pft(0, n)) z = 0;
      return z;
    },
    isqrt: function (x) { return x < 0 ? 0 : x * x; },
    iirft: function (x, v) {
      var t = v.ti, z = (1 / t - 8 * x * x + 16 * t * Math.pow(x, 4)) / (16 * x * x * t);
      if (x < 0.5 * Math.sqrt(1 / t)) z = 0;   // transf.irft(0, ti)
      if (z <= EPS) z = 0;
      return z;
    },
  };
  // The same back-transformation as an R summary.escalc() argument list (used by the page's R script).
  function rTransf(measure, inputs) {
    var bt = MEASURES[measure] && MEASURES[measure].bt;
    if (!bt) return null;
    var R = { exp: "exp", tanh: "metafor::transf.ztor", ilogit: "metafor::transf.ilogit", iprobit: "metafor::transf.iprobit",
      iarcsin: "metafor::transf.iarcsin", ipft: "metafor::transf.ipft", isqrt: "metafor::transf.isqrt", iirft: "metafor::transf.iirft" }[bt];
    if (bt === "ipft") return R + ", ni = " + String(inputs.ni);
    if (bt === "iirft") return R + ", ti = " + String(inputs.ti);
    return R;
  }

  // Measures whose scale is bounded although their Wald limits are not (escalc's summary shows the same limits):
  // [lower bound, upper bound, name of the scale, advice]. PLN's limits are on the log scale (a proportion above 1 is
  // a positive log). The numbers are never changed: the result only says that a limit lies outside the possible range.
  var HALF_PI = Math.PI / 2;
  var RANGES = {
    RD:  [-1, 1, "a risk difference", ""],
    PHI: [-1, 1, "a phi coefficient", "Use ZPHI: its back-transformed limits stay inside the range."],
    YUQ: [-1, 1, "Yule's Q", ""],
    YUY: [-1, 1, "Yule's Y", ""],
    COR: [-1, 1, "a correlation", "Use ZCOR: its back-transformed limits stay inside the range."],
    PR:  [0, 1, "a proportion", "Use PLO, PAS or PFT: their back-transformed limits stay inside the range."],
    PLN: [-Infinity, 0, "a log proportion (a proportion above 1 after back-transformation)", "Use PLO, PAS or PFT: their back-transformed limits stay inside the range."],
    AS:  [-HALF_PI, HALF_PI, "an arcsine square-root risk difference (\u2212\u03c0/2 to \u03c0/2)", ""],
    IR:  [0, Infinity, "an incidence rate", "Use IRLN: its back-transformed limits stay positive."],
  };
  function rangeNote(measure, lb, ub) {
    var R = RANGES[measure];
    if (!R || !(lb < R[0] || ub > R[1])) return "";
    var which = lb < R[0] && ub > R[1] ? "limits are" : lb < R[0] ? "lower limit is" : "upper limit is";
    return "The Wald 95% " + which + " outside the possible range of " + R[2] +
      ": the normal approximation is poor this close to the boundary, and escalc reports the same limits." + (R[3] ? " " + R[3] : "");
  }

  // Core, testable without the DOM: inputs are numbers (NaN for blank). Returns { yi, vi, note } or throws RangeError.
  function compute(measure, v) {
    var M = MEASURES[measure];
    if (!M) refuse("Unknown measure.");
    fieldsOf(measure).forEach(function (f) { if (!Number.isFinite(v[f[0]])) refuse("Enter a number for " + f[0] + "."); });
    var yi, vi, note = "";
    if (M.fam === "2x2") {
      var a = v.ai, b = v.bi, c = v.ci, d = v.di;
      if (a < 0 || b < 0 || c < 0 || d < 0) refuse("Counts must not be negative.");
      if (a + b === 0 || c + d === 0) refuse("Each group needs at least one participant (ai + bi > 0 and ci + di > 0).");
      if (!M.add0 && (a === 0 || b === 0 || c === 0 || d === 0)) {
        a += 0.5; b += 0.5; c += 0.5; d += 0.5;
        note = "A zero cell: 1/2 was added to every cell of this table (escalc add = 1/2, to = \"only0\").";
      }
      var n1 = a + b, n2 = c + d, p1 = a / n1, p2 = c / n2;
      if (measure === "OR") { yi = Math.log((a / b) / (c / d)); vi = 1 / a + 1 / b + 1 / c + 1 / d; }
      else if (measure === "RR") { yi = Math.log(p1) - Math.log(p2); vi = 1 / a - 1 / n1 + 1 / c - 1 / n2; }
      else if (measure === "RD") { yi = p1 - p2; vi = p1 * (1 - p1) / n1 + p2 * (1 - p2) / n2; }
      else if (measure === "PETO") {
        var N = n1 + n2, m1 = a + c, m2 = b + d;
        var E = n1 * m1 / N, V = n1 * n2 * m1 * m2 / (N * N * (N - 1));
        yi = (a - E) / V; vi = 1 / V;
      } else if (measure === "AS") {
        yi = Math.asin(Math.sqrt(p1)) - Math.asin(Math.sqrt(p2)); vi = 1 / (4 * n1) + 1 / (4 * n2);
      } else if (measure === "PHI" || measure === "ZPHI") {
        var nn = n1 + n2, r1 = n1 / nn, r2 = n2 / nn, c1 = (a + c) / nn, c2 = (b + d) / nn;
        var y = (a * d - b * c) / Math.sqrt((a + b) * (c + d) * (a + c) * (b + d));
        yi = y;
        vi = 1 / nn * (1 - y * y + y * (1 + 0.5 * y * y) * (r1 - r2) * (c1 - c2) / Math.sqrt(r1 * r2 * c1 * c2) -
          0.75 * y * y * ((r1 - r2) * (r1 - r2) / (r1 * r2) + (c1 - c2) * (c1 - c2) / (c1 * c2)));
        if (measure === "ZPHI") {
          vi = vi / Math.pow(1 - (y * y > 1 ? 1 : y * y), 2);
          yi = Math.atanh(y);
        }
      } else if (measure === "YUQ" || measure === "YUY") {
        var or = (a / b) / (c / d), s = 1 / a + 1 / b + 1 / c + 1 / d;
        if (measure === "YUQ") { yi = (or - 1) / (or + 1); vi = 0.25 * Math.pow(1 - yi * yi, 2) * s; }
        else { yi = (Math.sqrt(or) - 1) / (Math.sqrt(or) + 1); vi = (1 / 16) * Math.pow(1 - yi * yi, 2) * s; }
      } else if (measure === "PBIT") {
        var z1 = qnorm(p1), z2 = qnorm(p2);
        yi = z1 - z2;
        vi = 2 * Math.PI * p1 * (1 - p1) * Math.exp(z1 * z1) / n1 + 2 * Math.PI * p2 * (1 - p2) * Math.exp(z2 * z2) / n2;
      } else {   // OR2DN, OR2DL: escalc's log odds ratio and LS variance, rescaled
        var lor = Math.log(p1 / (1 - p1)) - Math.log(p2 / (1 - p2)), vlor = 1 / a + 1 / b + 1 / c + 1 / d;
        if (measure === "OR2DN") { yi = lor / 1.65; vi = vlor / (1.65 * 1.65); }
        else { yi = Math.sqrt(3) / Math.PI * lor; vi = 3 / (Math.PI * Math.PI) * vlor; }
      }
    } else if (M.fam === "rate") {
      var x1 = v.x1i, t1 = v.t1i, x2 = v.x2i, t2 = v.t2i;
      if (x1 < 0 || x2 < 0) refuse("Event counts must not be negative.");
      if (!(t1 > 0 && t2 > 0)) refuse("Person-time must be greater than 0 in both groups.");
      if (!M.add0 && (x1 === 0 || x2 === 0)) {
        x1 += 0.5; x2 += 0.5;
        note = "A zero count: 1/2 was added to both event counts (escalc add = 1/2, to = \"only0\").";
      }
      if (measure === "IRR") { yi = Math.log(x1 / t1) - Math.log(x2 / t2); vi = 1 / x1 + 1 / x2; }
      else if (measure === "IRD") { yi = x1 / t1 - x2 / t2; vi = x1 / (t1 * t1) + x2 / (t2 * t2); }
      else { yi = Math.sqrt(x1 / t1) - Math.sqrt(x2 / t2); vi = 1 / (4 * t1) + 1 / (4 * t2); }
    } else if (M.fam === "means") {
      var has = function (k) { return !M.use || M.use.indexOf(k) >= 0; };
      if ((has("sd1i") && v.sd1i < 0) || v.sd2i < 0) refuse("Standard deviations must not be negative.");
      if (!(v.n1i > 0 && v.n2i > 0)) refuse("Group sizes must be greater than 0.");
      if (!(Number.isInteger(v.n1i) && Number.isInteger(v.n2i))) refuse("Group sizes must be whole numbers.");
      // Compute on means and SDs divided by a power of two near their largest magnitude (exact), so squares of
      // values near 1e154 or 1e-160 cannot overflow or underflow; MD is scaled back (yi x K, vi x K^2), the other
      // measures are unit-free.
      var K = unitScale([v.m1i, v.m2i, v.sd1i, v.sd2i]);
      var m1 = v.m1i / K, m2 = v.m2i / K;
      var s1 = v.sd1i / K, s2 = v.sd2i / K, g1 = v.n1i, g2 = v.n2i;
      if (measure === "MD") {
        yi = (m1 - m2) * K; vi = (s1 * s1 / g1 + s2 * s2 / g2) * K * K;
      } else if (measure === "SMD") {
        // escalc SMD: Hedges' g = J(n1 + n2 - 2) * (m1 - m2) / pooled SD; vtype LS: 1/n1 + 1/n2 + g^2 / (2 (n1 + n2)).
        var Js = hedgesJ(g1 + g2 - 2);
        var sp = Math.sqrt(((g1 - 1) * s1 * s1 + (g2 - 1) * s2 * s2) / (g1 + g2 - 2));
        yi = Js * (m1 - m2) / sp;
        vi = 1 / g1 + 1 / g2 + yi * yi / (2 * (g1 + g2));
      } else if (measure === "ROM") {
        if (m1 === 0 || m2 === 0 || (m1 > 0) !== (m2 > 0))
          refuse("The ratio of means needs two non-zero means of the same sign.");
        // escalc default correct = TRUE: Lajeunesse (2015, eq. 8) bias-corrected log ratio; LS variance.
        var w1 = s1 * s1 / (g1 * m1 * m1), w2 = s2 * s2 / (g2 * m2 * m2);
        yi = Math.log(m1 / m2) + 0.5 * (w1 - w2);
        vi = w1 + w2;
      } else if (measure === "SMDH") {
        var Jh = hedgesJ(g1 + g2 - 2), sdh = Math.sqrt((s1 * s1 + s2 * s2) / 2);
        yi = Jh * (m1 - m2) / sdh;
        // In ratios to sdh, so small SDs beside huge means (scaled by the means' magnitude) cannot underflow in s^4.
        var r1 = s1 / sdh, r2 = s2 / sdh;
        vi = yi * yi * (Math.pow(r1, 4) / (g1 - 1) + Math.pow(r2, 4) / (g2 - 1)) / 8 +
          (r1 * r1 / (g1 - 1) + r2 * r2 / (g2 - 1));
      } else if (measure === "SMD1" || measure === "SMD1H") {
        var J1 = hedgesJ(g2 - 1);
        yi = J1 * (m1 - m2) / s2;
        vi = measure === "SMD1" ? 1 / g1 + 1 / g2 + yi * yi / (2 * g2)
          : (s1 * s1 / (s2 * s2)) / (g1 - 1) + 1 / (g2 - 1) + yi * yi / (2 * (g2 - 1));
        // escalc's SMD1 variance holds when both groups have the same SD; the panel does not ask for SD 1, so say it.
        if (measure === "SMD1") note = "This variance (escalc SMD1) assumes that both groups have the same SD. If the SDs differ, which is the usual reason for standardising by the SD of group 2 alone, it can be far too small (or, if group 1 varies less than group 2, too large): SMD1H uses both SDs.";
      } else if (measure === "VR") {
        yi = Math.log(s1 / s2) + 1 / (2 * (g1 - 1)) - 1 / (2 * (g2 - 1));
        vi = 1 / (2 * (g1 - 1)) + 1 / (2 * (g2 - 1));
      } else {   // CVR, correct = TRUE
        yi = Math.log(s1 / m1) - Math.log(s2 / m2) + 1 / (2 * (g1 - 1)) - 1 / (2 * (g2 - 1)) +
          0.5 * (s2 * s2 / (g2 * m2 * m2) - s1 * s1 / (g1 * m1 * m1));
        vi = 1 / (2 * (g1 - 1)) + s1 * s1 / (g1 * m1 * m1) + 1 / (2 * (g2 - 1)) + s2 * s2 / (g2 * m2 * m2);
      }
    } else if (M.fam === "cor") {
      var r = v.ri, n = v.ni;
      if (r < -1 || r > 1) refuse("A correlation must lie between -1 and 1.");
      if (!(n > 0)) refuse("The sample size must be greater than 0.");
      if (!Number.isInteger(n)) refuse("The sample size must be a whole number.");
      if (n <= 3) refuse("The sample size must be at least 4 (escalc gives no variance for n <= 3).");
      if (r === 1 || r === -1) refuse("A correlation of exactly " + r + " has zero sampling variance (and an infinite z), so no interval exists.");
      if (measure === "COR") { yi = r; vi = (1 - r * r) * (1 - r * r) / (n - 1); }
      else { yi = Math.atanh(r); vi = 1 / (n - 3); }
    } else if (M.fam === "single") {   // escalc MNLN, CVLN, SDLN (correct = TRUE)
      var sm = v.mi, ss = v.sdi, sn = v.ni;
      if (ss < 0) refuse("The standard deviation must not be negative.");
      if (!(sn > 0)) refuse("The sample size must be greater than 0.");
      if (!Number.isInteger(sn)) refuse("The sample size must be a whole number.");
      if (measure !== "SDLN" && sm < 0) refuse("The mean must not be negative (escalc stops: a log mean needs a positive mean).");
      // (ss/sm)^2 and log(x/K) + log(K): no square or log of a raw value near 1e154 or 1e-160 under/overflows.
      var Ks = unitScale([sm, ss]), cv = (ss / Ks) / (sm / Ks);
      if (measure === "MNLN") { yi = Math.log(sm / Ks) + Math.log(Ks); vi = cv * cv / sn; }
      else if (measure === "CVLN") {
        yi = Math.log(cv) + 1 / (2 * (sn - 1));
        vi = 1 / (2 * (sn - 1)) + cv * cv / sn;
      } else { yi = Math.log(ss / Ks) + Math.log(Ks) + 1 / (2 * (sn - 1)); vi = 1 / (2 * (sn - 1)); }
    } else if (M.fam === "prop") {
      var x = v.xi, ni = v.ni;
      if (x > ni) refuse("The event count must not exceed the sample size.");
      if (x < 0 || ni - x < 0) refuse("Counts must not be negative.");
      if (!(ni > 0)) refuse("The sample size must be greater than 0.");
      var mi = ni - x;
      if (!M.add0 && (x === 0 || mi === 0)) {
        x += 0.5; mi += 0.5;
        note = "A zero count: 1/2 was added to the events and the non-events (escalc add = 1/2, to = \"only0\").";
      }
      var nc = x + mi, p = x / nc;
      if (measure === "PR") { yi = p; vi = p * (1 - p) / nc; }
      else if (measure === "PLN") { yi = Math.log(p); vi = 1 / x - 1 / nc; }
      else if (measure === "PLO") { yi = Math.log(p / (1 - p)); vi = 1 / x + 1 / mi; }
      else if (measure === "PRZ") { yi = qnorm(p); vi = 2 * Math.PI * p * (1 - p) * Math.exp(yi * yi) / nc; }
      else if (measure === "PAS") { yi = Math.asin(Math.sqrt(p)); vi = 1 / (4 * nc); }
      else { yi = 0.5 * (Math.asin(Math.sqrt(x / (nc + 1))) + Math.asin(Math.sqrt((x + 1) / (nc + 1)))); vi = 1 / (4 * nc + 2); }
    } else {   // irate
      var xr = v.xi, ti = v.ti;
      if (xr < 0) refuse("The event count must not be negative.");
      if (!(ti > 0)) refuse("Person-time must be greater than 0.");
      if (!M.add0 && xr === 0) {
        xr += 0.5;
        note = "A zero count: 1/2 was added to the event count (escalc add = 1/2, to = \"only0\").";
      }
      var ir = xr / ti;
      if (measure === "IR") { yi = ir; vi = ir / ti; }
      else if (measure === "IRLN") { yi = Math.log(ir); vi = 1 / xr; }
      else if (measure === "IRS") { yi = Math.sqrt(ir); vi = 1 / (4 * ti); }
      else { yi = 0.5 * (Math.sqrt(ir) + Math.sqrt(ir + 1 / ti)); vi = 1 / (4 * ti); }
    }
    if (!(Number.isFinite(yi) && Number.isFinite(vi))) refuse("These inputs give no finite estimate or variance (escalc returns NA or Inf).");
    if (!(vi > 0)) refuse("These inputs give a sampling variance of zero, so no standard error or interval exists.");
    var sei = Math.sqrt(vi), lb = yi - Z95 * sei, ub = yi + Z95 * sei;
    var out = { measure: measure, yi: yi, vi: vi, sei: sei, lb: lb, ub: ub, note: note, range: rangeNote(measure, lb, ub) };
    if (M.bt) {
      var f = BTF[M.bt];
      out.bt = { yi: f(yi, v), lb: f(lb, v), ub: f(ub, v) };
    }
    return out;
  }

  function fmt(n) {   // same rule as the conversion table
    if (!Number.isFinite(n)) return "—";
    if (Math.abs(n) >= 1000 || (Math.abs(n) < 1e-3 && n !== 0)) return n.toExponential(2);
    return n.toFixed(3);
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]; });
  }

  function el(id) { return document.getElementById(id); }

  function renderFields() {
    var box = el("esp-inputs");
    var keep = {};
    box.querySelectorAll("input").forEach(function (i) { keep[i.id] = i.value; });
    box.innerHTML = fieldsOf(el("esp-measure").value).map(function (f) {
      var id = "esp-" + f[0];
      return '<label><span class="lbl">' + esc(f[1]) + '</span><input id="' + id + '" type="number" step="any" value="' +
        esc(keep[id] != null ? keep[id] : "") + '"></label>';
    }).join("");
  }

  function readInputs(measure) {
    var v = {}, bad = [];
    fieldsOf(measure).forEach(function (f) {
      var e = el("esp-" + f[0]), s = e ? String(e.value).trim() : "";
      if (e && e.validity && e.validity.badInput) bad.push(f[0]);
      v[f[0]] = s === "" ? NaN : Number(s);
    });
    if (bad.length) refuse(bad.join(", ") + " is not a number: correct it or clear the field.");
    return v;
  }

  function show(res, inputs) {
    var M = MEASURES[res.measure];
    var cell = function (q, x) { return '<td data-q="' + q + '" data-value="' + String(x) + '">' + esc(fmt(x)) + '</td>'; };
    var rows = '<tr><td><code>' + esc(M.scale) + '</code></td>' + cell("yi", res.yi) + cell("sei", res.sei) + cell("vi", res.vi) +
      '<td>[' + '<span data-q="ci.lb" data-value="' + String(res.lb) + '">' + esc(fmt(res.lb)) + '</span>, ' +
      '<span data-q="ci.ub" data-value="' + String(res.ub) + '">' + esc(fmt(res.ub)) + '</span>]</td></tr>';
    if (res.bt) {
      rows += '<tr><td><code>' + esc(M.btScale) + '</code></td>' + cell("bt.yi", res.bt.yi) + '<td>—</td><td>—</td>' +
        '<td>[<span data-q="bt.lb" data-value="' + String(res.bt.lb) + '">' + esc(fmt(res.bt.lb)) + '</span>, ' +
        '<span data-q="bt.ub" data-value="' + String(res.bt.ub) + '">' + esc(fmt(res.bt.ub)) + '</span>]</td></tr>';
    }
    el("esp-body").innerHTML = rows;
    var add = M.fam === "means" || M.fam === "cor" || M.fam === "single" ? "" : M.add0 ? "; no zero-cell correction (escalc add = 0 for this measure)" : "";
    var msg = el("esp-msg");
    msg.className = "note";
    msg.innerHTML = "<strong>" + esc(M.label) + ":</strong> metafor::escalc(\"" + esc(res.measure) + "\") defaults" + esc(add) +
      "; Wald 95% CI on the " + esc(M.scale) + " scale" + (res.bt ? ", back-transformed in the second row" : "") + "." +
      (res.note ? " " + esc(res.note) : "") + (res.range ? " " + esc(res.range) : "");
    window.__espResult = { measure: res.measure, inputs: inputs, yi: res.yi, vi: res.vi, sei: res.sei, lb: res.lb, ub: res.ub,
      bt: res.bt ? { yi: res.bt.yi, lb: res.bt.lb, ub: res.bt.ub } : null };
  }

  function run() {
    var measure = el("esp-measure").value, inputs = null;
    try {
      inputs = readInputs(measure);
      show(compute(measure, inputs), inputs);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      el("esp-body").innerHTML = "";
      window.__espResult = null;
      var msg = el("esp-msg");
      msg.className = "note err";
      msg.innerHTML = "<strong>Refused:</strong> " + esc(error.message);
    }
  }

  function init() {
    if (!el("esp-measure")) return;
    window.__espResult = null;
    el("esp-measure").addEventListener("change", function () {
      renderFields(); el("esp-body").innerHTML = ""; window.__espResult = null;
      var msg = el("esp-msg"); msg.className = ""; msg.textContent = "";
    });
    // A result -- or a refusal -- is never left beside inputs it was not computed from (self-review P1; review P2).
    el("esp-inputs").addEventListener("input", function () {
      if (!window.__espResult && !el("esp-body").innerHTML && !el("esp-msg").classList.contains("err")) return;
      el("esp-body").innerHTML = ""; window.__espResult = null;
      var msg = el("esp-msg"); msg.className = "note";
      msg.textContent = "Inputs changed: press Compute from study data to recompute.";
    });
    el("btn-esp").addEventListener("click", run);
    renderFields();
  }

  window.AlmEsPlus = { compute: compute, MEASURES: MEASURES, FAMILIES: FAMILIES, fieldsOf: fieldsOf, rTransf: rTransf, pnorm: pnorm, rangeNote: rangeNote };
  if (document.readyState !== "loading") init(); else document.addEventListener("DOMContentLoaded", init);
})();
