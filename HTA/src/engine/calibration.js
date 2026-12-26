// Upper-tail probabilities (shared/upper-tail.js): index.html loads it before the engines;
// under Node (tests, CLI) it is required here. Never compute an upper tail as 1 - CDF.
if (typeof globalThis !== 'undefined' && !globalThis.AlmTail && typeof require === 'function') {
    globalThis.AlmTail = require('../../../shared/upper-tail.js');
}

/**
 * Model Calibration Engine for HTA Models
 * Likelihood-based calibration with optimization algorithms
 *
 * Reference:
 * - Vanni et al. "Calibrating Models in Economic Evaluation"
 * - Alarid-Escudero et al. "A Tutorial on Time-Dependent Cohort State-Transition Models"
 * - TreeAge Pro Calibration Tool equivalent
 *
 * Features:
 * - Likelihood-based calibration
 * - Nelder-Mead optimization
 * - Bayesian calibration (MCMC)
 * - Multiple target support
 * - Goodness-of-fit metrics
 * - Parameter bounds enforcement
 */

class CalibrationEngine {
    constructor(options = {}) {
        this.options = {
            maxIterations: 1000,
            tolerance: 1e-8,
            seed: 12345,
            verbose: false,
            ...options
        };

        this.rng = typeof PCG32 !== 'undefined' ? new PCG32(this.options.seed) : null;
        this.auditLogger = typeof getAuditLogger !== 'undefined' ? getAuditLogger() : null;
        this.evaluationCount = 0;
        this.progressCallback = null;
    }

    /**
     * Set progress callback
     */
    onProgress(callback) {
        this.progressCallback = callback;
    }

    /**
     * Random number generator
     */
    random() {
        // utils/pcg32.js has nextDouble()/nextFloat() and no random(); the node test harness adds random()
        const rng = this.rng;
        if (!rng) return Math.random();
        if (typeof rng.random === 'function') return rng.random();
        if (typeof rng.nextDouble === 'function') return rng.nextDouble();
        return rng.nextFloat();
    }

    /**
     * Define calibration targets
     *
     * @example
     * targets = [
     *   { type: 'survival', time: 5, observed: 0.65, se: 0.05, state: 'alive' },
     *   { type: 'prevalence', time: 10, observed: 0.20, se: 0.03, state: 'progressed' },
     *   { type: 'incidence', time: 1, observed: 0.08, se: 0.02, transition: 'stable->progressed' }
     * ]
     */
    createTargets(targetDefinitions) {
        // Defaults are applied after the definition, so a definition that carries se: undefined or
        // weight: undefined (as a form does) still gets them.
        return targetDefinitions.map((def, idx) => ({
            ...def,
            id: def.id || `target_${idx}`,
            se: def.se || Math.abs(def.observed) * 0.1,
            weight: def.weight ?? 1
        }));
    }

