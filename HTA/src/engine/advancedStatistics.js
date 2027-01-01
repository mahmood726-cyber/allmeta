/**
 * HTA Artifact Standard - Advanced Statistics Module
 * EVSI, Bayesian Model Averaging, Flexible Splines, Multi-state Markov, Stress Testing
 * @version 0.6.0
 */

'use strict';

// Upper-tail probabilities (shared/upper-tail.js): index.html loads it before the engines;
// under Node (tests, CLI) it is required here. Never compute an upper tail as 1 - CDF.
if (typeof globalThis !== 'undefined' && !globalThis.AlmTail && typeof require === 'function') {
    globalThis.AlmTail = require('../../../shared/upper-tail.js');
}

// ============================================================================
// SECTION 1: EXPECTED VALUE OF SAMPLE INFORMATION (EVSI)
// ============================================================================

// CYCLE 3.2: removed duplicate declaration. EVSICalculator is canonical in HTA/src/engine/evppi.js.
// Any consumer of EVSICalculator inside this file will use the global from evppi.js.

// ============================================================================
// SECTION 2: BAYESIAN MODEL AVERAGING
// ============================================================================

class BayesianModelAveraging {
    constructor(options = {}) {
        this.mcmcIterations = options.mcmcIterations || 5000;
        this.burnin = options.burnin || 1000;
        this.thin = options.thin || 5;
        this.rng = this._createRNG(options.seed || Date.now());
    }

    _createRNG(seed) {
        let s = seed;
        return () => {
            s = (s * 1103515245 + 12345) & 0x7fffffff;
            return s / 0x7fffffff;
        };
    }

    /**
     * Perform Bayesian model averaging over survival distributions
     * @param {Array} times - Event times
     * @param {Array} events - Event indicators (1 = event, 0 = censored)
     * @param {Array} distributions - Distribution names to compare
     */
    averageSurvival(times, events, distributions = ['exponential', 'weibull', 'lognormal', 'loglogistic', 'gompertz', 'gamma']) {
        const models = [];

        // Fit each distribution and calculate marginal likelihood
        for (const dist of distributions) {
            const fit = this._fitDistribution(times, events, dist);
            const logML = this._calculateLogMarginalLikelihood(times, events, fit, dist);

            models.push({
                distribution: dist,
                parameters: fit,
                logMarginalLikelihood: logML
            });
        }

        // Calculate posterior model probabilities (assuming equal priors)
        const maxLogML = Math.max(...models.map(m => m.logMarginalLikelihood));
        const weights = models.map(m => Math.exp(m.logMarginalLikelihood - maxLogML));
        const sumWeights = weights.reduce((a, b) => a + b, 0);
        const posteriorProbs = weights.map(w => w / sumWeights);

        models.forEach((m, i) => {
            m.posteriorProbability = posteriorProbs[i];
        });

        // Sort by posterior probability
        models.sort((a, b) => b.posteriorProbability - a.posteriorProbability);

        return {
            models,
            averagedSurvival: (t) => this._averagedSurvivalFunction(t, models),
            averagedHazard: (t) => this._averagedHazardFunction(t, models),
            predictSurvival: (times) => times.map(t => this._averagedSurvivalFunction(t, models))
        };
    }

    _fitDistribution(times, events, dist) {
        // Maximum likelihood estimation for each distribution
        const eventTimes = times.filter((_, i) => events[i] === 1);
        const n = eventTimes.length;

        if (n === 0) {
            return this._getDefaultParams(dist);
        }

        const meanTime = eventTimes.reduce((a, b) => a + b, 0) / n;
        const varTime = eventTimes.reduce((s, t) => s + (t - meanTime) ** 2, 0) / (n - 1);

        switch (dist) {
            case 'exponential':
                return { rate: n / eventTimes.reduce((a, b) => a + b, 0) };

            case 'weibull': {
                // Method of moments approximation
                const cv = Math.sqrt(varTime) / meanTime;
                const shape = cv > 0 ? 1.2 / cv : 1; // Approximate
                const scale = meanTime / this._gamma(1 + 1 / shape);
                return { shape: Math.max(0.1, shape), scale: Math.max(0.01, scale) };
            }

            case 'lognormal': {
                const logTimes = eventTimes.map(t => Math.log(Math.max(t, 0.001)));
                const mu = logTimes.reduce((a, b) => a + b, 0) / n;
                const sigma = Math.sqrt(logTimes.reduce((s, x) => s + (x - mu) ** 2, 0) / (n - 1));
                return { mu, sigma: Math.max(0.1, sigma) };
            }

            case 'loglogistic': {
                const shape = 1;
                const scale = meanTime;
                return { shape, scale };
            }

            case 'gompertz': {
                // Simple estimate
                return { shape: 0.01, rate: 1 / meanTime };
            }

            case 'gamma': {
                const shape = meanTime ** 2 / varTime;
                const rate = meanTime / varTime;
                return { shape: Math.max(0.1, shape), rate: Math.max(0.01, rate) };
            }

            default:
                return { rate: 1 / meanTime };
        }
    }

