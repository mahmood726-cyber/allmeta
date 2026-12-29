/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metafor 4.8-0 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/**
 * HTA Artifact Standard - Editorial Revisions Module
 * Addresses all Research Synthesis Methods editorial concerns
 * @version 1.0.0
 *
 * Implements:
 * - Hartung-Knapp-Sidik-Jonkman (HKSJ) adjustment
 * - Prediction intervals
 * - I² confidence intervals (Q-profile method)
 * - EVPPI calculation
 * - Prior sensitivity analysis
 * - Model selection criteria (AIC, BIC, DIC)
 * - Extrapolation uncertainty
 * - Network meta-analysis with consistency checks
 * - Publication bias tests (Egger, Peters, Harbord)
 * - Trim-and-fill adjustment
 * - Formal numerical validation
 */

'use strict';

// Upper-tail probabilities (shared/upper-tail.js): index.html loads it before the engines;
// under Node (tests, CLI) it is required here. Never compute an upper tail as 1 - CDF.
if (typeof globalThis !== 'undefined' && !globalThis.AlmTail && typeof require === 'function') {
    globalThis.AlmTail = require('../../../shared/upper-tail.js');
}

// ============================================================================
// SECTION 1: HARTUNG-KNAPP-SIDIK-JONKMAN (HKSJ) ADJUSTMENT
// ============================================================================

class HKSJMetaAnalysis {
    constructor(options = {}) {
        this.method = options.method || 'REML'; // tau² estimation method
        this.alpha = options.alpha || 0.05;
        this.maxIter = options.maxIter || 100;
        this.tol = options.tol || 1e-8;
    }

    /**
     * Perform random-effects meta-analysis with HKSJ adjustment
     * Reference: Hartung & Knapp (2001), IntHout et al. (2014)
     */
    analyze(effects, variances, options = {}) {
        const n = effects.length;

        if (n === 0) {
            return this._emptyResult();
        }

        if (n === 1) {
            return this._singleStudyResult(effects[0], variances[0]);
        }

        // Step 1: Estimate tau² using specified method
        const tau2 = this._estimateTau2(effects, variances);

        // Step 2: Calculate random-effects weights
        const weights = variances.map(v => 1 / (v + tau2));
        const sumW = weights.reduce((a, b) => a + b, 0);

        // Step 3: Pooled effect estimate
        const theta = effects.reduce((sum, e, i) => sum + weights[i] * e, 0) / sumW;

        // Step 4: Standard REML variance
        const varTheta = 1 / sumW;

        // Step 5: HKSJ correction factor q
        // q = (1/(k-1)) * Σ w_i (y_i - θ)²
        let qHKSJ = 0;
        for (let i = 0; i < n; i++) {
            qHKSJ += weights[i] * Math.pow(effects[i] - theta, 2);
        }
        qHKSJ = qHKSJ / (n - 1);

        // Step 6: HKSJ-adjusted variance
        const varHKSJ = varTheta * Math.max(1, qHKSJ);
        const seHKSJ = Math.sqrt(varHKSJ);

        // Step 7: Use t-distribution with k-1 df (instead of normal)
        const tCrit = this._tQuantile(1 - this.alpha / 2, n - 1);

        // Step 8: HKSJ-adjusted confidence interval
        const ciLower = theta - tCrit * seHKSJ;
        const ciUpper = theta + tCrit * seHKSJ;

        // Standard (non-HKSJ) results for comparison
        const seStandard = Math.sqrt(varTheta);
        const zCrit = this._normalQuantile(1 - this.alpha / 2);
        const ciStandardLower = theta - zCrit * seStandard;
        const ciStandardUpper = theta + zCrit * seStandard;

        // Heterogeneity statistics
        const Q = this._calculateQ(effects, variances);
        const I2 = this._calculateI2(Q, n);
        const I2CI = this._calculateI2CI(Q, n);
        const H2 = n > 1 ? Q / (n - 1) : 1;

        // Prediction interval
        const predictionInterval = this._calculatePredictionInterval(theta, tau2, seHKSJ, n);

        return {
            effect: theta,
            se: seHKSJ,
            seStandard: seStandard,
            ci: [ciLower, ciUpper],
            ciStandard: [ciStandardLower, ciStandardUpper],
            hksjFactor: qHKSJ,
            tau2,
            tau: Math.sqrt(tau2),
            I2,
            I2CI, // NEW: I² confidence interval
            H2,
            Q,
            df: n - 1,
            pQ: AlmTail.pchisqUpper(Q, n - 1),
            predictionInterval, // NEW: Prediction interval
            weights,
            k: n,
            method: this.method,
            adjustment: 'HKSJ'
        };
    }

    /**
     * Calculate prediction interval
     * Reference: Riley et al. (2011) BMJ
     */
    _calculatePredictionInterval(theta, tau2, se, k) {
        if (k < 2) {
            return { lower: null, upper: null, message: 'Requires ≥2 studies' };
        }

        // Prediction interval uses t-distribution with k-1 df (Cochrane Handbook
        // v6.5, matches metafor::predict v4+). The earlier IntHout-2016 t(k-2) is
        // superseded — ~3x too wide at k=3 and undefined at k=2.
        const tCrit = this._tQuantile(0.975, k - 1);
        const predSE = Math.sqrt(se * se + tau2);

        return {
            lower: theta - tCrit * predSE,
            upper: theta + tCrit * predSE,
            se: predSE,
            df: k - 1
        };
    }

    /**
     * I² confidence interval: the test-based interval of Higgins & Thompson (2002),
     * computed on log H as R's meta package does (meta::metagen, calcH + isquared).
     *   H = max(1, sqrt(Q / (k-1)));
     *   se(log H) = 0.5 (log Q - log(k-1)) / (sqrt(2Q) - sqrt(2k-3))        if Q > k
     *             = sqrt( 1/(2(k-2)) * (1 - 1/(3(k-2)^2)) )                 otherwise
     *   limits of H are floored at 1, and I² = (H² - 1) / H².
     * Not defined for k <= 2 (returns nulls). This is not the Q-profile interval.
     */
    _calculateI2CI(Q, k, alpha = this.alpha) {
        const method = 'Higgins-Thompson (test-based, on log H)';
        if (!(k > 2) || !(Q >= 0)) {
            return { lower: null, upper: null, method };
        }
        const H = Math.max(1, Math.sqrt(Q / (k - 1)));
        const seLogH = Q > k
            ? 0.5 * (Math.log(Q) - Math.log(k - 1)) / (Math.sqrt(2 * Q) - Math.sqrt(2 * k - 3))
            : Math.sqrt(1 / (2 * (k - 2)) * (1 - 1 / (3 * (k - 2) * (k - 2))));
        const z = this._normalQuantile(1 - alpha / 2);
        const hLo = Math.max(1, Math.exp(Math.log(H) - z * seLogH));
        const hHi = Math.max(1, Math.exp(Math.log(H) + z * seLogH));
        const toI2 = h => 100 * (h * h - 1) / (h * h);
        return { lower: toI2(hLo), upper: toI2(hHi), method };
    }