    /**
     * Targets with defaults filled in, checked against the model at the starting values.
     * A target the model has no output for used to be skipped silently, which left a constant
     * likelihood and returned the starting values as "calibrated".
     */
    prepareTargets(project, paramInfo, targets) {
        if (!Array.isArray(targets) || targets.length === 0) {
            throw new Error('At least one calibration target is required');
        }
        const prepared = this.createTargets(targets);
        const start = this.arrayToParamValues(paramInfo.map(p => p.initial), paramInfo);
        const outputs = this.runModelForCalibration(project, start);
        const strategies = outputs?.strategies || {};
        const strategyId = Object.keys(strategies)[0]; // the strategy extractModelOutput reads
        const lastCycle = (strategies[strategyId]?.trace?.cycles?.length ?? Infinity) - 1;
        for (const target of prepared) {
            if (!Number.isFinite(target.observed)) {
                throw new Error(`Target ${target.id}: observed value is not a number`);
            }
            if (!(target.se > 0) || !Number.isFinite(target.se)) {
                throw new Error(`Target ${target.id}: standard error must be positive`);
            }
            if (!(target.weight > 0) || !Number.isFinite(target.weight)) {
                throw new Error(`Target ${target.id}: weight must be positive`);
            }
            if (!Number.isInteger(target.time) || target.time < 0) {
                throw new Error(`Target ${target.id}: time must be a whole number of cycles`);
            }
            if (target.time > lastCycle) {
                throw new Error(`Target ${target.id}: cycle ${target.time} is after the end of the model (${lastCycle} cycles)`);
            }
            const predicted = this.extractModelOutput(outputs, target);
            if (predicted === null || predicted === undefined || !Number.isFinite(predicted)) {
                throw new Error(`Target ${target.id}: the model has no output for type "${target.type}"` +
                    (target.state ? ` and state "${target.state}"` : '') + ` at cycle ${target.time}`);
            }
        }
        // A parameter that moves no target cannot be calibrated: the likelihood is flat in it, and the search
        // would return its starting value (or, by MCMC, a random draw) as "calibrated".
        const predictions = values => {
            const out = this.runModelForCalibration(project, this.arrayToParamValues(values, paramInfo));
            return prepared.map(target => this.extractModelOutput(out, target));
        };
        const mid = paramInfo.map(p => (p.lower + p.upper) / 2);
        paramInfo.forEach((param, i) => {
            const moves = [paramInfo.map(p => p.initial), mid].some(others => {
                const at = value => predictions(others.map((v, j) => (j === i ? value : v)));
                const low = at(param.lower);
                return [mid[i], param.upper].some(value => at(value).some((v, k) => Math.abs(v - low[k]) > 1e-12));
            });
            if (!moves) {
                throw new Error(`Parameter ${param.id} does not change any target, so it cannot be calibrated` +
                    ` (the targets are compared with strategy "${strategies[strategyId]?.label || strategyId}")`);
            }
        });
        return prepared;
    }

    /**
     * Run calibration
     *
     * @param {Object} project - HTA project
     * @param {Array} calibrationParams - Parameters to calibrate
     * @param {Array} targets - Calibration targets
     * @param {Object} options - Calibration options
     */
    async calibrate(project, calibrationParams, targets, options = {}) {
        const method = options.method || 'nelder-mead';
        const startTime = performance.now();

        this.evaluationCount = 0;

        // Extract initial values and bounds
        const paramInfo = this.extractParameterInfo(project, calibrationParams);
        targets = this.prepareTargets(project, paramInfo, targets);

        // Run optimization
        let result;
        switch (method.toLowerCase()) {
            case 'nelder-mead':
                result = await this.nelderMead(project, paramInfo, targets, options);
                break;
            case 'mcmc':
            case 'bayesian':
                result = await this.mcmcCalibration(project, paramInfo, targets, options);
                break;
            case 'grid':
                result = await this.gridSearch(project, paramInfo, targets, options);
                break;
            default:
                result = await this.nelderMead(project, paramInfo, targets, options);
        }

        result.computation_time_ms = performance.now() - startTime;
        result.evaluations = this.evaluationCount;

        // Log to audit
        if (this.auditLogger) {
            this.auditLogger.info('calibration', 'Calibration completed', {
                method: method,
                parameters: calibrationParams.length,
                targets: targets.length,
                finalLogLik: result.logLikelihood,
                converged: result.converged
            });
        }

        return result;
    }

    /**
     * Extract parameter info (initial values, bounds)
     */
    extractParameterInfo(project, calibrationParams) {
        const params = project.parameters || {};
        const info = [];

        for (const paramDef of calibrationParams) {
            const paramId = typeof paramDef === 'string' ? paramDef : paramDef.id;
            const param = params[paramId];

            if (!param) {
                throw new Error(`Parameter ${paramId} not found in project`);
            }

            const defaultBounds = this.getDefaultBounds(param);
            const lower = paramDef.lower ?? defaultBounds.lower;
            const upper = paramDef.upper ?? defaultBounds.upper;
            const start = paramDef.initial ?? param.value;
            if (!Number.isFinite(lower) || !Number.isFinite(upper) || !(lower < upper)) {
                throw new Error(`Parameter ${paramId}: lower bound must be below upper bound`);
            }
            if (!Number.isFinite(start)) {
                throw new Error(`Parameter ${paramId}: starting value is not a number`);
            }

            info.push({
                id: paramId,
                // a starting value outside the bounds starts at the nearest bound
                initial: Math.max(lower, Math.min(upper, start)),
                lower: lower,
                upper: upper,
                scale: paramDef.scale || 'linear',  // 'linear', 'log', 'logit'
                prior: paramDef.prior || null
            });
        }

        return info;
    }

