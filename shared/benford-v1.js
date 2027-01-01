/* shared/benford-v1.js — Benford first-digit screen for data integrity.
 *
 * Integrated idea from the BenfordMA project (Benford screening of meta-analytic
 * values). Naturally-occurring numbers that span several orders of magnitude
 * have leading digits following Benford's law P(d)=log10(1+1/d). A large
 * deviation can flag fabricated/altered/rounded data — a forensic SCREEN that
 * complements the integrity suite (spec-collapse / INSPECT-SR / reporting-bias).
 *
 * Reports the first-digit distribution, the Nigrini Mean Absolute Deviation
 * with its conformity class, and a χ²(8) goodness-of-fit test. CRITICAL caveat
 * (surfaced by the app): Benford applies only to unbounded, multi-order-of-
 * magnitude quantities (sample sizes, event counts) — NOT to bounded ones
 * (proportions, p-values, standardised effect sizes, percentages), which fail
 * Benford for legitimate reasons. A flag is a prompt to look, never proof.
 *
 * Pure + dual-mode. Browser global: window.AlmBenford.
 */
(function (global) {
  "use strict";

  // expected first-digit proportions
  var E1 = [];
  for (var d = 1; d <= 9; d++) E1.push(Math.log(1 + 1 / d) / Math.LN10);

  function _gammp(a, x) {
    if (x <= 0) return 0;
    if (x < a + 1) { var ap = a, s = 1 / a, del = s; for (var n = 0; n < 200; n++) { ap++; del *= x / ap; s += del; if (Math.abs(del) < Math.abs(s) * 1e-12) break; } return s * Math.exp(-x + a * Math.log(x) - _gln(a)); }
    return 1 - _gammqCF(a, x);
  }
  // Q(a,x) = 1 - P(a,x) by continued fraction (x >= a + 1), returned directly
  function _gammqCF(a, x) {
    var b = x + 1 - a, c = 1e300, dd = 1 / b, h = dd;
    for (var i = 1; i < 200; i++) { var an = -i * (i - a); b += 2; dd = an * dd + b; if (Math.abs(dd) < 1e-300) dd = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; dd = 1 / dd; var dl = dd * c; h *= dl; if (Math.abs(dl - 1) < 1e-12) break; }
    return Math.exp(-x + a * Math.log(x) - _gln(a)) * h;
  }
  function _gln(z) { var g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; var x = z, tmp = z + 5.5; tmp -= (z + 0.5) * Math.log(tmp); var ser = 1.000000000190015; for (var j = 0; j < 6; j++) { x += 1; ser += g[j] / x; } return -tmp + Math.log(2.5066282746310005 * ser / z); }
  // upper tail = R pchisq(x, k, lower.tail = FALSE); the CF tail is used directly so it never cancels in 1 - P
  function chi2sf(x, k) { return x <= 0 ? 1 : (x / 2 < k / 2 + 1 ? 1 - _gammp(k / 2, x / 2) : _gammqCF(k / 2, x / 2)); }

  // Leading digit of the number's decimal form. Scaling by repeated *10 or /10 drifts:
  // 0.0003 * 10 * 10 * 10 * 10 = 2.9999999999999996, so 0.0003 and 0.0006 were read as 2 and 5
  // (and very large values, e.g. 3e70, likewise). toExponential() gives the shortest decimal
  // that round-trips to the parsed JavaScript number, not necessarily the original token.
  // Number conversion can change the leading digit: "0.00029999999999999999" becomes 0.0003.
  function firstDigit(v) {
    v = Math.abs(+v);
    if (!isFinite(v) || v === 0) return null;
    return +v.toExponential().charAt(0);
  }

  // Nigrini (2012) first-digit MAD conformity classes.
  function madClass(mad) {
    if (mad < 0.006) return "Close conformity";
    if (mad < 0.012) return "Acceptable conformity";
    if (mad < 0.015) return "Marginal conformity";
    return "Nonconformity";
  }

  // Expected MAD of n genuine Benford digits: mean over the digits of E|p_obs - p| = sqrt(2 p (1 - p) / (pi n)).
  function madExpected(n) {
    var m = 0;
    for (var i = 0; i < 9; i++) m += Math.sqrt(2 * E1[i] * (1 - E1[i]) / (Math.PI * n));
    return m / 9;
  }

  function analyze(values, opts) {
    opts = opts || {};
    var counts = [0, 0, 0, 0, 0, 0, 0, 0, 0], n = 0, i;
    (values || []).forEach(function (v) { var d = firstDigit(v); if (d >= 1 && d <= 9) { counts[d - 1]++; n++; } });
    if (n < 1) return { ok: false, error: "no usable numeric values (need finite, non-zero numbers)" };

    var obs = counts.map(function (c) { return c / n; });
    var mad = 0, chi2 = 0;
    for (i = 0; i < 9; i++) {
      mad += Math.abs(obs[i] - E1[i]);
      var ec = E1[i] * n;
      chi2 += (counts[i] - ec) * (counts[i] - ec) / ec;
    }
    mad /= 9;
    var df = 8, chi2p = chi2sf(chi2, df);
    var cls = madClass(mad);

    // largest single-digit excess/deficit (for the narrative)
    var maxDev = 0, maxDigit = 1;
    for (i = 0; i < 9; i++) { if (Math.abs(obs[i] - E1[i]) > maxDev) { maxDev = Math.abs(obs[i] - E1[i]); maxDigit = i + 1; } }

    // A flag needs evidence beyond chance. Nigrini's MAD limits take no account of n and were set for large files: the MAD
    // of genuine Benford digits is about 0.235 / sqrt(n), i.e. above 0.015 on average for every n below about 245. "MAD >= 0.015"
    // alone flagged 91% of genuine Benford samples at n = 100 and 61% at n = 200; the chi-square test flags 5%.
    var madChance = madExpected(n), anomalous = chi2p < 0.05, madOnly = !anomalous && mad >= 0.015;
    // A p-value that underflows to exactly 0 is "< 0.0001", not "0.0e+0".
    var pTxt = chi2p === 0 ? "p < 0.0001" : "p=" + (chi2p < 1e-4 ? chi2p.toExponential(1) : chi2p.toFixed(4));
    var verdict = (n < 30)
      ? "Only " + n + " values — too few for a reliable Benford screen (≥100 recommended; ≥30 minimum). Treat the result as indicative only."
      : madOnly
        ? "First-digit MAD " + mad.toFixed(4) + " (" + cls + "), χ²(8)=" + chi2.toFixed(1) + ", p=" + chi2p.toFixed(4) + " — no evidence against Benford. The MAD is above Nigrini's 0.015 limit, but that limit is meant for large files: with " + n + " values, genuine Benford numbers give a MAD of about " + madChance.toFixed(4) + " by chance. This is a screen, not a clean bill of health."
      : anomalous
        ? "First-digit MAD " + mad.toFixed(4) + " (" + cls + "), χ²(8)=" + chi2.toFixed(1) + ", " + pTxt + " — the leading-digit distribution DEVIATES from Benford (largest at digit " + maxDigit + "). Investigate: is this a fabrication signal, or simply a quantity that shouldn't follow Benford (bounded/narrow-range)?"
        : "First-digit MAD " + mad.toFixed(4) + " (" + cls + "), χ²(8)=" + chi2.toFixed(1) + ", " + pTxt + " — the leading digits are consistent with Benford. No digit anomaly (this is a screen, not a clean bill of health).";

    return {
      ok: true, n: n, counts: counts, observed: obs, expected: E1.slice(),
      mad: mad, madClass: cls, madExpected: madChance, chi2: chi2, df: df, chi2p: chi2p,
      maxDigit: maxDigit, anomalous: anomalous, verdict: verdict
    };
  }

  var api = { analyze: analyze, firstDigit: firstDigit, madClass: madClass, madExpected: madExpected, expectedFirstDigit: E1.slice(), _chi2sf: chi2sf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmBenford = api;
})(typeof window !== "undefined" ? window : globalThis);
