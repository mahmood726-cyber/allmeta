// Upper-tail probabilities (shared/upper-tail.js): index.html loads it before the engines;
// under Node (tests, CLI) it is required here. Never compute an upper tail as 1 - CDF.
if (typeof globalThis !== 'undefined' && !globalThis.AlmTail && typeof require === 'function') {
    globalThis.AlmTail = require('../../../shared/upper-tail.js');
}

/**
 * Model Averaging Engine
 * Bayesian Model Averaging for structural uncertainty in HTA models.
 *
 * Features:
 * - BIC/AIC/DIC-based posterior model weights
 * - Weighted model averaging with uncertainty
 * - Parametric survival distribution fitting (MLE via Newton-Raphson)
 * - Model-averaged survival predictions
 */

var OmanGuidanceRef = (function resolveOmanGuidance() {
    if (typeof globalThis !== 'undefined' && globalThis.OmanHTAGuidance) {
        return globalThis.OmanHTAGuidance;
    }
    if (typeof require === 'function') {
        try {
            return require('../utils/omanGuidance');
        } catch (err) {
            return null;
        }
    }
    return null;
})();

// ============ NAMED CONSTANTS ============
const NR_MAX_ITER = 200;
const NR_TOLERANCE = 1e-8;
const NR_STEP_SHRINK = 0.5;
const NORMAL_Z_975 = 1.959963984540054;

class ModelAveragingEngine {
    constructor(options = {}) {
        this.options = options;
    }

    /**
     * Compute information-criterion weights from an array of IC values.
     * Generic helper used by bicWeights, aicWeights, dicWeights.
     *
     * @param {Object[]} models - [{name, ic}, ...] where ic = BIC/AIC/DIC
     * @param {string} icField - field name for the IC value
     * @returns {Object[]} [{name, ic, deltaIC, weight}, ...]
     */
    _icWeights(models, icField) {
        if (!models || models.length === 0) return [];

        const icValues = models.map(m => m[icField]);
        const minIC = Math.min(...icValues);

        const deltas = icValues.map(v => v - minIC);
        const rawWeights = deltas.map(d => Math.exp(-0.5 * d));
        const sumWeights = rawWeights.reduce((a, b) => a + b, 0);

        return models.map((m, i) => ({
            name: m.name,
            [icField]: m[icField],
            [`delta${icField.toUpperCase()}`]: deltas[i],
            weight: sumWeights > 0 ? rawWeights[i] / sumWeights : 1 / models.length
        }));
    }

    /**
     * Compute posterior model weights from BIC values.
     * Weight_i = exp(-0.5 * deltaBIC_i) / sum(exp(-0.5 * deltaBIC_j))
     *
     * @param {Object[]} models - [{name, bic}, ...]
     * @returns {Object[]} [{name, bic, deltaBIC, weight}, ...]
     */
    bicWeights(models) {
        return this._icWeights(models, 'bic');
    }

    /**
     * Compute posterior model weights from AIC values.
     *
     * @param {Object[]} models - [{name, aic}, ...]
     * @returns {Object[]} [{name, aic, deltaAIC, weight}, ...]
     */
    aicWeights(models) {
        return this._icWeights(models, 'aic');
    }

    /**
     * Compute posterior model weights from DIC values.
     *
     * @param {Object[]} models - [{name, dic}, ...]
     * @returns {Object[]} [{name, dic, deltaDIC, weight}, ...]
     */
    dicWeights(models) {
        return this._icWeights(models, 'dic');
    }

