/* shared/benefit-risk-v1.js — probabilistic benefit-risk MCDA + value of
 * information for a network/pairwise evidence set.
 *
 * Integrated idea from the glp1-obesity-mbnma workbook's benefit-risk arm,
 * implemented as fixed-weight MCDA with independent normal measurements:
 *   1. Partial value functions map each criterion (benefit or harm) onto [0,1] at the
 *      entered means. With no endpoints entered, the scale runs from the lowest lower 95%
 *      limit to the highest upper 95% limit (mean -/+ 1.96 SE) over the treatments, as in
 *      JSMAA/ADDIS; it only sets the scale, so a rare simulated draw may fall outside [0,1].
 *      Endpoints the user enters do bound the draws.
 *   2. Deterministic MCDA: total value = Σ weight_c · value_c(performance).
 *   3. SMAA: propagate each treatment×criterion uncertainty (mean,SE) by Monte
 *      Carlo → rank-acceptability (P(best), full rank distribution).
 *   4. EVPI: E[max_t V_t] − max_t E[V_t] — the value of resolving the decision
 *      uncertainty conditional on this value model.
 *
 * Weights are value
 * judgements, the value functions are linear, and EVPI is on the value scale —
 * the app must surface those caveats. Deterministic (seeded PRNG) so runs
 * reproduce. Pure + dual-mode. Browser global: window.AlmBenefitRisk.
 */
