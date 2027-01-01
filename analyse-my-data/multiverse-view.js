/* analyse-my-data/multiverse-view.js - how much does the pooled answer depend on the analysis choices?
 * Re-runs ONE set of studies under a fixed set of analysis choices:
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
  var core = (typeof require === 'function' && typeof module !== 'undefined') ? require('../shared/ma-core.js') : (global.MaCore || global.AlmMaCore);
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
    // nullValue: null = the scale has no "no effect" value (single-arm proportions): direction and significance are not defined
    var noNull = opts.nullValue === null, nul = opts.nullValue || 0, main = specs.filter(function (s) { return s.left === null && s.estimator === 'REML' && s.ci === 'hksj'; })[0] || specs[0];
    var dir = function (s) { return noNull ? 0 : s.est > nul ? 1 : s.est < nul ? -1 : 0; };
    var sig = function (s) { return !noNull && (s.lo > nul || s.hi < nul); };
    var sigPos = specs.filter(function (s) { return !noNull && s.lo > nul; }).length, sigNeg = specs.filter(function (s) { return !noNull && s.hi < nul; }).length;
    var ests = specs.map(function (s) { return s.est; });
    function range(list) { var e = list.map(function (s) { return s.est; }); return { min: Math.min.apply(null, e), max: Math.max.apply(null, e), n: list.length }; }
    var factors = {
      'Model and tau-squared estimator': ['FE'].concat(ESTIMATORS).map(function (e) { return { level: NAMES[e], r: range(specs.filter(function (s) { return s.estimator === e; })) }; }),
      'Confidence interval': [{ level: 'Wald', r: range(specs.filter(function (s) { return s.ci === 'wald'; })) }, { level: 'Hartung-Knapp', r: range(specs.filter(function (s) { return s.ci === 'hksj'; })) }]
    };
    var intervalOnlyChanges = specs.filter(function (s) { return s.left === null; });
    return { n: specs.length, main: main, min: Math.min.apply(null, ests), max: Math.max.apply(null, ests),
      hasNull: !noNull, sameDirectionShare: noNull ? null : specs.filter(function (s) { return dir(s) === dir(main); }).length / specs.length,
      significantShare: noNull ? null : specs.filter(sig).length / specs.length, significantInMain: sig(main),
      significantPositive: sigPos, significantNegative: sigNeg, janus: sigPos > 0 && sigNeg > 0,
      mainSignificanceFlipsIn: specs.filter(function (s) { return sig(s) !== sig(main); }).length,
      choicesOnly: range(intervalOnlyChanges), withLeaveOneOut: range(specs), factors: factors };
  }

  // ---------- fuller specification curve: inclusion rules x bias adjustment (descriptive, never pooled) ----------
  // studies may carry n (sample size) and rob ('high' | 'low' | other text). Adds, on top of enumerate():
  //   inclusion: all | high risk of bias removed (needs a rob column with a high, serious or critical; "some concerns" and blanks stay in) | n >= minN | leave-one-out outliers removed (|z| > 3.5)
  //   bias adjustment: none | trim-and-fill (FE, DL, PM, REML) | PET | PEESE (common-effect regression on se / variance, z intervals,
  //   the metafor rma(yi, vi, mods = ~ sei, method = "FE") fits). No selection model: it is not cheaply available here.
  // Every inclusion subset needs at least 3 studies; subsets identical to "all" are not repeated.
  var TF = (typeof require === 'function' && typeof module !== 'undefined') ? require('../shared/trimfill.js') : global.AlmTrimFill;
  var ADJ_NAMES = { none: 'No adjustment', trimfill: 'Trim-and-fill', PET: 'PET regression', PEESE: 'PEESE regression' };

  // leave-one-out outlier flag: study i vs the REML pool of the others (no Hartung-Knapp), z = (y_i - mu_-i) / sqrt(v_i + tau2_-i + se_-i^2)
  function outlierFlags(studies, cut) {
    cut = cut || 3.5; var k = studies.length;
    return studies.map(function (s, i) {
      if (k < 4) return false;
      var use = studies.filter(function (_, j) { return j !== i; }), r = core.pool(use.map(function (t) { return t.yi; }), use.map(function (t) { return t.vi; }), { method: 'REML', knha: false });
      return Math.abs((s.yi - r.mu) / Math.sqrt(s.vi + r.tau2 + r.se * r.se)) > cut;
    });
  }
  // common-effect weighted regression of yi on x (= sei or vi), weights 1/vi: intercept is the adjusted effect (z interval, as metafor FE with mods)
  function regAdjust(studies, kind) {
    var y = studies.map(function (s) { return s.yi; }), v = studies.map(function (s) { return s.vi; }), x = v.map(function (a) { return kind === 'PET' ? Math.sqrt(a) : a; });
    var s0 = 0, s1 = 0, s2 = 0, b0 = 0, b1 = 0, i;
    for (i = 0; i < y.length; i++) { var w = 1 / v[i]; s0 += w; s1 += w * x[i]; s2 += w * x[i] * x[i]; b0 += w * y[i]; b1 += w * x[i] * y[i]; }
    // equal standard errors: x is constant, the intercept is not estimable (metafor drops the predictor); relative test, because rounding leaves det near 1e-14, not 0
    var det = s0 * s2 - s1 * s1; if (!(det > 1e-10 * s0 * s2)) return null;
    var a = (s2 * b0 - s1 * b1) / det, se = Math.sqrt(s2 / det);
    return { est: a, lo: a - 1.959963984540054 * se, hi: a + 1.959963984540054 * se };
  }
  function enumerateFull(studies, opts) {
    opts = opts || {};
    var base = enumerate(studies), k = studies.length, specs = [], skipped = [];
    base.forEach(function (s) { s.inclusion = 'all'; s.adjust = 'none'; specs.push(s); });
    var subsets = [{ name: 'all', use: studies }];
    var hasRob = studies.some(function (s) { return s.rob !== undefined && s.rob !== null && s.rob !== ''; });
    function addSubset(name, use) {
      if (use.length === k) return;                                   // identical to "all"
      if (use.length < 3) { skipped.push({ inclusion: name, k: use.length, why: 'fewer than 3 studies would remain' }); return; }
      subsets.push({ name: name, use: use });
    }
    var highRob = function (s) { return /^(high|serious|critical)/i.test(String(s.rob).trim()); };
    if (hasRob && studies.some(highRob)) addSubset('high risk of bias removed', studies.filter(function (s) { return !highRob(s); }));
    if (opts.minN > 0 && studies.some(function (s) { return isFinite(s.n); })) addSubset('n at least ' + opts.minN, studies.filter(function (s) { return !(s.n < opts.minN); }));
    var fl = outlierFlags(studies, 3.5); if (fl.some(Boolean)) addSubset('outliers removed (leave-one-out |z| > 3.5)', studies.filter(function (_, i) { return !fl[i]; }));
    subsets.forEach(function (sub) {
      var y = sub.use.map(function (s) { return s.yi; }), v = sub.use.map(function (s) { return s.vi; });
      if (sub.name !== 'all') {
        var combos = [{ model: 'common', est: 'FE', ci: 'wald' }];
        ESTIMATORS.forEach(function (e) { ['wald', 'hksj'].forEach(function (c) { combos.push({ model: 'random', est: e, ci: c }); }); });
        combos.forEach(function (c) { var r = core.pool(y, v, { method: c.est, knha: c.ci === 'hksj' }); specs.push({ model: c.model, estimator: c.est, ci: c.ci, left: null, k: sub.use.length, est: r.mu, lo: r.ciLo, hi: r.ciHi, tau2: r.tau2, inclusion: sub.name, adjust: 'none' }); });
      }
      ['FE', 'DL', 'PM', 'REML'].forEach(function (m) {
        var t; try { t = TF.trimAndFill(y, v, { method: m }); } catch (e) { skipped.push({ inclusion: sub.name + ', trim-and-fill ' + m, why: e.message }); return; }
        if (t.sideUndetermined) { skipped.push({ inclusion: sub.name + ', trim-and-fill ' + m, why: 'equal standard errors: the missing-study side is not estimable' }); return; }
        var P = t._pooled || t, mu = t.mu !== undefined ? t.mu : P.mu, lo = t.ciLo !== undefined ? t.ciLo : P.ciLo, hi = t.ciHi !== undefined ? t.ciHi : P.ciHi;
        specs.push({ model: m === 'FE' ? 'common' : 'random', estimator: m, ci: 'wald', left: null, k: sub.use.length, est: mu, lo: lo, hi: hi, tau2: P.tau2, inclusion: sub.name, adjust: 'trimfill', k0: t.k0 || 0 });
      });
      ['PET', 'PEESE'].forEach(function (kind) {
        var r = regAdjust(sub.use, kind); if (!r) { skipped.push({ inclusion: sub.name + ', ' + kind, why: 'equal or nearly equal standard errors: the adjusted intercept is not estimable' }); return; }
        specs.push({ model: 'regression', estimator: 'FE', ci: 'wald', left: null, k: sub.use.length, est: r.est, lo: r.lo, hi: r.hi, tau2: 0, inclusion: sub.name, adjust: kind });
      });
    });
    return { specs: specs, skipped: skipped, inclusions: subsets.map(function (x) { return x.name; }), subsets: subsets.map(function (x) { return { name: x.name, labels: x.use.map(function (t) { return t.label; }) }; }), flags: fl, outliers: studies.filter(function (_, i) { return fl[i]; }).map(function (s) { return s.label; }) };
  }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }
  // descriptive summary: per factor, the lowest/highest estimate at each level and how far the level medians are apart ("moves it by")
  function summariseFull(full, opts) {
    var specs = full.specs, noNull = !!opts && opts.nullValue === null, nul = (opts && opts.nullValue) || 0, S = summarise(specs, opts);
    function level(name, filt) { var l = specs.filter(filt); if (!l.length) return null; var e = l.map(function (s) { return s.est; }); return { level: name, n: l.length, min: Math.min.apply(null, e), max: Math.max.apply(null, e), median: median(e) }; }
    var factors = [];
    function factor(name, levels) { levels = levels.filter(Boolean); if (levels.length < 2) return; var m = levels.map(function (l) { return l.median; }); factors.push({ name: name, levels: levels, moves: Math.max.apply(null, m) - Math.min.apply(null, m) }); }
    factor('Bias adjustment', ['none', 'trimfill', 'PET', 'PEESE'].map(function (a) { return level(ADJ_NAMES[a], function (s) { return s.adjust === a; }); }));
    factor('Which studies', full.inclusions.map(function (n) { return level(n, function (s) { return s.inclusion === n; }); }));
    factor('Tau-squared estimator (no adjustment, all studies)', ['FE'].concat(ESTIMATORS).map(function (e) { return level(NAMES[e], function (s) { return s.adjust === 'none' && s.inclusion === 'all' && s.left === null && s.estimator === e; }); }));
    factor('Interval (no adjustment, all studies)', ['wald', 'hksj'].map(function (c) { return level(c === 'wald' ? 'Wald' : 'Hartung-Knapp', function (s) { return s.adjust === 'none' && s.inclusion === 'all' && s.left === null && s.model === 'random' && s.ci === c; }); }));
    factors.sort(function (a, b) { return b.moves - a.moves; });
    var sig = function (s) { return !noNull && (s.lo > nul || s.hi < nul); };
    return { hasNull: !noNull, n: specs.length, main: S.main, min: S.min, max: S.max, significantCount: specs.filter(sig).length, significantShare: S.significantShare, sameDirectionShare: S.sameDirectionShare,
      janus: S.janus, mainSignificanceFlipsIn: S.mainSignificanceFlipsIn, factors: factors, skipped: full.skipped, outliers: full.outliers, inclusions: full.inclusions };
  }
  // binary outcomes: the effect measure cannot be put on one axis (log OR, log RR and RD are different scales), so each measure gets its own
  // curve and only direction and whether the interval excludes no effect are compared. sets: { OR: studies, RR: studies, RD: studies }
  function compareMeasures(sets, opts) {
    return Object.keys(sets).map(function (m) {
      var sp = enumerate(sets[m]), S = summarise(sp, { nullValue: 0 });
      return { measure: m, n: S.n, k: sets[m].length, main: S.main, significantShare: S.significantShare, sameDirectionShare: S.sameDirectionShare, mainSignificant: S.significantInMain, min: S.min, max: S.max };
    });
  }
  var api = { enumerate: enumerate, summarise: summarise, back: back, NAMES: NAMES, enumerateFull: enumerateFull, summariseFull: summariseFull, compareMeasures: compareMeasures, outlierFlags: outlierFlags, ADJ_NAMES: ADJ_NAMES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmMultiverse = api;
})(typeof window !== 'undefined' ? window : globalThis);