    /**
     * Get default bounds based on parameter type
     */
    getDefaultBounds(param) {
        const dist = param.distribution?.type?.toLowerCase();
        const value = param.value;

        switch (dist) {
            case 'beta':
                return { lower: 0.001, upper: 0.999 };
            case 'gamma':
            case 'lognormal':
                return { lower: 0.001, upper: value * 10 };
            case 'normal':
                return { lower: value - 3 * (param.distribution.sd || value * 0.2),
                         upper: value + 3 * (param.distribution.sd || value * 0.2) };
            default:
                if (value >= 0 && value <= 1) {
                    return { lower: 0, upper: 1 };
                }
                return { lower: value * 0.1, upper: value * 10 };
        }
    }

    /**
     * Calculate log-likelihood for current parameter values
     */
    calculateLogLikelihood(project, paramValues, targets) {
        this.evaluationCount++;

        // Run model with current parameters
        const modelOutputs = this.runModelForCalibration(project, paramValues);

        let logLik = 0;

        for (const target of targets) {
            const predicted = this.extractModelOutput(modelOutputs, target);

            if (predicted === null || predicted === undefined) {
                continue;
            }

            // Weighted squared error (Gaussian likelihood)
            const diff = predicted - target.observed;
            const variance = target.se ** 2;
            const contribution = -0.5 * Math.log(2 * Math.PI * variance)
                                - 0.5 * (diff ** 2) / variance;

            logLik += target.weight * contribution;
        }

        return logLik;
    }

    /**
     * Run model with specific parameter values
     */
    runModelForCalibration(project, paramValues) {
        // Create modified project with calibration parameters
        const modifiedProject = JSON.parse(JSON.stringify(project));

        for (const [paramId, value] of Object.entries(paramValues)) {
            if (modifiedProject.parameters[paramId]) {
                modifiedProject.parameters[paramId].value = value;
            }
        }

        // Run Markov model
        if (typeof MarkovEngine !== 'undefined') {
            const engine = new MarkovEngine();
            const results = engine.runAllStrategies(modifiedProject);
            return results;
        }

        return null;
    }

    /**
     * Extract model output matching target
     */
    extractModelOutput(modelOutputs, target) {
        if (!modelOutputs?.strategies) return null;

        // Get first strategy results
        const strategyKey = Object.keys(modelOutputs.strategies)[0];
        const stratResults = modelOutputs.strategies[strategyKey];

        if (!stratResults?.trace) return null;

        const trace = stratResults.trace;
        const cycleIdx = Math.min(target.time, trace.cycles.length - 1);

        switch (target.type) {
            case 'survival':
            case 'prevalence': {
                // Proportion in specified state at time t
                const stateTrace = trace.states[target.state];
                if (stateTrace && stateTrace[cycleIdx] !== undefined) {
                    return stateTrace[cycleIdx];
                }
                break;
            }

            case 'cumulative_survival': {
                // 1 - proportion in death state
                const deathState = Object.keys(trace.states).find(s =>
                    s.toLowerCase().includes('dead') || s.toLowerCase().includes('death')
                );
                if (deathState && trace.states[deathState]) {
                    return 1 - trace.states[deathState][cycleIdx];
                }
                break;
            }

            case 'mortality':
            case 'death_proportion': {
                const deathState = Object.keys(trace.states).find(s =>
                    s.toLowerCase().includes('dead') || s.toLowerCase().includes('death')
                );
                if (deathState && trace.states[deathState]) {
                    return trace.states[deathState][cycleIdx];
                }
                break;
            }

            case 'cost': {
                // Cumulative cost up to time t
                if (trace.cumulative_costs && trace.cumulative_costs[cycleIdx] !== undefined) {
                    return trace.cumulative_costs[cycleIdx];
                }
                break;
            }
        }

        return null;
    }