    _getDefaultParams(dist) {
        switch (dist) {
            case 'exponential': return { rate: 0.1 };
            case 'weibull': return { shape: 1, scale: 10 };
            case 'lognormal': return { mu: 2, sigma: 1 };
            case 'loglogistic': return { shape: 1, scale: 10 };
            case 'gompertz': return { shape: 0.01, rate: 0.1 };
            case 'gamma': return { shape: 1, rate: 0.1 };
            default: return { rate: 0.1 };
        }
    }

    _calculateLogMarginalLikelihood(times, events, params, dist) {
        // Calculate log-likelihood (approximation to marginal likelihood)
        let logLik = 0;

        for (let i = 0; i < times.length; i++) {
            const t = times[i];
            const d = events[i];

            const S = this._survivalFunction(t, params, dist);
            const h = this._hazardFunction(t, params, dist);

            if (d === 1) {
                // Event: contribute log(hazard) + log(survival)
                logLik += Math.log(Math.max(h, 1e-10)) + Math.log(Math.max(S, 1e-10));
            } else {
                // Censored: contribute log(survival)
                logLik += Math.log(Math.max(S, 1e-10));
            }
        }

        // BIC approximation: -2*logLik + k*log(n)
        const k = Object.keys(params).length;
        const bic = -2 * logLik + k * Math.log(times.length);

        // Return negative BIC/2 as approximation to log marginal likelihood
        return -bic / 2;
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
                return 1 / (1 + Math.pow(t / params.scale, params.shape));

            case 'gompertz':
                return Math.exp(-params.rate * (params.shape === 0 ? t : Math.expm1(params.shape * t) / params.shape));

            case 'gamma':
                return AlmTail.pgammaUpper(t * params.rate, params.shape);

            default:
                return Math.exp(-t * 0.1);
        }
    }

    _hazardFunction(t, params, dist) {
        const epsilon = 0.001;
        const S1 = this._survivalFunction(t, params, dist);
        const S2 = this._survivalFunction(t + epsilon, params, dist);

        if (S1 <= 0) return 0;
        return -(S2 - S1) / (epsilon * S1);
    }

    _averagedSurvivalFunction(t, models) {
        return models.reduce((sum, m) => {
            return sum + m.posteriorProbability * this._survivalFunction(t, m.parameters, m.distribution);
        }, 0);
    }

    _averagedHazardFunction(t, models) {
        return models.reduce((sum, m) => {
            return sum + m.posteriorProbability * this._hazardFunction(t, m.parameters, m.distribution);
        }, 0);
    }

    _gamma(z) {
        // Lanczos approximation
        const g = 7;
        const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028,
            771.32342877765313, -176.61502916214059, 12.507343278686905,
            -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];

        if (z < 0.5) {
            return Math.PI / (Math.sin(Math.PI * z) * this._gamma(1 - z));
        }

        z -= 1;
        let x = c[0];
        for (let i = 1; i < g + 2; i++) {
            x += c[i] / (z + i);
        }
        const t = z + g + 0.5;
        return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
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

    _gammaCDF(shape, x) {
        // Regularized lower incomplete gamma P(shape, x) (was a series clipped to 1 for x > 50).
        if (x <= 0) return 0;
        return AlmTail._gammaPQ(shape, x)[0];
    }
}

// ============================================================================
// SECTION 3: FLEXIBLE SURVIVAL MODELS (Splines)
// ============================================================================

class FlexibleSurvival {
    constructor(options = {}) {
        this.df = options.df || 4; // Degrees of freedom for spline
        this.scale = options.scale || 'hazard'; // 'hazard', 'odds', or 'normal'
    }

