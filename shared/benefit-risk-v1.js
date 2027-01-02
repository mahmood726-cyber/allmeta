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
    var weightReasons = [];
    if (criteria.some(function (c) { return c.weight < 0; })) weightReasons.push("Negative weights were set to zero.");
    if (!(weightSum > 0)) weightReasons.push("No positive weights remained; equal weights were used.");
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
      weightsAdjusted: weightReasons.length > 0,
      weightsAdjustmentReason: weightReasons.join(" "),
      weightsNorm: criteria.map(function (c, i) { return { id: c.id, weight: weights[i] }; }),
      ranges: ranges,
      deterministic: detSorted,
      smaa: smaa,
      evpi: Math.max(0, evpi)
    };
  }

  // Weight sensitivity. (1) For each criterion j, its weight is moved from 0 to 1 and the other
  // weights keep their ratios (w_i = (1 - w_j) * W_i / (1 - W_j)). Total value at the mean
  // performance is linear in w_j, so the leader changes only where two lines cross; those
  // crossings are found exactly and the leader is reported on every interval between them.
  // (2) SMAA-2 with no weight information: weights drawn uniformly on the simplex (Dirichlet(1))
  // together with the performance draws, giving P(best) when nothing is known about the weights.
  function weightSensitivity(input) {
    input = input || {};
    var criteria = input.criteria || [], treatments = input.treatments || [];
    var iters = input.iterations != null ? input.iterations : 10000;
    var seed = input.seed != null ? input.seed : 12345;
    var base = analyze({ criteria: criteria, treatments: treatments, iterations: 1, seed: seed });
    if (!base.ok) return base;
    var ranges = base.ranges, W = base.weightsNorm.map(function (x) { return x.weight; });
    var C = criteria.length, K = treatments.length;
    var V = treatments.map(function (t) { return criteria.map(function (c, i) {
      return drawValue(t.perf[c.id].mean, ranges[i], _entered(c)); }); });
    var name = function (k) { return treatments[k].name || treatments[k].id; };
    var sweeps = criteria.map(function (c, j) {
      if (C < 2 || W[j] >= 1) return { id: c.id, baseWeight: W[j], intervals: [], note: "needs another criterion with positive weight" };
      var a = [], b = [];
      for (var t = 0; t < K; t++) {
        var rest = 0; for (var i = 0; i < C; i++) if (i !== j) rest += W[i] * V[t][i] / (1 - W[j]);
        a.push(V[t][j]); b.push(rest);
      }
      var cuts = [0, 1];
      for (var s1 = 0; s1 < K; s1++) for (var s2 = s1 + 1; s2 < K; s2++) {
        var db = b[s1] - b[s2], da = a[s1] - a[s2], den = db - da;
        if (den !== 0) { var x = db / den; if (x > 0 && x < 1) cuts.push(x); }
      }
      cuts.sort(function (p, q) { return p - q; });
      // every alternative with the highest value leads: ties are named together, not given to the first-listed one
      var leaderAt = function (w) {
        var v = a.map(function (x, t) { return w * x + (1 - w) * b[t]; }), top = Math.max.apply(null, v), idx = [];
        for (var t = 0; t < K; t++) if (v[t] >= top - 1e-12) idx.push(t);
        return idx;
      };
      var names = function (idx) { return idx.map(name).join(" = "); };
      var iv = [];
      for (var q = 0; q + 1 < cuts.length; q++) {
        if (cuts[q + 1] - cuts[q] < 1e-12) continue;
        var L = leaderAt((cuts[q] + cuts[q + 1]) / 2);
        if (iv.length && iv[iv.length - 1].leaderIndices.join() === L.join()) iv[iv.length - 1].to = cuts[q + 1];
        else iv.push({ from: cuts[q], to: cuts[q + 1], leaderIndex: L[0], leaderIndices: L, leader: names(L) });
      }
      return { id: c.id, baseWeight: W[j], baseLeader: names(leaderAt(W[j])), intervals: iv };
    });
    // random weights
    var rng = mulberry32((seed ^ 0x9E3779B9) >>> 0), win = new Array(K).fill(0);
    for (var it = 0; it < iters; it++) {
      var g = [], gs = 0;
      for (var i = 0; i < C; i++) { var e = -Math.log(1 - rng()); g.push(e); gs += e; }   // Exp(1) -> Dirichlet(1)
      var bestV = -Infinity, vals = [];
      for (var k = 0; k < K; k++) {
        var v = 0;
        for (var i2 = 0; i2 < C; i2++) {
          var p = treatments[k].perf[criteria[i2].id], x = p.mean;
          if (isFinite(p.se) && p.se > 0) x += p.se * normal(rng);
          v += (g[i2] / gs) * drawValue(x, ranges[i2], _entered(criteria[i2]));
        }
        vals.push(v);
        if (v > bestV) bestV = v;
      }
      for (var k3 = 0; k3 < K; k3++) if (vals[k3] === bestV) win[k3]++;   // ties share the best rank, as in analyze()
    }
    return { ok: true, iterations: iters, seed: seed, sweeps: sweeps,
      randomWeights: treatments.map(function (t, k) { return { id: t.id, name: name(k), pBest: win[k] / iters }; }) };
  }

  var api = { analyze: analyze, weightSensitivity: weightSensitivity, partialValue: partialValue, _mulberry32: mulberry32 };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmBenefitRisk = api;
})(typeof window !== "undefined" ? window : globalThis);
