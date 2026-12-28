/* Mantel-Haenszel log odds ratio with leave-one-informative-study-out
 * jackknife t interval. See benchmark/known-truth/sparse-round2/PROTOCOL-round2.md.
 * No correction, fallback, heterogeneity estimate or page wiring.
 * Browser dependency: ma-core.js (Student-t quantile only).
 */
(function (root, factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./ma-core.js'));
  else root.AlmMHJackknife = factory(root.AlmMaCore);
})(typeof window !== 'undefined' ? window : globalThis, function (math) {
  'use strict';
  function fit(rows) {
    var terms = [], excluded = 0;
    function fail(reason) { return { ok: false, reason: reason, kInformative: terms.length, excluded: excluded }; }
    if (!Array.isArray(rows)) return fail('invalid_input');
    for (var i = 0; i < rows.length; i++) {
      var x = rows[i];
      if (!x || ![x.e1, x.n1, x.e0, x.n0].every(Number.isSafeInteger) ||
          x.n1 <= 0 || x.n0 <= 0 || x.e1 < 0 || x.e0 < 0 || x.e1 > x.n1 || x.e0 > x.n0)
        return fail('invalid_input');
      var N = x.n1 + x.n0, R = x.e1 * (x.n0 - x.e0) / N, S = x.e0 * (x.n1 - x.e1) / N;
      if (R === 0 && S === 0) excluded++;
      else terms.push([R, S]);
    }
    var k = terms.length;
    if (k < 2) return fail('too_few_informative');
    function estimate(skip) {
      var r = 0, s = 0;
      // Sum the retained terms directly: subtraction can erase a small positive sum.
      for (var j = 0; j < k; j++) if (j !== skip) { r += terms[j][0]; s += terms[j][1]; }
      return r > 0 && s > 0 ? Math.log(r / s) : NaN;
    }
    var est = estimate(-1);
    if (!Number.isFinite(est)) return fail('undefined_estimate');
    var loo = [], mean = 0;
    for (var j = 0; j < k; j++) {
      var value = estimate(j);
      if (!Number.isFinite(value)) return fail('undefined_leave_one_out');
      loo.push(value); mean += value / k;
    }
    var variance = (k - 1) / k * loo.reduce(function (sum, v) { return sum + (v - mean) * (v - mean); }, 0);
    var crit;
    try { crit = math._qt(0.975, k - 1); } catch (_) { return fail('nonfinite_interval'); }
    var se = Math.sqrt(variance), lo = est - crit * se, hi = est + crit * se;
    if (![variance, lo, hi].every(Number.isFinite)) return fail('nonfinite_interval');
    return { ok: true, est: est, lo: lo, hi: hi, variance: variance, se: se, df: k - 1,
      kInformative: k, excluded: excluded };
  }
  return { fit: fit };
});
