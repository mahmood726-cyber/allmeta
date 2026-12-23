/* shared/multiverse-view.js - how much does the pooled answer depend on the analysis choices?
 * Re-runs ONE set of studies under every reasonable combination of choices:
 *   model: common-effect, or random-effects with tau-squared by REML / DL / Paule-Mandel / ML / Sidik-Jonkman / Hedges
 *   interval: Wald (normal) or Hartung-Knapp (t on k-1)
 *   studies: all, or with each single study left out
 * and reports the spread. The specifications re-use the same studies, so they are NOT independent:
 * nothing here is pooled, averaged into an interval or turned into a p value (see shared/spec-collapse.js, which
 * explains why that manufactures robustness). Everything is descriptive. Pooling is shared/ma-core.js.
 * Studies: [{label, yi, vi}] on the analysis scale (log for ratios). Browser: window.AlmMultiverse. Node: require().
 */
(function (global) {
  'use strict';
  var core = (typeof require === 'function' && typeof module !== 'undefined') ? require('./ma-core.js') : (global.MaCore || global.AlmMaCore);
  var ESTIMATORS = ['REML', 'DL', 'PM', 'ML', 'SJ', 'HE'];
  var NAMES = { FE: 'common-effect', REML: 'REML', DL: 'DerSimonian-Laird', PM: 'Paule-Mandel', ML: 'ML', SJ: 'Sidik-Jonkman', HE: 'Hedges' };
  function back(x, scale) { return scale === 'log' ? Math.exp(x) : scale === 'fisher' ? Math.tanh(x) : scale === 'logit' ? 1 / (1 + Math.exp(-x)) : x; }

  function enumerate(studies, opts) {
    opts = opts || {};
    var k = studies.length, out = [];
    if (k < 3) throw new RangeError('A multiverse view needs at least 3 studies; got ' + k + '.');
    var combos = [{ model: 'common', est: 'FE', ci: 'wald' }];
    ESTIMATORS.forEach(function (e) { ['wald', 'hksj'].forEach(function (c) { combos.push({ model: 'random', est: e, ci: c }); }); });
    for (var drop = -1; drop < k; drop++) {
      var use = studies.filter(function (_, i) { return i !== drop; });
      var y = use.map(function (s) { return s.yi; }), v = use.map(function (s) { return s.vi; });
      combos.forEach(function (c) {
        var r = core.pool(y, v, { method: c.est, knha: c.ci === 'hksj' });
        out.push({ model: c.model, estimator: c.est, ci: c.ci, left: drop < 0 ? null : studies[drop].label, k: use.length,
          est: r.mu, lo: r.ciLo, hi: r.ciHi, tau2: r.tau2 });
      });
    }
    return out;
  }
  function summarise(specs, opts) {
    opts = opts || {};
    var nul = opts.nullValue || 0, main = specs.filter(function (s) { return s.left === null && s.estimator === 'REML' && s.ci === 'hksj'; })[0] || specs[0];
    var dir = function (s) { return s.est > nul ? 1 : s.est < nul ? -1 : 0; };
    var sig = function (s) { return s.lo > nul || s.hi < nul; };
    var sigPos = specs.filter(function (s) { return s.lo > nul; }).length, sigNeg = specs.filter(function (s) { return s.hi < nul; }).length;
    var ests = specs.map(function (s) { return s.est; });
    function range(list) { var e = list.map(function (s) { return s.est; }); return { min: Math.min.apply(null, e), max: Math.max.apply(null, e), n: list.length }; }
    var factors = {
      'Model and tau-squared estimator': ['FE'].concat(ESTIMATORS).map(function (e) { return { level: NAMES[e], r: range(specs.filter(function (s) { return s.estimator === e; })) }; }),
      'Confidence interval': [{ level: 'Wald', r: range(specs.filter(function (s) { return s.ci === 'wald'; })) }, { level: 'Hartung-Knapp', r: range(specs.filter(function (s) { return s.ci === 'hksj'; })) }]
    };
    var intervalOnlyChanges = specs.filter(function (s) { return s.left === null; });
    return { n: specs.length, main: main, min: Math.min.apply(null, ests), max: Math.max.apply(null, ests),
      sameDirectionShare: specs.filter(function (s) { return dir(s) === dir(main); }).length / specs.length,
      significantShare: specs.filter(sig).length / specs.length, significantInMain: sig(main),
      significantPositive: sigPos, significantNegative: sigNeg, janus: sigPos > 0 && sigNeg > 0,
      mainSignificanceFlipsIn: specs.filter(function (s) { return sig(s) !== sig(main); }).length,
      choicesOnly: range(intervalOnlyChanges), withLeaveOneOut: range(specs), factors: factors };
  }
  var api = { enumerate: enumerate, summarise: summarise, back: back, NAMES: NAMES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmMultiverse = api;
})(typeof window !== 'undefined' ? window : globalThis);