    /**
     * Model-averaged predictions: weighted combination of model outputs.
     * Uses Hoeting et al. (1999) total variance:
     *   Var_total = sum_k w_k * (sigma_k^2 + (mu_k - mu_bar)^2)
     * where sigma_k^2 is within-model variance and mu_k is the model prediction.
     *
     * @param {Object[]} models - [{name, predictions: [y1, y2, ...], weight, variance?: [v1, v2, ...]}]
     *   If variance is provided, it is used as within-model variance per time point.
     *   If omitted, falls back to between-model variance only (backwards compatible).
     * @returns {Object} {averaged, uncertainty, credibleInterval}
     */
    modelAverage(models) {
        if (!models || models.length === 0) {
            return { averaged: [], uncertainty: [], credibleInterval: [] };
        }

        const nPred = models[0].predictions.length;
        const averaged = new Array(nPred).fill(0);
        const totalVariance = new Array(nPred).fill(0);

        // Weighted mean
        let totalWeight = 0;
        for (const m of models) {
            totalWeight += m.weight;
        }

        for (const m of models) {
            const w = totalWeight > 0 ? m.weight / totalWeight : 1 / models.length;
            for (let j = 0; j < nPred; j++) {
                averaged[j] += w * m.predictions[j];
            }
        }

        // Total variance = within-model + between-model (Hoeting et al. 1999)
        for (const m of models) {
            const w = totalWeight > 0 ? m.weight / totalWeight : 1 / models.length;
            for (let j = 0; j < nPred; j++) {
                const diff = m.predictions[j] - averaged[j];
                const betweenVar = diff * diff;
                const withinVar = (m.variance && m.variance[j] != null) ? m.variance[j] : 0;
                totalVariance[j] += w * (withinVar + betweenVar);
            }
        }

        // Convert variance to SD
        const uncertainty = new Array(nPred);
        for (let j = 0; j < nPred; j++) {
            uncertainty[j] = Math.sqrt(totalVariance[j]);
        }

        // 95% credible interval using normal approximation
        const credibleInterval = averaged.map((avg, j) => ({
            lower: avg - NORMAL_Z_975 * uncertainty[j],
            upper: avg + NORMAL_Z_975 * uncertainty[j]
        }));

        return { averaged, uncertainty, credibleInterval };
    }

    // ========================================================================
    // Parametric survival distribution fitting (MLE)
    // ========================================================================

    /**
     * Fit parametric distributions to survival data and return comparison table.
     *
     * @param {Object[]} data - [{time, event}, ...] where event = 1 (failed) or 0 (censored)
     * @param {string[]} distributions - e.g. ['weibull', 'lognormal', 'loglogistic', 'exponential']
     * @returns {Object[]} [{name, params, logLik, aic, bic, weight}, ...]
     */
    fitCompare(data, distributions) {
        if (!data || !Array.isArray(data) || data.length === 0) {
            throw new Error('Data must be a non-empty array');
        }
        for (var d of data) {
            if (typeof d.time !== 'number' || d.time < 0) {
                throw new Error('All times must be non-negative numbers');
            }
            if (d.event !== 0 && d.event !== 1) {
                throw new Error('Event must be 0 or 1');
            }
        }

        const results = [];
        const n = data.length;

        for (const dist of distributions) {
            try {
                const fit = this._fitDistribution(data, dist);
                const nParams = Object.keys(fit.params).length;
                const aic = -2 * fit.logLik + 2 * nParams;
                const bic = -2 * fit.logLik + nParams * Math.log(n);

                results.push({
                    name: dist,
                    params: fit.params,
                    logLik: fit.logLik,
                    aic,
                    bic,
                    weight: 0  // will be computed below
                });
            } catch (e) {
                // Skip failed fits
                results.push({
                    name: dist,
                    params: null,
                    logLik: -Infinity,
                    aic: Infinity,
                    bic: Infinity,
                    weight: 0,
                    error: e.message
                });
            }
        }

        // Compute AIC weights (P2-3: also compute BIC weights per NICE TSD recommendation)
        const validResults = results.filter(r => isFinite(r.aic));
        if (validResults.length > 0) {
            const minAIC = Math.min(...validResults.map(r => r.aic));
            const rawWeightsAIC = validResults.map(r => Math.exp(-0.5 * (r.aic - minAIC)));
            const sumAIC = rawWeightsAIC.reduce((a, b) => a + b, 0);
            for (let i = 0; i < validResults.length; i++) {
                validResults[i].weight = sumAIC > 0 ? rawWeightsAIC[i] / sumAIC : 1 / validResults.length;
            }
        }

        // Compute BIC weights
        const validBIC = results.filter(r => isFinite(r.bic));
        if (validBIC.length > 0) {
            const minBIC = Math.min(...validBIC.map(r => r.bic));
            const rawWeightsBIC = validBIC.map(r => Math.exp(-0.5 * (r.bic - minBIC)));
            const sumBIC = rawWeightsBIC.reduce((a, b) => a + b, 0);
            for (let i = 0; i < validBIC.length; i++) {
                validBIC[i].bicWeight = sumBIC > 0 ? rawWeightsBIC[i] / sumBIC : 1 / validBIC.length;
            }
        }
        // Ensure all results have bicWeight (failed fits get 0)
        for (const r of results) {
            if (r.bicWeight == null) r.bicWeight = 0;
        }

        return results;
    }