    /**
     * Nelder-Mead simplex optimization
     */
    async nelderMead(project, paramInfo, targets, options = {}) {
        const n = paramInfo.length;
        const maxIter = options.maxIterations || this.options.maxIterations;
        const tol = options.tolerance || this.options.tolerance;

        // Reflection/expansion/contraction coefficients
        const alpha = 1.0;    // Reflection
        const gamma = 2.0;    // Expansion
        const rho = 0.5;      // Contraction
        const sigma = 0.5;    // Shrink

        // A point outside the bounds is never accepted (log-likelihood -Infinity). Moving it onto
        // the bound instead, as before, flattens the simplex into the bound, and the search then
        // stops far from the maximum.
        const evaluate = (point) => point.every((v, j) => v >= paramInfo[j].lower && v <= paramInfo[j].upper)
            ? this.calculateLogLikelihood(project, this.arrayToParamValues(point, paramInfo), targets)
            : -Infinity;

        // Initialize simplex
        const simplex = this.initializeSimplex(paramInfo);

        // Evaluate all vertices
        const values = [];
        for (const vertex of simplex) {
            const paramValues = this.arrayToParamValues(vertex, paramInfo);
            values.push(this.calculateLogLikelihood(project, paramValues, targets));
        }

        let iterations = 0;
        let converged = false;
        let restarts = 0;
        let lastRestartValue = -Infinity;
        const maxRestarts = options.maxRestarts ?? 20;

        while (iterations < maxIter) {
            // Sort vertices by function value (descending for maximization)
            const indices = values.map((v, i) => i).sort((a, b) => values[b] - values[a]);

            // Check convergence
            const range = values[indices[0]] - values[indices[n]];
            // also stop when the simplex has shrunk to neighbouring floating-point numbers:
            // with a steep likelihood their values can differ by more than a very small tolerance
            let size = 0;
            for (let i = 1; i <= n; i++) {
                for (let j = 0; j < n; j++) {
                    const ref = simplex[indices[0]][j];
                    size = Math.max(size, Math.abs(simplex[indices[i]][j] - ref) / Math.max(Math.abs(ref), Number.MIN_VALUE));
                }
            }
            if (range < tol || size <= 4 * Number.EPSILON) {
                // Restart from the best point with a fresh simplex until a restart no longer
                // improves the fit (guards against a simplex that collapsed early).
                const bestVal = values[indices[0]];
                if (restarts >= maxRestarts || bestVal - lastRestartValue <= tol) {
                    converged = true;
                    break;
                }
                lastRestartValue = bestVal;
                restarts++;
                const bestVertex = [...simplex[indices[0]]];
                const fresh = this.initializeSimplex(paramInfo.map((info, j) => ({ ...info, initial: bestVertex[j] })));
                for (let i = 0; i <= n; i++) {
                    simplex[i] = fresh[i];
                    values[i] = i === 0 ? bestVal : this.calculateLogLikelihood(
                        project, this.arrayToParamValues(fresh[i], paramInfo), targets
                    );
                }
                continue;
            }

            // Best, second worst, and worst indices
            const best = indices[0];
            const secondWorst = indices[n - 1];
            const worst = indices[n];

            // Calculate centroid (excluding worst)
            const centroid = new Array(n).fill(0);
            for (let i = 0; i < n; i++) {
                for (let j = 0; j < n; j++) {
                    centroid[j] += simplex[indices[i]][j] / n;
                }
            }

            // Reflection
            const reflected = centroid.map((c, j) =>
                c + alpha * (c - simplex[worst][j])
            );
            const reflectedVal = evaluate(reflected);

            if (reflectedVal > values[secondWorst] && reflectedVal <= values[best]) {
                // Accept reflection
                simplex[worst] = reflected;
                values[worst] = reflectedVal;
            } else if (reflectedVal > values[best]) {
                // Expansion
                const expanded = centroid.map((c, j) =>
                    c + gamma * (reflected[j] - c)
                );
                const expandedVal = evaluate(expanded);

                if (expandedVal > reflectedVal) {
                    simplex[worst] = expanded;
                    values[worst] = expandedVal;
                } else {
                    simplex[worst] = reflected;
                    values[worst] = reflectedVal;
                }
            } else {
                // Contraction
                const contracted = centroid.map((c, j) =>
                    c + rho * (simplex[worst][j] - c)
                );
                const contractedVal = evaluate(contracted);

                if (contractedVal > values[worst]) {
                    simplex[worst] = contracted;
                    values[worst] = contractedVal;
                } else {
                    // Shrink
                    for (let i = 1; i <= n; i++) {
                        const idx = indices[i];
                        for (let j = 0; j < n; j++) {
                            simplex[idx][j] = simplex[best][j] +
                                sigma * (simplex[idx][j] - simplex[best][j]);
                        }
                        values[idx] = this.calculateLogLikelihood(
                            project, this.arrayToParamValues(simplex[idx], paramInfo), targets
                        );
                    }
                }
            }

            iterations++;

            // Progress callback
            if (this.progressCallback && iterations % 10 === 0) {
                await this.progressCallback(iterations, maxIter, values[indices[0]]);
            }
        }

        // Get best solution
        const bestIdx = values.indexOf(Math.max(...values));
        const bestParams = this.arrayToParamValues(simplex[bestIdx], paramInfo);

        // Calculate goodness of fit
        const gof = this.calculateGoodnessOfFit(project, bestParams, targets);

        return {
            method: 'nelder-mead',
            converged: converged,
            iterations: iterations,
            restarts: restarts,
            parameters: bestParams,
            logLikelihood: values[bestIdx],
            goodnessOfFit: gof,
            targetComparison: this.getTargetComparison(project, bestParams, targets)
        };
    }

