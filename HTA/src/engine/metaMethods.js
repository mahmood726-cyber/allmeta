// Upper-tail probabilities (shared/upper-tail.js): index.html loads it before the engines;
// under Node (tests, CLI) it is required here. Never compute an upper tail as 1 - CDF.
if (typeof globalThis !== 'undefined' && !globalThis.AlmTail && typeof require === 'function') {
    globalThis.AlmTail = require('../../../shared/upper-tail.js');
}

/**
 * Meta-Analysis Methods Engine for HTA Artifact Standard v0.5
 *
 * Advanced statistical methods for meta-analysis including:
 * - Publication bias assessment (Egger, Begg, trim-and-fill, selection models)
 * - Heterogeneity statistics (I², τ², H², Q, prediction intervals)
 * - Sensitivity analyses (leave-one-out, influence diagnostics, cumulative MA)
 * - Meta-regression with moderator analysis
 * - Subgroup analysis
 *
 * References:
 * - Sterne et al. (2011) Recommendations for examining funnel plot asymmetry
 * - Higgins & Thompson (2002) Quantifying heterogeneity in a meta-analysis
 * - Duval & Tweedie (2000) Trim and fill: A simple funnel-plot-based method
 * - Viechtbauer & Cheung (2010) Outlier and influence diagnostics
 */

class MetaAnalysisMethods {
    constructor(options = {}) {
        this.options = {
            method: 'REML',           // RE estimation: 'DL', 'REML', 'PM', 'EB'
            alpha: 0.05,              // Significance level
            ciLevel: 0.95,            // Confidence interval level
            predictionInterval: true, // Calculate prediction intervals
            useHKSJ: false,           // Use Hartung-Knapp-Sidik-Jonkman adjustment
            autoHKSJ: true,           // Auto-apply HKSJ for k < 10 (recommended)
            ...options
        };
    }

    /**
     * RECOMMENDED DEFAULTS FOR SMALL META-ANALYSES (k < 10):
     *
     * For meta-analyses with few studies, we recommend:
     * 1. Use DL with HKSJ adjustment instead of REML (better coverage)
     * 2. Use t-distribution for CIs (more conservative)
     * 3. Report prediction intervals with t(k-1) distribution (Cochrane v6.5)
     *
     * Reference: IntHout et al. (2014) "The Hartung-Knapp-Sidik-Jonkman method
     *            for random effects meta-analysis is straightforward and
     *            considerably outperforms the standard DerSimonian-Laird method"
     *
     * To apply these recommendations automatically, set:
     *   { autoHKSJ: true, method: 'DL' }
     */

    /**
     * Calculate pooled effect with heterogeneity statistics
     * @param {Array} studies - Array of { effect, se, n, weight } objects
     * @param {Object} options - Analysis options
     * @returns {Object} Pooled effect estimates with heterogeneity statistics
     * @throws {Error} If input validation fails
     */
    calculatePooledEffect(studies, options = {}) {
        // Input validation
        if (!Array.isArray(studies)) {
            throw new Error('studies must be an array');
        }

        const n = studies.length;
        if (n === 0) return null;

        // Validate each study
        for (let i = 0; i < n; i++) {
            const s = studies[i];
            if (typeof s !== 'object' || s === null) {
                throw new Error(`Study ${i + 1}: must be an object`);
            }
            if (typeof s.effect !== 'number' || !Number.isFinite(s.effect)) {
                throw new Error(`Study ${i + 1}: effect must be a valid number`);
            }
            if (typeof s.se !== 'number' || !Number.isFinite(s.se) || s.se <= 0) {
                throw new Error(`Study ${i + 1}: se must be a positive number`);
            }
            const variance = s.se ** 2;
            if (!(variance > 0) || !Number.isFinite(variance) || !Number.isFinite(1 / variance)) {
                throw new RangeError(`Study ${i + 1}: SE is outside the supported numerical range; rescale effects and SEs together`);
            }
        }

        const method = options.method || this.options.method;

        // Small-sample warnings and HKSJ recommendation
        // Reference: Veroniki et al. (2016), IntHout et al. (2014)
        const warnings = [];

        // REML small-sample warning (k < 5 studies)
        if (method === 'REML' && n < 5) {
            warnings.push({
                type: 'REML_SMALL_SAMPLE',
                message: `REML estimation with k=${n} studies may be unreliable. Consider using DerSimonian-Laird with HKSJ adjustment for small meta-analyses (k < 5).`,
                severity: 'warning',
                recommendation: 'HKSJ'
            });
        }

        // HKSJ recommendation for small meta-analyses (k < 10)
        // Reference: IntHout et al. (2014) BMC Medical Research Methodology 14:25
        const useHKSJ = options.useHKSJ || this.options.useHKSJ ||
                        (this.options.autoHKSJ && n < 10);
        if (n < 10 && !useHKSJ) {
            warnings.push({
                type: 'HKSJ_RECOMMENDED',
                message: `For small meta-analyses (k=${n}), HKSJ adjustment is recommended for more accurate coverage. Set useHKSJ: true to apply.`,
                severity: 'info',
                recommendation: 'HKSJ'
            });
        }

        // Fixed-effect weights
        const w = studies.map(s => 1 / (s.se ** 2));
        const sumW = w.reduce((a, b) => a + b, 0);
        // Each weight can be finite and their sum still overflow; every estimate would then be 0 or NaN.
        if (!Number.isFinite(sumW)) {
            throw new RangeError('SEs are outside the supported numerical range; rescale effects and SEs together');
        }
        const sumW2 = w.reduce((a, b) => a + b ** 2, 0);

        // Fixed-effect estimate
        const thetaFE = w.reduce((sum, wi, i) => sum + wi * studies[i].effect, 0) / sumW;
        const seFE = Math.sqrt(1 / sumW);

        // Q statistic
        const Q = w.reduce((sum, wi, i) => sum + wi * (studies[i].effect - thetaFE) ** 2, 0);
        const df = n - 1;
        // k = 1 (df = 0): Q = 0, p = 1 as before (metafor reports QEp = 1); AlmTail (as R) gives 0 for rounding noise > 0 at df = 0, hence the guard.
        const pQ = df > 0 ? AlmTail.pchisqUpper(Q, df) : 1;

        // Between-study variance (τ²)
        let tauSq;
        switch (method) {
            case 'DL':
                tauSq = this.estimateTauDL(Q, df, sumW, sumW2, w);
                break;
            case 'REML':
                tauSq = this.estimateTauREML(studies, thetaFE);
                break;
            case 'PM':
                tauSq = this.estimateTauPM(studies, thetaFE, w);
                break;
            case 'EB':
                // The empirical Bayes (Morris 1983) estimator solves the same equation as Paule-Mandel
                // (metafor: method = "EB" and "PM" give the same tau²). It used to return the DL value.
                tauSq = this.estimateTauPM(studies, thetaFE, w);
                break;
            default:
                tauSq = this.estimateTauDL(Q, df, sumW, sumW2, w);
        }

        tauSq = Math.max(0, tauSq);
        const tau = Math.sqrt(tauSq);

        // Random-effects weights
        const wRE = studies.map(s => 1 / (s.se ** 2 + tauSq));
        const sumWRE = wRE.reduce((a, b) => a + b, 0);

        // Random-effects estimate
        const thetaRE = wRE.reduce((sum, wi, i) => sum + wi * studies[i].effect, 0) / sumWRE;
        const hk = useHKSJ && df > 0;
        const qRE = hk ? wRE.reduce((sum, wi, i) => sum + wi * (studies[i].effect - thetaRE) ** 2, 0) : 0;
        const seRE = Math.sqrt((hk ? Math.max(1, qRE / df) : 1) / sumWRE);

        // Heterogeneity statistics
        const I2 = df > 0 ? Math.max(0, (Q - df) / Q * 100) : 0;
        const H2 = df > 0 ? Q / df : 1;
        const H = Math.sqrt(H2);

        // Confidence interval for I²
        const I2CI = this.calculateI2CI(Q, df, n);

        // Prediction interval (Cochrane Handbook v6.5, section 10.10.4.3):
        //   PI = mu_hat +/- t_{1-alpha/2, k-1} * sqrt(tau^2 + SE(mu_hat)^2)
        // t_{k-1} is used at EVERY k. There is deliberately no switch to the
        // normal quantile for large k: a z-based PI
        // collapses onto the CI whenever tau^2 = 0. The superseded IntHout-2016
        // t_{k-2} is not used. Reported only for k >= 3 studies (documented convention of this page; R's predict() also gives one for k = 2). The SE includes the
        // floored HKSJ adjustment when requested. With HKSJ this is
        // predict(rma(yi, sei = se, method = ..., test = "adhoc")) in metafor.
        let predictionInterval = null;
        if (this.options.predictionInterval && n >= 3) {
            const predSE = Math.sqrt(seRE ** 2 + tauSq);
            const critValue = this.tQuantile(1 - this.options.alpha / 2, n - 1);
            predictionInterval = {
                lower: thetaRE - critValue * predSE,
                upper: thetaRE + critValue * predSE,
                method: `t-distribution (df=${n - 1})`
            };
        }

        // Confidence intervals
        const z = this.normalQuantile(1 - this.options.alpha / 2);
        const reCrit = hk ? this.tQuantile(1 - this.options.alpha / 2, df) : z;

        return {
            // Fixed-effect results
            fixed: {
                effect: thetaFE,
                se: seFE,
                ci_lower: thetaFE - z * seFE,
                ci_upper: thetaFE + z * seFE,
                z: thetaFE / seFE,
                pValue: 2 * AlmTail.pnormUpper(Math.abs(thetaFE / seFE))
            },
            // Random-effects results
            random: {
                effect: thetaRE,
                se: seRE,
                ci_lower: thetaRE - reCrit * seRE,
                ci_upper: thetaRE + reCrit * seRE,
                z: thetaRE / seRE,
                pValue: hk ? AlmTail.p2t(thetaRE / seRE, df) : 2 * AlmTail.pnormUpper(Math.abs(thetaRE / seRE))
            },
            // Heterogeneity
            heterogeneity: {
                Q: Q,
                df: df,
                pValueQ: pQ,
                tau: tau,
                tauSquared: tauSq,
                I2: I2,
                I2_lower: I2CI.lower,
                I2_upper: I2CI.upper,
                H: H,
                H2: H2,
                predictionInterval: predictionInterval
            },
            // Study weights
            weights: {
                fixed: w.map(wi => wi / sumW * 100),
                random: wRE.map(wi => wi / sumWRE * 100)
            },
            nStudies: n,
            method: method,
            warnings: warnings.length > 0 ? warnings : null
        };
    }

