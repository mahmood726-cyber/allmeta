/*
 * shared/nma-survival-nph.js — piecewise-exponential non-proportional-hazards
 * network meta-analysis.
 *
 * Ported from the author's advanced-nma-pooling (survival_nph.py) into Ahmadmeta.
 * For time-to-event networks where the hazard ratio is NOT constant over time,
 * the follow-up is split into intervals; within each interval the log-hazard of
 * an arm is log((events + cc)/person-time) and the log-HR of one arm vs another
 * is the difference (Poisson/piecewise-exponential approximation, Var ~ 1/events).
 * Each interval is then an independent contrast-based NMA — delegated to the
 * netmeta-verified shared/nma-multiarm-v1.js — giving an INTERVAL-SPECIFIC set
 * of relative effects (the non-PH signal). An optional inverse-variance pool
 * across intervals gives an overall (time-averaged) log-HR per treatment.
 *
 * Ahmadmeta has KM reconstruction (survival-reconstruction.js) and pairwise
 * survival tools, but no interval-stratified survival NMA — this fills that gap.
 * Verified: per-interval effects match netmeta::netmeta() on the same interval's
 * log-HR contrasts (see tests/test_nma_survival_nph.py).
 */
(function (global) {
  "use strict";

  // In node, ensure the GLS engine is loaded (browser provides it via <script>).
  if (typeof global.AlmNmaMultiarm === "undefined" && typeof require === "function") {
    try { require("./nma-multiarm-v1.js"); } catch (e) { /* other loader */ }
  }

  function _logHazard(events, ptime, cc) { return Math.log((events + cc) / ptime); }

  // Labels are data. A study, treatment or interval called "constructor", "toString" or "__proto__" must be an
  // ordinary key: on a plain {} the first two already "exist" (inherited), so `o[k] = o[k] || ...` kept the inherited
  // function (the treatment then vanished from the pooled table without a message, a study or interval label threw a
  // TypeError), and "__proto__" wrote the rows onto Object.prototype for the rest of the session.
  // _dict(): lookup tables with no prototype. _put(): an own, enumerable property on a returned plain object.
  function _dict() { return Object.create(null); }
  function _put(o, k, v) { Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }); return v; }
  function _own(o, k) { return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined; }

  // Build per-interval within-study log-HR contrasts (vs each study's base arm).
  // rows: [{study, treatment, interval, events, ptime}]
  // ccTo: "only0" (default, as meta::pairwise) adds cc only to the arms of a study-interval
  // that has a zero event count, so a study without zeros is uncorrected; "all" adds cc to every arm.
  function buildContrasts(rows, cc, ccTo) {
    cc = cc == null ? 0.5 : cc;
    // Input contract (LIM-P49 L02/L03): the page names bad lines itself; the engine refuses them too, so no caller
    // can fit negative/non-finite events, non-positive/non-finite person-time, empty labels or an invalid correction.
    if (typeof cc !== "number" || !isFinite(cc) || cc < 0) throw new Error("nma-survival-nph: the continuity correction must be a finite number >= 0");
    if (!Array.isArray(rows)) throw new Error("nma-survival-nph: rows must be an array");
    var seen = new Map();
    rows.forEach(function (r, i) {
      var where = "nma-survival-nph: row " + (i + 1) + ": ";
      if (!r || ["study", "treatment", "interval"].some(function (k) { return r[k] == null || String(r[k]).trim() === ""; }))
        throw new Error(where + "study, treatment and interval must not be empty");
      if (typeof r.events !== "number" || !isFinite(r.events) || r.events < 0) throw new Error(where + "events must be a finite number >= 0");
      if (typeof r.ptime !== "number" || !isFinite(r.ptime) || !(r.ptime > 0)) throw new Error(where + "person-time must be a finite number > 0");
    });
    rows.forEach(function (r, i) {
      var key = JSON.stringify([String(r.study), String(r.interval), String(r.treatment)]);
      if (seen.has(key)) throw new Error("nma-survival-nph: row " + (i + 1) + ": duplicate arm of row " + seen.get(key) +
        " (study " + r.study + ", treatment " + r.treatment + ", interval " + r.interval + "); aggregate repeated arm records before fitting");
      seen.set(key, i + 1);
    });
    var only0 = ccTo !== "all";
    // An interval with no event in any arm carries no information on a hazard ratio: the continuity correction alone
    // would invent estimates (and, through the exposure ratio, any HR). Such an interval yields no contrasts.
    var ivEvents = _dict();
    rows.forEach(function (r) { var k = String(r.interval); ivEvents[k] = (ivEvents[k] || 0) + (+r.events); });
    // group by study -> interval -> [{treatment, events, ptime}]
    var byStudy = _dict();
    rows.forEach(function (r) {
      var s = String(r.study), iv = String(r.interval);
      (byStudy[s] = byStudy[s] || _dict());
      (byStudy[s][iv] = byStudy[s][iv] || []).push(r);
    });
    var perInterval = _dict(); // intervalId -> contrast rows for AlmNmaMultiarm
    Object.keys(byStudy).forEach(function (s) {
      Object.keys(byStudy[s]).forEach(function (iv) {
        var arms = byStudy[s][iv].slice().sort(function (a, b) {
          return String(a.treatment) < String(b.treatment) ? -1 : 1;
        });
        if (arms.length < 2) return;               // need >=2 arms in the interval
        if (!(ivEvents[iv] > 0)) return;           // no events anywhere in this interval: not identifiable
        // A study with no event in any of its arms in this interval says nothing about the hazard ratio either: with the
        // correction its "effect" would be the ratio of the person-times alone. meta::metainc (Mantel-Haenszel, its default) gives such a
        // study no weight; it yields no contrasts here. meta::pairwise would keep it with the correction added.
        if (!arms.some(function (x) { return +x.events > 0; })) return;
        var ccS = only0 && !arms.some(function (x) { return +x.events === 0; }) ? 0 : cc;
        // Every pairwise comparison (i < j): a multi-arm study must supply all m(m-1)/2 of them
        // (AlmNmaMultiarm, like netmeta's chkmultiarm, refuses an incomplete set). The pairwise
        // variances are sums of independent arm variances, so the GLS recovers the shared-arm
        // covariance Var(base) exactly. For 2 arms this is the single base contrast, as before.
        for (var i = 0; i < arms.length; i++) {
          var b = arms[i], lhB = _logHazard(b.events, b.ptime, ccS);
          for (var j = i + 1; j < arms.length; j++) {
            var a = arms[j];
            var est = _logHazard(a.events, a.ptime, ccS) - lhB;
            var se = Math.sqrt(1 / (a.events + ccS) + 1 / (b.events + ccS));
            (perInterval[iv] = perInterval[iv] || []).push({
              study: s + "|" + iv, t1: String(b.treatment), t2: String(a.treatment),
              est: est, se: se
            });
          }
        }
      });
    });
    return perInterval;
  }

  /**
   * fit(rows, {cc=0.5, ccTo='only0'|'all', model='fe'|'re', method='DL'|'REML'|'ML'})  (method: random-effects tau^2 estimator
   *   in every interval, netmeta method.tau; default DL)
   * rows: [{study, treatment, interval, events, ptime}] (arm-level, per interval).
   * Returns { intervalIds, intervals:{ id:{ refTreat, treatments, effects:{t:{logHR,se}} } },
   *           pooled:{ t:{logHR,se} } (IV across intervals), warnings }.
   */
  function fit(rows, opts) {
    opts = opts || {};
    var cc = opts.cc == null ? 0.5 : opts.cc, model = opts.model || "fe", method = opts.method || "DL";
    if (typeof global.AlmNmaMultiarm === "undefined") throw new Error("nma-survival-nph: AlmNmaMultiarm not loaded");
    if (opts.ccTo != null && opts.ccTo !== "all" && opts.ccTo !== "only0") throw new Error("nma-survival-nph: ccTo must be 'all' or 'only0'");
    var perInterval = buildContrasts(rows, cc, opts.ccTo);
    var omissions = [], groups = new Map();
    rows.forEach(function (r) {
      var key = JSON.stringify([String(r.study), String(r.interval)]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    });
    groups.forEach(function (arms) {
      if (arms.length > 1 && !arms.some(function (x) { return +x.events > 0; })) {
        var iv0 = String(arms[0].interval);
        omissions.push("study " + arms[0].study + ", interval " + iv0 + ": no events in any of its arms, omitted (no information on the hazard ratio; meta::metainc's default Mantel-Haenszel method also gives it no weight)");
        if (!perInterval[iv0]) perInterval[iv0] = [];
        return;
      }
      if (arms.length !== 1) return;
      var r = arms[0], iv = String(r.interval);
      omissions.push("study " + r.study + ", interval " + iv + ": single arm " + r.treatment + " omitted (no within-study comparison)");
      if (!perInterval[iv]) perInterval[iv] = [];
    });
    // Intervals with no event in any arm: listed (so the refusal is reported) but never fitted.
    var noEvents = _dict();
    rows.forEach(function (r) {
      var iv = String(r.interval);
      noEvents[iv] = (noEvents[iv] === undefined ? true : noEvents[iv]) && !(+r.events > 0);
    });
    Object.keys(noEvents).forEach(function (iv) { if (noEvents[iv] && !perInterval[iv]) perInterval[iv] = []; });
    // Time order: numeric labels sort numerically ("2" before "10"); otherwise the string order as before.
    var NUM = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/;
    // Numeric labels first, in numeric order; then the others in string order (a total order).
    var intervalIds = Object.keys(perInterval).sort(function (a, b) {
      var na = NUM.test(a) && isFinite(+a), nb = NUM.test(b) && isFinite(+b);
      if (na !== nb) return na ? -1 : 1;
      if (na && +a !== +b) return +a - +b;
      return a < b ? -1 : a > b ? 1 : 0;
    });
    var intervals = {}, warnings = omissions.slice();
    var pool = _dict(); // treatment -> {sw, swy}
    // Network-wide reference: the pooled table averages log-HRs across intervals, which is only
    // meaningful against ONE comparator. An interval without it is reported but not pooled.
    var participating = [];
    intervalIds.forEach(function (iv) { perInterval[iv].forEach(function (c) { participating.push(c.t1, c.t2); }); });
    var globalRef = participating.sort()[0];
    if (opts.ref != null && String(opts.ref) !== "") {
      if (participating.indexOf(String(opts.ref)) < 0) throw new Error("reference must participate in a within-study comparison");
      globalRef = String(opts.ref);
    }
    intervalIds.forEach(function (iv) {
      if (noEvents[iv]) {
        warnings.push("interval " + iv + ": no events in any arm, so the hazard ratio is not identifiable; interval refused (not fitted, not pooled)");
        return;
      }
      var res = global.AlmNmaMultiarm.fit(perInterval[iv], { model: model, ref: globalRef, method: method });
      if (!res.ok) { warnings.push("interval " + iv + ": " + res.error); return; }
      if (model === "re" && !(res.df > 0)) {
        // No residual df: the data carry no information on tau^2 (a REML/ML maximum here is a flat-likelihood
        // artefact). netmeta and rma.mv give tau^2 = 0, i.e. the common-effect fit; do the same and say so.
        res = global.AlmNmaMultiarm.fit(perInterval[iv], { model: "fe", ref: globalRef });
        if (!res.ok) { warnings.push("interval " + iv + ": " + res.error); return; }
        res.tau2 = 0;
        warnings.push("interval " + iv + ": heterogeneity not estimable without residual information; τ² set to 0 (common-effect estimates), as netmeta");
      }
      var poolThis = res.refTreat === globalRef;
      if (!poolThis) warnings.push("interval " + iv + ": reference " + globalRef + " absent (effects vs " + res.refTreat + "); not pooled");
      var eff = {};
      for (var k = 0; k < res.nonref.length; k++) {
        var t = res.nonref[k], lhr = res.d[k], se = Math.sqrt(res.cov[k][k]);
        _put(eff, t, { logHR: lhr, se: se });
        if (poolThis && isFinite(lhr) && isFinite(se) && se > 0) {
          var w = 1 / (se * se);
          pool[t] = pool[t] || { sw: 0, swy: 0 };
          pool[t].sw += w; pool[t].swy += w * lhr;
        }
      }
      _put(intervals, iv, { refTreat: res.refTreat, treatments: res.treatments, effects: eff, tau2: res.tau2 });
    });
    var pooled = {};
    Object.keys(pool).forEach(function (t) {
      if (pool[t].sw > 0) _put(pooled, t, { logHR: pool[t].swy / pool[t].sw, se: Math.sqrt(1 / pool[t].sw) });
    });
    var out = { intervalIds: intervalIds, intervals: intervals, pooled: pooled, warnings: warnings, globalRef: globalRef };
    if (opts.method != null) out.method = String(method).toUpperCase();   // only when requested: default output unchanged
    return out;
  }

  var api = { fit: fit, buildContrasts: buildContrasts, _logHazard: _logHazard };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNmaSurvivalNPH = api;
})(typeof window !== "undefined" ? window : globalThis);