    /**
     * Fit a single distribution to survival data via MLE.
     */
    _fitDistribution(data, dist) {
        switch (dist) {
            case 'exponential': return this._fitExponential(data);
            case 'weibull': return this._fitWeibull(data);
            case 'lognormal': return this._fitLognormal(data);
            case 'loglogistic': return this._fitLoglogistic(data);
            case 'gamma': return this._fitGamma(data);
            case 'gompertz': return this._fitGompertz(data);
            default: throw new Error(`Unknown distribution: ${dist}`);
        }
    }

    /**
     * Exponential distribution MLE. S(t) = exp(-lambda * t)
     * Closed-form: lambda = sum(event) / sum(time)
     */
    _fitExponential(data) {
        const totalEvents = data.reduce((s, d) => s + d.event, 0);
        const totalTime = data.reduce((s, d) => s + d.time, 0);

        if (totalTime <= 0) {
            return { params: { lambda: NaN }, logLik: -Infinity, aic: Infinity, bic: Infinity, converged: false };
        }

        const lambda = totalEvents / totalTime;

        // Log-likelihood: sum[ event*log(lambda) - lambda*t ]
        let logLik = 0;
        for (const d of data) {
            logLik += d.event * Math.log(lambda) - lambda * d.time;
        }

        return { params: { lambda }, logLik };
    }

    /**
     * Censored maximum likelihood for the two-parameter families. Each log-likelihood is
     *   sum over events of log f(t) + sum over censored of log S(t),
     * maximised by Nelder-Mead on an unconstrained scale (logs of the positive parameters) from
     * several starts, restarted until it stops improving. Checked against R (optim on the same
     * likelihoods) in hub/shared/tests/unit/hta-modelaveraging-r-validation.*.
     *
     * (The previous fitters were fixed-step gradient or damped Newton iterations that left the
     * maximum on ordinary data: Weibull shape 0.055 where the estimate is 1.60, log-normal sigma
     * 3.2e6, a gamma survival of 1.9e28.)
     */
    _censoredLogLik(dist, data, p) {
        let ll = 0;
        for (const d of data) {
            const t = d.time;
            if (!(t > 0)) {              // time 0: S = 1; only the Gompertz density is finite and positive there
                if (d.event === 1) { if (dist !== 'gompertz') return -Infinity; ll += Math.log(p[0]); }
                continue;
            }
            const lt = Math.log(t);
            let logf, logS;
            switch (dist) {
                case 'weibull': {            // p = [shape, scale]
                    const z = Math.pow(t / p[1], p[0]);
                    logS = -z; logf = Math.log(p[0] / p[1]) + (p[0] - 1) * (lt - Math.log(p[1])) - z; break;
                }
                case 'lognormal': {          // p = [mu, sigma]
                    const z = (lt - p[0]) / p[1];
                    logf = -0.5 * Math.log(2 * Math.PI) - Math.log(p[1]) - lt - 0.5 * z * z;
                    logS = d.event === 1 ? 0 : Math.log(AlmTail.pnormUpper(z)); break;
                }
                case 'loglogistic': {        // p = [alpha, beta]
                    const lz = p[1] * (lt - Math.log(p[0]));
                    const l1p = lz > 30 ? lz : Math.log1p(Math.exp(lz));
                    logS = -l1p; logf = Math.log(p[1] / p[0]) + (p[1] - 1) * (lt - Math.log(p[0])) - 2 * l1p; break;
                }
                case 'gamma': {              // p = [shape, rate]
                    logf = p[0] * Math.log(p[1]) + (p[0] - 1) * lt - p[1] * t - AlmTail._lgamma(p[0]);
                    logS = d.event === 1 ? 0 : Math.log(AlmTail.pgammaUpper(p[1] * t, p[0])); break;
                }
                case 'gompertz': {           // p = [b, eta]: h(t) = b exp(eta t)
                    const H = Math.abs(p[1] * t) < 1e-8 ? p[0] * t * (1 + 0.5 * p[1] * t) : (p[0] / p[1]) * Math.expm1(p[1] * t);
                    logS = -H; logf = Math.log(p[0]) + p[1] * t - H; break;
                }
                default: throw new Error(`Unknown distribution: ${dist}`);
            }
            ll += d.event === 1 ? logf : logS;
            if (!Number.isFinite(ll)) return -Infinity;
        }
        return ll;
    }

