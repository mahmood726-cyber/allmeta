/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metafor 5.2-1 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* effect-size-converter/prepost-escalc.js -- B8: pre-post (paired, single-group) change measures of metafor::escalc
 * that the page lacked, with every escalc vtype these measures accept and correct = TRUE / FALSE.
 *
 * Measures (inputs m1i, m2i, sd1i, sd2i, ni, ri; change is time 1 minus time 2, as in escalc):
 *   SMCC   change standardised by the SD of the change scores        vtype LS, LS2, UB, H0
 *   SMCR   change standardised by the time-1 (pre) SD ("raw score")  vtype LS, LS2, UB, H0   (Becker 1988)
 *   SMCRH  SMCR with a variance robust to unequal pre/post SDs        vtype LS, LS2           (Bonett 2008)
 *   SMCRP  change standardised by the pooled pre/post SD              vtype LS
 *   SMCRPH SMCRP with the heteroscedastic variance                    vtype LS, LS2
 *   CLESCN / AUCCN  common-language effect size / AUC of the change, normal model
 *   ROMC   log ratio of the two means (paired; Lajeunesse 2011)
 *   CVRC   log ratio of the two coefficients of variation (paired)
 *   VRC    log ratio of the two SDs (paired)
 * (MC and SMCC with vtype LS are also on the page in parity-b3.js; that panel is unchanged.)
 *
 * Formulas follow metafor 4.8-0 escalc line by line (same operation order, so double results agree to rounding).
 * metafor version note: metafor 5.0-1 changed one default these measures use. With its default correct = TRUE it now
 * applies a second-order Taylor bias correction to ROMC and CVRC (and ROM, CVR); 4.8-0 ignored `correct` for them.
 * This page computes ROMC/CVRC uncorrected (metafor 4.8-0 default = correct = FALSE in metafor >= 5.0-1), labels that,
 * and its R script passes correct = and vtype = explicitly for every measure so either metafor version reproduces it.
 * (metafor 5.x also has vtype "LS2" for ROMC, CVRC and VRC, with equations corrected in 5.2-1; not offered here.)
 * Hedges' correction cmi = Gamma(m/2) / (sqrt(m/2) Gamma((m-1)/2)) is computed here with a Stirling-series gamma
 * ratio (relative error about 1e-16 for every m > 1, including SMCRP's non-integer m = 2(n-1)/(1+r^2)).
 * The UB/H0 variances of SMCR use escalc's unbiased correlation r * 2F1(1/2, 1/2; (n-2)/2; 1 - r^2) (metafor calls
 * gsl::hyperg_2F1); here 2F1 is the power series for 1 - r^2 <= 0.5 or n >= 62, and adaptive Gauss-Kronrod quadrature of its
 * Euler integral otherwise.
 *
 * Refusals: whatever escalc stops on (negative SD, |r| > 1, n <= 0), whatever it scores as NA/NaN/Inf (n too small
 * for the correction or the vtype, zero SD in a denominator, non-positive mean ratio), plus, on purpose, a non-integer
 * or < 2 number of complete pairs and a zero or negative sampling variance (no Wald interval exists).
 */
