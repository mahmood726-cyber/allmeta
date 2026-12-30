/* rmst-ma/qnorm-as241.js -- page-local standard-normal quantile for rmst-ma (P37).
 * Wichura (1988) AS 241 (PPND16), the algorithm of R's qnorm(); ported verbatim from Ahmadmeta PR #521.
 * shared/ma-core.js (Acklam, relative error ~1e-9: qnorm(0.975) is 1.58e-9 high) is NOT changed: it is a
 * dependency of emailed papers. rmst-ma recomputes its pooled Wald limits with this quantile instead, so the
 * displayed CI equals R's mu +/- qnorm(1 - alpha/2) * se (an RMST CI in days moved by ~4e-8 before).
 */
(function (root) {
  "use strict";
  function qnorm(p) {
    if (p <= 0) return -Infinity; if (p >= 1) return Infinity;
    var q = p - 0.5, r, val;
    if (Math.abs(q) <= 0.425) {
      r = 0.180625 - q * q;
      return q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r +
        45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r +
        133.14166789178437745) * r + 3.387132872796366608) /
        (((((((r * 5226.495278852854561 + 28729.085735721942674) * r + 39307.89580009271061) * r +
        21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r +
        42.313330701600911252) * r + 1);
    }
    var lp = Math.log(q < 0 ? p : 1 - p);
    r = Math.sqrt(-lp);
    if (r <= 5) {
      r -= 1.6;
      val = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r +
        1.27045825245236838258) * r + 3.64784832476320460504) * r + 5.7694972214606914055) * r +
        4.6303378461565452959) * r + 1.42343711074968357734) /
        (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r +
        0.14810397642748007459) * r + 0.68976733498510000455) * r + 1.6763848301838038494) * r +
        2.05319162663775882187) * r + 1);
    } else if (r <= 27) {
      r -= 5;
      val = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r +
        0.026532189526576123093) * r + 0.29656057182850489123) * r + 1.7848265399172913358) * r +
        5.4637849111641143699) * r + 6.6579046435011037772) /
        (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r +
        7.868691311456132591e-4) * r + 0.0148753612908506148525) * r + 0.13692988092273580531) * r +
        0.59983220655588793769) * r + 1);
    } else {
      // r > 27, i.e. min(p, 1-p) < exp(-729) ~= 2.507972e-317 (subnormal p): R nmath/qnorm.c iterates the
      // asymptotic expansion instead of extending the r <= 27 rational approximation beyond its range.
      if (r >= 6.4e8) val = r * Math.SQRT2;
      else {
        var s2 = -2 * lp, x2 = s2 - Math.log(2 * Math.PI * s2);
        if (r < 36000) {
          x2 = s2 - Math.log(2 * Math.PI * x2) - 2 / (2 + x2);
          if (r < 840) {
            x2 = s2 - Math.log(2 * Math.PI * x2) + 2 * Math.log1p(-(1 - 1 / (4 + x2)) / (2 + x2));
            if (r < 109) {
              x2 = s2 - Math.log(2 * Math.PI * x2) + 2 * Math.log1p(-(1 - (1 - 5 / (6 + x2)) / (4 + x2)) / (2 + x2));
              if (r < 55) x2 = s2 - Math.log(2 * Math.PI * x2) + 2 * Math.log1p(-(1 - (1 - (5 - 9 / (8 + x2)) / (6 + x2)) / (4 + x2)) / (2 + x2));
            }
          }
        }
        val = Math.sqrt(x2);
      }
    }
    return q < 0 ? -val : val;
  }
  // Wald limits mu +/- z * se at the given level (two-sided), with z = R's qnorm(1 - alpha/2).
  function waldLimits(mu, se, level) {
    var z = qnorm(1 - (1 - (level == null ? 0.95 : level)) / 2);
    return { lo: mu - z * se, hi: mu + z * se, z: z };
  }
  var api = { qnorm: qnorm, waldLimits: waldLimits };
  root.AlmRmstQnorm = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