    _nelderMead(f, x0) {
        const n = x0.length;
        let s = [x0.slice()];
        for (let i = 0; i < n; i++) { const x = x0.slice(); x[i] += (Math.abs(x[i]) > 0.5 ? 0.25 * Math.abs(x[i]) : 0.25); s.push(x); }
        s = s.map(x => ({ x, v: f(x) }));
        for (let it = 0; it < 4000; it++) {
            s.sort((a, b) => a.v - b.v);
            if (Math.abs(s[n].v - s[0].v) <= 1e-14 * (Math.abs(s[0].v) + 1e-14) && it > 20) break;
            const c = new Array(n).fill(0);
            for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += s[i].x[j] / n;
            const along = (k) => c.map((cj, j) => cj + k * (s[n].x[j] - cj));
            const xr = along(-1), vr = f(xr);
            if (vr < s[0].v) { const xe = along(-2), ve = f(xe); s[n] = ve < vr ? { x: xe, v: ve } : { x: xr, v: vr }; }
            else if (vr < s[n - 1].v) s[n] = { x: xr, v: vr };
            else {
                const xc = vr < s[n].v ? along(-0.5) : along(0.5), vc = f(xc);
                if (vc < Math.min(vr, s[n].v)) s[n] = { x: xc, v: vc };
                else for (let i = 1; i <= n; i++) { s[i].x = s[i].x.map((xj, j) => s[0].x[j] + 0.5 * (xj - s[0].x[j])); s[i].v = f(s[i].x); }
            }
        }
        s.sort((a, b) => a.v - b.v);
        return s[0];
    }

    _fitCensored(dist, names, data) {
        const pos = data.filter(d => d.time > 0);
        const events = pos.reduce((a, d) => a + d.event, 0);
        if (events === 0) throw new Error('No events: the ' + dist + ' model cannot be fitted');
        // An event at time 0 has density zero or infinity under these models (only the exponential and
        // the Gompertz have a finite positive density there), so there is no maximum likelihood
        // estimate. R refuses the same data (survreg: "Invalid survival times for this distribution").
        const zeroEvents = data.filter(d => !(d.time > 0) && d.event === 1).length;
        if (zeroEvents > 0 && dist !== 'gompertz') {
            throw new Error('The ' + dist + ' model cannot be fitted: ' + zeroEvents + ' event' + (zeroEvents === 1 ? '' : 's') +
                ' at time 0 (the density there is zero or unbounded, so there is no maximum likelihood estimate)');
        }
        const rate = events / pos.reduce((a, d) => a + d.time, 0);
        const logs = pos.map(d => Math.log(d.time));
        const m = logs.reduce((a, b) => a + b, 0) / logs.length;
        const sdl = Math.sqrt(logs.reduce((a, b) => a + (b - m) * (b - m), 0) / Math.max(1, logs.length - 1)) || 1;
        // unconstrained scale: logs of the positive parameters (log-normal mu and Gompertz eta are free)
        const free = dist === 'lognormal' ? [true, false] : dist === 'gompertz' ? [false, true] : [false, false];
        const back = (x) => x.map((v, i) => free[i] ? v : Math.exp(v));
        const start = {
            weibull: [[0, -Math.log(rate)], [Math.log(1.5), -Math.log(rate)], [Math.log(0.6), -Math.log(rate)]],
            lognormal: [[m, Math.log(sdl)], [m + 0.5 * sdl, Math.log(1.5 * sdl)]],
            loglogistic: [[m, Math.log(1.5 / sdl)], [m + 0.5 * sdl, Math.log(1 / sdl)]],
            gamma: [[0, Math.log(rate)], [Math.log(2), Math.log(2 * rate)], [Math.log(0.6), Math.log(0.6 * rate)]],
            gompertz: [[Math.log(rate), 0], [Math.log(rate / 2), 0.5 * rate], [Math.log(rate * 2), -0.5 * rate]]
        }[dist];
        const obj = (x) => { const v = -this._censoredLogLik(dist, data, back(x)); return Number.isFinite(v) ? v : 1e300; };
        let best = null;
        for (const x0 of start) {
            let r = this._nelderMead(obj, x0);
            for (let k = 0; k < 20; k++) { const again = this._nelderMead(obj, r.x); const gain = r.v - again.v; if (again.v < r.v) r = again; if (!(gain > 1e-12 * (Math.abs(r.v) + 1))) break; }
            if (!best || r.v < best.v) best = r;
        }
        if (!best || best.v >= 1e300) throw new Error('The ' + dist + ' likelihood could not be evaluated');
        const p = back(best.x);
        return { params: { [names[0]]: p[0], [names[1]]: p[1] }, logLik: -best.v };
    }