    /**
     * Initialize simplex around initial values
     */
    initializeSimplex(paramInfo) {
        const n = paramInfo.length;
        const simplex = [];

        // First vertex at initial values
        const initial = paramInfo.map(p => p.initial);
        simplex.push(initial);

        // Remaining vertices offset by 5% of range
        for (let i = 0; i < n; i++) {
            const vertex = [...initial];
            const range = paramInfo[i].upper - paramInfo[i].lower;
            // step towards the interior: a start within 5% of the upper bound used to give a
            // vertex equal (or nearly equal) to the start, a simplex with no volume
            const step = 0.05 * range;
            vertex[i] = vertex[i] + step <= paramInfo[i].upper ? vertex[i] + step : vertex[i] - step;
            simplex.push(vertex);
        }

        return simplex;
    }

    /**
     * Convert parameter array to named object
     */
    arrayToParamValues(array, paramInfo) {
        const values = {};
        for (let i = 0; i < paramInfo.length; i++) {
            values[paramInfo[i].id] = array[i];
        }
        return values;
    }

    /**
     * Clamp value to parameter bounds
     */
    clampValue(value, paramDef) {
        return Math.max(paramDef.lower, Math.min(paramDef.upper, value));
    }

    /**
     * MCMC Bayesian calibration using Metropolis-Hastings
     */
    async mcmcCalibration(project, paramInfo, targets, options = {}) {
        const n = paramInfo.length;
        const numSamples = options.samples || 5000;
        const burnin = options.burnin || 1000;
        const thin = options.thin || 1;

        // Several chains from spread-out starts (the first at the initial values), so that a
        // sampler stuck in one part of the posterior can be seen: each chain runs `samples`
        // iterations and the Gelman-Rubin statistic compares the chains.
        const chains = Math.max(1, Math.floor(options.chains ?? 4));

        // Proposal scale (fixed)
        const proposalScale = paramInfo.map(p => (p.upper - p.lower) * 0.1);

        // Storage for samples
        const samples = [];
        const logLikValues = [];
        const chainSums = [];
        let acceptCount = 0;

        for (let chain = 0; chain < chains; chain++) {
        let current = paramInfo.map(p => chain === 0 ? p.initial
            : p.lower + (p.upper - p.lower) * (2 * chain - 1) / (2 * (chains - 1)));
        let currentLogLik = this.calculateLogLikelihood(
            project, this.arrayToParamValues(current, paramInfo), targets
        );
        let currentLogPrior = this.calculateLogPrior(current, paramInfo);
        const firstSample = samples.length;

        for (let iter = 0; iter < numSamples; iter++) {
            // Propose new values
            // Random-walk proposal. A proposal outside the bounds is rejected (the prior is zero
            // there). Moving it onto the bound instead, as before, is not a symmetric proposal and
            // piled samples up exactly on the bound.
            const proposed = current.map((val, i) => val + this.randomNormal(0, proposalScale[i]));
            const inBounds = proposed.every((v, i) => v >= paramInfo[i].lower && v <= paramInfo[i].upper);

            const proposedLogLik = inBounds ? this.calculateLogLikelihood(
                project, this.arrayToParamValues(proposed, paramInfo), targets
            ) : -Infinity;
            const proposedLogPrior = inBounds ? this.calculateLogPrior(proposed, paramInfo) : -Infinity;

            // Metropolis-Hastings acceptance
            const logAcceptRatio = (proposedLogLik + proposedLogPrior) -
                                   (currentLogLik + currentLogPrior);

            if (Math.log(this.random()) < logAcceptRatio) {
                current = proposed;
                currentLogLik = proposedLogLik;
                currentLogPrior = proposedLogPrior;
                acceptCount++;
            }

            // Store sample (after burnin, with thinning)
            if (iter >= burnin && (iter - burnin) % thin === 0) {
                samples.push([...current]);
                logLikValues.push(currentLogLik);
            }

            // Progress callback
            if (this.progressCallback && iter % 100 === 0) {
                await this.progressCallback(chain * numSamples + iter, chains * numSamples, currentLogLik);
            }
        }
        chainSums.push([firstSample, samples.length]);
        }

        // Gelman-Rubin potential scale reduction factor per parameter (needs two or more chains)
        const rHat = new Array(n).fill(null);
        if (chains > 1) {
            const m = chains;
            const len = chainSums[0][1] - chainSums[0][0];
            for (let i = 0; i < n; i++) {
                const means = [], vars = [];
                for (const [a, b] of chainSums) {
                    let mean = 0, v = 0;
                    for (let k = a; k < b; k++) mean += samples[k][i] / len;
                    for (let k = a; k < b; k++) v += (samples[k][i] - mean) ** 2 / (len - 1);
                    means.push(mean); vars.push(v);
                }
                const grand = means.reduce((x, y) => x + y, 0) / m;
                const within = vars.reduce((x, y) => x + y, 0) / m;
                const betweenOverN = means.reduce((x, y) => x + (y - grand) ** 2, 0) / (m - 1);
                rHat[i] = within > 0 ? Math.sqrt(((len - 1) / len * within + betweenOverN) / within)
                    : (betweenOverN > 0 ? Infinity : 1);
            }
        }

        // Calculate posterior statistics
        const posteriorMeans = new Array(n).fill(0);
        const posteriorSDs = new Array(n).fill(0);

        for (const sample of samples) {
            for (let i = 0; i < n; i++) {
                posteriorMeans[i] += sample[i] / samples.length;
            }
        }

        for (const sample of samples) {
            for (let i = 0; i < n; i++) {
                posteriorSDs[i] += (sample[i] - posteriorMeans[i]) ** 2;
            }
        }

        for (let i = 0; i < n; i++) {
            posteriorSDs[i] = Math.sqrt(posteriorSDs[i] / (samples.length - 1));
        }

        // Best parameters (MAP estimate)
        const bestIdx = logLikValues.indexOf(Math.max(...logLikValues));
        const bestParams = this.arrayToParamValues(samples[bestIdx], paramInfo);

        return {
            method: 'mcmc',
            // chains agree (R-hat below 1.1 for every parameter); one chain cannot be checked
            converged: chains > 1 ? rHat.every(r => r < 1.1) : null,
            chains: chains,
            rHat: this.arrayToParamValues(rHat, paramInfo),
            samples: samples.length,
            acceptanceRate: acceptCount / (numSamples * chains),
            parameters: bestParams,
            posteriorMeans: this.arrayToParamValues(posteriorMeans, paramInfo),
            posteriorSDs: this.arrayToParamValues(posteriorSDs, paramInfo),
            logLikelihood: logLikValues[bestIdx],
            goodnessOfFit: this.calculateGoodnessOfFit(project, bestParams, targets),
            targetComparison: this.getTargetComparison(project, bestParams, targets),
            chainSamples: samples,
            chainLogLik: logLikValues
        };
    }