    /**
     * Fit restricted cubic spline survival model
     */
    fit(times, events, covariates = null) {
        const n = times.length;
        const eventTimes = times.filter((_, i) => events[i] === 1).sort((a, b) => a - b);

        // Create spline knots
        const knots = this._createKnots(eventTimes, this.df);

        // Create design matrix
        const X = this._createSplineDesignMatrix(times, knots);

        // Fit model (simplified - would use Newton-Raphson in production)
        const coefficients = this._fitModel(X, events);

        return {
            knots,
            coefficients,
            df: this.df,
            predict: (t) => this._predictSurvival(t, knots, coefficients),
            hazard: (t) => this._predictHazard(t, knots, coefficients)
        };
    }

    _createKnots(eventTimes, df) {
        const nKnots = df + 1;
        const knots = [];

        // Place knots at percentiles
        for (let i = 0; i < nKnots; i++) {
            const p = (i + 1) / (nKnots + 1);
            const idx = Math.floor(p * eventTimes.length);
            knots.push(eventTimes[Math.min(idx, eventTimes.length - 1)]);
        }

        return knots;
    }

    _createSplineDesignMatrix(times, knots) {
        const n = times.length;
        const nBasis = knots.length - 1;
        const X = [];

        for (let i = 0; i < n; i++) {
            const row = [1]; // Intercept
            const t = Math.log(Math.max(times[i], 0.001));

            row.push(t); // Linear term

            // Cubic spline basis functions
            for (let j = 0; j < nBasis - 1; j++) {
                const knot1 = Math.log(knots[j]);
                const knot2 = Math.log(knots[nBasis]);

                const basis = Math.max(0, Math.pow(t - knot1, 3)) -
                    Math.max(0, Math.pow(t - knot2, 3)) * (knot2 - knot1) / (knot2 - knot1);

                row.push(basis);
            }

            X.push(row);
        }

        return X;
    }

    _fitModel(X, events) {
        // Simplified: use least squares approximation
        // In production, would use maximum likelihood with Newton-Raphson

        const n = X.length;
        const p = X[0].length;
        const coefficients = new Array(p).fill(0);

        // Initial estimate: log of event rate
        const nEvents = events.filter(e => e === 1).length;
        coefficients[0] = Math.log(nEvents / n);

        return coefficients;
    }

    _predictSurvival(t, knots, coefficients) {
        const logT = Math.log(Math.max(t, 0.001));
        const nBasis = knots.length - 1;

        let eta = coefficients[0] + coefficients[1] * logT;

        for (let j = 0; j < nBasis - 1 && j + 2 < coefficients.length; j++) {
            const knot1 = Math.log(knots[j]);
            const knot2 = Math.log(knots[nBasis]);

            const basis = Math.max(0, Math.pow(logT - knot1, 3)) -
                Math.max(0, Math.pow(logT - knot2, 3)) * (knot2 - knot1) / (knot2 - knot1);

            eta += coefficients[j + 2] * basis;
        }

        // Transform based on scale
        switch (this.scale) {
            case 'hazard':
                return Math.exp(-Math.exp(eta));
            case 'odds':
                return 1 / (1 + Math.exp(eta));
            default:
                return AlmTail.pnormUpper(eta);
        }
    }

    _predictHazard(t, knots, coefficients) {
        const epsilon = 0.001;
        const S1 = this._predictSurvival(t, knots, coefficients);
        const S2 = this._predictSurvival(t + epsilon, knots, coefficients);

        if (S1 <= 0) return 0;
        return -(S2 - S1) / (epsilon * S1);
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
}

// ============================================================================
// SECTION 4: MULTI-STATE MARKOV MODELS (Semi-Markov extensions)
// ============================================================================

class MultiStateMarkov {
    constructor(options = {}) {
        this.timeStep = options.timeStep || 1;
        this.maxTime = options.maxTime || 100;
    }

    /**
     * Define multi-state model structure
     */
    defineModel(states, transitions) {
        this.states = states;
        this.transitions = transitions;
        this.absorbing = states.filter(s =>
            !transitions.some(t => t.from === s.id && t.to !== s.id)
        ).map(s => s.id);

        return this;
    }

    /**
     * Add time-dependent or state-duration-dependent hazards
     */
    setHazards(hazardFunctions) {
        this.hazardFunctions = hazardFunctions;
        return this;
    }