    _estimateTau2(effects, variances) {
        const n = effects.length;

        // Fixed-effect estimate
        const w = variances.map(v => 1 / v);
        const sumW = w.reduce((a, b) => a + b, 0);
        const sumW2 = w.reduce((s, wi) => s + wi * wi, 0);
        const muFE = effects.reduce((s, e, i) => s + w[i] * e, 0) / sumW;

        // Q statistic
        const Q = effects.reduce((s, e, i) => s + w[i] * Math.pow(e - muFE, 2), 0);

        if (this.method === 'DL' || this.method === 'dl') {
            // DerSimonian-Laird
            const C = /* dl-scale:79b545f326 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(w, sumW);
            return Math.max(0, ((w).length < 2 || !(C > 0) ? 0 : (Q - (n - 1)) / C));
        }

        // REML (default): the root of the restricted score
        //   S(tau2) = -1/2 tr(P) + 1/2 y'PPy,
        //   tr(P) = sum(w) - sum(w^2)/sum(w),  y'PPy = sum(w^2 (y - mu)^2),  w = 1/(v + tau2),
        // found by bracketing and bisection (scale free). tau2 = 0 when S(0) <= 0.
        const score = t2 => {
            let sw = 0, sw2 = 0, swy = 0;
            for (let i = 0; i < n; i++) { const wi = 1 / (variances[i] + t2); sw += wi; sw2 += wi * wi; swy += wi * effects[i]; }
            const mu = swy / sw;
            let ypp = 0;
            for (let i = 0; i < n; i++) { const wi = 1 / (variances[i] + t2); ypp += wi * wi * (effects[i] - mu) * (effects[i] - mu); }
            return -0.5 * (sw - sw2 / sw) + 0.5 * ypp;
        };
        if (!(score(0) > 0)) return 0;
        const vMean = variances.reduce((a, b) => a + b, 0) / n;
        let lo = 0, hi = Math.max((function (dlScale) { return (w).length < 2 || !(dlScale > 0) ? 0 : (Q - (n - 1)) / dlScale; })(/* dl-scale:2751f1659a */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(w, sumW)), vMean);
        let guard = 0;
        while (score(hi) > 0 && guard++ < 2000) { lo = hi; hi *= 2; }
        if (score(hi) > 0) return hi;
        for (let iter = 0; iter < 300; iter++) {
            const mid = 0.5 * (lo + hi);
            if (mid === lo || mid === hi) break;
            if (score(mid) > 0) lo = mid; else hi = mid;
        }
        return 0.5 * (lo + hi);
    }

    _calculateQ(effects, variances) {
        const w = variances.map(v => 1 / v);
        const sumW = w.reduce((a, b) => a + b, 0);
        const muFE = effects.reduce((s, e, i) => s + w[i] * e, 0) / sumW;
        return effects.reduce((s, e, i) => s + w[i] * Math.pow(e - muFE, 2), 0);
    }

    _calculateI2(Q, k) {
        if (k <= 1) return 0;
        return Math.max(0, (Q - (k - 1)) / Q * 100);
    }

    _emptyResult() {
        return {
            effect: 0, se: 0, ci: [0, 0], tau2: 0, I2: 0, Q: 0, k: 0,
            predictionInterval: { lower: null, upper: null },
            I2CI: { lower: 0, upper: 0 }
        };
    }

    _singleStudyResult(effect, variance) {
        const se = Math.sqrt(variance);
        return {
            effect,
            se,
            ci: [effect - this._normalQuantile(1 - this.alpha / 2) * se, effect + this._normalQuantile(1 - this.alpha / 2) * se],
            tau2: 0,
            I2: 0,
            I2CI: { lower: 0, upper: 0 },
            Q: 0,
            k: 1,
            predictionInterval: { lower: null, upper: null, message: 'Requires ≥2 studies' }
        };
    }

    // Statistical distribution functions
    _normalQuantile(p) {
        const a = [0, -3.969683028665376e+01, 2.209460984245205e+02,
            -2.759285104469687e+02, 1.383577518672690e+02,
            -3.066479806614716e+01, 2.506628277459239e+00];
        const b = [0, -5.447609879822406e+01, 1.615858368580409e+02,
            -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
        const c = [0, -7.784894002430293e-03, -3.223964580411365e-01,
            -2.400758277161838e+00, -2.549732539343734e+00,
            4.374664141464968e+00, 2.938163982698783e+00];
        const d = [0, 7.784695709041462e-03, 3.224671290700398e-01,
            2.445134137142996e+00, 3.754408661907416e+00];

        const pLow = 0.02425, pHigh = 1 - pLow;
        let q, r;

        if (p < pLow) {
            q = Math.sqrt(-2 * Math.log(p));
            return (((((c[1] * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) * q + c[6]) /
                   ((((d[1] * q + d[2]) * q + d[3]) * q + d[4]) * q + 1);
        } else if (p <= pHigh) {
            q = p - 0.5;
            r = q * q;
            return (((((a[1] * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * r + a[6]) * q /
                   (((((b[1] * r + b[2]) * r + b[3]) * r + b[4]) * r + b[5]) * r + 1);
        } else {
            q = Math.sqrt(-2 * Math.log(1 - p));
            return -(((((c[1] * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) * q + c[6]) /
                    ((((d[1] * q + d[2]) * q + d[3]) * q + d[4]) * q + 1);
        }
    }

    _tQuantile(p, df) {
        // Exact Student t quantile: the root of pt(t, df, lower.tail = FALSE) = 1 - p, by bisection
        // on the shared upper-tail routine. (The series expansion used before was 24% off at df = 1.)
        if (!(p > 0 && p < 1) || !(df > 0)) return NaN;
        if (p === 0.5) return 0;
        if (p < 0.5) return -this._tQuantile(1 - p, df);
        const target = 1 - p;
        let lo = 0, hi = 1;
        while (AlmTail.ptUpper(hi, df) > target && hi < 1e300) { lo = hi; hi *= 2; }
        for (let iter = 0; iter < 400; iter++) {
            const mid = 0.5 * (lo + hi);
            if (mid === lo || mid === hi) break;
            if (AlmTail.ptUpper(mid, df) > target) lo = mid; else hi = mid;
        }
        return 0.5 * (lo + hi);
    }

    _chiSquareCDF(x, df) {
        if (x <= 0) return 0;
        return this._gammainc(df / 2, x / 2);
    }

    _chiSquareQuantile(p, df) {
        // Wilson-Hilferty approximation
        if (df <= 0) return 0;
        const z = this._normalQuantile(p);
        const h = 2 / (9 * df);
        return df * Math.pow(1 - h + z * Math.sqrt(h), 3);
    }

    _gammainc(a, x) {
        if (x < 0 || a <= 0) return 0;
        if (x === 0) return 0;

        if (x < a + 1) {
            let sum = 1 / a, term = 1 / a;
            for (let n = 1; n < 100; n++) {
                term *= x / (a + n);
                sum += term;
                if (Math.abs(term) < 1e-12) break;
            }
            return sum * Math.exp(-x + a * Math.log(x) - this._lgamma(a));
        } else {
            let f = 1 + x - a, c = f, d = 0;
            for (let i = 1; i < 100; i++) {
                const an = i * (a - i);
                const bn = (2 * i + 1) + x - a;
                d = bn + an * d;
                if (Math.abs(d) < 1e-30) d = 1e-30;
                c = bn + an / c;
                if (Math.abs(c) < 1e-30) c = 1e-30;
                d = 1 / d;
                const delta = c * d;
                f *= delta;
                if (Math.abs(delta - 1) < 1e-12) break;
            }
            return 1 - Math.exp(-x + a * Math.log(x) - this._lgamma(a)) / f;
        }
    }

    _lgamma(x) {
        if (x < 0.5) {
            return Math.log(Math.PI / Math.sin(Math.PI * x)) - this._lgamma(1 - x);
        }
        x -= 1;
        const g = 7;
        const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028,
            771.32342877765313, -176.61502916214059, 12.507343278686905,
            -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
        let sum = c[0];
        for (let i = 1; i < g + 2; i++) sum += c[i] / (x + i);
        const t = x + g + 0.5;
        return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(sum);
    }
}

// ============================================================================
// SECTION 2: EVPPI CALCULATION (Expected Value of Partial Perfect Information)
// ============================================================================

// CYCLE 3.2: removed duplicate declaration. EVPPICalculator is canonical in HTA/src/engine/evppi.js.
// Any consumer of EVPPICalculator inside this file will use the global from evppi.js.


// ============================================================================
// SECTION 3: PRIOR SENSITIVITY ANALYSIS
// ============================================================================

class PriorSensitivityAnalysis {
    constructor(options = {}) {
        this.nSamples = options.nSamples || 10000;
        this.seed = options.seed || Date.now();
        this.rng = this._createRNG(this.seed);
    }

    _createRNG(seed) {
        // mulberry32: exact 32-bit integer arithmetic. The generator used before multiplied in
        // floating point (s * 1103515245 exceeds 2^53), which lost the low bits, made different
        // seeds give nearly the same stream and left posterior SDs about 1-2% too large.
        let a = (Math.floor(Number(seed)) >>> 0) || 0x9e3779b9;
        return () => {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    /**
     * Perform prior sensitivity analysis
     * @param {Function} likelihoodFn - Function returning log-likelihood given params
     * @param {Array} priorSpecs - Array of prior specifications to test
     * @param {Object} data - Observed data
     */
    analyze(likelihoodFn, priorSpecs, data) {
        const results = [];

        for (const priorSpec of priorSpecs) {
            const posteriorSamples = this._samplePosterior(likelihoodFn, priorSpec, data);

            const summary = this._summarizePosterior(posteriorSamples);

            results.push({
                priorName: priorSpec.name,
                priorDescription: priorSpec.description,
                priorParams: priorSpec.params,
                posteriorMean: summary.mean,
                posteriorSD: summary.sd,
                posteriorMedian: summary.median,
                credibleInterval: summary.ci,
                effectiveSampleSize: summary.ess,
                samples: posteriorSamples
            });
        }

        // Calculate sensitivity metrics
        const sensitivityMetrics = this._calculateSensitivityMetrics(results);

        return {
            results,
            sensitivityMetrics,
            recommendation: this._generateRecommendation(sensitivityMetrics)
        };
    }

    _samplePosterior(likelihoodFn, priorSpec, data) {
        // Simple Metropolis-Hastings
        const samples = [];
        let current = priorSpec.initial ?? priorSpec.params.mean ?? 0;
        let currentLogPost = likelihoodFn(current, data) + this._logPrior(current, priorSpec);

        const proposalSD = priorSpec.proposalSD || priorSpec.params.sd || 1;
        let accepted = 0;

        for (let i = 0; i < this.nSamples + 1000; i++) { // 1000 burnin
            // Propose new value
            const proposal = current + this._sampleNormal(0, proposalSD);
            const proposalLogPost = likelihoodFn(proposal, data) + this._logPrior(proposal, priorSpec);

            // Accept/reject
            const logAlpha = proposalLogPost - currentLogPost;
            if (Math.log(this.rng()) < logAlpha) {
                current = proposal;
                currentLogPost = proposalLogPost;
                accepted++;
            }

            if (i >= 1000) { // After burnin
                samples.push(current);
            }
        }

        return samples;
    }

    _logPrior(x, priorSpec) {
        const { distribution, params } = priorSpec;

        switch (distribution) {
            case 'normal':
                return -0.5 * Math.pow((x - params.mean) / params.sd, 2);
            case 'uniform':
                return (x >= params.min && x <= params.max) ? 0 : -Infinity;
            case 'halfnormal':
                return x >= 0 ? -0.5 * Math.pow(x / params.sd, 2) : -Infinity;
            case 'gamma':
                return x > 0 ? (params.shape - 1) * Math.log(x) - x / params.scale : -Infinity;
            case 'beta':
                return (x > 0 && x < 1) ?
                    (params.alpha - 1) * Math.log(x) + (params.beta - 1) * Math.log(1 - x) : -Infinity;
            default:
                return 0; // Improper flat prior
        }
    }

    _summarizePosterior(samples) {
        const sorted = [...samples].sort((a, b) => a - b);
        const n = sorted.length;

        const mean = samples.reduce((a, b) => a + b, 0) / n;
        const variance = samples.reduce((s, x) => s + Math.pow(x - mean, 2), 0) / (n - 1);

        return {
            mean,
            sd: Math.sqrt(variance),
            median: sorted[Math.floor(n / 2)],
            ci: [sorted[Math.floor(n * 0.025)], sorted[Math.floor(n * 0.975)]],
            ess: this._effectiveSampleSize(samples)
        };
    }

    _effectiveSampleSize(samples) {
        const n = samples.length;
        const mean = samples.reduce((a, b) => a + b, 0) / n;

        // Calculate autocorrelation
        let acSum = 0;
        for (let lag = 1; lag < Math.min(50, n / 2); lag++) {
            let ac = 0;
            for (let i = 0; i < n - lag; i++) {
                ac += (samples[i] - mean) * (samples[i + lag] - mean);
            }
            ac /= (n - lag);
            const variance = samples.reduce((s, x) => s + Math.pow(x - mean, 2), 0) / n;
            ac /= variance;

            if (ac < 0.05) break;
            acSum += ac;
        }

        return n / (1 + 2 * acSum);
    }

    _calculateSensitivityMetrics(results) {
        if (results.length < 2) {
            return { robust: true, maxDifference: 0 };
        }

        const means = results.map(r => r.posteriorMean);
        const sds = results.map(r => r.posteriorSD);

        const meanRange = Math.max(...means) - Math.min(...means);
        const avgSD = sds.reduce((a, b) => a + b, 0) / sds.length;

        // Sensitivity ratio: how much does posterior change relative to its uncertainty
        const sensitivityRatio = meanRange / avgSD;

        // Check if credible intervals overlap
        let allOverlap = true;
        for (let i = 0; i < results.length; i++) {
            for (let j = i + 1; j < results.length; j++) {
                const overlap = !(results[i].credibleInterval[1] < results[j].credibleInterval[0] ||
                                 results[j].credibleInterval[1] < results[i].credibleInterval[0]);
                if (!overlap) allOverlap = false;
            }
        }

        return {
            robust: sensitivityRatio < 0.5 && allOverlap,
            sensitivityRatio,
            credibleIntervalsOverlap: allOverlap,
            meanRange,
            averagePosteriorSD: avgSD
        };
    }

    _generateRecommendation(metrics) {
        if (metrics.robust) {
            return 'Results are robust to prior specification. Conclusions are reliable.';
        } else if (metrics.sensitivityRatio < 1) {
            return 'Moderate prior sensitivity detected. Consider reporting results under multiple priors.';
        } else {
            return 'High prior sensitivity detected. Results strongly depend on prior choice. More data may be needed.';
        }
    }

    _sampleNormal(mean, sd) {
        const u1 = Math.max(1e-10, this.rng());
        const u2 = this.rng();
        const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        return mean + sd * z;
    }
}

// ============================================================================
// SECTION 4: MODEL SELECTION CRITERIA FOR SURVIVAL MODELS
// ============================================================================

class SurvivalModelSelection {
    constructor(options = {}) {
        this.distributions = options.distributions || [
            'exponential', 'weibull', 'lognormal', 'loglogistic', 'gompertz', 'gamma', 'gengamma'
        ];
    }

    /**
     * Compare survival models using multiple criteria
     * @param {Array} times - Event/censoring times
     * @param {Array} events - Event indicators (1=event, 0=censored)
     */
    compare(times, events) {
        const results = [];

        for (const dist of this.distributions) {
            try {
                const fit = this._fitDistribution(times, events, dist);
                const criteria = this._calculateCriteria(times, events, fit, dist);

                results.push({
                    distribution: dist,
                    parameters: fit,
                    logLikelihood: criteria.logLik,
                    AIC: criteria.aic,
                    BIC: criteria.bic,
                    DIC: criteria.dic,
                    nParams: criteria.nParams,
                    extrapolationUncertainty: this._assessExtrapolationUncertainty(times, events, fit, dist)
                });
            } catch (e) {
                // Skip distributions that fail to fit
                continue;
            }
        }

        // Rank by AIC
        results.sort((a, b) => a.AIC - b.AIC);

        // Calculate Akaike weights
        const minAIC = results[0].AIC;
        const deltaAIC = results.map(r => r.AIC - minAIC);
        const expDelta = deltaAIC.map(d => Math.exp(-0.5 * d));
        const sumExp = expDelta.reduce((a, b) => a + b, 0);

        results.forEach((r, i) => {
            r.deltaAIC = deltaAIC[i];
            r.akaikeWeight = expDelta[i] / sumExp;
        });

        return {
            models: results,
            recommended: results[0],
            modelAveraging: this._calculateModelAveragedPredictions(results, times)
        };
    }

    _fitDistribution(times, events, dist) {
        const eventTimes = times.filter((_, i) => events[i] === 1);
        const n = eventTimes.length;

        if (n === 0) return this._getDefaultParams(dist);

        const meanT = eventTimes.reduce((a, b) => a + b, 0) / n;
        const varT = eventTimes.reduce((s, t) => s + Math.pow(t - meanT, 2), 0) / (n - 1);

        switch (dist) {
            case 'exponential':
                return { rate: n / eventTimes.reduce((a, b) => a + b, 0) };

            case 'weibull': {
                const cv = Math.sqrt(varT) / meanT;
                const shape = Math.max(0.1, cv > 0 ? 1.2 / cv : 1);
                const scale = Math.max(0.01, meanT / this._gamma(1 + 1 / shape));
                return { shape, scale };
            }

            case 'lognormal': {
                const logTimes = eventTimes.map(t => Math.log(Math.max(t, 0.001)));
                const mu = logTimes.reduce((a, b) => a + b, 0) / n;
                const sigma = Math.sqrt(logTimes.reduce((s, x) => s + Math.pow(x - mu, 2), 0) / (n - 1));
                return { mu, sigma: Math.max(0.1, sigma) };
            }

            case 'loglogistic': {
                const logTimes = eventTimes.map(t => Math.log(Math.max(t, 0.001)));
                const mu = logTimes.reduce((a, b) => a + b, 0) / n;
                return { alpha: Math.exp(mu), beta: 1 };
            }

            case 'gompertz':
                return { shape: 0.01, rate: 1 / meanT };

            case 'gamma': {
                const shape = Math.max(0.1, Math.pow(meanT, 2) / varT);
                const rate = Math.max(0.01, meanT / varT);
                return { shape, rate };
            }

            case 'gengamma': {
                const logTimes = eventTimes.map(t => Math.log(Math.max(t, 0.001)));
                const mu = logTimes.reduce((a, b) => a + b, 0) / n;
                return { mu, sigma: 1, Q: 0 }; // Q=0 is lognormal
            }

            default:
                return { rate: 1 / meanT };
        }
    }

    _getDefaultParams(dist) {
        const defaults = {
            exponential: { rate: 0.1 },
            weibull: { shape: 1, scale: 10 },
            lognormal: { mu: 2, sigma: 1 },
            loglogistic: { alpha: 10, beta: 1 },
            gompertz: { shape: 0.01, rate: 0.1 },
            gamma: { shape: 1, rate: 0.1 },
            gengamma: { mu: 2, sigma: 1, Q: 0 }
        };
        return defaults[dist] || { rate: 0.1 };
    }

    _calculateCriteria(times, events, params, dist) {
        const logLik = this._logLikelihood(times, events, params, dist);
        const nParams = Object.keys(params).length;
        const n = times.length;

        return {
            logLik,
            nParams,
            aic: -2 * logLik + 2 * nParams,
            bic: -2 * logLik + nParams * Math.log(n),
            dic: this._calculateDIC(times, events, params, dist) // Deviance Information Criterion
        };
    }

    _logLikelihood(times, events, params, dist) {
        let logLik = 0;

        for (let i = 0; i < times.length; i++) {
            const t = times[i];
            const d = events[i];

            const S = this._survivalFunction(t, params, dist);
            const f = this._densityFunction(t, params, dist);

            if (d === 1) {
                // Event: contribute log(f(t))
                logLik += Math.log(Math.max(f, 1e-20));
            } else {
                // Censored: contribute log(S(t))
                logLik += Math.log(Math.max(S, 1e-20));
            }
        }

        return logLik;
    }

    _calculateDIC(times, events, params, dist) {
        // Simplified DIC calculation
        const deviance = -2 * this._logLikelihood(times, events, params, dist);
        const pD = Object.keys(params).length; // Effective number of parameters
        return deviance + 2 * pD;
    }

    _assessExtrapolationUncertainty(times, events, params, dist) {
        const maxTime = Math.max(...times);
        const extrapolationTimes = [maxTime * 1.5, maxTime * 2, maxTime * 3];

        const uncertainty = extrapolationTimes.map(t => {
            const S = this._survivalFunction(t, params, dist);
            // Estimate uncertainty using delta method approximation
            const h = 0.01;
            const gradients = [];

            for (const paramName of Object.keys(params)) {
                const paramsPlus = { ...params };
                const paramsMinus = { ...params };
                paramsPlus[paramName] *= (1 + h);
                paramsMinus[paramName] *= (1 - h);

                const SPlus = this._survivalFunction(t, paramsPlus, dist);
                const SMinus = this._survivalFunction(t, paramsMinus, dist);
                gradients.push((SPlus - SMinus) / (2 * h * params[paramName]));
            }

            // Approximate SE (simplified - would need variance-covariance matrix)
            const se = Math.sqrt(gradients.reduce((s, g) => s + g * g * 0.01, 0));

            return {
                time: t,
                survival: S,
                se,
                ci: [Math.max(0, S - this._normalQuantile(0.975) * se), Math.min(1, S + this._normalQuantile(0.975) * se)]
            };
        });

        return {
            predictions: uncertainty,
            warning: maxTime < 10 ? 'Limited follow-up - extrapolation highly uncertain' : null
        };
    }

    _survivalFunction(t, params, dist) {
        switch (dist) {
            case 'exponential':
                return Math.exp(-params.rate * t);
            case 'weibull':
                return Math.exp(-Math.pow(t / params.scale, params.shape));
            case 'lognormal': {
                const z = (Math.log(Math.max(t, 0.001)) - params.mu) / params.sigma;
                return AlmTail.pnormUpper(z);
            }
            case 'loglogistic':
                return 1 / (1 + Math.pow(t / params.alpha, params.beta));
            case 'gompertz':
                return Math.exp(-params.rate * (params.shape === 0 ? t : Math.expm1(params.shape * t) / params.shape));
            case 'gamma':
                return AlmTail.pgammaUpper(t * params.rate, params.shape);
            case 'gengamma': {
                const w = (Math.log(Math.max(t, 0.001)) - params.mu) / params.sigma;
                if (Math.abs(params.Q) < 0.001) {
                    return AlmTail.pnormUpper(w);
                }
                const q2 = params.Q * params.Q;
                const u = Math.exp(params.Q * w) / q2;
                return AlmTail.pgammaUpper(u, 1 / q2);
            }
            default:
                return Math.exp(-t * 0.1);
        }
    }

    _densityFunction(t, params, dist) {
        const S = this._survivalFunction(t, params, dist);
        const h = this._hazardFunction(t, params, dist);
        return h * S;
    }

    _hazardFunction(t, params, dist) {
        const epsilon = 0.0001;
        const S1 = this._survivalFunction(t, params, dist);
        const S2 = this._survivalFunction(t + epsilon, params, dist);
        if (S1 <= 0) return 0;
        return Math.max(0, -(S2 - S1) / (epsilon * S1));
    }

    _calculateModelAveragedPredictions(models, times) {
        const maxTime = Math.max(...times);
        const predictionTimes = [];
        for (let t = 0; t <= maxTime * 2; t += maxTime / 20) {
            predictionTimes.push(t);
        }

        return predictionTimes.map(t => {
            let avgSurvival = 0;
            let varSurvival = 0;

            for (const model of models) {
                const S = this._survivalFunction(t, model.parameters, model.distribution);
                avgSurvival += model.akaikeWeight * S;
            }

            // Calculate variance across models
            for (const model of models) {
                const S = this._survivalFunction(t, model.parameters, model.distribution);
                varSurvival += model.akaikeWeight * Math.pow(S - avgSurvival, 2);
            }

            return {
                time: t,
                survival: avgSurvival,
                se: Math.sqrt(varSurvival),
                ci: [
                    Math.max(0, avgSurvival - this._normalQuantile(0.975) * Math.sqrt(varSurvival)),
                    Math.min(1, avgSurvival + this._normalQuantile(0.975) * Math.sqrt(varSurvival))
                ]
            };
        });
    }

    _normalCDF(x) {
        const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
        const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
        const sign = x < 0 ? -1 : 1;
        x = Math.abs(x) / Math.SQRT2;
        const t = 1.0 / (1.0 + p * x);
        const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
        return 0.5 * (1.0 + sign * y);
    }

    _normalQuantile(p) {
        const a = [0, -3.969683028665376e+01, 2.209460984245205e+02,
            -2.759285104469687e+02, 1.383577518672690e+02,
            -3.066479806614716e+01, 2.506628277459239e+00];
        const b = [0, -5.447609879822406e+01, 1.615858368580409e+02,
            -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
        const c = [0, -7.784894002430293e-03, -3.223964580411365e-01,
            -2.400758277161838e+00, -2.549732539343734e+00,
            4.374664141464968e+00, 2.938163982698783e+00];
        const d = [0, 7.784695709041462e-03, 3.224671290700398e-01,
            2.445134137142996e+00, 3.754408661907416e+00];
        const pLow = 0.02425, pHigh = 1 - pLow;
        let q, r;
        if (p < pLow) {
            q = Math.sqrt(-2 * Math.log(p));
            return (((((c[1]*q+c[2])*q+c[3])*q+c[4])*q+c[5])*q+c[6]) /
                   ((((d[1]*q+d[2])*q+d[3])*q+d[4])*q+1);
        } else if (p <= pHigh) {
            q = p - 0.5;
            r = q * q;
            return (((((a[1]*r+a[2])*r+a[3])*r+a[4])*r+a[5])*r+a[6])*q /
                   (((((b[1]*r+b[2])*r+b[3])*r+b[4])*r+b[5])*r+1);
        } else {
            q = Math.sqrt(-2 * Math.log(1 - p));
            return -(((((c[1]*q+c[2])*q+c[3])*q+c[4])*q+c[5])*q+c[6]) /
                    ((((d[1]*q+d[2])*q+d[3])*q+d[4])*q+1);
        }
    }

    _gammaCDF(shape, x) {
        if (x <= 0) return 0;
        if (x > 50) return 1;
        let sum = 0, term = 1 / shape;
        sum = term;
        for (let n = 1; n < 100; n++) {
            term *= x / (shape + n);
            sum += term;
            if (Math.abs(term) < 1e-10) break;
        }
        return Math.pow(x, shape) * Math.exp(-x) * sum / this._gamma(shape);
    }

    _gamma(z) {
        const g = 7;
        const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028,
            771.32342877765313, -176.61502916214059, 12.507343278686905,
            -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
        if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * this._gamma(1 - z));
        z -= 1;
        let x = c[0];
        for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
        const t = z + g + 0.5;
        return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
    }
}

// ============================================================================
// SECTION 5: NETWORK META-ANALYSIS WITH CONSISTENCY CHECKS
// ============================================================================

// CYCLE 3.2: removed duplicate declaration. NetworkMetaAnalysis is canonical in HTA/src/engine/nma.js.
// Any consumer of NetworkMetaAnalysis inside this file will use the global from nma.js.

// ============================================================================
// SECTION 6: PUBLICATION BIAS TESTS
// ============================================================================

class PublicationBiasTests {
    constructor(options = {}) {
        this.alpha = options.alpha || 0.05;
    }

    /**
     * Run all publication bias tests
     */
    runAll(effects, variances, ses = null) {
        if (!ses) {
            ses = variances.map(v => Math.sqrt(v));
        }

        return {
            egger: this.eggerTest(effects, ses),
            peters: this.petersTest(effects, variances),
            harbord: this.harbordTest(effects, ses),
            begg: this.beggTest(effects, ses),
            funnel: this.funnelPlotData(effects, ses),
            trimFill: this.trimAndFill(effects, variances)
        };
    }

    /**
     * Egger's regression test
     * Reference: Egger et al. (1997) BMJ
     */
    eggerTest(effects, ses) {
        const n = effects.length;
        if (n < 3) {
            return { error: 'Need at least 3 studies' };
        }

        // Regress standardized effect (y/se) on precision (1/se)
        const y = effects.map((e, i) => e / ses[i]);
        const x = ses.map(se => 1 / se);

        // Weighted least squares (weight = variance of y = 1)
        const sumX = x.reduce((a, b) => a + b, 0);
        const sumY = y.reduce((a, b) => a + b, 0);
        const sumXY = x.reduce((s, xi, i) => s + xi * y[i], 0);
        const sumX2 = x.reduce((s, xi) => s + xi * xi, 0);

        const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
        const intercept = (sumY - slope * sumX) / n;

        // Standard error of intercept
        const yPred = x.map(xi => intercept + slope * xi);
        const residuals = y.map((yi, i) => yi - yPred[i]);
        const mse = residuals.reduce((s, r) => s + r * r, 0) / (n - 2);
        const seIntercept = Math.sqrt(mse * (1 / n + Math.pow(sumX / n, 2) / (sumX2 - sumX * sumX / n)));

        // t-test for intercept
        const t = intercept / seIntercept;
        const df = n - 2;
        const pValue = 2 * AlmTail.ptUpper(Math.abs(t), df);

        return {
            intercept,
            seIntercept,
            slope,
            t,
            df,
            pValue,
            biasDetected: pValue < this.alpha,
            interpretation: pValue < this.alpha ?
                'Significant asymmetry detected (suggests publication bias)' :
                'No significant asymmetry'
        };
    }

    /**
     * Peters' test (for binary outcomes)
     * Reference: Peters et al. (2006) JAMA
     */
    petersTest(effects, variances) {
        const n = effects.length;
        if (n < 3) {
            return { error: 'Need at least 3 studies' };
        }

        // Use 1/variance as predictor
        const y = effects;
        const x = variances.map(v => 1 / v);

        // Weighted regression
        const w = x; // Weight by precision
        const sumW = w.reduce((a, b) => a + b, 0);
        const sumWX = x.reduce((s, xi, i) => s + w[i] * xi, 0);
        const sumWY = y.reduce((s, yi, i) => s + w[i] * yi, 0);
        const sumWXY = x.reduce((s, xi, i) => s + w[i] * xi * y[i], 0);
        const sumWX2 = x.reduce((s, xi, i) => s + w[i] * xi * xi, 0);

        const slope = (sumW * sumWXY - sumWX * sumWY) / (sumW * sumWX2 - sumWX * sumWX);
        const intercept = (sumWY - slope * sumWX) / sumW;

        // Test slope = 0
        const yPred = x.map(xi => intercept + slope * xi);
        const residuals = y.map((yi, i) => yi - yPred[i]);
        const mse = residuals.reduce((s, r, i) => s + w[i] * r * r, 0) / (n - 2);
        const seSlope = Math.sqrt(mse / (sumWX2 - sumWX * sumWX / sumW));

        const t = slope / seSlope;
        const df = n - 2;
        const pValue = 2 * AlmTail.ptUpper(Math.abs(t), df);

        return {
            slope,
            seSlope,
            intercept,
            t,
            df,
            pValue,
            biasDetected: pValue < this.alpha,
            interpretation: pValue < this.alpha ?
                'Significant small-study effects detected' :
                'No significant small-study effects'
        };
    }

    /**
     * Harbord's test (modified Egger for OR)
     * Reference: Harbord et al. (2006) Biostatistics
     */
    harbordTest(effects, ses) {
        const n = effects.length;
        if (n < 3) {
            return { error: 'Need at least 3 studies' };
        }

        // Score and variance
        const Z = effects.map((e, i) => e / ses[i]);
        const V = ses.map(se => 1 / (se * se));

        // Regress Z on sqrt(V)
        const sqrtV = V.map(v => Math.sqrt(v));

        const sumX = sqrtV.reduce((a, b) => a + b, 0);
        const sumY = Z.reduce((a, b) => a + b, 0);
        const sumXY = sqrtV.reduce((s, xi, i) => s + xi * Z[i], 0);
        const sumX2 = sqrtV.reduce((s, xi) => s + xi * xi, 0);

        const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
        const intercept = (sumY - slope * sumX) / n;

        const yPred = sqrtV.map(xi => intercept + slope * xi);
        const residuals = Z.map((yi, i) => yi - yPred[i]);
        const mse = residuals.reduce((s, r) => s + r * r, 0) / (n - 2);
        const seIntercept = Math.sqrt(mse / n);

        const t = intercept / seIntercept;
        const df = n - 2;
        const pValue = 2 * AlmTail.ptUpper(Math.abs(t), df);

        return {
            intercept,
            seIntercept,
            slope,
            t,
            df,
            pValue,
            biasDetected: pValue < this.alpha,
            interpretation: pValue < this.alpha ?
                'Significant asymmetry (Harbord test)' :
                'No significant asymmetry'
        };
    }

    /**
     * Begg & Mazumdar (1994) rank correlation test, as metafor::ranktest():
     * Kendall's tau between the standardised deviates (y_i - theta_FE) / sqrt(v_i - 1/sum(1/v))
     * and the sampling variances v_i. tau is tau-b. The p-value is exact (distribution of the
     * number of inversions) when there are no ties and fewer than 200 studies, as
     * cor.test(method = "kendall") does; otherwise the tie-corrected normal approximation
     * without continuity correction.
     */
    beggTest(effects, ses) {
        const n = effects.length;
        if (n < 3) {
            return { error: 'Need at least 3 studies' };
        }
        const v = ses.map(s => s * s);
        const sumW = v.reduce((a, x) => a + 1 / x, 0);
        const theta = effects.reduce((a, e, i) => a + e / v[i], 0) / sumW;
        const dev = effects.map((e, i) => (e - theta) / Math.sqrt(v[i] - 1 / sumW));
        if (dev.some(d => !Number.isFinite(d))) return { error: 'Standardised deviates are not finite' };

        let concordant = 0, discordant = 0;
        for (let i = 0; i < n - 1; i++) {
            for (let j = i + 1; j < n; j++) {
                const sgn = Math.sign(dev[i] - dev[j]) * Math.sign(v[i] - v[j]);
                if (sgn > 0) concordant++; else if (sgn < 0) discordant++;
            }
        }
        const tieSizes = arr => { const m = new Map(); arr.forEach(x => m.set(x, (m.get(x) || 0) + 1)); return [...m.values()].filter(c => c > 1); };
        const tx = tieSizes(dev), ty = tieSizes(v);
        const sum = (arr, f) => arr.reduce((a, t) => a + f(t), 0);
        const T0 = n * (n - 1) / 2, T1 = sum(tx, t => t * (t - 1)) / 2, T2 = sum(ty, t => t * (t - 1)) / 2;
        const S = concordant - discordant;
        const denom = Math.sqrt((T0 - T1) * (T0 - T2));
        if (!(denom > 0)) return { error: 'Rank correlation is undefined: every deviate or every variance is tied' };
        const tau = S / denom;
        const varS = (n * (n - 1) * (2 * n + 5) - sum(tx, t => t * (t - 1) * (2 * t + 5)) - sum(ty, t => t * (t - 1) * (2 * t + 5))) / 18
            + sum(tx, t => t * (t - 1)) * sum(ty, t => t * (t - 1)) / (2 * n * (n - 1))
            + sum(tx, t => t * (t - 1) * (t - 2)) * sum(ty, t => t * (t - 1) * (t - 2)) / (9 * n * (n - 1) * (n - 2));
        const z_stat = S / Math.sqrt(varS);

        let pValue, method;
        if (n < 200 && tx.length === 0 && ty.length === 0) {
            let dist = [1];
            for (let m = 2; m <= n; m++) {
                const next = new Array(dist.length + m - 1).fill(0);
                for (let t = 0; t < dist.length; t++) for (let j = 0; j < m; j++) next[t + j] += dist[t] / m;
                dist = next;
            }
            let lower = 0, upper = 0;
            for (let t = 0; t < dist.length; t++) { if (t <= concordant) lower += dist[t]; if (t >= concordant) upper += dist[t]; }
            pValue = Math.min(1, 2 * Math.min(lower, upper));
            method = "Exact test for Kendall's tau";
        } else {
            pValue = 2 * AlmTail.pnormUpper(Math.abs(z_stat));
            method = "Normal approximation for Kendall's tau (tie-corrected variance, no continuity correction)";
        }

        return {
            tau,
            z: z_stat,
            pValue,
            method,
            biasDetected: pValue < this.alpha,
            interpretation: pValue < this.alpha ?
                'Significant rank correlation (Begg test)' :
                'No significant rank correlation'
        };
    }

    /**
     * Generate funnel plot data
     */
    funnelPlotData(effects, ses) {
        // Pooled effect (simple average for funnel plot center)
        const w = ses.map(se => 1 / (se * se));
        const sumW = w.reduce((a, b) => a + b, 0);
        const pooled = effects.reduce((s, e, i) => s + w[i] * e, 0) / sumW;

        // Pseudo 95% confidence limits
        const seRange = [Math.min(...ses), Math.max(...ses)];
        const yValues = [];
        for (let se = 0; se <= seRange[1] * 1.2; se += seRange[1] / 50) {
            yValues.push(se);
        }

        const zCrit = this._normalQuantile(1 - this.alpha / 2);
        const funnelBounds = yValues.map(se => ({
            se,
            lower: pooled - zCrit * se,
            upper: pooled + zCrit * se
        }));

        return {
            pooledEffect: pooled,
            studies: effects.map((e, i) => ({ effect: e, se: ses[i] })),
            funnelBounds,
            asymmetry: this._assessVisualAsymmetry(effects, ses, pooled)
        };
    }

    _assessVisualAsymmetry(effects, ses, pooled) {
        // Simple assessment: compare studies above vs below pooled on each side
        let leftHigh = 0, leftLow = 0, rightHigh = 0, rightLow = 0;
        const medianSE = [...ses].sort((a, b) => a - b)[Math.floor(ses.length / 2)];

        for (let i = 0; i < effects.length; i++) {
            const isLeft = effects[i] < pooled;
            const isHigh = ses[i] > medianSE;

            if (isLeft && isHigh) leftHigh++;
            else if (isLeft && !isHigh) leftLow++;
            else if (!isLeft && isHigh) rightHigh++;
            else rightLow++;
        }

        return {
            leftHigh, leftLow, rightHigh, rightLow,
            asymmetric: Math.abs((leftHigh + rightLow) - (rightHigh + leftLow)) > effects.length / 3
        };
    }

    _rank(arr) {
        const sorted = [...arr].map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
        const ranks = new Array(arr.length);
        sorted.forEach((item, rank) => { ranks[item.i] = rank + 1; });
        return ranks;
    }

    _normalCDF(x) {
        const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
        const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
        const sign = x < 0 ? -1 : 1;
        x = Math.abs(x) / Math.SQRT2;
        const t = 1.0 / (1.0 + p * x);
        const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
        return 0.5 * (1.0 + sign * y);
    }

    _normalQuantile(p) {
        const a = [0, -3.969683028665376e+01, 2.209460984245205e+02,
            -2.759285104469687e+02, 1.383577518672690e+02,
            -3.066479806614716e+01, 2.506628277459239e+00];
        const b = [0, -5.447609879822406e+01, 1.615858368580409e+02,
            -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
        const c = [0, -7.784894002430293e-03, -3.223964580411365e-01,
            -2.400758277161838e+00, -2.549732539343734e+00,
            4.374664141464968e+00, 2.938163982698783e+00];
        const d = [0, 7.784695709041462e-03, 3.224671290700398e-01,
            2.445134137142996e+00, 3.754408661907416e+00];
        const pLow = 0.02425, pHigh = 1 - pLow;
        let q, r;
        if (p < pLow) {
            q = Math.sqrt(-2 * Math.log(p));
            return (((((c[1]*q+c[2])*q+c[3])*q+c[4])*q+c[5])*q+c[6]) /
                   ((((d[1]*q+d[2])*q+d[3])*q+d[4])*q+1);
        } else if (p <= pHigh) {
            q = p - 0.5;
            r = q * q;
            return (((((a[1]*r+a[2])*r+a[3])*r+a[4])*r+a[5])*r+a[6])*q /
                   (((((b[1]*r+b[2])*r+b[3])*r+b[4])*r+b[5])*r+1);
        } else {
            q = Math.sqrt(-2 * Math.log(1 - p));
            return -(((((c[1]*q+c[2])*q+c[3])*q+c[4])*q+c[5])*q+c[6]) /
                    ((((d[1]*q+d[2])*q+d[3])*q+d[4])*q+1);
        }
    }

    _tCDF(x, df) {
        // Student t CDF (the old incomplete-beta fraction was wrong: 0.84 instead of 0.75 at t = 1, df = 1).
        return AlmTail.ptUpper(-x, df);
    }

    _betaInc(a, b, x) {
        if (x <= 0) return 0;
        if (x >= 1) return 1;

        // Continued fraction
        const lbeta = this._lgamma(a) + this._lgamma(b) - this._lgamma(a + b);
        const front = Math.exp(a * Math.log(x) + b * Math.log(1 - x) - lbeta) / a;

        let f = 1, c = 1, d = 0;
        for (let m = 0; m <= 100; m++) {
            const m2 = 2 * m;

            // Even step
            let an = m * (b - m) * x / ((a + m2 - 1) * (a + m2));
            d = 1 + an * d;
            if (Math.abs(d) < 1e-30) d = 1e-30;
            c = 1 + an / c;
            if (Math.abs(c) < 1e-30) c = 1e-30;
            d = 1 / d;
            f *= c * d;

            // Odd step
            an = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1));
            d = 1 + an * d;
            if (Math.abs(d) < 1e-30) d = 1e-30;
            c = 1 + an / c;
            if (Math.abs(c) < 1e-30) c = 1e-30;
            d = 1 / d;
            const delta = c * d;
            f *= delta;

            if (Math.abs(delta - 1) < 1e-10) break;
        }

        return front * f;
    }

    _lgamma(x) {
        if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - this._lgamma(1 - x);
        x -= 1;
        const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028,
            771.32342877765313, -176.61502916214059, 12.507343278686905,
            -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
        let sum = c[0];
        for (let i = 1; i < 9; i++) sum += c[i] / (x + i);
        const t = x + 7.5;
        return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(sum);
    }

    /**
     * Trim and fill (Duval & Tweedie 2000) with the L0 estimator, following
     * metafor::trimfill(rma(yi, vi, method = "DL"), estimator = "L0") step by step:
     *  - side 'auto': sign of the slope of the DerSimonian-Laird mixed-effects regression of
     *    the effects on their standard errors (negative slope => missing studies on the right);
     *  - studies are sorted (mirrored first when the side is right); each pass refits the
     *    DerSimonian-Laird model to the k - k0 smallest, centres ALL studies on that estimate, and
     *    sets k0 = round((4 Sr - k(k+1)) / (2k - 1)), Sr = sum of the positive signed ranks of
     *    |centred effect| (ties ranked in order), rounding half to even as R does;
     *  - the k0 largest studies are mirrored about the last trimmed estimate and the model refitted.
     * Reference: Duval & Tweedie (2000) Biometrics 56:455-463
     */
    trimAndFill(effects, variances, side = 'auto', maxIter = 100) {
        const k = effects.length;
        const original = this._pool(effects, variances);
        if (k < 2) {
            return { originalEstimate: original, adjustedEstimate: original, nMissing: 0, seMissing: null,
                     side: null, filledStudies: [], interpretation: 'Trim and fill needs at least 2 studies' };
        }

        let trimSide = side;
        if (side !== 'left' && side !== 'right') {
            // Every SE equal (exactly or up to rounding): the side regression has no slope, and the sign of what
            // rounding leaves used to pick the side. metafor::trimfill() and meta::trimfill() stop here. Nothing is
            // imputed and the side is reported as undetermined; a given side still runs. Same rule as shared/trimfill.js.
            let mse = 0, sxxU = 0, sx2 = 0;
            for (let i = 0; i < k; i++) mse += Math.sqrt(variances[i]);
            mse /= k;
            for (let i = 0; i < k; i++) { const d = Math.sqrt(variances[i]) - mse; sxxU += d * d; sx2 += variances[i]; }
            if (!(Math.sqrt(sxxU) > 1e-7 * Math.sqrt(sx2))) {
                return { originalEstimate: original, adjustedEstimate: original, nMissing: 0, seMissing: null,
                         side: null, sideUndetermined: true, filledStudies: [],
                         interpretation: 'Trim-and-fill not run: every study has the same standard error, so the side cannot be chosen from the data (R stops here too). This page has no side control.' };
            }
            trimSide = this._dlRegressionSlope(effects, variances) < 0 ? 'right' : 'left';
        }

        const flip = trimSide === 'right' ? -1 : 1;
        const order = effects.map((_, i) => i).sort((a, b) => (flip * effects[a] - flip * effects[b]) || (a - b));
        const y = order.map(i => flip * effects[i]);
        const v = order.map(i => variances[i]);
        const roundHalfEven = x => {
            const f = Math.floor(x), d = x - f;
            if (d > 0.5) return f + 1;
            if (d < 0.5) return f;
            return f % 2 === 0 ? f : f + 1;
        };

        let k0 = 0, k0Prev = -1, beta = 0, seK0 = 0, converged = false;
        for (let iter = 0; iter < maxIter; iter++) {
            if (k0 === k0Prev) { converged = true; break; }
            k0Prev = k0;
            beta = this._pool(y.slice(0, k - k0), v.slice(0, k - k0)).effect;
            const c = y.map(e => e - beta);
            const idx = c.map((_, i) => i).sort((a, b) => (Math.abs(c[a]) - Math.abs(c[b])) || (a - b));
            let Sr = 0;
            idx.forEach((i, r) => { if (c[i] > 0) Sr += r + 1; });
            const raw = (4 * Sr - k * (k + 1)) / (2 * k - 1);
            const varSr = (k * (k + 1) * (2 * k + 1) + 10 * raw ** 3 + 27 * raw ** 2 + 17 * raw
                - 18 * k * raw ** 2 - 18 * k * raw + 6 * k * k * raw) / 24;
            seK0 = Math.max(0, 4 * Math.sqrt(varSr) / (2 * k - 1));
            k0 = Math.min(k - 1, Math.max(0, roundHalfEven(raw)));
        }
        if (!converged && k0 !== k0Prev) {
            return { error: 'Trim and fill algorithm did not converge', originalEstimate: original, side: trimSide };
        }

        const filled = [];
        for (let i = k - k0; i < k; i++) {
            // mirror about the trimmed estimate, then undo the flip
            filled.push({ effect: flip * (2 * beta - y[i]), variance: v[i], se: Math.sqrt(v[i]), imputed: true });
        }
        const adjusted = k0 > 0
            ? this._pool([...effects, ...filled.map(f => f.effect)], [...variances, ...filled.map(f => f.variance)])
            : original;

        return {
            originalEstimate: original,
            adjustedEstimate: adjusted,
            nMissing: k0,
            seMissing: seK0,
            side: trimSide,
            estimator: 'L0',
            filledStudies: filled,
            interpretation: k0 > 0 ?
                `${k0} missing studies imputed on the ${trimSide} side` :
                'No missing studies detected'
        };
    }

    /**
     * Slope of the DerSimonian-Laird mixed-effects regression of the effects on their
     * standard errors (metafor rma(yi, vi, mods = sqrt(vi), method = "DL")).
     */
    _dlRegressionSlope(effects, variances) {
        const k = effects.length;
        const x = variances.map(v => Math.sqrt(v));
        const fit = w => {
            let s0 = 0, s1 = 0, s2 = 0, t0 = 0, t1 = 0;
            for (let i = 0; i < k; i++) { s0 += w[i]; s1 += w[i] * x[i]; s2 += w[i] * x[i] * x[i]; t0 += w[i] * effects[i]; t1 += w[i] * x[i] * effects[i]; }
            const det = s0 * s2 - s1 * s1;
            return { a: (s2 * t0 - s1 * t1) / det, b: (s0 * t1 - s1 * t0) / det, s0, s1, s2, det };
        };
        const w = variances.map(v => 1 / v);
        const f = fit(w);
        if (!(Math.abs(f.det) > 0) || !Number.isFinite(f.b)) return 0;
        if (k < 3) return f.b;
        let QE = 0, u0 = 0, u1 = 0, u2 = 0;
        for (let i = 0; i < k; i++) {
            const r = effects[i] - f.a - f.b * x[i];
            QE += w[i] * r * r;
            u0 += w[i] * w[i]; u1 += w[i] * w[i] * x[i]; u2 += w[i] * w[i] * x[i] * x[i];
        }
        // trace(P) = sum(w) - tr[(X'WX)^-1 X'W^2X]
        const trP = f.s0 - (f.s2 * u0 - 2 * f.s1 * u1 + f.s0 * u2) / f.det;
        const tau2 = Math.max(0, (QE - (k - 2)) / trP);
        const g = fit(variances.map(v => 1 / (v + tau2)));
        return Number.isFinite(g.b) ? g.b : f.b;
    }

    _pool(effects, variances) {
        const n = effects.length;
        if (n === 0) return { effect: 0, se: 0, ci: [0, 0] };

        // DerSimonian-Laird
        const w = variances.map(v => 1 / v);
        const sumW = w.reduce((a, b) => a + b, 0);
        const sumW2 = w.reduce((s, wi) => s + wi * wi, 0);
        const mu = effects.reduce((s, e, i) => s + w[i] * e, 0) / sumW;
        const Q = effects.reduce((s, e, i) => s + w[i] * Math.pow(e - mu, 2), 0);
        const C = /* dl-scale:6565e60d17 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(w, sumW);
        // one study (or identical variances summing to C = 0): no between-study variance
        const tau2 = (n > 1 && C > 0) ? Math.max(0, (Q - (n - 1)) / C) : 0;

        const wRE = variances.map(v => 1 / (v + tau2));
        const sumWRE = wRE.reduce((a, b) => a + b, 0);
        const effect = effects.reduce((s, e, i) => s + wRE[i] * e, 0) / sumWRE;
        const se = Math.sqrt(1 / sumWRE);

        return {
            effect,
            se,
            ci: [effect - this._normalQuantile(1 - this.alpha / 2) * se, effect + this._normalQuantile(1 - this.alpha / 2) * se],
            tau2
        };
    }
}

// ============================================================================
// SECTION 7: NUMERICAL VALIDATION MODULE
// ============================================================================

class NumericalValidation {
    constructor() {
        this.testResults = [];
        this.tolerance = 1e-6;
    }

    /**
     * Run comprehensive validation against known results
     */
    runAllValidations() {
        this.testResults = [];

        // Meta-analysis validation
        this._validateMetaAnalysis();

        // Heterogeneity validation
        this._validateHeterogeneity();

        // Publication bias tests validation
        this._validatePublicationBias();

        // Survival analysis validation
        this._validateSurvival();

        // Generate report
        return this._generateReport();
    }

    _validateMetaAnalysis() {
        // Test data: Known results from metafor package
        const testData = {
            effects: [0.5, 0.3, 0.7, 0.4, 0.6],
            variances: [0.04, 0.09, 0.06, 0.08, 0.05]
        };

        // Expected results: R 4.5.1 / metafor 4.8.0, rma(yi, vi, method = "DL") and REML
        // (hub/shared/tests/unit/hta-editorial-r-validation.R, object "five"). Q = 1.60 on 4 df,
        // so both estimators give tau2 = 0 and the same pooled effect. se is the model-based one.
        const expected = {
            dl: { effect: 0.5218241042345277, se: 0.10828843135266503, tau2: 0, I2: 0 },
            reml: { effect: 0.5218241042345277, se: 0.10828843135266503, tau2: 0, I2: 0 }
        };

        // Test DL
        const hksj = new HKSJMetaAnalysis({ method: 'DL' });
        const dlResult = hksj.analyze(testData.effects, testData.variances);

        this.testResults.push({
            test: 'DerSimonian-Laird pooled effect',
            expected: expected.dl.effect,
            actual: dlResult.effect,
            pass: Math.abs(dlResult.effect - expected.dl.effect) < 1e-9,
            tolerance: 1e-9
        });
        this.testResults.push({
            test: 'DerSimonian-Laird standard error (model-based)',
            expected: expected.dl.se,
            actual: dlResult.seStandard,
            pass: Math.abs(dlResult.seStandard - expected.dl.se) < 1e-9,
            tolerance: 1e-9
        });

        // Test HKSJ
        const hksjResult = new HKSJMetaAnalysis({ method: 'REML' }).analyze(
            testData.effects, testData.variances
        );

        this.testResults.push({
            test: 'HKSJ CI wider than standard',
            expected: true,
            actual: (hksjResult.ci[1] - hksjResult.ci[0]) >= (hksjResult.ciStandard[1] - hksjResult.ciStandard[0]),
            pass: (hksjResult.ci[1] - hksjResult.ci[0]) >= (hksjResult.ciStandard[1] - hksjResult.ciStandard[0]),
            note: 'HKSJ should produce equal or wider CIs'
        });

        // Test prediction interval
        this.testResults.push({
            test: 'Prediction interval at least as wide as CI',
            expected: true,
            actual: (hksjResult.predictionInterval.upper - hksjResult.predictionInterval.lower) >=
                    (hksjResult.ci[1] - hksjResult.ci[0]),
            pass: (hksjResult.predictionInterval.upper - hksjResult.predictionInterval.lower) >=
                  (hksjResult.ci[1] - hksjResult.ci[0]),
            note: 'Equal when tau² = 0 (as here), wider otherwise'
        });
        this.testResults.push({
            test: 'REML tau² on the homogeneous example',
            expected: expected.reml.tau2,
            actual: hksjResult.tau2,
            pass: hksjResult.tau2 === expected.reml.tau2
        });
    }

    _validateHeterogeneity() {
        // Test Q statistic
        const effects = [0.5, 0.3, 0.7, 0.4, 0.6];
        const variances = [0.04, 0.09, 0.06, 0.08, 0.05];

        // Manual Q calculation
        const w = variances.map(v => 1 / v);
        const sumW = w.reduce((a, b) => a + b, 0);
        const mu = effects.reduce((s, e, i) => s + w[i] * e, 0) / sumW;
        const Q = effects.reduce((s, e, i) => s + w[i] * Math.pow(e - mu, 2), 0);

        const hksj = new HKSJMetaAnalysis();
        const result = hksj.analyze(effects, variances);

        this.testResults.push({
            test: 'Q statistic calculation',
            expected: Q,
            actual: result.Q,
            pass: Math.abs(result.Q - Q) < this.tolerance,
            tolerance: this.tolerance
        });

        // I² bounds
        this.testResults.push({
            test: 'I² within [0, 100]',
            expected: true,
            actual: result.I2 >= 0 && result.I2 <= 100,
            pass: result.I2 >= 0 && result.I2 <= 100
        });

        // I² CI
        this.testResults.push({
            test: 'I² CI lower ≤ point estimate',
            expected: true,
            actual: result.I2CI.lower <= result.I2,
            pass: result.I2CI.lower <= result.I2
        });
    }

    _validatePublicationBias() {
        // Test Egger regression with known asymmetric data
        const effects = [0.8, 0.6, 0.5, 0.3, 0.2, 0.1]; // Decreasing with increasing SE
        const ses = [0.1, 0.15, 0.2, 0.25, 0.3, 0.35]; // Increasing SE

        const bias = new PublicationBiasTests();
        const egger = bias.eggerTest(effects, ses);

        this.testResults.push({
            test: 'Egger test detects asymmetry',
            expected: true,
            actual: egger.pValue < 0.1, // Should detect asymmetry
            pass: egger.pValue < 0.1,
            note: 'Simulated asymmetric funnel should be detected'
        });

        // Test trim-and-fill
        const variances = ses.map(s => s * s);
        const tf = bias.trimAndFill(effects, variances);

        this.testResults.push({
            test: 'Trim-and-fill adjusts estimate',
            expected: true,
            actual: Math.abs(tf.adjustedEstimate.effect - tf.originalEstimate.effect) > 0 || tf.nMissing === 0,
            pass: Math.abs(tf.adjustedEstimate.effect - tf.originalEstimate.effect) > 0 || tf.nMissing === 0,
            note: 'Adjusted estimate should differ if studies imputed'
        });
    }

    _validateSurvival() {
        // Test Kaplan-Meier at known values
        const times = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
        const events = [1, 1, 0, 1, 1, 0, 1, 0, 1, 1];

        // Expected: At t=1, S = (10-1)/10 = 0.9
        const expectedS1 = 9 / 10;

        const selector = new SurvivalModelSelection();

        // Test exponential survival function
        const expSurv = selector._survivalFunction(1, { rate: 0.1 }, 'exponential');
        const expectedExp = Math.exp(-0.1);

        this.testResults.push({
            test: 'Exponential survival S(1) with λ=0.1',
            expected: expectedExp,
            actual: expSurv,
            pass: Math.abs(expSurv - expectedExp) < this.tolerance,
            tolerance: this.tolerance
        });

        // Test Weibull survival
        const weibullSurv = selector._survivalFunction(1, { shape: 1, scale: 10 }, 'weibull');
        const expectedWeibull = Math.exp(-Math.pow(1 / 10, 1));

        this.testResults.push({
            test: 'Weibull survival S(1) with shape=1, scale=10',
            expected: expectedWeibull,
            actual: weibullSurv,
            pass: Math.abs(weibullSurv - expectedWeibull) < this.tolerance,
            tolerance: this.tolerance
        });
    }

    _generateReport() {
        const passed = this.testResults.filter(t => t.pass).length;
        const total = this.testResults.length;

        return {
            summary: {
                total,
                passed,
                failed: total - passed,
                passRate: (passed / total * 100).toFixed(1) + '%'
            },
            details: this.testResults,
            timestamp: new Date().toISOString(),
            recommendation: passed === total ?
                'All validations passed. Tool is suitable for use.' :
                `${total - passed} validation(s) failed. Review before use.`
        };
    }

    /**
     * Validate against R package results
     * @param {Object} rResults - Results from R for comparison
     */
    validateAgainstR(rResults) {
        const comparisons = [];

        if (rResults.metafor) {
            const hksj = new HKSJMetaAnalysis();
            const jsResult = hksj.analyze(rResults.effects, rResults.variances);

            comparisons.push({
                test: 'vs metafor pooled effect',
                r: rResults.metafor.effect,
                js: jsResult.effect,
                difference: Math.abs(jsResult.effect - rResults.metafor.effect),
                withinTolerance: Math.abs(jsResult.effect - rResults.metafor.effect) < 0.01
            });

            comparisons.push({
                test: 'vs metafor tau²',
                r: rResults.metafor.tau2,
                js: jsResult.tau2,
                difference: Math.abs(jsResult.tau2 - rResults.metafor.tau2),
                withinTolerance: Math.abs(jsResult.tau2 - rResults.metafor.tau2) < 0.01
            });
        }

        return {
            comparisons,
            allWithinTolerance: comparisons.every(c => c.withinTolerance)
        };
    }
}

// ============================================================================
// EXPORTS
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        HKSJMetaAnalysis,
        EVPPICalculator,
        PriorSensitivityAnalysis,
        SurvivalModelSelection,
        NetworkMetaAnalysis,
        PublicationBiasTests,
        NumericalValidation
    };
} else if (typeof window !== 'undefined') {
    window.HKSJMetaAnalysis = HKSJMetaAnalysis;
    window.EVPPICalculator = EVPPICalculator;
    window.PriorSensitivityAnalysis = PriorSensitivityAnalysis;
    window.SurvivalModelSelection = SurvivalModelSelection;
    window.NetworkMetaAnalysis = NetworkMetaAnalysis;
    window.PublicationBiasTests = PublicationBiasTests;
    window.NumericalValidation = NumericalValidation;
}