    /**
     * Calculate log prior probability
     */
    calculateLogPrior(values, paramInfo) {
        let logPrior = 0;

        for (let i = 0; i < values.length; i++) {
            const info = paramInfo[i];
            const value = values[i];

            // the bounds truncate every prior
            if (value < info.lower || value > info.upper) {
                return -Infinity;
            }

            if (info.prior) {
                // Use specified prior
                logPrior += this.evaluateLogPrior(value, info.prior);
            } else {
                // Uniform prior (constant contribution, can ignore)
                if (value < info.lower || value > info.upper) {
                    return -Infinity;
                }
            }
        }

        return logPrior;
    }

    /**
     * Evaluate log prior for specific distribution
     */
    evaluateLogPrior(value, prior) {
        switch (prior.type?.toLowerCase()) {
            case 'normal':
                return -0.5 * ((value - prior.mean) / prior.sd) ** 2;

            case 'beta': {
                if (value <= 0 || value >= 1) return -Infinity;
                return (prior.alpha - 1) * Math.log(value) +
                       (prior.beta - 1) * Math.log(1 - value);
            }

            case 'gamma': {
                if (value <= 0) return -Infinity;
                const shape = prior.shape || prior.alpha;
                const rate = prior.rate || 1 / prior.scale;
                return (shape - 1) * Math.log(value) - rate * value;
            }

            default:
                return 0;  // Uniform
        }
    }

