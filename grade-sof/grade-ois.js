/* grade-ois.js: optimal information size (OIS) for the GRADE imprecision domain.
 *
 * What GRADE guidance 34 says (Zeng et al., J Clin Epidemiol 2022;150:216-224, doi 10.1016/j.jclinepi.2022.07.014):
 *  - dichotomous outcomes: a CI ratio (upper / lower) above 3 for a risk ratio or 2.5 for an odds ratio suggests
 *    rating down two levels without calculating the OIS; otherwise calculate the OIS and rate down one level if unmet;
 *  - continuous outcomes: two levels when the total sample is below 30-50% of the OIS; 0.2 SD is a usable default.
 * This module calculates the OIS every time and reports two separate fractions of it:
 *  - sizeFraction  = participants / OIS;
 *  - widthFraction = information implied by the CI width / information at the OIS.
 * They approximately agree for one homogeneous two-arm trial at the planned effect. A lower width fraction
 * prompts investigation of the planning assumptions, event risk, study count and between-study spread.
 * Everything returned is a prompt for the reviewer, never a rating. Checked against base R in
 * grade-sof/tests/. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GradeOIS = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var CUT = { RR: 3, OR: 2.5 };

  function poly(c, x) { var s = 0; for (var i = c.length - 1; i >= 0; i--) s = s * x + c[i]; return s; }
  function qnorm(p) { // Wichura AS 241 (PPND16)
    var q = p - 0.5, r, v;
    if (Math.abs(q) <= 0.425) {
      r = 0.180625 - q * q;
      return q * poly([3.387132872796366608, 133.14166789178437745, 1971.5909503065514427, 13731.693765509461125, 45921.953931549871457, 67265.770927008700853, 33430.575583588128105, 2509.0809287301226727], r) /
        poly([1, 42.313330701600911252, 687.1870074920579083, 5394.1960214247511077, 21213.794301586595867, 39307.89580009271061, 28729.085735721942674, 5226.495278852545925], r);
    }
    r = Math.sqrt(-Math.log(q < 0 ? p : 1 - p));
    if (r <= 5) {
      r -= 1.6;
      v = poly([1.42343711074968357734, 4.6303378461565452959, 5.7694972214606914055, 3.64784832476320460504, 1.27045825245236838258, 0.24178072517745061177, 0.0227238449892691845833, 7.7454501427834140764e-4], r) /
        poly([1, 2.05319162663775882187, 1.6763848301838038494, 0.68976733498510000455, 0.14810397642748007459, 0.0151986665636164571966, 5.475938084995344946e-4, 1.05075007164441684324e-9], r);
    } else {
      r -= 5;
      v = poly([6.6579046435011037772, 5.4637849111641143699, 1.7848265399172913358, 0.29656057182850489123, 0.026532189526576123093, 0.0012426609473880784386, 2.71155556874348757815e-5, 2.01033439929228813265e-7], r) /
        poly([1, 0.59983220655588793769, 0.13692988092273580531, 0.0148753612908506148525, 7.868691311456132591e-4, 1.8463183175100546818e-5, 1.4215117583164458887e-7, 2.04426310338993978564e-15], r);
    }
    return q < 0 ? -v : v;
  }

  function need(ok, msg) { if (!ok) throw new RangeError(msg); }
  function open01(x) { return typeof x === "number" && x > 0 && x < 1; }
  function checkDesign(o) {
    need(open01(o.alpha), "alpha must be between 0 and 1");
    need(open01(o.power) && o.power >= 0.5, "power must be at least 50% and below 100%");
  }

  /* Participants for one two-arm 1:1 trial; same equation as R's power.prop.test (two-sided, not strict). */
  function oisBinary(o) {
    checkDesign(o);
    need(open01(o.p0), "baseline risk must be above 0% and below 100%");
    need(open01(o.rrr), "relative risk reduction must be above 0% and below 100%");
    var p1 = o.p0 * (1 - o.rrr), pb = (o.p0 + p1) / 2, za = qnorm(1 - o.alpha / 2), zb = qnorm(o.power);
    var v = o.p0 * (1 - o.p0) + p1 * (1 - p1);
    var n = Math.pow((za * Math.sqrt(2 * pb * (1 - pb)) + zb * Math.sqrt(v)) / (o.p0 - p1), 2);
    need(Number.isSafeInteger(2 * Math.ceil(n)) && n > 0, "OIS must be a finite, safely representable participant count; use less extreme inputs");
    return { p1: p1, nPerArmExact: n, nPerArm: Math.ceil(n), total: 2 * Math.ceil(n), events: Math.ceil(Math.ceil(n) * (o.p0 + p1)) };
  }

  /* Normal approximation; power.t.test gives about one more per arm. */
  function oisContinuous(o) {
    checkDesign(o);
    need(typeof o.d === "number" && isFinite(o.d) && o.d !== 0, "standardised effect must be a non-zero number");
    var n = 2 * Math.pow((qnorm(1 - o.alpha / 2) + qnorm(o.power)) / o.d, 2);
    need(Number.isSafeInteger(2 * Math.ceil(n)) && n > 0, "OIS must be a finite, safely representable participant count; use less extreme inputs");
    return { nPerArmExact: n, nPerArm: Math.ceil(n), total: 2 * Math.ceil(n) };
  }

  function binomPmf(n, p) { // recursion out from the mode, then normalised: no log-gamma, no central underflow
    var out = new Float64Array(n + 1), i, s = 0;
    if (p <= 0) { out[0] = 1; return out; }
    if (p >= 1) { out[n] = 1; return out; }
    var m = Math.min(n, Math.floor((n + 1) * p));
    out[m] = 1;
    for (i = m; i < n; i++) out[i + 1] = out[i] * (n - i) / (i + 1) * p / (1 - p);
    for (i = m; i > 0; i--) out[i - 1] = out[i] * i / (n - i + 1) * (1 - p) / p;
    for (i = 0; i <= n; i++) s += out[i];
    for (i = 0; i <= n; i++) out[i] /= s;
    return out;
  }

  /* Exact unconditional power of the two-sided pooled z (uncorrected chi-squared) test, n per arm. */
  function exactPower(n, p0, p1, alpha) {
    need(Number.isInteger(n) && n > 0, "n per arm must be a positive whole number");
    need(open01(alpha) && open01(p0) && open01(p1), "alpha and event risks must be between 0 and 1");
    var zc = qnorm(1 - alpha / 2), a = binomPmf(n, p0), b = binomPmf(n, p1), tot = 0, i, j, s, pb, v;
    for (i = 0; i <= n; i++) {
      if (a[i] < 1e-17) continue;
      s = 0;
      for (j = 0; j <= n; j++) {
        if (b[j] < 1e-17) continue;
        pb = (i + j) / (2 * n); v = pb * (1 - pb) * 2 / n;
        if (v > 0 && Math.abs(i - j) / n > zc * Math.sqrt(v)) s += b[j];
      }
      tot += a[i] * s;
    }
    return tot;
  }

  function seFromCI(lo, hi, level) { return Math.log(hi / lo) / (2 * qnorm(1 - (1 - (level || 0.95)) / 2)); }

  function seAt(type, n, p0, p1) {
    return type === "OR" ? Math.sqrt(1 / (n * p0 * (1 - p0)) + 1 / (n * p1 * (1 - p1)))
      : Math.sqrt((1 - p0) / (n * p0) + (1 - p1) / (n * p1));
  }

  function assess(o) {
    need(o.type === "RR" || o.type === "OR", "unknown effect type: use RR or OR");
    var ois = oisBinary(o);
    need(typeof o.N === "number" && isFinite(o.N) && o.N > 0, "participants must be a positive number");
    need(o.lo > 0 && o.hi > o.lo && isFinite(o.hi), "CI limits must be positive, with the lower limit below the upper");
    var se = seFromCI(o.lo, o.hi, 0.95), n = ois.nPerArmExact, z2 = 2 * qnorm(0.975);
    var ratio = o.hi / o.lo, size = o.N / ois.total, width = Math.pow(seAt(o.type, n, o.p0, ois.p1) / se, 2);
    need(isFinite(ratio) && isFinite(width), "CI width must give finite information; use less extreme limits");
    var shortcut = ratio > CUT[o.type];
    var state = size >= 1 ? (width < 0.5 ? "spread-not-size" : "met")
      : size < 0.5 ? (shortcut ? "far-below-ois" : "far-below-ois-shortcut-silent") : "below-ois";
    return { ois: ois, sizeFraction: size, widthFraction: width, ratio: ratio, cut: CUT[o.type], shortcut: shortcut, state: state,
      ratioAtOIS: Math.exp(z2 * seAt(o.type, n, o.p0, ois.p1)),
      ratioAtHalfOIS: Math.exp(z2 * seAt(o.type, n / 2, o.p0, ois.p1)) };
  }

  function rScript(o) {
    return [
      "# Optimal information size check, base R only",
      "p0    <- " + o.p0 + "      # baseline risk",
      "rrr   <- " + o.rrr + "     # relative risk reduction the OIS should detect",
      "N     <- " + o.N + "      # participants in the meta-analysis",
      "lo    <- " + o.lo + "; hi <- " + o.hi + "   # 95% CI (" + o.type + ")",
      "p1    <- p0 * (1 - rrr)",
      "n     <- power.prop.test(p1 = p0, p2 = p1, power = " + o.power + ", sig.level = " + o.alpha + ", tol = 1e-10)$n",
      "seOIS <- " + (o.type === "OR" ? "sqrt(1/(n*p0*(1-p0)) + 1/(n*p1*(1-p1)))" : "sqrt((1-p0)/(n*p0) + (1-p1)/(n*p1))"),
      "se    <- log(hi / lo) / (2 * qnorm(0.975))",
      "c(OIS_total = 2 * ceiling(n), expected_events = ceiling(ceiling(n) * (p0 + p1)),",
      "  size_fraction = N / (2 * ceiling(n)), width_fraction = (seOIS / se)^2,",
      "  ci_ratio = hi / lo, ratio_at_OIS = exp(2 * qnorm(.975) * seOIS),",
      "  ratio_at_half_OIS = exp(2 * qnorm(.975) * seOIS * sqrt(2)))"
    ].join("\n") + "\n";
  }

  return { CUT: CUT, qnorm: qnorm, oisBinary: oisBinary, oisContinuous: oisContinuous, exactPower: exactPower,
    seFromCI: seFromCI, seAt: seAt, assess: assess, rScript: rScript };
});
