/* IA2 for log odds ratios: Yang, Shi, Xu, Zhu & Tong (2026), arXiv:2609.19211v1.
 * ICCOMRA = tau2 / (tau2 + pi^2/3); IA2 plugs in an estimated tau2.
 * PM is the default recommended in the paper; DL is an explicit alternative.
 * The population measure is sample-size independent; its finite-sample estimate
 * can change when sampling variances change. Values are fractions, not percent.
 *
 * Pure computation; no DOM/network. Node: require; browser: AlmIA2LnOR, with
 * ma-core.js loaded first for estimate(). The canonical core supplies PM/DL.
 * No confidence/prediction intervals or automatic continuity corrections.
 * See validation/ia2-heterogeneity-lnor/RESULTS.md for evidence and limitations.
 */
(function (root) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var core = isNode ? require("./ma-core.js") : root.AlmMaCore;
  var POPULATION_VARIANCE = Math.PI * Math.PI / 3;

  function finite(x, name) {
    if (typeof x !== "number" || !Number.isFinite(x)) {
      throw new TypeError(name + " must be a finite number");
    }
  }
  function pairs(y, v, minimum) {
    if (!Array.isArray(y) || !Array.isArray(v) || y.length !== v.length) {
      throw new TypeError("effects and variances must be arrays of equal length");
    }
    if (y.length < minimum) throw new RangeError("at least " + minimum + " studies are required");
    for (var i = 0; i < y.length; i++) {
      finite(y[i], "effect[" + i + "]");
      finite(v[i], "variance[" + i + "]");
      if (!(v[i] > 0)) throw new RangeError("variance[" + i + "] must be positive");
    }
  }
  function fromTau2(tau2) {
    finite(tau2, "tau2 on the log odds ratio scale");
    if (tau2 < 0) throw new RangeError("tau2 must be nonnegative");
    // This form also handles very large finite tau2 without overflowing.
    return tau2 === 0 ? 0 : 1 / (1 + POPULATION_VARIANCE / tau2);
  }
  function moments(y, v, tau2) {
    var w = v.map(function (x) { return 1 / (x + tau2); });
    var sw = w.reduce(function (a, b) { return a + b; }, 0);
    var sum = 0, Q = 0;
    for (var i = 0; i < y.length; i++) sum += w[i] * y[i];
    var mu = sum / sw;
    for (var j = 0; j < y.length; j++) Q += w[j] * (y[j] - mu) * (y[j] - mu);
    if (!(sw > 0) || !Number.isFinite(sw) || !Number.isFinite(mu) || !Number.isFinite(Q)) {
      throw new RangeError("inputs exceed the supported numerical range for inverse-variance estimation");
    }
    return { mu: mu, Q: Q };
  }
  // yi are natural log odds ratios, vi are their sampling VARIANCES, not SEs.
  function estimate(yi, vi, options) {
    pairs(yi, vi, 2);
    if (options === undefined) options = {};
    if (!options || typeof options !== "object" || Array.isArray(options) ||
        Object.keys(options).some(function (key) { return key !== "method"; })) {
      throw new TypeError("options may contain only method (PM or DL)");
    }
    var method = options.method === undefined ? "PM" : options.method;
    if (method !== "PM" && method !== "DL") throw new RangeError("method must be PM or DL");
    if (!core || typeof core.tau2PM !== "function" || typeof core.tau2DL !== "function") {
      throw new Error("ma-core.js is required for IA2 estimation");
    }
    // Center before invoking the core to protect location invariance and avoid
    // unnecessary products of a large absolute location with a large weight.
    var y = yi.map(function (x) { return x - yi[0]; });
    var v = vi.slice();
    var fe = moments(y, v, 0);
    var tau2 = method === "PM" ? core.tau2PM(y, v) : core.tau2DL(y, v);
    if (!Number.isFinite(tau2) || tau2 < 0 || (fe.Q > yi.length - 1 && tau2 === 0)) {
      throw new RangeError("between-study variance could not be estimated in the supported numerical range");
    }
    var re = moments(y, v, tau2);
    if (method === "PM" && tau2 > 0 && Math.abs(re.Q - (yi.length - 1)) > 1e-8 * (yi.length - 1)) {
      throw new RangeError("Paule-Mandel root did not converge");
    }
    var mu = yi[0] + re.mu;
    if (!Number.isFinite(mu)) throw new RangeError("pooled log odds ratio exceeds the supported numerical range");
    return { k: yi.length, method: method, tau2: tau2, ia2: fromTau2(tau2),
      Q: fe.Q, QRandom: re.Q, mu: mu };
  }
  // Input rows: {eventsT, nT, eventsC, nC}; positive cells only. The paper does
  // not prescribe a zero-cell correction; never silently choose one here.
  function fromCounts(studies) {
    if (!Array.isArray(studies) || studies.length === 0) throw new TypeError("studies must be a nonempty array");
    var yi = [], vi = [];
    for (var i = 0; i < studies.length; i++) {
      var s = studies[i];
      if (!s || typeof s !== "object") throw new TypeError("study[" + i + "] must contain arm counts");
      ["eventsT", "nT", "eventsC", "nC"].forEach(function (key) {
        if (!Number.isSafeInteger(s[key]) || s[key] < 0) {
          throw new RangeError("study[" + i + "]." + key + " must be a nonnegative safe integer");
        }
      });
      if (!(s.nT > 0 && s.nC > 0) || s.eventsT > s.nT || s.eventsC > s.nC) {
        throw new RangeError("arm totals must be positive and events cannot exceed totals");
      }
      var a = s.eventsT, b = s.nT - a, c = s.eventsC, d = s.nC - c;
      if (Math.min(a, b, c, d) === 0) throw new RangeError("zero cells require an explicit external correction; none is assumed");
      yi.push(Math.log(a) - Math.log(b) - Math.log(c) + Math.log(d));
      vi.push(1 / a + 1 / b + 1 / c + 1 / d);
    }
    return { yi: yi, vi: vi };
  }
  // Converts supplied SMD estimates/variances; does not choose a Hedges-g
  // estimator or a sampling-variance convention on the caller's behalf.
  function fromSmd(smd, variances) {
    pairs(smd, variances, 1);
    var factor = Math.PI / Math.sqrt(3);
    var yi = smd.map(function (x) { return x * factor; });
    var vi = variances.map(function (x) { return x * POPULATION_VARIANCE; });
    if (!yi.every(Number.isFinite) || !vi.every(Number.isFinite)) {
      throw new RangeError("SMD conversion exceeds the supported numerical range");
    }
    return { yi: yi, vi: vi };
  }
  var api = { POPULATION_VARIANCE: POPULATION_VARIANCE, fromTau2: fromTau2,
    estimate: estimate, fromCounts: fromCounts, fromSmd: fromSmd };
  if (isNode) module.exports = api; else root.AlmIA2LnOR = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