    _fitWeibull(data) { return this._fitCensored('weibull', ['shape', 'scale'], data); }
    _fitLognormal(data) { return this._fitCensored('lognormal', ['mu', 'sigma'], data); }
    _fitLoglogistic(data) { return this._fitCensored('loglogistic', ['alpha', 'beta'], data); }
    _fitGamma(data) { return this._fitCensored('gamma', ['shape', 'rate'], data); }
    _fitGompertz(data) { return this._fitCensored('gompertz', ['b', 'eta'], data); }


    /**
     * Model-averaged survival prediction.
     *
     * @param {Object[]} fittedModels - [{name, params, weight, distribution}, ...]
     * @param {number[]} times - time points for prediction
     * @returns {Object} {times, survival, ci}
     */
    survivalPrediction(fittedModels, times) {
        const nT = times.length;
        const survCurves = [];

        for (const model of fittedModels) {
            const curve = times.map(t => this._survivalFunction(model.distribution ?? model.name, model.params, t));
            survCurves.push({ curve, weight: model.weight });
        }

        // Weighted average
        const survival = new Array(nT).fill(0);
        const variance = new Array(nT).fill(0);
        let totalWeight = survCurves.reduce((s, c) => s + c.weight, 0);

        for (const sc of survCurves) {
            const w = totalWeight > 0 ? sc.weight / totalWeight : 1 / survCurves.length;
            for (let j = 0; j < nT; j++) {
                survival[j] += w * sc.curve[j];
            }
        }

        // Between-model variance
        for (const sc of survCurves) {
            const w = totalWeight > 0 ? sc.weight / totalWeight : 1 / survCurves.length;
            for (let j = 0; j < nT; j++) {
                variance[j] += w * (sc.curve[j] - survival[j]) ** 2;
            }
        }

        const ci = survival.map((s, j) => {
            const sd = Math.sqrt(variance[j]);
            return {
                lower: Math.max(0, s - NORMAL_Z_975 * sd),
                upper: Math.min(1, s + NORMAL_Z_975 * sd)
            };
        });

        return { times, survival, ci };
    }

    /**
     * Evaluate survival function S(t) for a given distribution.
     */
    _survivalFunction(dist, params, t) {
        if (t <= 0) return 1.0;

        switch (dist) {
            case 'exponential':
                return Math.exp(-params.lambda * t);
            case 'weibull':
                return Math.exp(-Math.pow(t / params.scale, params.shape));
            case 'lognormal': {
                const z = (Math.log(t) - params.mu) / params.sigma;
                return AlmTail.pnormUpper(z);
            }
            case 'loglogistic': {
                const z = Math.pow(t / params.alpha, params.beta);
                return 1 / (1 + z);
            }
            case 'gamma': {
                return AlmTail.pgammaUpper(params.rate * t, params.shape);   // == pgamma(t, shape, rate, lower.tail = FALSE)
            }
            case 'gompertz': {
                // P2-11: Cap eta*t to prevent exp() overflow
                var etaT = Math.min(Math.max(params.eta * t, -500), 500);
                var cumHaz;
                if (Math.abs(params.eta) < 1e-10) {
                    cumHaz = params.b * t + 0.5 * params.b * params.eta * t * t;
                } else {
                    cumHaz = (params.b / params.eta) * (Math.exp(etaT) - 1);
                }
                // Cap cumHaz to prevent -Infinity from exp(-cumHaz)
                if (cumHaz > 700) return 0;
                return Math.exp(-cumHaz);
            }
            default:
                return 0;
        }
    }