    /**
     * Run simulation
     */
    simulate(initialState, options = {}) {
        const { nPatients = 1000, seed = Date.now() } = options;
        const results = [];

        let rngState = seed;
        const rng = () => {
            // 31-bit linear congruential generator; Math.imul keeps the low bits that a double product loses
            rngState = (Math.imul(rngState, 1103515245) + 12345) & 0x7fffffff;
            return rngState / 0x80000000;
        };

        for (let p = 0; p < nPatients; p++) {
            const history = this._simulatePatient(initialState, rng);
            results.push(history);
        }

        return this._summarizeResults(results);
    }

    _simulatePatient(initialState, rng) {
        const history = [{ time: 0, state: initialState, duration: 0 }];
        let currentState = initialState;
        let currentTime = 0;
        let stateEntry = 0;

        while (currentTime < this.maxTime && !this.absorbing.includes(currentState)) {
            const transitions = this.transitions.filter(t => t.from === currentState);
            if (transitions.length === 0) break;

            // Calculate transition probabilities/hazards
            const probs = transitions.map(t => {
                const duration = currentTime - stateEntry;
                if (this.hazardFunctions && this.hazardFunctions[`${t.from}->${t.to}`]) {
                    const hazard = this.hazardFunctions[`${t.from}->${t.to}`](currentTime, duration);
                    return 1 - Math.exp(-hazard * this.timeStep);
                }
                return t.probability || 0.1;
            });

            // Competing risks: one draw decides. Transition i happens with its own probability probs[i]
            // and the patient stays with probability 1 - sum(probs). (The draw used to be made among the
            // transitions and then accepted a second time with probs[i], so a transition of probability p
            // happened with probability p * p / sum(probs).)
            const totalProb = probs.reduce((a, b) => a + b, 0);
            const u = rng() * Math.max(1, totalProb);
            let cumProb = 0;
            let selectedTransition = null;

            for (let i = 0; i < transitions.length; i++) {
                cumProb += probs[i];
                if (u < cumProb) {
                    selectedTransition = transitions[i];
                    break;
                }
            }

            if (selectedTransition) {
                currentState = selectedTransition.to;
                stateEntry = currentTime + this.timeStep;
                history.push({
                    time: currentTime + this.timeStep,
                    state: currentState,
                    duration: 0
                });
            }

            currentTime += this.timeStep;
        }

        return history;
    }

    _summarizeResults(results) {
        const stateOccupancy = {};
        const transitionCounts = {};
        const sojourn = {};

        for (const state of this.states) {
            stateOccupancy[state.id] = [];
            sojourn[state.id] = [];
        }

        for (const trans of this.transitions) {
            const key = `${trans.from}->${trans.to}`;
            transitionCounts[key] = 0;
        }

        // Calculate occupancy at each time point
        for (let t = 0; t <= this.maxTime; t += this.timeStep) {
            for (const state of this.states) {
                const count = results.filter(h => {
                    const lastEntry = h.filter(e => e.time <= t).pop();
                    return lastEntry && lastEntry.state === state.id;
                }).length;

                if (!stateOccupancy[state.id][t]) stateOccupancy[state.id][t] = 0;
                stateOccupancy[state.id][t] = count / results.length;
            }
        }

        // Count transitions and sojourn times
        for (const history of results) {
            for (let i = 1; i < history.length; i++) {
                const from = history[i - 1].state;
                const to = history[i].state;
                const key = `${from}->${to}`;

                if (transitionCounts[key] !== undefined) {
                    transitionCounts[key]++;
                }

                const sojournTime = history[i].time - history[i - 1].time;
                sojourn[from].push(sojournTime);
            }
        }

        return {
            stateOccupancy,
            transitionCounts,
            meanSojourn: Object.fromEntries(
                Object.entries(sojourn).map(([state, times]) => [
                    state,
                    times.length > 0 ? times.reduce((a, b) => a + b, 0) / times.length : 0
                ])
            ),
            nPatients: results.length
        };
    }
}

// ============================================================================
// SECTION 5: STRESS TESTING / SCENARIO ANALYSIS
// ============================================================================

class StressTesting {
    constructor(modelFn, baselineParams) {
        this.modelFn = modelFn;
        this.baselineParams = baselineParams;
    }