    /**
     * Random normal (Box-Muller)
     */
    randomNormal(mean = 0, sd = 1) {
        const u1 = this.random();
        const u2 = this.random();
        const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        return mean + sd * z;
    }

    /**
     * Grid search calibration
     */
    async gridSearch(project, paramInfo, targets, options = {}) {
        const gridPoints = options.gridPoints || 5;
        const n = paramInfo.length;

        // Generate grid
        const grids = paramInfo.map(info => {
            const points = [];
            for (let i = 0; i < gridPoints; i++) {
                points.push(info.lower + (info.upper - info.lower) * i / (gridPoints - 1));
            }
            return points;
        });

        // Evaluate all combinations
        let bestParams = null;
        let bestLogLik = -Infinity;

        const totalCombinations = Math.pow(gridPoints, n);
        let combination = 0;

        const evaluateGrid = async (paramIndex, currentValues) => {
            if (paramIndex === n) {
                const paramValues = this.arrayToParamValues(currentValues, paramInfo);
                const logLik = this.calculateLogLikelihood(project, paramValues, targets);

                combination++;
                if (this.progressCallback && combination % 10 === 0) {
                    await this.progressCallback(combination, totalCombinations, bestLogLik);
                }

                if (logLik > bestLogLik) {
                    bestLogLik = logLik;
                    bestParams = { ...paramValues };
                }
                return;
            }

            for (const value of grids[paramIndex]) {
                await evaluateGrid(paramIndex + 1, [...currentValues, value]);
            }
        };

        await evaluateGrid(0, []);

        return {
            method: 'grid',
            converged: true,
            gridPoints: gridPoints,
            totalEvaluations: totalCombinations,
            parameters: bestParams,
            logLikelihood: bestLogLik,
            goodnessOfFit: this.calculateGoodnessOfFit(project, bestParams, targets),
            targetComparison: this.getTargetComparison(project, bestParams, targets)
        };
    }

