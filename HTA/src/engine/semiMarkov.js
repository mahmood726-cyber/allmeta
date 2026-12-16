/**
 * Semi-Markov Cohort Engine
 * Extends Markov with sojourn-time (time-in-state) dependent transitions.
 *
 * Uses tunnel states internally to track time-in-state for each sub-cohort,
 * then aggregates back to named states for output.
 *
 * Sojourn distribution types:
 *   - constant: standard Markov (rate-based, time-independent)
 *   - weibull:  h(t) = (shape/scale) * (t/scale)^(shape-1)
 *   - gamma:    hazard from gamma PDF / survival at time-in-state t
 *   - lognormal: hazard from lognormal PDF / survival at time-in-state t
 *
 * Reference: RFC-005 Determinism Contract
 */

'use strict';

// Upper-tail probabilities (shared/upper-tail.js): index.html loads it before the engines; under Node it is required here.
if (typeof globalThis !== 'undefined' && !globalThis.AlmTail && typeof require === 'function') {
    try { globalThis.AlmTail = require('../../../shared/upper-tail.js'); } catch (e) { /* series fallbacks below */ }
}
function upperNormal(z) {
    var T = (typeof globalThis !== 'undefined') ? globalThis.AlmTail : null;
    return T ? T.pnormUpper(z) : 1 - normalCDF(z);
}
function upperGamma(a, x) {
    var T = (typeof globalThis !== 'undefined') ? globalThis.AlmTail : null;
    return T ? T.pgammaUpper(x, a) : 1 - lowerIncompleteGamma(a, x);
}
// 32-point Gauss-Legendre rule on [0, 1]
var GL32 = (function() {
    var n = 32, x = [], w = [];
    for (var i = 0; i < n; i++) {
        var z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), pp = 1;
        for (var it = 0; it < 100; it++) {
            var p1 = 1, p2 = 0;
            for (var j = 1; j <= n; j++) { var p3 = p2; p2 = p1; p1 = ((2 * j - 1) * z * p2 - (j - 1) * p3) / j; }
            pp = n * (z * p1 - p2) / (z * z - 1);
            var dz = p1 / pp; z -= dz;
            if (Math.abs(dz) < 1e-16) break;
        }
        x.push((1 - z) / 2); w.push(1 / ((1 - z * z) * pp * pp));
    }
    return { x: x, w: w };
})();

// ---------- Dependency resolution ----------

var PCG32Ref = (function() {
    if (typeof globalThis !== 'undefined' && globalThis.PCG32) return globalThis.PCG32;
    if (typeof require === 'function') { try { return require('../utils/pcg32').PCG32; } catch(e) {} }
    return null;
})();

var KahanSumRef = (function() {
    if (typeof globalThis !== 'undefined' && globalThis.KahanSum) return globalThis.KahanSum;
    if (typeof require === 'function') { try { return require('../utils/kahan').KahanSum; } catch(e) {} }
    return null;
})();

// ---------- Math helpers ----------

/**
 * Gamma function via Lanczos approximation (for PDF computation).
 */
function gammaFunction(z) {
    // Poles at 0, -1, -2, ... where sin(PI*z)=0 would cause division by zero
    if (z <= 0 && z === Math.floor(z)) return Infinity;
    if (z < 0.5) {
        return Math.PI / (Math.sin(Math.PI * z) * gammaFunction(1 - z));
    }
    z -= 1;
    var g = 7;
    var c = [
        0.99999999999980993,
        676.5203681218851,
        -1259.1392167224028,
        771.32342877765313,
        -176.61502916214059,
        12.507343278686905,
        -0.13857109526572012,
        9.9843695780195716e-6,
        1.5056327351493116e-7
    ];
    var x = c[0];
    for (var i = 1; i < g + 2; i++) {
        x += c[i] / (z + i);
    }
    var t = z + g + 0.5;
    return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}

/**
 * Lower incomplete gamma function via series expansion.
 * P(a, x) = gamma_inc(a,x) / Gamma(a)
 */