    /**
     * Run stress tests on parameters
     */
    async runStressTests(scenarios) {
        const results = [];

        // Baseline
        const baseline = await this.modelFn(this.baselineParams);
        results.push({
            scenario: 'Baseline',
            parameters: { ...this.baselineParams },
            result: baseline
        });

        // Each scenario
        for (const scenario of scenarios) {
            const params = { ...this.baselineParams, ...scenario.changes };
            const result = await this.modelFn(params);

            results.push({
                scenario: scenario.name,
                description: scenario.description,
                parameters: params,
                result,
                deltaFromBaseline: {
                    cost: result.cost - baseline.cost,
                    effect: result.effect - baseline.effect,
                    icer: this._calculateICER(baseline, result)
                }
            });
        }

        return this._analyzeResults(results);
    }

    /**
     * Generate worst-case / best-case scenarios
     */
    generateExtremeScenarios(parameterBounds) {
        const scenarios = [];

        // Worst case for cost-effectiveness (high cost, low effect)
        const worstCase = {};
        for (const [param, bounds] of Object.entries(parameterBounds)) {
            if (bounds.direction === 'cost') {
                worstCase[param] = bounds.max;
            } else if (bounds.direction === 'effect') {
                worstCase[param] = bounds.min;
            } else {
                // Determine direction empirically
                worstCase[param] = bounds.max;
            }
        }
        scenarios.push({
            name: 'Worst Case',
            description: 'Maximum costs, minimum effects',
            changes: worstCase
        });

        // Best case
        const bestCase = {};
        for (const [param, bounds] of Object.entries(parameterBounds)) {
            if (bounds.direction === 'cost') {
                bestCase[param] = bounds.min;
            } else if (bounds.direction === 'effect') {
                bestCase[param] = bounds.max;
            } else {
                bestCase[param] = bounds.min;
            }
        }
        scenarios.push({
            name: 'Best Case',
            description: 'Minimum costs, maximum effects',
            changes: bestCase
        });

        return scenarios;
    }

    /**
     * Threshold analysis - find parameter values where decision changes
     */
    findThresholds(paramName, range, wtp, precision = 0.01) {
        const thresholds = [];
        const { min, max } = range;
        const step = (max - min) * precision;

        let prevDecision = null;

        for (let value = min; value <= max; value += step) {
            const params = { ...this.baselineParams, [paramName]: value };
            const result = this.modelFn(params);

            const nmb = result.effect * wtp - result.cost;
            const decision = nmb >= 0 ? 'adopt' : 'reject';

            if (prevDecision !== null && decision !== prevDecision) {
                thresholds.push({
                    parameter: paramName,
                    thresholdValue: value,
                    transitionFrom: prevDecision,
                    transitionTo: decision
                });
            }

            prevDecision = decision;
        }

        return thresholds;
    }

    _calculateICER(baseline, comparison) {
        const deltaCost = comparison.cost - baseline.cost;
        const deltaEffect = comparison.effect - baseline.effect;

        if (Math.abs(deltaEffect) < 1e-10) {
            return deltaEffect >= 0 ? Infinity : -Infinity;
        }

        return deltaCost / deltaEffect;
    }

    _analyzeResults(results) {
        const baseline = results[0];
        const analysis = {
            baseline: baseline.result,
            scenarios: results.slice(1),
            summary: {
                costRange: {
                    min: Math.min(...results.map(r => r.result.cost)),
                    max: Math.max(...results.map(r => r.result.cost))
                },
                effectRange: {
                    min: Math.min(...results.map(r => r.result.effect)),
                    max: Math.max(...results.map(r => r.result.effect))
                }
            }
        };

        // Find scenarios that change decision
        analysis.decisionChangingScenarios = results.filter(r => {
            if (r.scenario === 'Baseline') return false;
            const baselineNMB = baseline.result.effect * 50000 - baseline.result.cost;
            const scenarioNMB = r.result.effect * 50000 - r.result.cost;
            return (baselineNMB >= 0) !== (scenarioNMB >= 0);
        });

        return analysis;
    }
}

// ============================================================================
// SECTION 6: META-REGRESSION
// ============================================================================

class MetaRegression {
    constructor(options = {}) {
        this.method = options.method || 'REML';
        this.maxIter = options.maxIter || 100;
        this.tol = options.tol || 1e-6;
    }