(function () {
  "use strict";
  var Z95 = 1.959963984540054;   // qnorm(0.975)
  var METAFOR_VERSION = "4.8-0";  // the escalc whose defaults and formulas this panel follows
  // Measures whose escalc default changed in metafor 5.0-1 (Taylor bias correction under correct = TRUE).
  var CHANGED_IN_5 = { ROMC: true, CVRC: true };
  function v5note(measure) {
    return CHANGED_IN_5[measure] ? "Uncorrected " + measure + ", as metafor " + METAFOR_VERSION + " escalc computes it. In metafor 5.0-1 or later, " +
      "escalc's default correct = TRUE adds a Taylor-series bias correction that this page does not compute: set correct = FALSE there to reproduce these numbers." : "";
  }

  var ALL = ["m1i", "m2i", "sd1i", "sd2i", "ni", "ri"];
  var LABELS = { m1i: "Time 1 (pre) mean (m1i)", m2i: "Time 2 (post) mean (m2i)", sd1i: "Time 1 (pre) SD (sd1i)",
    sd2i: "Time 2 (post) SD (sd2i)", ni: "Complete pairs (ni)", ri: "Pre-post correlation (ri)" };
  // use: the escalc arguments the measure reads; vtypes: those escalc accepts (first = escalc default "LS").
  var MEASURES = {
    SMCC:   { label: "Standardised mean change, change-score SD", vtypes: ["LS", "LS2", "UB", "H0"], correct: true },
    SMCR:   { label: "Standardised mean change, raw-score (pre) SD", vtypes: ["LS", "LS2", "UB", "H0"], correct: true,
              use: ["m1i", "m2i", "sd1i", "ni", "ri"] },
    SMCRH:  { label: "Standardised mean change, raw-score SD, heteroscedastic variance", vtypes: ["LS", "LS2"], correct: true },
    SMCRP:  { label: "Standardised mean change, pooled pre/post SD", vtypes: ["LS"], correct: true },
    SMCRPH: { label: "Standardised mean change, pooled pre/post SD, heteroscedastic variance", vtypes: ["LS", "LS2"], correct: true },
    CLESCN: { label: "Common-language effect size of the change (normal model)", vtypes: ["LS"] },
    AUCCN:  { label: "Area under the curve of the change (normal model)", vtypes: ["LS"] },
    ROMC:   { label: "Log ratio of means, paired", vtypes: ["LS"], bt: "ROMC" },
    CVRC:   { label: "Log ratio of coefficients of variation, paired", vtypes: ["LS"], bt: "CVR" },
    VRC:    { label: "Log ratio of SDs (variability ratio), paired", vtypes: ["LS"], bt: "VR", use: ["sd1i", "sd2i", "ni", "ri"] },
  };

  function refuse(msg) { var e = new RangeError(msg); e.ppRefusal = true; throw e; }
  function fieldsOf(measure) { var M = MEASURES[measure]; return M && M.use ? M.use : ALL; }

  // Stirling series S(z) of lgamma(z) = (z - 1/2) ln z - z + ln(2 pi)/2 + S(z), for z >= 15.
  function stirS(z) {
    var z2 = 1 / (z * z);
    return (1 / 12 + z2 * (-1 / 360 + z2 * (1 / 1260 + z2 * (-1 / 1680 + z2 * (1 / 1188 + z2 * (-691 / 360360)))))) / z;
  }
  // Gamma(x + 1/2) / Gamma(x), x > 0: shifted up to x >= 15 by R(x) = R(x + 1) x / (x + 1/2), then Stirling.
  function gammaRatioHalf(x) {
    var f = 1;
    while (x < 15) { f *= x / (x + 0.5); x += 1; }
    return f * Math.sqrt(x) * Math.exp(x * Math.log1p(0.5 / x) - 0.5 + stirS(x + 0.5) - stirS(x));
  }
  // metafor:::.cmicalc(mi, correct): NA for mi <= 1.
  function cmi(m, correct) {
    if (!correct) return 1;
    if (!(m > 1)) return NaN;
    return gammaRatioHalf((m - 1) / 2) / Math.sqrt(m / 2);
  }

  // Adaptive Gauss-Kronrod (7, 15) on [a, b].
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
    return { k: k * h, err: Math.abs((k - g) * h) };
  }
  function integrate(f, a, b) {
    var whole = gk15(f, a, b), total = 0, stack = [[a, b, whole, 0]];
    while (stack.length) {
      var s = stack.pop(), lo = s[0], hi = s[1], r = s[2];
      // done when within this piece's share of 1e-15 * |integral|, at roundoff level, or 30 halvings deep
      if (r.err <= 1e-15 * Math.abs(whole.k) * (hi - lo) / (b - a) || r.err <= 1e-15 * Math.abs(r.k) || s[3] >= 30) { total += r.k; continue; }
      var mid = (lo + hi) / 2;
      stack.push([lo, mid, gk15(f, lo, mid), s[3] + 1], [mid, hi, gk15(f, mid, hi), s[3] + 1]);
    }
    return total;
  }
  // 2F1(1/2, 1/2; g; 1 - r^2) for g > 1 (metafor:::.Fcalc gives NA for g <= a + b = 1).
  function hyp2f1Half(g, r) {
    var x = 1 - r * r;
    if (!(g > 1)) return NaN;
    if (x <= 0.5 || g >= 30) {   // power series: term k ~ Gamma(g) k^-g x^k / pi, fast for x <= 1/2 or large g
      var term = 1, sum = 1;
      for (var k = 0; k < 2000; k++) {
        term *= (k + 0.5) * (k + 0.5) / ((g + k) * (k + 1)) * x;
        sum += term;
        if (term < 1e-17 * sum) break;
      }
      return sum;
    }
    // Euler integral with t = cos^2(phi):
    // 2F1 = [Gamma(g) / (Gamma(1/2) Gamma(g - 1/2))] * 2 * int_0^{pi/2} sin^{2g-2}(phi) / sqrt(r^2 + x sin^2(phi)) dphi
    var p = 2 * g - 2, r2 = r * r;
    var I = integrate(function (phi) {
      var s = Math.sin(phi);
      return Math.pow(s, p) / Math.sqrt(r2 + x * s * s);
    }, 0, Math.PI / 2);
    return gammaRatioHalf(g - 0.5) / Math.sqrt(Math.PI) * 2 * I;
  }

  // Standard normal CDF (as es-plus.js): erf series for |x| <= 3, erfc continued fraction beyond; abs error < 1e-15.
  function pnorm(x) {
    if (Number.isNaN(x)) return NaN;
    var t = Math.abs(x) / Math.SQRT2, erfc;
    if (t <= 3 / Math.SQRT2 * 1.0001) {
      var term = t, sum = t, k = 0;
      while (Math.abs(term) > 1e-17 * Math.abs(sum)) { k++; term *= 2 * t * t / (2 * k + 1); sum += term; }
      erfc = 1 - 2 / Math.sqrt(Math.PI) * Math.exp(-t * t) * sum;
    } else {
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

  // What each variance type is, for the vtype menu (the value sent to escalc is the code alone).
  var VTYPE_TEXT = { LS: "LS: large-sample (escalc default)", LS2: "LS2: large-sample, alternative form",
    UB: "UB: unbiased estimate of the variance", H0: "H0: variance if the true change is zero (for a test, not for an interval)" };
  // Plain-language cautions for results whose 95% limits are easy to misread. They change no number.
  // Coverage figures: metafor escalc on simulated bivariate-normal pre/post scores, 8,000 samples a scenario, n = 12 and
  // 50, correlation 0.3, 0.5, 0.8 and 0.9, true change 0 and 1.5 time-1 SDs. Coverage falls as the correlation rises, so
  // each figure is given with its correlation.
  function cautionsFor(measure, vtype, v, lb, ub) {
    var out = [];
    if (vtype === "H0")
      out.push("vtype H0 is the sampling variance if the true change were zero. It does not grow with the size of the change, so the limits " +
        "shown are a 95% confidence interval only when the true change is zero (in simulations with a true change of 1.5 SDs " +
        "they covered it about 79 to 86% of the time at a pre-post correlation of 0.3 to 0.5, 65 to 68% at 0.8 and 51 to 56% at 0.9). For an interval use LS or UB.");
    if (measure === "SMCR" && vtype !== "H0")
      out.push("This variance assumes the same SD at both time points. If the time-2 SD differs clearly from the time-1 SD, the interval has the " +
        "wrong width. With a time-2 SD twice the time-1 SD it is too narrow (in simulations, coverage 75 to 84% at a pre-post correlation of 0.3 to 0.5, and as low as " +
        "65% at 0.8 and 55% at 0.9); SMCRH allows unequal SDs.");
    if (measure === "SMCRP") {
      var ratio = v.sd1i > 0 && v.sd2i > 0 ? Math.max(v.sd1i / v.sd2i, v.sd2i / v.sd1i) : Infinity;
      if (ratio >= 1.5)
        out.push("The two SDs differ by a factor of " + (Number.isFinite(ratio) ? ratio.toPrecision(3) : "more than 1.5") + ". This variance assumes equal SDs, " +
          "and the interval is then too narrow, more so at a high pre-post correlation (in simulations at a factor of 2, coverage 91 to 94% at a correlation of 0.3 to 0.5, " +
          "and as low as 86% at 0.8 and 76% at 0.9); SMCRPH allows unequal SDs.");
    }
    if (measure === "CLESCN" || measure === "AUCCN") {
      out.push("What this estimates: the probability that a time-1 score is higher than a time-2 score when the two scores are drawn " +
        "independently from the two time points (normal model). The pre-post correlation enters the variance only. It is not the probability " +
        "that a person's own change is positive.");
      if (lb < 0 || ub > 1)
        out.push("The Wald 95% " + (ub > 1 ? "upper limit is above 1" : "lower limit is below 0") + ", outside the possible range of a probability: " +
          "the normal approximation is poor this close to the boundary.");
    }
    return out;
  }

  function compute(measure, values, opts) {
    var M = MEASURES[measure];
    if (!M) refuse("Unknown measure.");
    opts = opts || {};
    var vtype = opts.vtype === undefined ? "LS" : opts.vtype;
    var correct = opts.correct === undefined ? true : opts.correct;
    if (typeof correct !== "boolean") refuse("Correction must be true or false.");
    if (M.vtypes.indexOf(vtype) < 0)
      refuse("For " + measure + ", escalc accepts vtype " + M.vtypes.join(", ") + " only.");
    var v = {};
    fieldsOf(measure).forEach(function (k) {
      if (typeof values[k] !== "number" || !Number.isFinite(values[k])) refuse("Enter a finite number for " + k + ".");
      v[k] = values[k];
    });
    var n = v.ni, r = v.ri, s1 = v.sd1i, s2 = v.sd2i, m1 = v.m1i, m2 = v.m2i;
    if (s1 < 0 || (measure !== "SMCR" && s2 < 0)) refuse("Standard deviations must not be negative (escalc stops).");
    if (Math.abs(r) > 1) refuse("The correlation must be between -1 and 1 (escalc stops).");
    if (!(n > 0)) refuse("The number of complete pairs must be greater than 0 (escalc stops).");
    if (!Number.isSafeInteger(n)) refuse("The number of complete pairs must be a whole number.");
    if (n < 2) refuse("At least 2 complete pairs are needed: an SD and a pre-post correlation need 2 observations.");
    var mi = n - 1, yi, vi, c, di;
    var sddiff = measure === "SMCR" ? NaN : Math.sqrt(s1 * s1 + s2 * s2 - 2 * r * s1 * s2);
    var sdp = Math.sqrt((s1 * s1 + s2 * s2) / 2);
    var needC = function () {
      if (!Number.isFinite(c)) refuse("Hedges' correction needs more than 1 degree of freedom (escalc gives NA); use correct = FALSE or more pairs.");
    };
    if (measure === "SMCC") {
      if (!(sddiff > 0)) refuse("These inputs imply a zero SD of the change scores, so SMCC is undefined (escalc gives Inf/NaN).");
      c = cmi(mi, correct); needC();
      di = (m1 - m2) / sddiff; yi = c * di;
      if (vtype === "LS") vi = 1 / n + yi * yi / (2 * n);
      else if (vtype === "LS2") vi = c * c * (1 / n + di * di / (2 * n));
      else if (vtype === "UB") vi = 1 / n + (1 - (mi - 2) / (mi * c * c)) * yi * yi;
      else { if (!(mi > 2)) refuse("vtype H0 needs at least 4 pairs (escalc gives NA)."); vi = c * c / n * mi / (mi - 2); }
    } else if (measure === "SMCR" || measure === "SMCRH") {
      if (!(s1 > 0)) refuse("The time-1 SD must be positive: it is the standardiser (escalc gives Inf/NaN).");
      c = cmi(mi, correct); needC();
      di = (m1 - m2) / s1; yi = c * di;
      if (measure === "SMCR") {
        if (vtype === "LS") vi = 2 * (1 - r) / n + yi * yi / (2 * n);
        else if (vtype === "LS2") vi = c * c * (2 * (1 - r) / n + di * di / (2 * n));
        else {
          if (!(n > 4)) refuse("vtype " + vtype + " uses the unbiased correlation, which escalc defines only for more than 4 pairs (NA).");
          var rui = r === 0 ? 0 : r * hyp2f1Half((n - 2) / 2, r);
          if (vtype === "UB") vi = 2 * (1 - rui) / n + (1 - (mi - 2) / (mi * c * c)) * yi * yi;
          else vi = c * c * 2 * (1 - rui) / n * mi / (mi - 2);
        }
      } else {
        if (vtype === "LS") vi = sddiff * sddiff / (s1 * s1 * (n - 1)) + yi * yi / (2 * (n - 1));
        else vi = sddiff * sddiff / (s1 * s1 * n) + yi * yi / (2 * n);
      }
    } else if (measure === "SMCRP" || measure === "SMCRPH") {
      if (!(sdp > 0)) refuse("Both SDs are zero, so the pooled SD standardiser is zero (escalc gives Inf/NaN).");
      mi = 2 * (n - 1) / (1 + r * r);
      c = cmi(mi, correct); needC();
      di = (m1 - m2) / sdp; yi = c * di;
      if (measure === "SMCRP") vi = 2 * (1 - r) / n + yi * yi * (1 + r * r) / (4 * n);
      else {
        var nn = vtype === "LS" ? n - 1 : n;   // escalc: (ni - 1) for LS, ni for LS2
        vi = sddiff * sddiff / (sdp * sdp * nn) + yi * yi * (Math.pow(s1, 4) + Math.pow(s2, 4) +
          2 * r * r * s1 * s1 * s2 * s2) / (8 * Math.pow(sdp, 4) * nn);
      }
    } else if (measure === "CLESCN" || measure === "AUCCN") {
      if (!(sdp > 0)) refuse("Both SDs are zero, so the common-language effect size is undefined (escalc gives NaN).");
      di = (m1 - m2) / sdp;
      yi = pnorm(di / Math.SQRT2);
      vi = Math.exp(-di * di / 2) / (4 * Math.PI) * (sddiff * sddiff / (sdp * sdp * (n - 1)) + di * di *
        (Math.pow(s1, 4) + Math.pow(s2, 4) + 2 * r * r * s1 * s1 * s2 * s2) / (8 * Math.pow(sdp, 4) * (n - 1)));
    } else if (measure === "ROMC") {
      if (m1 === 0 || m2 === 0 || (m1 > 0) !== (m2 > 0)) refuse("The ratio of means needs two non-zero means of the same sign (escalc gives NaN/Inf).");
      yi = Math.log(m1 / m2);
      vi = s1 * s1 / (n * m1 * m1) + s2 * s2 / (n * m2 * m2) - 2 * r * s1 * s2 / (m1 * m2 * n);
    } else if (measure === "CVRC") {
      if (!(s1 > 0 && s2 > 0)) refuse("Both SDs must be positive for a ratio of coefficients of variation (escalc gives NaN/Inf).");
      if (!(m1 > 0 && m2 > 0)) refuse("CVRC needs two positive means: escalc takes log(sd / mean) of each, which is NaN or Inf otherwise.");
      yi = Math.log(s1 / m1) - Math.log(s2 / m2);
      vi = (1 - r * r) / (n - 1) + (m1 * m1 * s2 * s2 + m2 * m2 * s1 * s1 - 2 * m1 * m2 * r * s1 * s2) / (m1 * m1 * m2 * m2 * n);
    } else {   // VRC
      if (!(s1 > 0 && s2 > 0)) refuse("Both SDs must be positive for a variability ratio (escalc gives NaN/Inf).");
      yi = Math.log(s1 / s2);
      vi = (1 - r * r) / (n - 1);
    }
    if (!Number.isFinite(yi) || !Number.isFinite(vi)) refuse("The estimate or its variance is not finite for these inputs (escalc gives NA/Inf).");
    if (!(vi > 0)) refuse("The sampling variance is zero (or rounds below zero) for these inputs, so no Wald interval exists.");
    var sei = Math.sqrt(vi), lb = yi - Z95 * sei, ub = yi + Z95 * sei;
    var res = { measure: measure, vtype: vtype, correct: !!(M.correct && correct), inputs: v, yi: yi, vi: vi, sei: sei, lb: lb, ub: ub };
    if (CHANGED_IN_5[measure]) res.note = v5note(measure);
    res.cautions = cautionsFor(measure, vtype, v, lb, ub);
    if (M.bt) res.bt = { scale: M.bt === "ROMC" ? "ratio of means" : M.bt, yi: Math.exp(yi), lb: Math.exp(lb), ub: Math.exp(ub) };
    return res;
  }

  function rnum(x) { return Number.isFinite(x) ? String(x) : "NA"; }
  // R code that re-runs escalc on the panel's inputs and checks the displayed numbers (for r-check.js).
  function rScript(res) {
    if (!res) return "";
    var args = fieldsOf(res.measure).map(function (k) { return k + " = " + rnum(res.inputs[k]); }).join(", ");
    // correct = and vtype = are always explicit: escalc's defaults differ between metafor versions (5.0-1 made
    // correct = TRUE bias-correct ROMC and CVRC), and the page's numbers are those of the arguments written here.
    var call = 'metafor::escalc(measure = "' + res.measure + '", ' + args +
      ", correct = " + (res.correct ? "TRUE" : "FALSE") + ', vtype = "' + res.vtype + '")';
    var L = ["", "## ---- Pre-post change panel (prepost-escalc.js; metafor escalc, summary.escalc Wald 95% CI) ----",
      "## The page follows metafor " + METAFOR_VERSION + " escalc; correct = and vtype = are passed explicitly so that metafor 5.x,",
      "## whose default correct = TRUE bias-corrects ROMC and CVRC (5.0-1), reproduces the page's numbers too."];
    if (CHANGED_IN_5[res.measure]) L.push("## " + v5note(res.measure));
    L.push(
      'if (!requireNamespace("metafor", quietly = TRUE)) not_checked("pre-post change panel", "package metafor is not installed") else {');
    if (res.measure === "SMCR" && (res.vtype === "UB" || res.vtype === "H0"))
      L.push('  if (!requireNamespace("gsl", quietly = TRUE)) not_checked("pre-post change panel", "escalc needs package gsl for SMCR vtype ' + res.vtype + '") else {');
    else L.push("  {");
    L.push("  pp_e <- suppressWarnings(" + call + ")", "  pp_s <- summary(pp_e)");
    var R = { yi: "as.numeric(pp_e$yi)", vi: "as.numeric(pp_e$vi)", sei: "pp_s$sei", lb: "pp_s$ci.lb", ub: "pp_s$ci.ub" };
    Object.keys(R).forEach(function (k) {
      L.push('  check("pre-post ' + res.measure + ' ' + k + '", ' + R[k] + ", " + rnum(res[k]) + ")");
    });
    L.push("  }", "}");
    return L.join("\n");
  }

  var api = { compute: compute, rScript: rScript, MEASURES: MEASURES, fieldsOf: fieldsOf, result: null,
    METAFOR_VERSION: METAFOR_VERSION, CHANGED_IN_5: CHANGED_IN_5, VTYPE_TEXT: VTYPE_TEXT,
    _cmi: cmi, _hyp2f1Half: hyp2f1Half, _gammaRatioHalf: gammaRatioHalf };

  function init() {
    var root = typeof document !== "undefined" && document.getElementById && document.getElementById("prepost-escalc");
    if (!root) return;
    // Constant developer-owned markup; every value and message below is set with textContent.
    root.innerHTML = '<h2>Pre-post change measures (escalc)</h2>' +
      '<p class="hint">metafor escalc SMCC, SMCR, SMCRH, SMCRP, SMCRPH, CLESCN, AUCCN, ROMC, CVRC and VRC for one group measured twice, ' +
      'with every variance type (vtype) escalc accepts for the measure. Change is time 1 minus time 2; ni is the number of complete pairs. Wald 95% intervals.</p>' +
      '<p class="hint" id="pp-version">Defaults and formulas follow metafor ' + METAFOR_VERSION + ' escalc. metafor 5.0-1 changed one default: ' +
      'with correct = TRUE (its default) escalc now bias-corrects ROMC and CVRC; this page gives them uncorrected (correct = FALSE in metafor 5.x). ' +
      'The R script passes correct = and vtype = explicitly, so it reproduces the page under either version.</p>' +
      '<div class="grid-2"><label><span class="lbl">Measure</span><select id="pp-measure"></select></label>' +
      '<label><span class="lbl">Variance type (vtype)</span><select id="pp-vtype"></select></label>' +
      '<label><span class="lbl">Small-sample correction</span><select id="pp-correct"><option value="true">Hedges correction (correct = TRUE)</option>' +
      '<option value="false">Uncorrected (correct = FALSE)</option></select></label></div>' +
      '<div id="pp-inputs" class="grid-2"></div><button type="button" id="pp-compute" class="primary">Compute change measure</button>' +
      '<p id="pp-message" role="status" aria-live="polite"></p><div id="pp-output"></div>';
    var el = function (id) { return document.getElementById(id); }, sel = el("pp-measure");
    Object.keys(MEASURES).forEach(function (k) {
      var o = document.createElement("option"); o.value = k; o.textContent = k + " — " + MEASURES[k].label; sel.appendChild(o);
    });
    function clear(msg) { api.result = null; el("pp-output").textContent = ""; el("pp-message").className = "note"; el("pp-message").textContent = msg; }
    function renderFields() {
      var M = MEASURES[sel.value];
      el("pp-inputs").textContent = "";
      fieldsOf(sel.value).forEach(function (k) {
        var label = document.createElement("label"), span = document.createElement("span"), input = document.createElement("input");
        span.className = "lbl"; span.textContent = LABELS[k]; input.id = "pp-" + k; input.type = "number"; input.step = k === "ni" ? "1" : "any";
        label.appendChild(span); label.appendChild(input); el("pp-inputs").appendChild(label);
      });
      var vt = el("pp-vtype"); vt.textContent = "";
      M.vtypes.forEach(function (t) { var o = document.createElement("option"); o.value = t; o.textContent = VTYPE_TEXT[t] || t; vt.appendChild(o); });
      vt.disabled = M.vtypes.length < 2;
      el("pp-correct").disabled = !M.correct;
    }
    sel.addEventListener("change", function () { clear("Measure changed: enter data and compute."); renderFields(); });
    root.addEventListener("input", function () { clear("Inputs changed: compute again."); });
    ["pp-vtype", "pp-correct"].forEach(function (id) { el(id).addEventListener("change", function () { clear("Option changed: compute again."); }); });
    el("pp-compute").addEventListener("click", function () {
      clear("");
      try {
        var v = {};
        fieldsOf(sel.value).forEach(function (k) { var e = el("pp-" + k); v[k] = e.value.trim() === "" || e.validity.badInput ? NaN : Number(e.value); });
        var r = compute(sel.value, v, { vtype: el("pp-vtype").value, correct: el("pp-correct").value === "true" });
        api.result = r;
        var rows = [["Estimate yi", r.yi, "yi"], ["Variance vi", r.vi, "vi"], ["SE", r.sei, "sei"], ["95% lower", r.lb, "ci.lb"], ["95% upper", r.ub, "ci.ub"]];
        if (r.bt) rows.push(["exp(yi): " + r.bt.scale, r.bt.yi, "bt.yi"], ["exp(95% lower)", r.bt.lb, "bt.lb"], ["exp(95% upper)", r.bt.ub, "bt.ub"]);
        var t = document.createElement("table"), body = document.createElement("tbody");
        rows.forEach(function (row) {
          var tr = document.createElement("tr"), th = document.createElement("th"), td = document.createElement("td");
          th.scope = "row"; th.textContent = row[0]; td.textContent = row[1].toPrecision(8); td.dataset.q = row[2]; td.dataset.value = String(row[1]);
          tr.appendChild(th); tr.appendChild(td); body.appendChild(tr);
        });
        t.appendChild(body); el("pp-output").appendChild(t);
        el("pp-message").textContent = 'metafor::escalc("' + r.measure + '", vtype = "' + r.vtype + '", correct = ' + (r.correct ? "TRUE" : "FALSE") +
          ") (metafor " + METAFOR_VERSION + " formulas). " + (r.note ? r.note + " " : "") + "Included in Download R script / Verify in R above.";
        if (r.cautions.length) {
          var cz = document.createElement("ul"); cz.id = "pp-cautions"; cz.className = "note";
          r.cautions.forEach(function (c) { var li = document.createElement("li"); li.textContent = c; cz.appendChild(li); });
          el("pp-output").appendChild(cz);
        }
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        clear("Refused: " + e.message); el("pp-message").className = "note err";
      }
    });
    renderFields();
  }
  api.init = init;
  if (typeof window !== "undefined") window.AlmPrePost = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document !== "undefined" && document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