(function (global) {
  "use strict";

  // seeded PRNG (mulberry32) + standard normal (Box-Muller) — deterministic.
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function normal(rng) {
    var u = 0, v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

  // Linear partial value: value 0 at `worst`, 1 at `best`. For a benefit
  // best>worst; for a harm best<worst — the same formula handles both.
  function partialValue(x, worst, best) {
    if (best === worst) return 0.5;
    return clamp01((x - worst) / (best - worst));
  }

  function _entered(c) { return isFinite(c.worst) && isFinite(c.best); }

  // Resolve each criterion's (worst,best) endpoints: explicit if given, else the span of the
  // treatments' 95% intervals (mean -/+ Z95*SE; just the mean where no SE is given), oriented by
  // type ('benefit' higher better). A scale from the means alone is as narrow as the gap between
  // the means, so one SE on a criterion with nearly equal means could outweigh every other criterion.
  var Z95 = 1.959963984540054;   // qnorm(0.975)
  function _ranges(criteria, treatments) {
    return criteria.map(function (c) {
      var w = c.worst, b = c.best;
      if (!_entered(c)) {
        var lo = Infinity, hi = -Infinity;
        treatments.forEach(function (t) {
          var p = t.perf[c.id] || {};
          if (!isFinite(p.mean)) return;
          var h = isFinite(p.se) && p.se > 0 ? Z95 * p.se : 0;
          lo = Math.min(lo, p.mean - h); hi = Math.max(hi, p.mean + h);
        });
        if (lo === hi) { lo -= 0.5; hi += 0.5; }
        if (c.type === "harm") { w = hi; b = lo; } else { w = lo; b = hi; }
      }
      return { id: c.id, worst: w, best: b };
    });
  }
  function _normWeights(criteria) {
    var s = criteria.reduce(function (a, c) { return a + (isFinite(c.weight) ? Math.max(0, c.weight) : 0); }, 0);
    if (!(s > 0)) return criteria.map(function () { return 1 / criteria.length; });
    return criteria.map(function (c) { return Math.max(0, c.weight || 0) / s; });
  }

  // One simulated draw. Cutting draws off at the ends of the default scale would turn
  // every draw beyond them into a tie and bias the mean value, so only user-entered endpoints bound them.
  function drawValue(x, range, entered) {
    if (entered || range.best === range.worst) return partialValue(x, range.worst, range.best);
    return (x - range.worst) / (range.best - range.worst);
  }

  function totalValue(treatment, criteria, ranges, weights, samplePerf) {
    var v = 0;
    for (var i = 0; i < criteria.length; i++) {
      var p = (samplePerf || treatment.perf)[criteria[i].id] || {};
      var x = p.mean; if (!isFinite(x)) x = (treatment.perf[criteria[i].id] || {}).mean;
      v += weights[i] * drawValue(x, ranges[i], !samplePerf || _entered(criteria[i]));
    }
    return v;
  }

  function analyze(input) {
    input = input || {};
    var criteria = input.criteria || [];
    var treatments = input.treatments || [];
    var iters = input.iterations != null ? input.iterations : 10000;
    var seed = input.seed != null ? input.seed : 12345;
    if (criteria.length < 1 || treatments.length < 2) return { ok: false, error: "need ≥1 criterion and ≥2 treatments" };

    if (!Number.isSafeInteger(iters) || iters < 1 || !Number.isInteger(seed) || seed < 0 || seed > 4294967295)
      return { ok: false, error: "invalid integer iterations or unsigned seed" };
    var weightSum = 0;
    for (var ci = 0; ci < criteria.length; ci++) {
      var criterion = criteria[ci];
      if (!Number.isFinite(criterion.weight)) return { ok: false, error: "nonfinite weight for criterion " + criterion.id };
      weightSum += Math.max(0, criterion.weight);
      if ((criterion.worst !== undefined || criterion.best !== undefined) &&
          (!Number.isFinite(criterion.worst) || !Number.isFinite(criterion.best)))
        return { ok: false, error: "invalid endpoints for criterion " + criterion.id };
    }
    if (!Number.isFinite(weightSum)) return { ok: false, error: "weight sum overflow" };

    // Every treatment must have a finite mean for every criterion — a missing
    // cell would otherwise flow undefined NaN into totalValue, the SMAA argmax,
    // EVPI, and bar() rendering with no warning.
    for (var ti = 0; ti < treatments.length; ti++) {
      for (var cj = 0; cj < criteria.length; cj++) {
        var cell = treatments[ti].perf ? treatments[ti].perf[criteria[cj].id] : null;
        if (!(cell && Number.isFinite(cell.mean))) {
          return { ok: false, error: "treatment " + (treatments[ti].name || treatments[ti].id) + " missing performance for criterion " + criteria[cj].id };
        }
        if (cell.se !== undefined && (!Number.isFinite(cell.se) || cell.se < 0))
          return { ok: false, error: "invalid SE for treatment " + (treatments[ti].name || treatments[ti].id) + ", criterion " + criteria[cj].id };
      }
    }
    var ranges = _ranges(criteria, treatments);
    var weights = _normWeights(criteria);
    for (var ri = 0; ri < ranges.length; ri++) {
      if (!Number.isFinite(ranges[ri].best - ranges[ri].worst) || treatments.some(function (t) {
        return !Number.isFinite(t.perf[criteria[ri].id].mean - ranges[ri].worst);
      })) return { ok: false, error: "range arithmetic overflow for criterion " + criteria[ri].id };
    }

    // deterministic MCDA (at the mean performance)
    var det = treatments.map(function (t) { return { id: t.id, name: t.name || t.id, value: totalValue(t, criteria, ranges, weights, null) }; });
    // Ties share the best rank they occupy (competition ranking, as smaa::smaa.ranks), so the
    // result never depends on the order the treatments were entered.
    det.forEach(function (d) { d.rank = 1 + det.filter(function (o) { return o.value > d.value; }).length; });
    var detSorted = det.slice().sort(function (a, b) { return b.value - a.value; });

    // SMAA + EVPI via Monte Carlo
    var rng = mulberry32(seed);
    var K = treatments.length;
    var winCount = new Array(K).fill(0);
    var rankCount = treatments.map(function () { return new Array(K).fill(0); });
    var sumV = new Array(K).fill(0), m2V = new Array(K).fill(0);   // Welford: running mean + sum of squared deviations
    var sumPerfect = 0;
    for (var it = 0; it < iters; it++) {
      var vals = new Array(K);
      for (var k = 0; k < K; k++) {
        var sp = {};
        for (var c = 0; c < criteria.length; c++) {
          var perf = treatments[k].perf[criteria[c].id] || {};
          var m = perf.mean, se = perf.se;
          var sampled = isFinite(se) && se > 0 ? m + se * normal(rng) : m;
          if (!Number.isFinite(sampled) || !Number.isFinite(sampled - ranges[c].worst))
            return { ok: false, error: "sample arithmetic overflow for treatment " + (treatments[k].name || treatments[k].id) + ", criterion " + criteria[c].id };
          sp[criteria[c].id] = { mean: sampled };
        }
        vals[k] = totalValue(treatments[k], criteria, ranges, weights, sp);
        var dlt = vals[k] - (it > 0 ? sumV[k] / it : 0);
        sumV[k] += vals[k];
        m2V[k] += dlt * (vals[k] - sumV[k] / (it + 1));
      }
      // best this iteration
      var bi = 0; for (var j = 1; j < K; j++) if (vals[j] > vals[bi]) bi = j;
      // ranks (1 = best): 1 + number of strictly better alternatives, so tied alternatives
      // (identical inputs, or values at an endpoint the user entered) share the rank instead of the first-listed winning.
      for (var k2 = 0; k2 < K; k2++) {
        var better = 0;
        for (var j2 = 0; j2 < K; j2++) if (vals[j2] > vals[k2]) better++;
        rankCount[k2][better]++;
        if (better === 0) winCount[k2]++;
      }
      sumPerfect += vals[bi];
    }
    var meanV = sumV.map(function (s) { return s / iters; });
    var smaa = treatments.map(function (t, k) {
      return {
        id: t.id, name: t.name || t.id,
        pBest: winCount[k] / iters,
        meanValue: meanV[k],
        valueSE: Math.sqrt(Math.max(0, m2V[k] / iters)),   // SD of the simulated value (divisor N)
        rankAcceptability: rankCount[k].map(function (r) { return r / iters; })
      };
    }).sort(function (a, b) { return b.pBest - a.pBest; });

    var maxMeanV = Math.max.apply(null, meanV);
    var evpi = sumPerfect / iters - maxMeanV;   // E[max V] − max E[V] ≥ 0

    return {
      ok: true, iterations: iters, seed: seed,
      weightsNorm: criteria.map(function (c, i) { return { id: c.id, weight: weights[i] }; }),
      ranges: ranges,
      deterministic: detSorted,
      smaa: smaa,
      evpi: Math.max(0, evpi)
    };
  }

  var api = { analyze: analyze, partialValue: partialValue, _mulberry32: mulberry32 };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmBenefitRisk = api;
})(typeof window !== "undefined" ? window : globalThis);