    // ========================================================================
    // Mathematical helper functions
    // ========================================================================

    /** Standard normal PDF */
    _normalPDF(z) {
        return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
    }

    /** Standard normal CDF (Abramowitz & Stegun approximation) */
    _normalCDF(z) {
        if (z < -8) return 0;
        if (z > 8) return 1;

        const a1 = 0.254829592;
        const a2 = -0.284496736;
        const a3 = 1.421413741;
        const a4 = -1.453152027;
        const a5 = 1.061405429;
        const p = 0.3275911;

        const sign = z < 0 ? -1 : 1;
        const x = Math.abs(z) / Math.sqrt(2);
        const t = 1.0 / (1.0 + p * x);
        const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);

        return 0.5 * (1.0 + sign * y);
    }

    /** Log-gamma function (Stirling approximation for large values, Lanczos for small) */
    _logGamma(x) {
        if (x <= 0) return Infinity;

        // Lanczos approximation
        const g = 7;
        const c = [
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

        let sum = c[0];
        for (let i = 1; i < g + 2; i++) {
            sum += c[i] / (x + i - 1);
        }

        const t = x + g - 0.5;
        return 0.5 * Math.log(2 * Math.PI) + (x - 0.5) * Math.log(t) - t + Math.log(sum);
    }

    /** Gamma function */
    _gammaFn(x) {
        return Math.exp(this._logGamma(x));
    }

    /** Digamma function (psi) — series approximation */
    _digamma(x) {
        if (x <= 0) return -Infinity;

        let result = 0;
        // Shift x to be large enough for asymptotic expansion
        while (x < 6) {
            result -= 1 / x;
            x += 1;
        }

        // Asymptotic expansion
        result += Math.log(x) - 1 / (2 * x);
        const x2 = x * x;
        result -= 1 / (12 * x2);
        result += 1 / (120 * x2 * x2);
        result -= 1 / (252 * x2 * x2 * x2);

        return result;
    }

    /**
     * Upper incomplete gamma ratio: Q(a, x) = 1 - P(a, x) = Gamma(a,x)/Gamma(a)
     * Uses series or continued fraction depending on values.
     */
    _upperIncompleteGammaRatio(a, x) {
        if (x < 0) return 1;
        if (x === 0) return 1;
        if (a <= 0) return 0;

        // Use series for x < a+1, continued fraction otherwise
        if (x < a + 1) {
            return 1 - this._lowerIncompleteGammaSeries(a, x);
        } else {
            return this._upperIncompleteGammaCF(a, x);
        }
    }

    /** Lower incomplete gamma ratio via series expansion */
    _lowerIncompleteGammaSeries(a, x) {
        const logGammaA = this._logGamma(a);
        let sum = 1.0 / a;
        let term = 1.0 / a;

        for (let n = 1; n < 200; n++) {
            term *= x / (a + n);
            sum += term;
            if (Math.abs(term) < 1e-15 * Math.abs(sum)) break;
        }

        return sum * Math.exp(-x + a * Math.log(x) - logGammaA);
    }

    /** Upper incomplete gamma ratio via continued fraction (Lentz's method) */
    _upperIncompleteGammaCF(a, x) {
        const logGammaA = this._logGamma(a);
        let f = 1e-30;
        let c = 1e-30;
        let d = 1 / (x + 1 - a);
        let h = d;

        for (let n = 1; n < 200; n++) {
            const an = n * (a - n);
            const bn = x + 2 * n + 1 - a;
            d = bn + an * d;
            if (Math.abs(d) < 1e-30) d = 1e-30;
            c = bn + an / c;
            if (Math.abs(c) < 1e-30) c = 1e-30;
            d = 1 / d;
            const delta = d * c;
            h *= delta;
            if (Math.abs(delta - 1) < 1e-15) break;
        }

        return Math.exp(-x + a * Math.log(x) - logGammaA) * h;
    }
}

// Export
if (typeof window !== 'undefined') {
    window.ModelAveragingEngine = ModelAveragingEngine;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ModelAveragingEngine };
}