    /**
     * Fit meta-regression model
     * @param {Array} effects - Study effect sizes
     * @param {Array} variances - Study variances
     * @param {Array} covariates - Matrix of study-level covariates
     */
    fit(effects, variances, covariates) {
        const n = effects.length;
        // p from the widest row, not the first: a missing first row used to give p = 0 and an intercept-only fit
        const p = Array.isArray(covariates) ? covariates.reduce((m, row) => Math.max(m, Array.isArray(row) ? row.length : 0), 0) : 0;
        // A covariate value that is missing or not a number is refused (null used to be coerced to 0 by the
        // arithmetic, and NaN was reported as "collinear"); the row numbers are 1-based.
        if (Array.isArray(covariates) && covariates.length) {
            const bad = [];
            for (let i = 0; i < n; i++) {
                const row = covariates[i];
                if (!Array.isArray(row) || row.length !== p || !row.every(x => typeof x === 'number' && Number.isFinite(x))) bad.push(i + 1);
            }
            if (bad.length) {
                throw new Error(`MetaRegression: a covariate value is missing or not a number for ${bad.length} of ${n} studies (rows ${bad.slice(0, 10).join(', ')}${bad.length > 10 ? ', ...' : ''}). ` +
                    'Remove those studies or fill the value in; a missing covariate is not treated as 0.');
            }
        }
        const X = effects.map((_, i) => [1, ...(p > 0 ? covariates[i] : [])]);

        // Residual heterogeneity statistic: weighted residual sum of squares of the fixed-effects fit
        const wFE = variances.map(v => 1 / v);
        const feFit = this._estimateBeta(effects, X, wFE);
        const QE = effects.reduce((s, e, i) => s + wFE[i] * (e - this._predict(X[i], feFit.beta)) ** 2, 0);

        const tau2 = this._estimateTau2(effects, variances, X, QE);

        const W = this._createWeightMatrix(variances, tau2);
        const { beta, varBeta } = this._estimateBeta(effects, X, W);
        const fitted = this._fitted(X, beta);
        const residuals = effects.map((e, i) => e - fitted[i]);

        const result = {
            coefficients: beta,
            se: varBeta.map(v => Math.sqrt(v)),
            tau2,
            method: this.method,
            I2: this._calculateI2(effects, variances, tau2),
            QE,
            fitted,
            residuals,
            predict: (newX) => this._predict([1, ...(newX || [])], beta)
        };
        if (p > 0) {
            // Wald-type test of the covariates (omnibus test of moderators)
            result.QM = this._calculateQM(effects, X, beta, variances, tau2);
            result.pQM = AlmTail.pchisqUpper(result.QM, p);
        }
        return result;
    }

    /**
     * Between-study variance of the (mixed-effects) model.
     * 'DL'   : method of moments, tau2 = (QE - (n - q)) / (tr(W) - tr((X'WX)^-1 X'W^2 X)), W = diag(1 / v)
     * 'REML' : the highest maximum of the restricted likelihood; its score is y'PPy - tr(P), P = W - WX(X'WX)^-1 X'W, W = diag(1 / (v + tau2))
     * 'ML'   : the same for the likelihood, score y'PPy - tr(W)
     * Each is truncated at zero. Reference: Viechtbauer (2010), metafor::rma.
     */
    _estimateTau2(effects, variances, X, QE) {
        const n = effects.length;
        const q = X[0].length;
        if (n <= q) return 0;
        const method = String(this.method || 'REML').toUpperCase();
        if (method !== 'DL' && method !== 'REML' && method !== 'ML') {
            throw new Error(`MetaRegression: unknown method "${this.method}" (use REML, DL or ML).`);
        }

        // P matrix pieces at a given tau2
        const pieces = (tau2) => {
            const w = variances.map(v => 1 / (v + tau2));
            const A = this._invertMatrix(this._matrixMultiply(this._transpose(X), X.map((row, i) => row.map(x => x * w[i]))));
            // H[i][j] = x_i' A x_j ;  P = W - W H W
            const XA = X.map(row => this._matrixVectorMultiply(A, row));
            const P = X.map((_, i) => X.map((row, j) =>
                (i === j ? w[i] : 0) - w[i] * w[j] * row.reduce((s, x, k) => s + x * XA[i][k], 0)));
            return { w, P };
        };

        if (method === 'DL') {
            const { w, P } = pieces(0);
            const c = P.reduce((s, row, i) => s + row[i], 0);     // tr(P) = tr(W) - tr((X'WX)^-1 X'W^2 X)
            return c > 0 ? Math.max(0, (QE - (n - q)) / c) : 0;
        }

        // The (restricted) likelihood can have more than one maximum when the standard errors differ widely, also one away
        // from 0 when the score at 0 is negative. So the score is followed over [0, SSR], SSR the residual sum of squares of
        // the unweighted fit (beyond it the score is negative for any data: every residual contrast z has
        // z^2 / (l + tau2)^2 < 1 / (l + tau2)), each maximum is refined by bisection, and the highest one is taken.
        const at = (tau2) => {
            const { w, P } = pieces(tau2);
            const Py = this._matrixVectorMultiply(P, effects);
            const yPPy = Py.reduce((s, x) => s + x * x, 0);
            const trace = method === 'REML' ? P.reduce((s, row, i) => s + row[i], 0) : w.reduce((a, b) => a + b, 0);
            let ll = -0.5 * (w.reduce((s, x) => s - Math.log(x), 0) + effects.reduce((s, y, i) => s + y * Py[i], 0));
            if (method === 'REML') ll -= 0.5 * this._logDeterminant(this._matrixMultiply(this._transpose(X), X.map((row, i) => row.map(x => x * w[i]))));
            return { score: yPPy - trace, ll };
        };
        const ols = this._fitted(X, this._estimateBeta(effects, X, effects.map(() => 1)).beta);
        const upper = effects.reduce((s, y, i) => s + (y - ols[i]) ** 2, 0);
        const zero = at(0);
        if (!(upper > 0)) return 0;
        const low = Math.min(upper, ...variances) * 1e-4;
        const steps = 160;
        const grid = [0];
        for (let j = 0; j <= steps; j++) grid.push(low * Math.pow(upper * 1.0001 / low, j / steps));
        let best = { tau2: 0, ll: zero.ll };
        let previous = zero;
        for (let j = 1; j < grid.length; j++) {
            const here = at(grid[j]);
            if (previous.score > 0 && !(here.score > 0)) {
                let lo = grid[j - 1], hi = grid[j];
                for (let iter = 0; iter < 200; iter++) {
                    const mid = 0.5 * (lo + hi);
                    if (mid === lo || mid === hi) break;
                    if (at(mid).score > 0) lo = mid; else hi = mid;
                }
                const root = 0.5 * (lo + hi), ll = at(root).ll;
                // next to 0 the likelihood is flat to rounding, but a positive score there already says that 0 is no maximum
                if (ll > best.ll || (best.tau2 === 0 && zero.score > 0)) best = { tau2: root, ll };
            }
            previous = here;
        }
        return best.tau2;
    }