    /**
     * Calculate goodness of fit metrics
     */
    calculateGoodnessOfFit(project, paramValues, targets) {
        const modelOutputs = this.runModelForCalibration(project, paramValues);

        let sumSqError = 0;
        let sumSqTotal = 0;
        let chi2 = 0;
        let n = 0;

        // Only targets the model gives an output for enter the fit measures (and the mean of the observed values).
        const used = [];
        for (const target of targets) {
            const predicted = this.extractModelOutput(modelOutputs, target);
            if (predicted === null) continue;
            used.push({ target, predicted });
        }
        const meanObserved = used.reduce((s, u) => s + u.target.observed, 0) / used.length;
        for (const { target, predicted } of used) {
            const error = predicted - target.observed;
            sumSqError += error ** 2;
            sumSqTotal += (target.observed - meanObserved) ** 2;
            chi2 += (error / target.se) ** 2;
            n++;
        }

        // R-squared needs spread in the observed values: with one target, or equal targets, it is not defined
        // (R gives NaN for 1 - SSE / SST with SST = 0). null is shown as "-"; 0 would read as "explains nothing".
        const rSquared = sumSqTotal > 0 ? 1 - sumSqError / sumSqTotal : null;
        const rmse = Math.sqrt(sumSqError / n);
        // Chi-square fit test: degrees of freedom are targets minus calibrated parameters
        // (with as many parameters as targets the fit is exact and there is no test).
        const k = Object.keys(paramValues).length;
        const df = n - k;
        const pValue = df > 0 ? AlmTail.pchisqUpper(chi2, df) : null;

        return {
            rSquared: rSquared,
            rmse: rmse,
            chiSquared: chi2,
            degreesOfFreedom: df,
            pValue: pValue,
            aic: 2 * Object.keys(paramValues).length - 2 * this.calculateLogLikelihood(project, paramValues, targets),
            bic: Object.keys(paramValues).length * Math.log(n) - 2 * this.calculateLogLikelihood(project, paramValues, targets)
        };
    }

    /**
     * Chi-squared CDF approximation
     */
    chiSquaredCDF(x, df) {
        if (x <= 0) return 0;
        return this.regularizedGammaP(df / 2, x / 2);
    }

    /**
     * Regularized lower incomplete gamma function P(a, x)
     */
    regularizedGammaP(a, x) {
        if (x < 0 || a <= 0) return 0;
        if (x === 0) return 0;

        if (x < a + 1) {
            // Series representation
            let sum = 1 / a;
            let term = 1 / a;
            for (let n = 1; n < 100; n++) {
                term *= x / (a + n);
                sum += term;
                if (Math.abs(term) < 1e-10) break;
            }
            return sum * Math.exp(-x + a * Math.log(x) - this.logGamma(a));
        } else {
            // Continued fraction
            return 1 - this.regularizedGammaQ(a, x);
        }
    }

    /**
     * Upper incomplete gamma Q(a, x) = 1 - P(a, x)
     */
    regularizedGammaQ(a, x) {
        let b = x + 1 - a;
        let c = 1e30;
        let d = 1 / b;
        let h = d;

        for (let i = 1; i < 100; i++) {
            const an = -i * (i - a);
            b += 2;
            d = an * d + b;
            if (Math.abs(d) < 1e-30) d = 1e-30;
            c = b + an / c;
            if (Math.abs(c) < 1e-30) c = 1e-30;
            d = 1 / d;
            const del = d * c;
            h *= del;
            if (Math.abs(del - 1) < 1e-10) break;
        }

        return Math.exp(-x + a * Math.log(x) - this.logGamma(a)) * h;
    }

    /**
     * Log gamma function
     */
    logGamma(x) {
        const c = [76.18009172947146, -86.50532032941677, 24.01409824083091,
                   -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
        let y = x;
        let tmp = x + 5.5;
        tmp -= (x + 0.5) * Math.log(tmp);
        let ser = 1.000000000190015;
        for (let j = 0; j < 6; j++) {
            ser += c[j] / ++y;
        }
        return -tmp + Math.log(2.5066282746310005 * ser / x);
    }

    /**
     * Get comparison of predicted vs observed for each target
     */
    getTargetComparison(project, paramValues, targets) {
        const modelOutputs = this.runModelForCalibration(project, paramValues);
        const comparison = [];

        for (const target of targets) {
            const predicted = this.extractModelOutput(modelOutputs, target);
            comparison.push({
                id: target.id,
                type: target.type,
                time: target.time,
                observed: target.observed,
                predicted: predicted,
                error: predicted !== null ? predicted - target.observed : null,
                percentError: predicted !== null ?
                    ((predicted - target.observed) / target.observed * 100) : null,
                withinCI: predicted !== null ?
                    Math.abs(predicted - target.observed) <= StatUtils.normalInverseCDF(0.975) * target.se : null
            });
        }

        return comparison;
    }
}

// Export
if (typeof window !== 'undefined') {
    window.CalibrationEngine = CalibrationEngine;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { CalibrationEngine };
}