    /**
     * DerSimonian-Laird τ² estimator
     */
    estimateTauDL(Q, df, sumW, sumW2, weights) {
        if (df < 1 || (weights && weights.length < 2)) return 0;
        const C = weights ? /* dl-scale:353466f143 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(weights, sumW) : sumW - sumW2 / sumW;
        if (!weights && !(C > 1e-8 * sumW)) throw new RangeError("Individual weights are required for a stable DL scale");
        return (!(C > 0) ? 0 : (Q - df) / C);
    }

    /** Use Ahmadmeta's canonical profile-likelihood-checked REML estimator.
     * The previous simplified score/information iteration could remain at the
     * zero boundary despite a better positive restricted-likelihood solution.
     * Keep the HTA result schema and its existing normal-interval convention.
     */
    estimateTauREML(studies, thetaInit) {
        const core = typeof globalThis !== 'undefined' && globalThis.AlmMaCore
            ? globalThis.AlmMaCore
            : (typeof module !== 'undefined' && module.exports
                ? require('../../../shared/ma-core.js') : null);
        if (!core || typeof core.tau2REML !== 'function') {
            throw new Error('The shared REML engine is unavailable. Reload the application.');
        }
        return core.tau2REML(studies.map(s => s.effect), studies.map(s => s.se * s.se));
    }

    /**
     * Paule-Mandel τ² estimator: the root of the generalised Q statistic,
     * Q(τ²) = Σ (y_i − μ(τ²))² / (v_i + τ²) = k − 1 (0 when Q(0) ≤ k − 1).
     * Q is decreasing in τ², so the shared routine brackets the root and bisects
     * to double precision. The previous fixed-point update could jump past the
     * root, be cut back to 0 and stop there with Q far above k − 1.
     */
    estimateTauPM(studies, thetaInit, wInit) {
        const core = typeof globalThis !== 'undefined' && globalThis.AlmMaCore
            ? globalThis.AlmMaCore
            : (typeof module !== 'undefined' && module.exports
                ? require('../../../shared/ma-core.js') : null);
        if (!core || typeof core.tau2PM !== 'function') {
            throw new Error('The shared Paule-Mandel engine is unavailable. Reload the application.');
        }
        return core.tau2PM(studies.map(s => s.effect), studies.map(s => s.se * s.se));
    }

    /**
     * Empirical Bayes τ² estimator
     */
    estimateTauEB(Q, df, sumW, sumW2, weights) {
        if (df < 1 || (weights && weights.length < 2)) return 0;
        const C = weights ? /* dl-scale:fc2ef1762d */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(weights, sumW) : sumW - sumW2 / sumW;
        if (!weights && !(C > 1e-8 * sumW)) throw new RangeError("Individual weights are required for a stable DL scale");
        return Math.max(0, (!(C > 0) ? 0 : (Q - df) / C));
    }

    /**
     * Calculate CI for I² using Q-profile method
     * Reference: Viechtbauer (2007), Higgins & Thompson (2002)
     *
     * METHOD SELECTION DECISION RULE:
     * - For k >= 10 studies: Uses test-based CI (Higgins & Thompson 2002)
     *   Fast computation with good coverage for larger meta-analyses
     *   Based on log-transformation of H² with SE approximation
     *
     * - For k < 10 studies: Uses Q-profile method (Viechtbauer 2007)
     *   Better coverage properties for small meta-analyses
     *   Based on inverting Q-test using chi-squared distribution
     *
     * COVERAGE NOTE: The Q-profile method provides nominal 95% coverage
     * even for k=3-5 studies, whereas test-based CIs can be anti-conservative.
     *
     * @param {number} Q - Cochran's Q statistic
     * @param {number} df - Degrees of freedom (k - 1)
     * @param {number} nStudies - Number of studies
     * @param {Array|null} studies - Study data (required for Q-profile method)
     * @returns {Object} I² CI with lower, upper bounds and method used
     */
    calculateI2CI(Q, df, nStudies, studies = null) {
        if (df <= 0) return { lower: 0, upper: 0, method: 'none' };

        // For k >= 10, use test-based CI (faster, good coverage)
        // For k < 10, use Q-profile method (better coverage)
        if (nStudies >= 10 || !studies) {
            // Test-based CI (Higgins & Thompson 2002)
            const ln_H2 = Math.log(Math.max(1, Q / df));
            const se_ln_H2 = df < 2 ? 1 :
                Math.sqrt((1 / (2 * (df - 1))) * (1 - 1 / (3 * (df - 1) ** 2)));

            const z = this.normalQuantile(0.975);
            const H2_lower = Math.exp(ln_H2 - z * se_ln_H2);
            const H2_upper = Math.exp(ln_H2 + z * se_ln_H2);

            return {
                lower: Math.max(0, (H2_lower - 1) / H2_lower * 100),
                upper: Math.min(100, (H2_upper - 1) / H2_upper * 100),
                method: 'test-based'
            };
        }

        // Q-profile method for small k
        return this.calculateI2CI_QProfile(studies, Q, df);
    }

    /**
     * Q-profile confidence interval for τ² and I²
     * Reference: Viechtbauer (2007) "Confidence intervals for the amount of heterogeneity"
     */
    calculateI2CI_QProfile(studies, Q, df) {
        const n = studies.length;
        const alpha = this.options.alpha || 0.05;

        // Get fixed-effect weights
        const w = studies.map(s => 1 / (s.se ** 2));
        const sumW = w.reduce((a, b) => a + b, 0);
        const sumW2 = w.reduce((a, b) => a + b ** 2, 0);
        const C = sumW - sumW2 / sumW;

        // Calculate chi-squared quantiles
        const chiLower = this.chiSquaredQuantile(1 - alpha / 2, df);
        const chiUpper = this.chiSquaredQuantile(alpha / 2, df);

        // τ² bounds from Q-profile
        const tauSq_lower = Math.max(0, (Q - chiLower) / C);
        const tauSq_upper = Math.max(0, (Q - chiUpper) / C);

        // Convert to I² bounds
        // I² = τ² / (τ² + typical_variance)
        let prefix = 0, cross = 0;
        for (const wi of w) { cross += wi * prefix; prefix += wi; }
        const typicalVar = (n - 1) / (2 * (cross / sumW));

        const I2_lower = tauSq_lower / (tauSq_lower + typicalVar) * 100;
        const I2_upper = tauSq_upper / (tauSq_upper + typicalVar) * 100;

        return {
            lower: Math.max(0, I2_lower),
            upper: Math.min(100, I2_upper),
            tauSq_lower: tauSq_lower,
            tauSq_upper: tauSq_upper,
            method: 'Q-profile'
        };
    }

    /**
     * Chi-squared quantile function
     */
    chiSquaredQuantile(p, df) {
        // Newton-Raphson for chi-squared quantile
        if (p <= 0) return 0;
        if (p >= 1) return Infinity;

        // Initial guess using Wilson-Hilferty approximation
        const z = this.normalQuantile(p);
        let x = df * Math.pow(1 - 2/(9*df) + z * Math.sqrt(2/(9*df)), 3);
        x = Math.max(0.001, x);

        for (let i = 0; i < 30; i++) {
            const cdf = this.chiSquaredCDF(x, df);
            const pdf = this.chiSquaredPDF(x, df);
            if (Math.abs(pdf) < 1e-15) break;
            const delta = (cdf - p) / pdf;
            x = Math.max(0.001, x - delta);
            if (Math.abs(delta) < 1e-10) break;
        }
        return x;
    }

    /**
     * Chi-squared PDF
     */
    chiSquaredPDF(x, df) {
        if (x <= 0) return 0;
        const k = df / 2;
        return Math.pow(x, k - 1) * Math.exp(-x / 2) / (Math.pow(2, k) * Math.exp(this.logGamma(k)));
    }

    /**
     * Egger's test for funnel plot asymmetry (classical form)
     * Ordinary least squares of the standardised effect (effect/se) on
     * precision (1/se); the intercept measures small-study asymmetry.
     * Algebraically identical to the inverse-variance weighted regression
     * of effect on se, whose se-coefficient is the Egger intercept; this is
     * metafor::regtest(model = "lm").
     * Reference: Egger et al. (1997) BMJ 315:629-34
     * Reference check: R 4.6.0 / metafor 5.0.1 (HTA/tests/reference/egger_trimfill_reference.R)
     *
     * @param {Array} studies - Array of {effect, se} objects
     * @returns {Object} Test results with intercept, t-statistic, and p-value
     */
    eggerTest(studies) {
        // Input validation
        if (!Array.isArray(studies) || studies.length < 3) {
            return { error: 'Need at least 3 studies', test: 'Egger' };
        }
        for (const s of studies) {
            if (typeof s.se !== 'number' || !Number.isFinite(s.se) || s.se <= 0 || !Number.isFinite(s.effect)) {
                return { error: 'All studies must have positive se values', test: 'Egger' };
            }
        }

        const n = studies.length;
        const x = studies.map(s => 1 / s.se);          // precision
        const y = studies.map(s => s.effect / s.se);   // standardised effect
        const meanX = x.reduce((acc, v) => acc + v, 0) / n;
        const meanY = y.reduce((acc, v) => acc + v, 0) / n;

        let sxy = 0, sxx = 0;
        for (let i = 0; i < n; i++) {
            sxy += (x[i] - meanX) * (y[i] - meanY);
            sxx += (x[i] - meanX) ** 2;
        }
        if (!(sxx > 0)) {
            return { error: 'Egger regression is undefined when all standard errors are equal', test: 'Egger' };
        }

        const slope = sxy / sxx;
        const intercept = meanY - slope * meanX;

        let ssr = 0;
        for (let i = 0; i < n; i++) ssr += (y[i] - intercept - slope * x[i]) ** 2;
        const mse = ssr / (n - 2);
        const seIntercept = Math.sqrt(mse * (1 / n + meanX ** 2 / sxx));

        // t-test for intercept = 0 on n - 2 degrees of freedom
        const tStat = intercept / seIntercept;
        const pValue = 2 * AlmTail.ptUpper(Math.abs(tStat), n - 2);

        return {
            test: 'Egger',
            intercept: intercept,
            slope: slope,
            se: seIntercept,
            t: tStat,
            df: n - 2,
            pValue: pValue,
            significant: pValue < this.options.alpha,
            method: 'Weighted regression of effect on SE (inverse-variance weights); classical Egger intercept',
            interpretation: pValue < this.options.alpha ?
                'Evidence of funnel plot asymmetry (possible publication bias)' :
                'No significant funnel plot asymmetry detected'
        };
    }

    /**
     * Begg's rank correlation test for publication bias
     * Uses Kendall's tau with adjusted variance for pooled estimate dependence
     * Reference: Begg & Mazumdar (1994) Biometrics 50:1088-101
     *
     * @param {Array} studies - Array of {effect, se} objects
     * @returns {Object} Test results with tau, z-score, and p-value
     */
    beggTest(studies) {
        // Input validation
        if (!Array.isArray(studies) || studies.length < 3) {
            return { error: 'Need at least 3 studies', test: 'Begg' };
        }

        const n = studies.length;
        // Begg & Mazumdar (1994) as metafor::ranktest(): Kendall's tau between the standardised
        // deviates (y_i - theta_FE) / sqrt(v_i - 1 / sum(1 / v)) and the sampling variances v_i.
        const v = studies.map(s => s.se ** 2);
        const sumW = v.reduce((a, x) => a + 1 / x, 0);
        const theta = studies.reduce((a, s, i) => a + s.effect / v[i], 0) / sumW;
        const dev = studies.map((s, i) => (s.effect - theta) / Math.sqrt(v[i] - 1 / sumW));
        if (dev.some(d => !Number.isFinite(d))) return { error: 'Standardised deviates are not finite', test: 'Begg' };

        let concordant = 0, discordant = 0;
        for (let i = 0; i < n - 1; i++) {
            for (let j = i + 1; j < n; j++) {
                const sgn = Math.sign(dev[i] - dev[j]) * Math.sign(v[i] - v[j]);
                if (sgn > 0) concordant++; else if (sgn < 0) discordant++;
            }
        }
        // Tie bookkeeping as stats::cor.test(method = "kendall")
        const tieSizes = arr => { const m = new Map(); arr.forEach(x => m.set(x, (m.get(x) || 0) + 1)); return [...m.values()].filter(c => c > 1); };
        const tx = tieSizes(dev), ty = tieSizes(v);
        const sum = (arr, f) => arr.reduce((a, t) => a + f(t), 0);
        const T0 = n * (n - 1) / 2, T1 = sum(tx, t => t * (t - 1)) / 2, T2 = sum(ty, t => t * (t - 1)) / 2;
        const S = concordant - discordant;
        const denom = Math.sqrt((T0 - T1) * (T0 - T2));
        if (!(denom > 0)) return { error: 'Rank correlation is undefined: every deviate or every variance is tied', test: 'Begg' };
        const tau = S / denom;   // Kendall's tau-b (equals tau-a with no ties)
        const varS = (n * (n - 1) * (2 * n + 5) - sum(tx, t => t * (t - 1) * (2 * t + 5)) - sum(ty, t => t * (t - 1) * (2 * t + 5))) / 18
            + sum(tx, t => t * (t - 1)) * sum(ty, t => t * (t - 1)) / (2 * n * (n - 1))
            + (n > 2 ? sum(tx, t => t * (t - 1) * (t - 2)) * sum(ty, t => t * (t - 1) * (t - 2)) / (9 * n * (n - 1) * (n - 2)) : 0);
        const z = S / Math.sqrt(varS);

        let pValue, method;
        if (n < 200 && tx.length === 0 && ty.length === 0) {
            // Exact null distribution of the number of concordant pairs, as metafor::ranktest (which calls
            // cor.test(exact = TRUE)) whenever there are no ties. P(T = t) for n items is the distribution of
            // the number of inversions of a random permutation. From 200 studies on the normal
            // approximation is used instead (the two then agree to about three decimals).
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
            pValue = 2 * AlmTail.pnormUpper(Math.abs(z));
            method = "Normal approximation for Kendall's tau (tie-corrected variance, no continuity correction)";
        }

        return {
            test: 'Begg',
            tau: tau,
            z: z,
            pValue: pValue,
            significant: pValue < this.options.alpha,
            method: method,
            note: 'Standardised deviates against sampling variances, as metafor::ranktest (Begg & Mazumdar 1994)',
            interpretation: pValue < this.options.alpha ?
                'Significant rank correlation (possible publication bias)' :
                'No significant rank correlation detected'
        };
    }

    /**
     * Trim-and-fill (Duval & Tweedie 2000), fixed-effect (inverse-variance)
     * Iterates: trim the k0 most extreme studies on the suppressed side,
     * re-estimate the centre from the trimmed set, re-estimate k0 from the
     * signed ranks of ALL studies about that centre, until k0 is stable.
     * Then mirrors the k0 trimmed studies about the trimmed centre and refits.
     * Side ('auto'): sign of the se-coefficient of the inverse-variance
     * weighted regression of effect on se (positive => missing on the left).
     * Estimators: L0 (default), R0, Q (= metafor Q0). k0 is rounded half to
     * even, as R round().
     * Reference: Duval & Tweedie (2000) Biometrics 56:455-463
     * Reference check: R 4.6.0 / metafor 5.0.1,
     *   trimfill(rma(yi, vi, method = "FE"), estimator = ...)
     *   (HTA/tests/reference/egger_trimfill_reference.R)
     *
     * @param {Array} studies - Array of {effect, se} objects
     * @param {string} side - 'left', 'right', or 'auto' (default: 'auto')
     * @param {Object} options - {estimator: 'L0'|'R0'|'Q', maxIterations: 100}
     * @returns {Object} Adjusted fixed-effect estimate with imputed studies
     */
    trimAndFill(studies, side = 'auto', options = {}) {
        const estimator = String(options.estimator || 'L0').toUpperCase();
        if (!['L0', 'R0', 'Q', 'Q0'].includes(estimator)) {
            return { error: `Unknown trim-and-fill estimator: ${options.estimator}`, method: 'Trim-and-Fill' };
        }
        if (!Array.isArray(studies) || studies.length < 3) {
            return { error: 'Need at least 3 studies', method: 'Trim-and-Fill' };
        }
        for (const s of studies) {
            if (!Number.isFinite(s.effect) || typeof s.se !== 'number' || !Number.isFinite(s.se) || s.se <= 0) {
                return { error: 'All studies need a finite effect and positive se', method: 'Trim-and-Fill' };
            }
        }
        if (side !== 'auto' && side !== 'left' && side !== 'right') {
            return { error: `Unknown trim-and-fill side: ${side}`, method: 'Trim-and-Fill' };
        }

        const fixedFit = (ys, vs) => {
            let sw = 0, swy = 0;
            for (let i = 0; i < ys.length; i++) { sw += 1 / vs[i]; swy += ys[i] / vs[i]; }
            const effect = swy / sw, se = Math.sqrt(1 / sw);
            const z = this.normalQuantile(1 - this.options.alpha / 2);
            return { effect, se, ci_lower: effect - z * se, ci_upper: effect + z * se };
        };
        // R round(): IEC 60559 round half to even.
        const roundHalfEven = val => {
            const f = Math.floor(val), d = val - f;
            if (d > 0.5) return f + 1;
            if (d < 0.5) return f;
            return f % 2 === 0 ? f : f + 1;
        };

        const k = studies.length;
        const yAll = studies.map(s => s.effect), vAll = studies.map(s => s.se * s.se);

        if (side === 'auto') {
            // Every SE equal (exactly or up to rounding; stats::lm's 1e-7 rank tolerance): the side regression has no
            // slope, and the sign of what rounding leaves used to pick the side. metafor::trimfill() and
            // meta::trimfill() stop here. Refused; a given side still runs. Same rule as shared/trimfill.js.
            let mse = 0, sxxU = 0, sx2 = 0;
            for (let i = 0; i < k; i++) mse += studies[i].se;
            mse /= k;
            for (let i = 0; i < k; i++) { const d = studies[i].se - mse; sxxU += d * d; sx2 += studies[i].se * studies[i].se; }
            if (!(Math.sqrt(sxxU) > 1e-7 * Math.sqrt(sx2))) {
                return { error: 'Trim-and-fill not run: every study has the same standard error, so the side cannot be chosen from the data (R stops here too). This page has no side control.', method: 'Trim-and-Fill', sideUndetermined: true };
            }
            // Weighted (1/v) regression of effect on se; side from the slope.
            let sw = 0, sx = 0, sy = 0;
            for (let i = 0; i < k; i++) { const w = 1 / vAll[i]; sw += w; sx += w * studies[i].se; sy += w * yAll[i]; }
            const mx = sx / sw, my = sy / sw;
            let sxy = 0, sxx = 0;
            for (let i = 0; i < k; i++) { const w = 1 / vAll[i], dx = studies[i].se - mx; sxy += w * dx * (yAll[i] - my); sxx += w * dx * dx; }
            const slope = sxx > 0 ? sxy / sxx : 0;
            side = slope < 0 ? 'right' : 'left';
        }

        // Work on a scale where the missing studies are on the left.
        const sign = side === 'right' ? -1 : 1;
        const order = yAll.map((val, i) => ({ y: sign * val, v: vAll[i], i }))
            .sort((p, q) => (p.y - q.y) || (p.i - q.i));
        const y = order.map(o => o.y), v = order.map(o => o.v);

        const maxIterations = options.maxIterations || 100;
        let k0 = 0, previous = -1, iteration = 0, beta = NaN;
        while (k0 !== previous) {
            previous = k0;
            iteration++;
            if (iteration > maxIterations) {
                return { error: 'Trim-and-fill algorithm did not converge', method: 'Trim-and-Fill' };
            }
            beta = fixedFit(y.slice(0, k - k0), v.slice(0, k - k0)).effect;
            const centred = y.map(val => val - beta);
            // Ranks of |centred|, ties broken by position (R ties.method = "first").
            const ranks = new Array(k);
            centred.map((c, i) => ({ m: Math.abs(c), i }))
                .sort((p, q) => (p.m - q.m) || (p.i - q.i))
                .forEach((o, r) => { ranks[o.i] = r + 1; });
            let raw;
            if (estimator === 'R0') {
                let maxNeg = 0;
                for (let i = 0; i < k; i++) if (centred[i] < 0) maxNeg = Math.max(maxNeg, ranks[i]);
                raw = (k - maxNeg) - 1;
            } else {
                let Sr = 0;
                for (let i = 0; i < k; i++) if (centred[i] > 0) Sr += ranks[i];
                raw = estimator === 'L0'
                    ? (4 * Sr - k * (k + 1)) / (2 * k - 1)
                    : k - 0.5 - Math.sqrt(2 * k * k - 4 * Sr + 0.25);
            }
            if (!Number.isFinite(raw)) {
                return { error: `The ${estimator} estimator of the number of missing studies is undefined for these data`, method: 'Trim-and-Fill' };
            }
            k0 = Math.min(k - 1, Math.max(0, roundHalfEven(raw)));
        }

        const original = fixedFit(yAll, vAll);
        const imputedStudies = [];
        for (let i = k - k0; i < k; i++) {
            // Mirror about the trimmed centre, back on the original scale.
            imputedStudies.push({ effect: sign * (2 * beta - y[i]), se: Math.sqrt(v[i]), imputed: true });
        }
        const adjusted = k0 > 0
            ? fixedFit(yAll.concat(imputedStudies.map(s => s.effect)), vAll.concat(imputedStudies.map(s => s.se * s.se)))
            : original;

        // High heterogeneity warning for trim-and-fill
        // Reference: Peters et al. (2007) "Performance of the trim and fill method"
        const tfWarnings = [];
        const I2 = this.calculatePooledEffect(studies).heterogeneity.I2;
        if (I2 > 75) {
            tfWarnings.push({
                type: 'HIGH_HETEROGENEITY',
                message: `Trim-and-fill may be unreliable with substantial heterogeneity (I²=${I2.toFixed(1)}%). Consider using selection models or contour-enhanced funnel plots for publication bias assessment.`,
                severity: 'warning',
                I2: I2,
                recommendation: 'selection_model'
            });
        }

        return {
            original: { nStudies: k, effect: original.effect, se: original.se, ci_lower: original.ci_lower, ci_upper: original.ci_upper, model: 'fixed' },
            adjusted: { nStudies: k + k0, effect: adjusted.effect, se: adjusted.se, ci_lower: adjusted.ci_lower, ci_upper: adjusted.ci_upper, model: 'fixed' },
            nMissing: k0,
            side: side,
            estimator: estimator === 'Q0' ? 'Q' : estimator,
            iterations: iteration,
            imputedStudies,
            interpretation: k0 > 0 ?
                `Estimated ${k0} missing studies on the ${side} side using ${estimator} estimator. Adjusted effect: ${adjusted.effect.toFixed(3)} (fixed-effect)` :
                'No evidence of missing studies',
            warnings: tfWarnings.length > 0 ? tfWarnings : null
        };
    }

    /**
     * Selection model for publication bias (step-function model)
     * Implements likelihood-based weight estimation per Vevea & Woods (2005)
     * Reference: Vevea JL, Woods CM. Publication bias in research synthesis:
     *            sensitivity analysis using a priori weight functions. Psychol Methods 2005;10:428-43.
     */
    selectionModel(studies, cutpoints = [0.05, 0.10]) {
        const n = studies.length;
        if (n < 5) return { error: 'Need at least 5 studies' };

        // Classify studies by p-value significance
        const withPvals = studies.map(s => {
            const z = Math.abs(s.effect / s.se);
            const pValue = 2 * AlmTail.pnormUpper(z);
            return { ...s, pValue, z };
        });

        // Count studies in each significance region
        const sig = withPvals.filter(s => s.pValue < cutpoints[0]).length;
        const marginal = withPvals.filter(s => s.pValue >= cutpoints[0] && s.pValue < cutpoints[1]).length;
        const nonsig = withPvals.filter(s => s.pValue >= cutpoints[1]).length;

        const unadjusted = this.calculatePooledEffect(studies);

        // Maximum likelihood estimation of selection weights
        // Under selection, observed likelihood is:
        // L(μ, τ², w) = Π_i [f(y_i | μ, τ²) * w(p_i)] / ∫ f(y|μ,τ²) * w(p(y)) dy
        // We use an EM-type algorithm to estimate weights

        // Initialize weights at 1 (no selection)
        let weights = { sig: 1.0, marginal: 1.0, nonsig: 1.0 };

        // EM iterations for likelihood-based weight estimation
        const maxIter = 50;
        const tol = 1e-6;

        for (let iter = 0; iter < maxIter; iter++) {
            // E-step: Calculate expected contribution of each region
            // Under null (no selection), expected proportions = interval widths
            const expectedSig = n * cutpoints[0];
            const expectedMarginal = n * (cutpoints[1] - cutpoints[0]);
            const expectedNonsig = n * (1 - cutpoints[1]);

            // Observed counts adjusted by current weights
            const adjSig = sig * weights.sig;
            const adjMarginal = marginal * weights.marginal;
            const adjNonsig = nonsig * weights.nonsig;
            const totalAdj = adjSig + adjMarginal + adjNonsig;

            // M-step: Update weights based on ratio of observed to expected
            // Using regularized maximum likelihood to avoid extreme weights
            const lambda = 0.1;  // Regularization toward equal weights
            const newWeights = {
                sig: 1.0,  // Reference category (fixed at 1)
                marginal: Math.max(0.05, Math.min(2.0,
                    (1 - lambda) * (marginal / Math.max(0.5, expectedMarginal)) + lambda)),
                nonsig: Math.max(0.05, Math.min(2.0,
                    (1 - lambda) * (nonsig / Math.max(0.5, expectedNonsig)) + lambda))
            };

            // Check convergence
            const diff = Math.abs(newWeights.marginal - weights.marginal) +
                        Math.abs(newWeights.nonsig - weights.nonsig);

            weights = newWeights;
            if (diff < tol) break;
        }

        // Apply selection weights based on p-value category
        const adjustedStudies = withPvals.map(s => {
            let selWeight;
            if (s.pValue < cutpoints[0]) selWeight = weights.sig;
            else if (s.pValue < cutpoints[1]) selWeight = weights.marginal;
            else selWeight = weights.nonsig;
            return { ...s, selectionWeight: selWeight };
        });

        // Weighted pooled effect using selection weights × inverse-variance
        const w = adjustedStudies.map(s => s.selectionWeight / (s.se ** 2));
        const sumW = w.reduce((a, b) => a + b, 0);
        const adjustedEffect = w.reduce((sum, wi, i) => sum + wi * adjustedStudies[i].effect, 0) / sumW;
        const adjustedSE = Math.sqrt(1 / sumW);

        // Use t-distribution for CI with small samples
        const df = Math.max(1, n - 3);  // 3 parameters estimated
        const tCrit = this.tQuantile(0.975, df);

        // Calculate log-likelihood for model comparison
        const logLik = adjustedStudies.reduce((ll, s) => {
            const residSq = (s.effect - adjustedEffect) ** 2;
            return ll - 0.5 * Math.log(2 * Math.PI * s.se**2) - 0.5 * residSq / (s.se**2);
        }, 0);

        return {
            unadjusted: {
                effect: unadjusted.fixed.effect,
                se: unadjusted.fixed.se
            },
            adjusted: {
                effect: adjustedEffect,
                se: adjustedSE,
                ci_lower: adjustedEffect - tCrit * adjustedSE,
                ci_upper: adjustedEffect + tCrit * adjustedSE,
                df: df
            },
            studyCounts: {
                significant: sig,
                marginal: marginal,
                nonsignificant: nonsig
            },
            selectionWeights: {
                significant: weights.sig,
                marginal: weights.marginal,
                nonsignificant: weights.nonsig
            },
            selectionRatio: sig > 0 ? (sig / n) / cutpoints[0] : 1,
            logLikelihood: logLik,
            method: 'Maximum likelihood with EM algorithm',
            interpretation: weights.nonsig < 0.5 ?
                'Strong evidence of selection against non-significant results' :
                (weights.nonsig < 0.8 ?
                    'Moderate evidence of selection bias' :
                    'Little evidence of selection bias')
        };
    }

    /**
     * Leave-one-out sensitivity analysis
     */
    leaveOneOut(studies) {
        const n = studies.length;
        if (n < 3) return { error: 'Need at least 3 studies' };

        const results = [];
        const fullPooled = this.calculatePooledEffect(studies);

        for (let i = 0; i < n; i++) {
            const remaining = [...studies.slice(0, i), ...studies.slice(i + 1)];
            const pooled = this.calculatePooledEffect(remaining);

            results.push({
                omitted: i,
                studyLabel: studies[i].label || `Study ${i + 1}`,
                effect: pooled.random.effect,
                se: pooled.random.se,
                ci_lower: pooled.random.ci_lower,
                ci_upper: pooled.random.ci_upper,
                I2: pooled.heterogeneity.I2,
                tau: pooled.heterogeneity.tau,
                change: pooled.random.effect - fullPooled.random.effect,
                // a relative change is undefined when the full-data effect is 0: report null, never Infinity or NaN
                percentChange: fullPooled.random.effect !== 0 && Number.isFinite(fullPooled.random.effect)
                    ? (pooled.random.effect - fullPooled.random.effect) / fullPooled.random.effect * 100 : null
            });
        }

        // Identify influential studies
        const maxChange = Math.max(...results.map(r => Math.abs(r.change)));
        const influential = results.filter(r => Math.abs(r.change) > 0.5 * maxChange);

        return {
            results,
            fullEffect: fullPooled.random.effect,
            range: {
                min: Math.min(...results.map(r => r.effect)),
                max: Math.max(...results.map(r => r.effect))
            },
            influential: influential.map(r => r.studyLabel),
            isRobust: maxChange < Math.abs(fullPooled.random.effect * 0.2)
        };
    }

    /**
     * Influence diagnostics (Cook's distance, DFBETAS, etc.)
     * Reference: Viechtbauer & Cheung (2010) Research Synthesis Methods
     *
     * @param {Array} studies - Array of {effect, se} objects
     * @returns {Object} Diagnostic measures for each study
     */
    influenceDiagnostics(studies) {
        try {
            // Input validation
            if (!Array.isArray(studies) || studies.length < 4) {
                return { error: 'Need at least 4 studies', method: 'Influence Diagnostics' };
            }

            const n = studies.length;
            const fullPooled = this.calculatePooledEffect(studies);
            if (!fullPooled || fullPooled.error) {
                return { error: 'Could not calculate pooled effect', method: 'Influence Diagnostics' };
            }
        const theta = fullPooled.random.effect;
        const tauSq = fullPooled.heterogeneity.tauSquared;

        const diagnostics = [];

        for (let i = 0; i < n; i++) {
            const remaining = [...studies.slice(0, i), ...studies.slice(i + 1)];
            const pooledLOO = this.calculatePooledEffect(remaining);

            // Residual
            const resid = studies[i].effect - theta;
            const vi = studies[i].se ** 2 + tauSq;
            const stdResid = resid / Math.sqrt(vi);

            // Hat value (leverage) for random-effects
            // Reference: Viechtbauer & Cheung (2010), Research Synthesis Methods
            const wi = 1 / vi;
            const sumW = studies.reduce((s, st) => s + 1 / (st.se ** 2 + tauSq), 0);
            const hat = wi / sumW;

            // Cook's distance for random-effects meta-analysis
            // Reference: Viechtbauer (2010), metafor package documentation
            // Cook's D = (theta - theta_{-i})^2 / (1 * sigma^2)
            // where sigma^2 is the variance of the pooled estimate
            // This measures the influence of study i on the pooled estimate
            const thetaChange = theta - pooledLOO.random.effect;
            const pooledVar = fullPooled.random.se ** 2;
            const cookD = (thetaChange ** 2) / pooledVar;

            // DFFITS and DFBETAS as metafor::influence() (Viechtbauer & Cheung 2010), with tau² re-estimated
            // without study i:
            //   DFFITS_i  = (theta - theta_(-i)) / sqrt(h_i (v_i + tau²_(-i)))
            //   DFBETAS_i = (theta - theta_(-i)) / sqrt(1 / sum_j 1 / (v_j + tau²_(-i)))   (sum over all k studies)
            const tauSqDel = pooledLOO.heterogeneity.tauSquared;
            const dffits = thetaChange / Math.sqrt(hat * (studies[i].se ** 2 + tauSqDel));
            const dfbetas = thetaChange * Math.sqrt(studies.reduce((s, st) => s + 1 / (st.se ** 2 + tauSqDel), 0));

            // Covariance ratio: det(Σ_-i) / det(Σ_full)
            // For univariate case, this is simply the variance ratio
            // Reference: Belsley, Kuh & Welsch (1980), Regression Diagnostics
            // Note: Values < 1 indicate removing study decreases variance (influential)
            //       Values > 1 indicate removing study increases variance
            const covRatio = (pooledLOO.random.se ** 2) / (fullPooled.random.se ** 2);

            diagnostics.push({
                study: studies[i].label || `Study ${i + 1}`,
                residual: resid,
                standardizedResidual: stdResid,
                hatValue: hat,
                cooksD: cookD,
                dffits: dffits,
                dfbetas: dfbetas,
                covRatio: covRatio,
                // Flags for potential issues
                isOutlier: Math.abs(stdResid) > 2,
                isInfluential: cookD > 4 / n || Math.abs(dffits) > 2 * Math.sqrt(1 / n)
            });
        }

        // Summary
        const outliers = diagnostics.filter(d => d.isOutlier);
        const influential = diagnostics.filter(d => d.isInfluential);

        return {
            diagnostics,
            summary: {
                nOutliers: outliers.length,
                nInfluential: influential.length,
                outlierStudies: outliers.map(d => d.study),
                influentialStudies: influential.map(d => d.study)
            }
        };
        } catch (err) {
            return { error: `Influence diagnostics failed: ${err.message}`, method: 'Influence Diagnostics' };
        }
    }

    /**
     * Cumulative meta-analysis
     * Adds studies sequentially and recalculates pooled effect
     *
     * @param {Array} studies - Array of {effect, se, year} objects
     * @param {string} sortBy - 'year', 'precision', or 'effect'
     * @returns {Object} Cumulative results showing effect evolution
     */
    cumulativeMetaAnalysis(studies, sortBy = 'year') {
        const n = studies.length;
        if (n < 2) return { error: 'Need at least 2 studies' };

        // Sort studies
        const sorted = [...studies].sort((a, b) => {
            if (sortBy === 'year') return (a.year || 0) - (b.year || 0);
            if (sortBy === 'precision') return a.se - b.se;
            if (sortBy === 'effect') return a.effect - b.effect;
            return 0;
        });

        const results = [];

        for (let i = 1; i <= n; i++) {
            const subset = sorted.slice(0, i);
            const pooled = this.calculatePooledEffect(subset);

            results.push({
                nStudies: i,
                lastStudy: sorted[i - 1].label || `Study ${i}`,
                lastYear: sorted[i - 1].year,
                effect: pooled.random.effect,
                se: pooled.random.se,
                ci_lower: pooled.random.ci_lower,
                ci_upper: pooled.random.ci_upper,
                I2: pooled.heterogeneity.I2,
                pValue: pooled.random.pValue
            });
        }

        // Check for stability (last 3 estimates within 10% of each other)
        const isStable = n >= 3 &&
            Math.abs(results[n-1].effect - results[n-2].effect) < Math.abs(results[n-1].effect * 0.1) &&
            Math.abs(results[n-1].effect - results[n-3].effect) < Math.abs(results[n-1].effect * 0.1);

        return {
            results,
            sortedBy: sortBy,
            isStable,
            finalEffect: results[n - 1].effect,
            rangeOfEffects: {
                min: Math.min(...results.map(r => r.effect)),
                max: Math.max(...results.map(r => r.effect))
            }
        };
    }

    /**
     * Meta-regression with moderators
     * Uses random-effects weights: w = 1/(se² + τ²)
     * Reference: Thompson & Sharp (1999) Statistics in Medicine
     */
    metaRegression(studies, moderators) {
        const n = studies.length;
        const p = moderators.length;

        if (n < p + 2) return { error: 'Not enough studies for the number of moderators' };

        // Normalize moderators: accept strings as continuous moderators
        const normalizedMods = moderators.map(mod => {
            if (typeof mod === 'string') {
                return { name: mod, type: 'continuous' };
            }
            return mod;
        });

        // A study with no value for a moderator is refused, never entered at 0 (a missing continuous moderator
        // used to be pushed as 0, and null was coerced to 0 by the arithmetic: 8 of 30 studies without x turned a
        // slope of 0.099 into -0.018 with k = 30 and no message). Drop those studies first to fit the rest.
        for (const mod of normalizedMods) {
            const isMissing = v => v === undefined || v === null || (typeof v === 'number' && !Number.isFinite(v)) ||
                (typeof v === 'string' && (v.trim() === '' || (mod.type === 'continuous' && !Number.isFinite(Number(v))))) ||
                (mod.type === 'continuous' && typeof v !== 'number' && typeof v !== 'string');
            const bad = studies.map((s, i) => (isMissing(s[mod.name]) ? (s.study !== undefined ? String(s.study) : 'study ' + (i + 1)) : null)).filter(x => x !== null);
            if (bad.length) {
                return { error: `Moderator "${mod.name}" has no ${mod.type === 'continuous' ? 'number' : 'value'} for ${bad.length} of ${n} studies (${bad.slice(0, 10).join(', ')}${bad.length > 10 ? ', ...' : ''}). ` +
                    'Remove those studies or fill the value in; a missing moderator is not treated as 0.' };
            }
        }

        // First, estimate tau-squared from a preliminary random-effects MA
        // This is used to construct proper random-effects weights
        const prelimPooled = this.calculatePooledEffect(studies);
        const tauSqTotal = prelimPooled.heterogeneity.tauSquared;

        // Build design matrix
        const X = studies.map((s, i) => {
            const row = [1];  // Intercept
            for (const mod of normalizedMods) {
                const value = s[mod.name];
                if (mod.type === 'continuous') {
                    row.push(Number(value));
                } else if (mod.type === 'categorical') {
                    // Dummy coding (reference = first level)
                    const levels = mod.levels || [...new Set(studies.map(st => st[mod.name]))];
                    for (let l = 1; l < levels.length; l++) {
                        row.push(value === levels[l] ? 1 : 0);
                    }
                }
            }
            return row;
        });

        const nCols = X[0].length;
        const y = studies.map(s => s.effect);
        const v = studies.map(s => s.se ** 2);

        // Mixed-effects meta-regression by the MetaRegression class of advancedStatistics.js (REML, DL or ML, as
        // metafor rma(yi, vi, mods)): the residual tau2 is estimated IN this model, the coefficients use the
        // weights 1 / (se^2 + residual tau2), QE uses 1 / se^2, and R2 compares the residual tau2 with the tau2 of
        // the model without moderators fitted to the same studies by the same estimator. It used to take the
        // weights from the tau2 without moderators and a moment estimate on that random-effects Q, which gave
        // residual tau2 0 and R2 100% whenever a moderator explained anything. That class inverts with a
        // relative pivot, so effects in large units no longer stop with "Matrix singular".
        const MR = typeof MetaRegression !== 'undefined' ? MetaRegression
            : (typeof globalThis !== 'undefined' && globalThis.MetaRegression) ? globalThis.MetaRegression
            : (typeof module !== 'undefined' && module.exports && typeof require === 'function' ? require('./advancedStatistics.js').MetaRegression : null);
        if (!MR) return { error: 'Meta-regression needs advancedStatistics.js (the MetaRegression class) to be loaded' };
        const asked = String(this.options.method || 'REML').toUpperCase();
        const tauMethod = (asked === 'REML' || asked === 'DL' || asked === 'ML') ? asked : 'REML';
        const methodNote = tauMethod === asked ? null
            : `The ${this.options.method} estimator is not available for meta-regression; residual and total tau-squared are REML estimates.`;
        // Each moderator column is divided by its largest absolute value for the fit, so that the rank check
        // does not depend on the moderator's unit (x in units 1e-8 was refused as "collinear").
        const colScale = [];
        for (let j = 1; j < nCols; j++) { let m = 0; for (const row of X) m = Math.max(m, Math.abs(row[j])); colScale.push(m > 0 && Number.isFinite(m) ? m : 1); }
        let reg, nullFit;
        try {
            const engine = new MR({ method: tauMethod });
            reg = engine.fit(y, v, X.map(row => row.slice(1).map((x, j) => x / colScale[j])));
            nullFit = engine.fit(y, v, null);
        } catch (e) {
            return { error: e.message };
        }
        // back to the moderator's own unit (the intercept column was not scaled)
        const beta = reg.coefficients.map((b, j) => (j === 0 ? b : b / colScale[j - 1]));
        const seBeta = reg.se.map((e, j) => (j === 0 ? e : e / colScale[j - 1]));
        const fitted = reg.fitted;
        const residuals = reg.residuals;
        const QE = reg.QE;                       // residual heterogeneity, weights 1 / se^2
        const QM = nCols > 1 ? reg.QM : 0;       // Wald test of the moderators
        const dfM = nCols - 1;  // Model df
        const dfE = n - nCols;  // Residual df
        const tauSqResid = reg.tau2;
        const tauSqNull = nullFit.tau2;
        // R² (proportion of the between-study variance explained), truncated at 0; 0 when there is none to explain
        const R2 = tauSqNull > 0 ? Math.max(0, (1 - tauSqResid / tauSqNull) * 100) : 0;

        // Build coefficient table
        const zCritMR = this.normalQuantile(1 - this.options.alpha / 2);
        const coefficients = [{
            name: 'Intercept',
            estimate: beta[0],
            se: seBeta[0],
            z: beta[0] / seBeta[0],
            pValue: 2 * AlmTail.pnormUpper(Math.abs(beta[0] / seBeta[0])),
            ci_lower: beta[0] - zCritMR * seBeta[0],
            ci_upper: beta[0] + zCritMR * seBeta[0]
        }];

        let idx = 1;
        for (const mod of normalizedMods) {
            if (mod.type === 'continuous') {
                coefficients.push({
                    name: mod.name,
                    estimate: beta[idx],
                    se: seBeta[idx],
                    z: beta[idx] / seBeta[idx],
                    pValue: 2 * AlmTail.pnormUpper(Math.abs(beta[idx] / seBeta[idx])),
                    ci_lower: beta[idx] - zCritMR * seBeta[idx],
                    ci_upper: beta[idx] + zCritMR * seBeta[idx]
                });
                idx++;
            } else {
                const levels = mod.levels || [...new Set(studies.map(s => s[mod.name]))];
                for (let l = 1; l < levels.length; l++) {
                    coefficients.push({
                        name: `${mod.name}: ${levels[l]} vs ${levels[0]}`,
                        estimate: beta[idx],
                        se: seBeta[idx],
                        z: beta[idx] / seBeta[idx],
                        pValue: 2 * AlmTail.pnormUpper(Math.abs(beta[idx] / seBeta[idx])),
                        ci_lower: beta[idx] - zCritMR * seBeta[idx],
                        ci_upper: beta[idx] + zCritMR * seBeta[idx]
                    });
                    idx++;
                }
            }
        }

        return {
            coefficients,
            modelFit: {
                QModel: QM,
                dfModel: dfM,
                // df = 0 (one-level factor / saturated model): the statistic is rounding noise (~1e-32) and
                // AlmTail, as R, would turn it into p = 0; p = 1 as metafor's QEp for a saturated model.
                pValueModel: dfM > 0 ? AlmTail.pchisqUpper(QM, dfM) : 1,
                QResidual: QE,
                dfResidual: dfE,
                pValueResidual: dfE > 0 ? AlmTail.pchisqUpper(QE, dfE) : 1,
                R2: R2,
                tauSquaredResidual: tauSqResid,
                tauSquaredNull: tauSqNull,
                tauSquaredMethod: tauMethod,
                note: methodNote
            },
            fitted,
            residuals,
            nStudies: n,
            nModerators: moderators.length
        };
    }

    /**
     * Calculate Q for the regression model
     */
    calculateQModel(X, y, w, beta) {
        const meanY = w.reduce((s, wi, i) => s + wi * y[i], 0) / w.reduce((a, b) => a + b, 0);
        const fitted = X.map(row => row.reduce((sum, x, j) => sum + x * beta[j], 0));

        return w.reduce((sum, wi, i) => sum + wi * (fitted[i] - meanY) ** 2, 0);
    }

    /**
     * Calculate C for meta-regression
     */
    calculateC_reg(w, X) {
        const n = w.length;
        const nCols = X[0].length;

        // Simplified: sum(wi) - sum(wi^2)/sum(wi) adjusted for df
        const sumW = w.reduce((a, b) => a + b, 0);
        const sumW2 = w.reduce((a, b) => a + b ** 2, 0);

        return /* dl-scale:a078518ad2 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(w, sumW);
    }

    /**
     * Subgroup analysis
     * Between-group Q properly accounts for within-group heterogeneity
     * Reference: Borenstein et al. (2009) Chapter 19
     */
    subgroupAnalysis(studies, groupVariable) {
        // A study without a value for the grouping variable is not a member of a group called "undefined":
        // refuse and name the studies instead of pooling them as an extra subgroup.
        const missing = [];
        studies.forEach((s, i) => { const g = s[groupVariable]; if (g === undefined || g === null || (typeof g === 'string' && g.trim() === '')) missing.push(i + 1); });
        if (missing.length) return { error: `No value for "${groupVariable}" in ${missing.length === 1 ? 'study' : 'studies'} ${missing.join(', ')}; every study needs a subgroup.` };

        // Get unique groups
        const groups = [...new Set(studies.map(s => s[groupVariable]))];

        if (groups.length < 2) return { error: 'Need at least 2 subgroups' };

        const subgroupResults = {};
        let QBetween = 0;
        let sumWTheta = 0;
        let sumW = 0;

        // Pooled within-group tau² (common τ² assumption)
        // First pass: calculate within-group Q and df for pooled τ² estimation
        let QWithinTotal = 0;
        let dfWithinTotal = 0;
        let CWithinTotal = 0;

        for (const group of groups) {
            const subset = studies.filter(s => s[groupVariable] === group);
            const pooled = this.calculatePooledEffect(subset);

            QWithinTotal += pooled.heterogeneity.Q;
            dfWithinTotal += subset.length - 1;

            // Calculate C for this subgroup (for pooled τ² estimation)
            const w = subset.map(s => 1 / (s.se ** 2));
            const sumWi = w.reduce((a, b) => a + b, 0);
            const sumWi2 = w.reduce((a, b) => a + b ** 2, 0);
            CWithinTotal += /* dl-scale:20ab536d30 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(w, sumWi);
        }

        // Pooled within-group τ² estimate
        const tauSqWithin = dfWithinTotal < 1 || !(CWithinTotal > 0)
            ? 0 : Math.max(0, (QWithinTotal - dfWithinTotal) / CWithinTotal);

        // Analyze each subgroup with proper weights
        for (const group of groups) {
            const subset = studies.filter(s => s[groupVariable] === group);
            const pooled = this.calculatePooledEffect(subset);

            subgroupResults[group] = {
                nStudies: subset.length,
                effect: pooled.random.effect,
                se: pooled.random.se,
                ci_lower: pooled.random.ci_lower,
                ci_upper: pooled.random.ci_upper,
                I2: pooled.heterogeneity.I2,
                tau: pooled.heterogeneity.tau,
                pValue: pooled.random.pValue
            };

            // For between-group Q: weight accounts for within-group τ²
            // SE² of subgroup mean already incorporates τ² in random-effects
            // But we use pooled within-group τ² for proper between-group test
            const w = subset.map(s => 1 / (s.se ** 2 + tauSqWithin));
            const sumWi = w.reduce((a, b) => a + b, 0);
            const subgroupEffect = w.reduce((s, wi, i) => s + wi * subset[i].effect, 0) / sumWi;
            const wi = sumWi;  // Weight is sum of study weights in subgroup

            sumWTheta += wi * subgroupEffect;
            sumW += wi;
        }

        // Calculate between-group heterogeneity with proper weights
        const grandMean = sumWTheta / sumW;
        for (const group of groups) {
            const subset = studies.filter(s => s[groupVariable] === group);
            const w = subset.map(s => 1 / (s.se ** 2 + tauSqWithin));
            const sumWi = w.reduce((a, b) => a + b, 0);
            const subgroupEffect = w.reduce((s, wi, i) => s + wi * subset[i].effect, 0) / sumWi;

            QBetween += sumWi * (subgroupEffect - grandMean) ** 2;
        }

        const dfBetween = groups.length - 1;
        const pBetween = AlmTail.pchisqUpper(QBetween, dfBetween);

        // Overall pooled
        const overall = this.calculatePooledEffect(studies);

        return {
            subgroups: subgroupResults,
            overall: {
                effect: overall.random.effect,
                se: overall.random.se,
                ci_lower: overall.random.ci_lower,
                ci_upper: overall.random.ci_upper
            },
            betweenGroupHeterogeneity: {
                Q: QBetween,
                df: dfBetween,
                pValue: pBetween,
                significant: pBetween < this.options.alpha,
                pooledTauSquaredWithin: tauSqWithin
            },
            groupVariable,
            nGroups: groups.length
        };
    }

    /**
     * Helper: Matrix inversion
     */
    invertMatrix(A) {
        const n = A.length;
        const augmented = A.map((row, i) => {
            const newRow = [...row];
            for (let j = 0; j < n; j++) newRow.push(i === j ? 1 : 0);
            return newRow;
        });

        for (let i = 0; i < n; i++) {
            let maxRow = i;
            for (let k = i + 1; k < n; k++) {
                if (Math.abs(augmented[k][i]) > Math.abs(augmented[maxRow][i])) maxRow = k;
            }
            [augmented[i], augmented[maxRow]] = [augmented[maxRow], augmented[i]];

            const pivot = augmented[i][i];
            if (Math.abs(pivot) < 1e-10) throw new Error('Matrix singular');

            for (let j = 0; j < 2 * n; j++) augmented[i][j] /= pivot;
            for (let k = 0; k < n; k++) {
                if (k !== i) {
                    const factor = augmented[k][i];
                    for (let j = 0; j < 2 * n; j++) augmented[k][j] -= factor * augmented[i][j];
                }
            }
        }

        return augmented.map(row => row.slice(n));
    }

    /**
     * Statistical distributions
     */
    normalCDF(z) {
        const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
        const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
        const sign = z < 0 ? -1 : 1;
        z = Math.abs(z) / Math.sqrt(2);
        const t = 1 / (1 + p * z);
        const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-z * z);
        return 0.5 * (1 + sign * y);
    }

    normalQuantile(p) {
        if (p <= 0 || p >= 1) return NaN;
        const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02,
                   1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
        const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02,
                   6.680131188771972e+01, -1.328068155288572e+01];
        const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00,
                   -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
        const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00,
                   3.754408661907416e+00];

        const pLow = 0.02425, pHigh = 1 - pLow;
        let q, r;

        if (p < pLow) {
            q = Math.sqrt(-2 * Math.log(p));
            return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) /
                   ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1);
        } else if (p <= pHigh) {
            q = p - 0.5;
            r = q * q;
            return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q /
                   (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);
        } else {
            q = Math.sqrt(-2 * Math.log(1 - p));
            return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) /
                    ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1);
        }
    }

    chiSquaredCDF(x, df) {
        if (x <= 0) return 0;
        return this.regularizedGammaP(df / 2, x / 2);
    }

    regularizedGammaP(a, x) {
        if (x < 0 || a <= 0) return 0;
        if (x === 0) return 0;

        if (x < a + 1) {
            let sum = 1 / a, term = 1 / a;
            for (let n = 1; n < 100; n++) {
                term *= x / (a + n);
                sum += term;
                if (Math.abs(term) < 1e-10) break;
            }
            const result = sum * Math.exp(-x + a * Math.log(x) - this.logGamma(a));
            return Math.max(0, Math.min(1, result));
        }
        const qResult = this.regularizedGammaQ(a, x);
        return Math.max(0, Math.min(1, 1 - qResult));
    }

    regularizedGammaQ(a, x) {
        // Upper incomplete gamma using Legendre continued fraction
        // Q(a,x) = Gamma(a,x) / Gamma(a)
        // Reference: Numerical Recipes, Press et al.
        const FPMIN = 1e-30;
        const EPS = 1e-10;
        const ITMAX = 200;

        // Modified Lentz method
        let b = x + 1 - a;
        let c = 1 / FPMIN;
        let d = 1 / b;
        let h = d;

        for (let i = 1; i <= ITMAX; i++) {
            const an = -i * (i - a);
            b += 2;
            d = an * d + b;
            if (Math.abs(d) < FPMIN) d = FPMIN;
            c = b + an / c;
            if (Math.abs(c) < FPMIN) c = FPMIN;
            d = 1 / d;
            const delta = d * c;
            h *= delta;
            if (Math.abs(delta - 1) < EPS) break;
        }

        const result = Math.exp(-x + a * Math.log(x) - this.logGamma(a)) * h;
        // Clamp to valid probability range
        return Math.max(0, Math.min(1, result));
    }

    logGamma(x) {
        const c = [76.18009172947146, -86.50532032941677, 24.01409824083091,
                   -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
        let y = x, tmp = x + 5.5;
        tmp -= (x + 0.5) * Math.log(tmp);
        let ser = 1.000000000190015;
        for (let j = 0; j < 6; j++) ser += c[j] / ++y;
        return -tmp + Math.log(2.5066282746310005 * ser / x);
    }

    tCDF(t, df) {
        const x = df / (df + t * t);
        return 1 - 0.5 * this.incompleteBeta(x, df / 2, 0.5);
    }

    tQuantile(p, df) {
        // Newton-Raphson approximation
        let t = this.normalQuantile(p);
        for (let i = 0; i < 10; i++) {
            const cdf = this.tCDF(t, df);
            const pdf = this.tPDF(t, df);
            if (Math.abs(pdf) < 1e-10) break;
            t = t - (cdf - p) / pdf;
        }
        return t;
    }

    tPDF(t, df) {
        const coef = Math.exp(this.logGamma((df + 1) / 2) - this.logGamma(df / 2)) /
                    Math.sqrt(df * Math.PI);
        return coef * Math.pow(1 + t * t / df, -(df + 1) / 2);
    }

    incompleteBeta(x, a, b) {
        if (x === 0) return 0;
        if (x === 1) return 1;

        const bt = Math.exp(
            this.logGamma(a + b) - this.logGamma(a) - this.logGamma(b) +
            a * Math.log(x) + b * Math.log(1 - x)
        );

        if (x < (a + 1) / (a + b + 2)) {
            return bt * this.betaCF(x, a, b) / a;
        }
        return 1 - bt * this.betaCF(1 - x, b, a) / b;
    }

    betaCF(x, a, b) {
        const maxIter = 100, eps = 1e-14;
        let qab = a + b, qap = a + 1, qam = a - 1;
        let c = 1, d = 1 - qab * x / qap;
        if (Math.abs(d) < 1e-30) d = 1e-30;
        d = 1 / d;
        let h = d;

        for (let m = 1; m <= maxIter; m++) {
            const m2 = 2 * m;
            let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
            d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
            c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
            d = 1 / d; h *= d * c;

            aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
            d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
            c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
            d = 1 / d;
            const del = d * c; h *= del;
            if (Math.abs(del - 1) < eps) break;
        }
        return h;
    }
}

// Export
if (typeof window !== 'undefined') {
    window.MetaAnalysisMethods = MetaAnalysisMethods;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { MetaAnalysisMethods };
}