    /** log |M| of a symmetric positive definite matrix (Gaussian elimination). */
    _logDeterminant(M) {
        const A = M.map(row => row.slice());
        let s = 0;
        for (let i = 0; i < A.length; i++) {
            s += Math.log(A[i][i]);
            for (let r = i + 1; r < A.length; r++) {
                const f = A[r][i] / A[i][i];
                for (let c = i; c < A.length; c++) A[r][c] -= f * A[i][c];
            }
        }
        return s;
    }

    _createWeightMatrix(variances, tau2) {
        return variances.map(v => 1 / (v + tau2));
    }

    _estimateBeta(effects, X, W) {
        const n = effects.length;
        const p = X[0].length;

        // X'WX
        const XtWX = this._matrixMultiply(
            this._transpose(X),
            X.map((row, i) => row.map(x => x * W[i]))
        );

        // X'Wy
        const XtWy = new Array(p).fill(0);
        for (let j = 0; j < p; j++) {
            for (let i = 0; i < n; i++) {
                XtWy[j] += X[i][j] * W[i] * effects[i];
            }
        }

        // Solve for beta
        const XtWXinv = this._invertMatrix(XtWX);
        const beta = this._matrixVectorMultiply(XtWXinv, XtWy);
        const varBeta = XtWXinv.map((row, i) => row[i]);

        return { beta, varBeta };
    }

    _fitted(X, beta) {
        return X.map(row => row.reduce((s, x, j) => s + x * beta[j], 0));
    }

    _predict(x, beta) {
        return x.reduce((s, xi, i) => s + xi * beta[i], 0);
    }

    _calculateQM(effects, X, beta, variances, tau2) {
        const n = effects.length;
        const p = X[0].length;

        const W = this._createWeightMatrix(variances, tau2);
        const fitted = this._fitted(X, beta);

        // Mean without covariates
        const sumW = W.reduce((a, b) => a + b, 0);
        const mu = effects.reduce((s, e, i) => s + W[i] * e, 0) / sumW;

        // QM = reduction in Q due to covariates
        const Q0 = effects.reduce((s, e, i) => s + W[i] * (e - mu) ** 2, 0);
        const QE = effects.reduce((s, e, i) => s + W[i] * (e - fitted[i]) ** 2, 0);

        return Q0 - QE;
    }

