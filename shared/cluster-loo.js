/* Cluster deletions: refit the original engines, never substitute a simpler model.
 * Rows/design and options belong to the completed full-data fit, not edited inputs.
 */
(function (root) {
  'use strict';
  function engine(name, file) {
    return root[name] || (typeof require === 'function' ? require(file) : null);
  }
  function subset(rows, left, keys) {
    var keep = rows.filter(function (r, i) { return keys[i] !== String(left); });
    var removed = rows.length - keep.length;
    if (!removed) throw new Error('cluster not found');
    return { keep: keep, removed: removed };
  }
  function refusal(left, removed, e) {
    return { left: String(left), rows: removed, error: String(left) + ': model not estimable after removal — ' + String(e.message || e) };
  }
  function multilevel(rows, left) {
    var removed = 0;
    try {
      var sub = subset(rows, left, rows.map(function (r) { return String(r.cluster); }));
      removed = sub.removed;
      var clusters = new Set(sub.keep.map(function (r) { return String(r.cluster); }));
      if (clusters.size < 2) throw new Error('fewer than two studies remain; between-study variance is not identified');
      if (clusters.size === sub.keep.length) throw new Error('one effect per remaining study; between- and within-study variances cannot be separated');
      var f = engine('AlmMultilevelREML', './multilevel-reml.js').fit(sub.keep);
      if (![f.mu, f.se, f.ciLo, f.ciHi, f.sigma2Between, f.sigma2Within, f.logLik].every(Number.isFinite))
        throw new Error('non-finite REML estimate, interval or variance');
      return { left: String(left), rows: removed, fit: f };
    } catch (e) { return refusal(left, removed, e); }
  }
  function rve(rows, left, opts) {
    var removed = 0;
    try {
      opts = opts || {};
      var R = engine('AlmRVE', './rve.js'), model = opts.model || 'CORR';
      if (model !== 'CORR' && model !== 'HIER') throw new Error('unknown working model');
      // Match the engine's R factor identities, including numeric labels.
      var keys = R._reductions.rFactorLevels(rows.map(function (r) { return r.cluster; })).map(function (x) { return x.group; });
      var sub = subset(rows, left, keys); removed = sub.removed;
      if (!sub.keep.length) throw new Error('no clusters remain');
      var remainingKeys = R._reductions.rFactorLevels(sub.keep.map(function (r) { return r.cluster; })).map(function (x) { return x.group; });
      if (new Set(remainingKeys).size <= sub.keep[0].X.length) throw new Error('insufficient clusters: CR2 inference needs more clusters than coefficients');
      var f = model === 'HIER' ? R.fitHIER(sub.keep) : R.fitCORR(sub.keep, { rho: opts.rho });
      if (f.leverage_one && f.leverage_one.length) throw new Error('CR2 leverage equals one; a coefficient is supported by only one cluster');
      var summary = R.summary(f);
      if (!Number.isFinite(f.tau2) || (model === 'HIER' && !Number.isFinite(f.omega2)) || summary.some(function (s) {
        return ![s.estimate, s.se, s.df, s.ci_lo, s.ci_hi].every(Number.isFinite) || !(s.df > 0);
      })) throw new Error('CR2 interval or variance is not finite');
      return { left: String(left), rows: removed, fit: f, summary: summary };
    } catch (e) { return refusal(left, removed, e); }
  }
  var api = { multilevel: multilevel, rve: rve };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AlmClusterLoo = api;
})(typeof window !== 'undefined' ? window : globalThis);