function lowerIncompleteGamma(a, x) {
    if (x < 0) return 0;
    if (x === 0) return 0;
    var sum = 0;
    var term = 1.0 / a;
    sum = term;
    for (var n = 1; n < 200; n++) {
        term *= x / (a + n);
        sum += term;
        if (Math.abs(term) < 1e-14 * Math.abs(sum)) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
}

/**
 * Log-gamma (Stirling-based for simplicity; Lanczos for accuracy).
 */
function logGamma(z) {
    if (z < 0.5) {
        return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
    }
    z -= 1;
    var g = 7;
    var c = [
        0.99999999999980993,
        676.5203681218851,
        -1259.1392167224028,
        771.32342877765313,
        -176.61502916214059,
        12.507343278686905,
        -0.13857109526572012,
        9.9843695780195716e-6,
        1.5056327351493116e-7
    ];
    var x = c[0];
    for (var i = 1; i < g + 2; i++) {
        x += c[i] / (z + i);
    }
    var t = z + g + 0.5;
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

/**
 * Standard normal PDF.
 */
function normalPDF(x) {
    return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

/**
 * Standard normal CDF (Abramowitz & Stegun 7.1.26 via erf).
 */
function normalCDF(x) {
    if (x < -8) return 0;
    if (x > 8) return 1;
    var a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
    var a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
    var sign = 1;
    if (x < 0) { sign = -1; x = -x; }
    var xErf = x / Math.sqrt(2);
    var t = 1.0 / (1.0 + p * xErf);
    var erfApprox = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-xErf * xErf);
    return 0.5 * (1.0 + sign * erfApprox);
}

// ---------- Named Constants ----------

/** Maximum hazard rate cap to prevent numerical overflow (P2-9). */
const MAX_HAZARD_CAP = 100;

// ---------- SemiMarkovEngine ----------

class SemiMarkovEngine {
    /**
     * @param {Object} options
     * @param {number} [options.maxCycles=100]
     * @param {number} [options.tolerance=1e-9]
     * @param {number} [options.cohortSize=1000]
     * @param {number} [options.seed=12345]
     */
    constructor(options) {
        options = options || {};
        this.maxCycles = Math.min(options.maxCycles != null ? options.maxCycles : 100, 10000);
        this.tolerance = options.tolerance != null ? options.tolerance : 1e-9;
        this.cohortSize = options.cohortSize != null ? options.cohortSize : 1000;
        this.seed = options.seed != null ? options.seed : 12345;
    }

    /**
     * Convert instantaneous hazard rate to cycle transition probability.
     * p = 1 - exp(-h * cycleLength)
     * @param {number} hazard - Instantaneous hazard rate
     * @param {number} [cycleLength=1] - Cycle length in time units
     * @returns {number} Probability in [0, 1]
     */
    hazardToProb(hazard, cycleLength) {
        if (cycleLength == null) cycleLength = 1;
        if (hazard <= 0) return 0;
        var p = 1 - Math.exp(-hazard * cycleLength);
        return Math.min(Math.max(p, 0), 1);
    }

    /**
     * Compute hazard at given time-in-state for a transition specification.
     * @param {Object} transition - Transition spec with type, shape, scale, etc.
     * @param {number} timeInState - Time spent in current state (cycles, >=1)
     * @returns {number} Instantaneous hazard rate
     */
    sojournHazard(transition, timeInState) {
        if (!transition || !transition.type) {
            throw new Error('Invalid transition specification');
        }
        var t = Math.max(timeInState, 1e-10); // avoid division by zero

        switch (transition.type) {
            case 'constant':
                return transition.rate;

            case 'weibull': {
                // h(t) = (shape/scale) * (t/scale)^(shape-1)
                var k = transition.shape;
                var lam = transition.scale;
                return (k / lam) * Math.pow(t / lam, k - 1);
            }

            case 'gamma': {
                // Gamma hazard = f(t) / S(t)
                // f(t) = t^(a-1) * exp(-t/b) / (b^a * Gamma(a))
                // S(t) = 1 - P(a, t/b)  where P is regularized lower incomplete gamma
                var a = transition.shape;
                var b = transition.scale;
                var logPdf = (a - 1) * Math.log(t) - t / b - a * Math.log(b) - logGamma(a);
                var pdf = Math.exp(logPdf);
                var survival = upperGamma(a, t / b);   // exact upper tail, not 1 - CDF
                if (!(survival > 0)) return MAX_HAZARD_CAP; // effectively certain transition
                return pdf / survival;
            }

            case 'lognormal': {
                // Lognormal hazard = f(t) / S(t)
                // f(t) = (1/(t * sigma * sqrt(2pi))) * exp(-(log(t)-mu)^2 / (2*sigma^2))
                // S(t) = 1 - Phi((log(t) - mu) / sigma)
                var mu = transition.meanlog != null ? transition.meanlog : Math.log(transition.scale);
                var sigma = transition.sdlog != null ? transition.sdlog : transition.shape;
                var z = (Math.log(t) - mu) / sigma;
                var pdf_val = Math.exp(-0.5 * z * z) / (t * sigma * Math.sqrt(2 * Math.PI));
                var surv = upperNormal(z);   // exact upper tail, not 1 - CDF
                if (!(surv > 0)) return MAX_HAZARD_CAP;
                return pdf_val / surv;
            }

            default:
                throw new Error('Unknown transition type: ' + transition.type);
        }
    }

    /**
     * Determine whether a transition spec is sojourn-dependent (time-in-state).
     */
    /**
     * Cumulative hazard H(t) = -log S(t) of a sojourn-time distribution at time-in-state t (time units).
     */
    sojournCumHazard(transition, t) {
        if (!(t > 0)) return 0;
        switch (transition.type) {
            case 'constant': return transition.rate * t;
            case 'weibull': return Math.pow(t / transition.scale, transition.shape);
            case 'gamma': return -Math.log(Math.max(upperGamma(transition.shape, t / transition.scale), 1e-300));
            case 'lognormal': {
                var mu = transition.meanlog != null ? transition.meanlog : Math.log(transition.scale);
                var sigma = transition.sdlog != null ? transition.sdlog : transition.shape;
                return -Math.log(Math.max(upperNormal((Math.log(t) - mu) / sigma), 1e-300));
            }
            default: throw new Error('Unknown transition type: ' + transition.type);
        }
    }

    /**
     * Exact probabilities of leaving a state during one cycle, for a cohort that has already spent
     * `cyclesInState` cycles there: time-in-state runs from a = cyclesInState x cycleLength to b = a + cycleLength.
     *   total   = 1 - S(b)/S(a) = 1 - exp(-sum_j [H_j(b) - H_j(a)])
     *   to j    = integral_a^b h_j(u) exp(-sum_k [H_k(u) - H_k(a)]) du
     * With one exit, or constant hazards only, the split is total x dH_j / sum dH (exact); otherwise the
     * integral is evaluated by 32-point Gauss-Legendre on a few panels (in u = L x^q when a hazard is unbounded at 0).
     * (What stood here was 1 - exp(-h(cyclesInState + 1) x cycleLength): the hazard at one point, read at a
     * time counted in cycles, standing in for the hazard integrated over the cycle.)
     */
    _cycleProbabilities(exits, cyclesInState, cycleLength) {
        var self = this, a = cyclesInState * cycleLength, L = cycleLength;
        var dH = exits.map(function(e) { return self.sojournCumHazard(e.spec, a + L) - self.sojournCumHazard(e.spec, a); });
        var sum = dH.reduce(function(x, y) { return x + y; }, 0);
        var total = sum > 0 ? Math.min(1, Math.max(0, -Math.expm1(-sum))) : 0;
        var allConstant = exits.every(function(e) { return e.spec.type === 'constant'; });
        var probs;
        if (!(sum > 0)) {
            probs = exits.map(function() { return 0; });
        } else if (exits.length === 1 || allConstant || !isFinite(sum)) {
            probs = dH.map(function(d) { return isFinite(sum) ? total * d / sum : (isFinite(d) ? 0 : total); });
        } else {
            var kmin = 1;
            exits.forEach(function(e) { if ((e.spec.type === 'weibull' || e.spec.type === 'gamma') && e.spec.shape < kmin) kmin = e.spec.shape; });
            var q = (a === 0 && kmin < 1) ? 4 / kmin : 1;
            var Ha = exits.map(function(e) { return self.sojournCumHazard(e.spec, a); });
            probs = exits.map(function() { return 0; });
            // panels: finer towards time-in-state 0, where hazards change fastest
            var cuts = a === 0 ? [0, 1 / 1024, 1 / 256, 1 / 64, 1 / 16, 1 / 4, 1] : [0, 0.5, 1];
            for (var c = 0; c + 1 < cuts.length; c++) {
                var lo = a + L * cuts[c], width = L * (cuts[c + 1] - cuts[c]);
                var qq = (c === 0) ? q : 1;
                for (var g = 0; g < GL32.x.length; g++) {
                    var xg = GL32.x[g], u = lo + width * Math.pow(xg, qq), jac = width * qq * Math.pow(xg, qq - 1) * GL32.w[g];
                    var Hu = 0;
                    for (var k = 0; k < exits.length; k++) Hu += self.sojournCumHazard(exits[k].spec, u) - Ha[k];
                    var surv = Math.exp(-Hu);
                    for (var j = 0; j < exits.length; j++) probs[j] += jac * self.sojournHazard(exits[j].spec, u) * surv;
                }
            }
            var ps = probs.reduce(function(x, y) { return x + y; }, 0);
            probs = probs.map(function(pv, j) { return ps > 0 ? pv * total / ps : total * dH[j] / sum; });
        }
        return { total: total, probs: exits.map(function(e, j) { return { toIdx: e.toIdx, prob: probs[j] }; }) };
    }

    _isSojournDependent(transition) {
        return transition.type !== 'constant';
    }

    /**
     * Validate the config object before running the model.
     * @param {Object} config
     * @throws {Error} on invalid configuration
     */
    _validateConfig(config) {
        var validTypes = ['constant', 'weibull', 'gamma', 'lognormal'];

        if (!config.states || !Array.isArray(config.states) || config.states.length === 0) {
            throw new Error('Config validation: states must be a non-empty array');
        }

        if (config.initial) {
            var sum = 0;
            for (var i = 0; i < config.initial.length; i++) {
                sum += config.initial[i];
            }
            if (Math.abs(sum - 1.0) > 0.01) {
                throw new Error('Config validation: initial distribution must sum to ~1.0 (got ' + sum + ')');
            }
        }

        if (config.timeHorizon != null && config.timeHorizon <= 0) {
            throw new Error('Config validation: timeHorizon must be positive');
        }

        if (config.transitions) {
            for (var key in config.transitions) {
                if (!config.transitions.hasOwnProperty(key)) continue;

                if (key.indexOf('->') === -1) {
                    throw new Error('Config validation: transition key must contain "->": ' + key);
                }

                var spec = config.transitions[key];
                if (!spec || !spec.type) {
                    throw new Error('Config validation: transition must have a type: ' + key);
                }

                if (validTypes.indexOf(spec.type) === -1) {
                    throw new Error('Config validation: invalid transition type "' + spec.type + '" for ' + key + '. Valid types: ' + validTypes.join(', '));
                }

                if (spec.type === 'constant') {
                    if (spec.rate == null || spec.rate < 0) {
                        throw new Error('Config validation: constant rate must be >= 0 for ' + key);
                    }
                }

                if (spec.type === 'weibull' || spec.type === 'gamma') {
                    if (spec.shape == null || spec.shape <= 0) {
                        throw new Error('Config validation: ' + spec.type + ' shape must be > 0 for ' + key);
                    }
                    if (spec.scale == null || spec.scale <= 0) {
                        throw new Error('Config validation: ' + spec.type + ' scale must be > 0 for ' + key);
                    }
                }
            }
        }
    }

    /**
     * Run the semi-Markov cohort model.
     *
     * @param {Object} config
     * @param {string[]} config.states - State names
     * @param {number[]} config.initial - Initial distribution (sums to 1)
     * @param {Object} config.transitions - Keyed 'From->To': {type, shape, scale, rate, ...}
     * @param {Object} config.costs - State costs (per cycle)
     * @param {Object} config.utilities - State utilities (QALYs per cycle)
     * @param {number} config.timeHorizon - Number of cycles to simulate
     * @param {number} [config.discountRate=0.035] - Annual discount rate (fallback for both costs and outcomes)
     * @param {number} [config.discountRateCosts] - Discount rate for costs (overrides discountRate)
     * @param {number} [config.discountRateOutcomes] - Discount rate for outcomes/QALYs (overrides discountRate)
     * @param {number} [config.cycleLength=1] - Cycle length
     * @param {boolean} [config.halfCycleCorrection=false] - Apply trapezoidal half-cycle correction
     * @returns {Object} Results: stateTrace, totalCosts, totalQALYs, perCycle, sojournStats
     */
    run(config) {
        this._validateConfig(config);

        var states = config.states;
        var nStates = states.length;
        var timeHorizon = config.timeHorizon || this.maxCycles;
        var discountRate = config.discountRate != null ? config.discountRate : 0.035;
        var discountRateCosts = config.discountRateCosts != null ? config.discountRateCosts : discountRate;
        var discountRateOutcomes = config.discountRateOutcomes != null ? config.discountRateOutcomes : discountRate;
        var cycleLength = config.cycleLength != null ? config.cycleLength : 1;
        var halfCycleCorrection = config.halfCycleCorrection || false;
        var maxTunnel = Math.min(timeHorizon, this.maxCycles);
        var costs = config.costs || {};
        var utilities = config.utilities || {};

        // Parse transitions: identify which state pairs are sojourn-dependent
        var transitionMap = {}; // key: 'fromIdx->toIdx', value: transition spec
        var hasSojourn = new Array(nStates).fill(false); // does this state have sojourn-dependent exits?

        for (var key in config.transitions) {
            if (!config.transitions.hasOwnProperty(key)) continue;
            var parts = key.split('->');
            var fromName = parts[0].trim();
            var toName = parts[1].trim();
            var fromIdx = states.indexOf(fromName);
            var toIdx = states.indexOf(toName);
            if (fromIdx < 0 || toIdx < 0) {
                throw new Error('Unknown state in transition: ' + key);
            }
            var spec = config.transitions[key];
            transitionMap[fromIdx + '->' + toIdx] = spec;
            if (this._isSojournDependent(spec)) {
                hasSojourn[fromIdx] = true;
            }
        }

        // Build tunnel state structure
        // For states with sojourn-dependent exits, we create tunnel[state][timeInState] sub-cohorts
        // tunnelPop[stateIdx][timeInState] = proportion of cohort in that tunnel
        // P2-2: Pre-allocate two sets of buffers and swap, instead of allocating every cycle
        var tunnelPop = [];
        var tunnelPopSwap = []; // second buffer for double-buffering
        for (var s = 0; s < nStates; s++) {
            var len = hasSojourn[s] ? (maxTunnel + 1) : 1;
            tunnelPop[s] = new Float64Array(len);
            tunnelPopSwap[s] = new Float64Array(len);
        }

        // Set initial distribution
        var initial = config.initial;
        for (var s = 0; s < nStates; s++) {
            tunnelPop[s][0] = initial[s] || 0;
        }

        // Identify absorbing states (no transitions out)
        var isAbsorbing = new Array(nStates).fill(true);
        for (var key in transitionMap) {
            var fromIdx = parseInt(key.split('->')[0]);
            isAbsorbing[fromIdx] = false;
        }

        // Exits of each state, and a cache of their per-cycle probabilities
        var exitsFrom = [];
        for (var s = 0; s < nStates; s++) exitsFrom.push([]);
        for (var key in transitionMap) {
            var kp = key.split('->');
            exitsFrom[parseInt(kp[0])].push({ toIdx: parseInt(kp[1]), spec: transitionMap[key] });
        }
        var probCache = {};

        // State trace: stateTrace[cycle][stateIdx] = proportion in state
        var stateTrace = [];
        var perCycle = [];
        var KahanClass = KahanSumRef || { sum: function(arr) { var s=0; for(var i=0;i<arr.length;i++) s+=arr[i]; return s; } };

        // Accumulators for sojourn stats
        var sojournTimeSum = new Float64Array(nStates);
        var sojournWeightSum = new Float64Array(nStates);

        // Record initial state
        var initialAgg = new Float64Array(nStates);
        for (var s = 0; s < nStates; s++) {
            var total = 0;
            for (var t = 0; t < tunnelPop[s].length; t++) {
                total += tunnelPop[s][t];
            }
            initialAgg[s] = total;
        }
        stateTrace.push(Array.from(initialAgg));

        // Store previous cycle's aggregated population for half-cycle correction
        var prevAggPop = Array.from(initialAgg);

        // Simulate cycles
        for (var cycle = 0; cycle < timeHorizon; cycle++) {
            var discountFactorCosts = 1.0 / Math.pow(1 + discountRateCosts, cycle);
            var discountFactorOutcomes = 1.0 / Math.pow(1 + discountRateOutcomes, cycle);

            // Compute aggregated state proportions for cost/utility calculation
            var aggPop = new Float64Array(nStates);
            for (var s = 0; s < nStates; s++) {
                var total = 0;
                for (var t = 0; t < tunnelPop[s].length; t++) {
                    total += tunnelPop[s][t];
                }
                aggPop[s] = total;
            }

            // Compute per-cycle costs and QALYs
            var cycleCost = 0;
            var cycleQaly = 0;
            for (var s = 0; s < nStates; s++) {
                var stateName = states[s];
                var c = costs[stateName] != null ? costs[stateName] : 0;
                var u = utilities[stateName] != null ? utilities[stateName] : 0;
                // Half-cycle correction: trapezoidal average of current and previous cycle populations
                var effectivePop = halfCycleCorrection ? 0.5 * (aggPop[s] + prevAggPop[s]) : aggPop[s];
                cycleCost += effectivePop * c;
                cycleQaly += effectivePop * u;
            }
            perCycle.push({
                cycle: cycle,
                costs: cycleCost * discountFactorCosts,
                qalys: cycleQaly * discountFactorOutcomes,
                stateProportions: Array.from(aggPop)
            });

            // Transition: build new tunnel populations (P2-2: reuse pre-allocated swap buffers)
            var newTunnelPop = tunnelPopSwap;
            for (var s = 0; s < nStates; s++) {
                newTunnelPop[s].fill(0);
            }

            // Process each state
            for (var fromS = 0; fromS < nStates; fromS++) {
                if (isAbsorbing[fromS]) {
                    // Absorbing: all sub-cohorts stay
                    for (var t = 0; t < tunnelPop[fromS].length; t++) {
                        if (tunnelPop[fromS][t] > 0) {
                            var newT = hasSojourn[fromS] ? Math.min(t + 1, maxTunnel) : 0;
                            newTunnelPop[fromS][newT] += tunnelPop[fromS][t];
                        }
                    }
                    continue;
                }

                // For each tunnel slot in this state
                for (var t = 0; t < tunnelPop[fromS].length; t++) {
                    var pop = tunnelPop[fromS][t];
                    if (pop < 1e-15) continue;

                    var timeInState = hasSojourn[fromS] ? (t + 1) : 1; // time in state (1-based)

                    // Collect sojourn stats
                    sojournTimeSum[fromS] += pop * timeInState;
                    sojournWeightSum[fromS] += pop;

                    // Exact probabilities of leaving during this cycle (cached per state and tunnel slot)
                    var cacheKey = fromS + ':' + t;
                    if (!probCache[cacheKey]) {
                        probCache[cacheKey] = this._cycleProbabilities(exitsFrom[fromS], hasSojourn[fromS] ? t : 0, cycleLength);
                    }
                    var totalTransProb = probCache[cacheKey].total;
                    var transProbs = probCache[cacheKey].probs;

                    // Distribute population
                    var stayProp = pop * (1 - totalTransProb);
                    var newTStay = hasSojourn[fromS] ? Math.min(t + 1, maxTunnel) : 0;
                    newTunnelPop[fromS][newTStay] += stayProp;

                    for (var i = 0; i < transProbs.length; i++) {
                        var tp = transProbs[i];
                        var movePop = pop * tp.prob;
                        // Arriving in new state at time-in-state = 0
                        newTunnelPop[tp.toIdx][0] += movePop;
                    }
                }
            }

            // P2-2: Swap buffers — old tunnelPop becomes the swap for next cycle
            var tmpPop = tunnelPop;
            tunnelPop = newTunnelPop;
            tunnelPopSwap = tmpPop;

            // Record state trace after transition
            var cycleAgg = new Float64Array(nStates);
            for (var s = 0; s < nStates; s++) {
                var total = 0;
                for (var tt = 0; tt < tunnelPop[s].length; tt++) {
                    total += tunnelPop[s][tt];
                }
                cycleAgg[s] = total;
            }
            stateTrace.push(Array.from(cycleAgg));

            // Update previous population for half-cycle correction
            prevAggPop = Array.from(aggPop);
        }

        // Compute totals
        var totalCosts = 0;
        var totalQALYs = 0;
        for (var i = 0; i < perCycle.length; i++) {
            totalCosts += perCycle[i].costs;
            totalQALYs += perCycle[i].qalys;
        }

        // Compute sojourn stats
        var sojournStats = {};
        for (var s = 0; s < nStates; s++) {
            var meanTime = sojournWeightSum[s] > 0 ? sojournTimeSum[s] / sojournWeightSum[s] : 0;
            sojournStats[states[s]] = {
                meanTimeInState: meanTime
            };
        }

        return {
            stateTrace: stateTrace,
            totalCosts: totalCosts,
            totalQALYs: totalQALYs,
            perCycle: perCycle,
            sojournStats: sojournStats
        };
    }
}

// ---------- Export ----------

if (typeof window !== 'undefined') {
    window.SemiMarkovEngine = SemiMarkovEngine;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { SemiMarkovEngine };
}