    _calculateI2(effects, variances, tau2) {
        const n = effects.length;
        const w = variances.map(v => 1 / v);
        const sumW = w.reduce((a, b) => a + b, 0);
        const mu = effects.reduce((s, e, i) => s + w[i] * e, 0) / sumW;
        const Q = effects.reduce((s, e, i) => s + w[i] * (e - mu) ** 2, 0);

        if (Q <= n - 1) return 0;
        return ((Q - (n - 1)) / Q) * 100;
    }

    _transpose(M) {
        return M[0].map((_, j) => M.map(row => row[j]));
    }

    _matrixMultiply(A, B) {
        const m = A.length;
        const n = B[0].length;
        const p = B.length;

        const C = Array(m).fill(null).map(() => Array(n).fill(0));

        for (let i = 0; i < m; i++) {
            for (let j = 0; j < n; j++) {
                for (let k = 0; k < p; k++) {
                    C[i][j] += A[i][k] * B[k][j];
                }
            }
        }

        return C;
    }

    _matrixVectorMultiply(M, v) {
        return M.map(row => row.reduce((s, x, j) => s + x * v[j], 0));
    }

    _invertMatrix(M) {
        const n = M.length;
        const aug = M.map((row, i) => [...row, ...Array(n).fill(0).map((_, j) => i === j ? 1 : 0)]);
        // A pivot is zero relative to the matrix, not to 1e-10: weights depend on the unit of the data.
        const scale = Math.max(...M.map(row => Math.max(...row.map(Math.abs))));

        // Gaussian elimination
        for (let i = 0; i < n; i++) {
            let maxRow = i;
            for (let k = i + 1; k < n; k++) {
                if (Math.abs(aug[k][i]) > Math.abs(aug[maxRow][i])) {
                    maxRow = k;
                }
            }
            [aug[i], aug[maxRow]] = [aug[maxRow], aug[i]];

            const pivot = aug[i][i];
            if (!(Math.abs(pivot) > 1e-12 * scale)) {
                throw new Error('MetaRegression: the covariates are collinear (or constant), so their effects cannot be separated.');
            }

            for (let j = 0; j < 2 * n; j++) {
                aug[i][j] /= pivot;
            }

            for (let k = 0; k < n; k++) {
                if (k === i) continue;
                const factor = aug[k][i];
                for (let j = 0; j < 2 * n; j++) {
                    aug[k][j] -= factor * aug[i][j];
                }
            }
        }

        return aug.map(row => row.slice(n));
    }

    _chiSquareCDF(x, df) {
        if (x <= 0) return 0;
        return this._gammaCDF(df / 2, x / 2);
    }

    _gammaCDF(shape, x) {
        // Regularized lower incomplete gamma P(shape, x). The old 100-term series never reached
        // large x (for Q >= ~454 on 1 df the CDF came out ~0, so p = 1 - CDF = 1).
        if (x <= 0) return 0;
        return AlmTail._gammaPQ(shape, x)[0];
    }

    _gamma(z) {
        const g = 7;
        const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028,
            771.32342877765313, -176.61502916214059, 12.507343278686905,
            -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];

        if (z < 0.5) {
            return Math.PI / (Math.sin(Math.PI * z) * this._gamma(1 - z));
        }

        z -= 1;
        let x = c[0];
        for (let i = 1; i < g + 2; i++) {
            x += c[i] / (z + i);
        }
        const t = z + g + 0.5;
        return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
    }
}

// ============================================================================
// EXPORT
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        // Declared in evppi.js. In the page it is a global by the time this file loads; under Node it is
        // required (naming the bare global here threw a ReferenceError, so this file could not be required).
        EVSICalculator: typeof EVSICalculator !== 'undefined' ? EVSICalculator : require('./evppi.js').EVSICalculator,
        BayesianModelAveraging,
        FlexibleSurvival,
        MultiStateMarkov,
        StressTesting,
        MetaRegression
    };
} else if (typeof window !== 'undefined') {
    if (typeof EVSICalculator !== 'undefined') window.EVSICalculator = EVSICalculator;
    window.BayesianModelAveraging = BayesianModelAveraging;
    window.FlexibleSurvival = FlexibleSurvival;
    window.MultiStateMarkov = MultiStateMarkov;
    window.StressTesting = StressTesting;
    window.MetaRegression = MetaRegression;
}
