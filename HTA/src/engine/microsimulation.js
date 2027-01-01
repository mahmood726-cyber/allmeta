/**
 * Microsimulation Engine for HTA Models
 * Patient-level discrete-time state transition simulation
 *
 * Reference: Briggs et al. "Decision Modelling for Health Economic Evaluation"
 * TreeAge Pro equivalent: Patient-Level Simulation / Microsimulation
 *
 * Features:
 * - Individual patient simulation with trackers
 * - Time-in-state tracking (semi-Markov)
 * - Patient heterogeneity (baseline characteristics)
 * - Competing risks
 * - Event history recording
 * - PSA integration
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

var guidanceDefaults = OmanGuidanceRef?.defaults || {
    discount_rate_costs: 0.03,
    discount_rate_qalys: 0.03,
    currency: 'OMR'
};

function resolveWtpThresholds(settings) {
    if (OmanGuidanceRef?.resolveWtpThresholds) {
        return OmanGuidanceRef.resolveWtpThresholds(settings).thresholds;
    }
    const explicit = Array.isArray(settings?.wtp_thresholds) ? settings.wtp_thresholds : null;
    if (explicit && explicit.length) return explicit;
    return [20000, 30000, 50000];
}

function resolvePrimaryWtp(settings) {
    const thresholds = resolveWtpThresholds(settings);
    return thresholds[0];
}

class MicrosimulationEngine {
    constructor(options = {}) {
        this.options = {
            patients: 10000,
            seed: 12345,
            recordHistory: false,  // Full event history (memory intensive)
            recordSummary: true,   // Summary statistics only
            progressInterval: 1000,
            ...options
        };

        this.rng = typeof PCG32 !== 'undefined' ? new PCG32(this.options.seed) : null;
        this._rngState = this.options.seed;
        this.progressCallback = null;
        this.auditLogger = typeof getAuditLogger !== 'undefined' ? getAuditLogger() : null;
    }

    /**
     * Set progress callback
     * Supports property assignment: engine.onProgress = callback
     */
    set onProgress(callback) {
        this.progressCallback = callback;
    }

    get onProgress() {
        return this.progressCallback;
    }

    /**
     * LCG fallback PRNG (used when PCG32 is unavailable)
     */
    _seededRandom() {
        this._rngState = (this._rngState * 1103515245 + 12345) & 0x7fffffff;
        return this._rngState / 0x7fffffff || 1e-10;
    }

    /**
     * Generate random number [0, 1)
     */
    random() {
        if (this.rng) {
            // PCG32 uses nextDouble() for [0, 1) with 53-bit precision
            return this.rng.nextDouble();
        }
        return this._seededRandom();
    }

    /**
     * Sample from normal distribution (Box-Muller)
     */
    randomNormal(mean = 0, sd = 1) {
        const u1 = this.random();
        const u2 = this.random();
        const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        return mean + sd * z;
    }

    /**
     * Sample from beta distribution
     */
randomBeta(alpha, beta) {
        // Ratio of two gamma variates (exact). The previous inverse-CDF route clamped every draw to
        // [0.001, 0.999] and its Newton iteration often stopped far from the root (Beta(10, 90) draws had
        // three times the true variance).
        const x = this.randomGamma(alpha, 1);
        const y = this.randomGamma(beta, 1);
        return x / (x + y);
    }

    /**
     * Beta inverse CDF (Newton-Raphson approximation)
     */
betaInverseCDF(p, alpha, beta) {
        if (p <= 0) return 0;
        if (p >= 1) return 1;

        // Newton steps kept inside a shrinking bracket (bisection when a step leaves it). The earlier
        // version clamped to [0.001, 0.999] and could stop far from the root.
        let lo = 0, hi = 1, x = alpha / (alpha + beta);
        for (let i = 0; i < 2000; i++) {
            const f = this.betaCDF(x, alpha, beta) - p;
            if (f === 0) return x;
            if (f < 0) lo = x; else hi = x;
            const pdf = this.betaPDF(x, alpha, beta);
            let xn = (pdf > 0 && Number.isFinite(pdf)) ? x - f / pdf : NaN;
            if (!(xn > lo && xn < hi)) xn = (lo > 0 && hi / lo > 4) ? Math.sqrt(lo * hi) : (lo + hi) / 2;
            if (Math.abs(xn - x) <= 1e-15 * Math.abs(xn) || hi - lo <= 1e-16 * hi || xn === lo || xn === hi) return xn;
            x = xn;
        }
        return x;
    }

    /**
     * Beta CDF (regularized incomplete beta)
     */
    betaCDF(x, alpha, beta) {
        if (x <= 0) return 0;
        if (x >= 1) return 1;
        return this.incompleteBeta(x, alpha, beta);
    }

    /**
     * Beta PDF
     */
    betaPDF(x, alpha, beta) {
        if (x <= 0 || x >= 1) return 0;
        const B = this.betaFunction(alpha, beta);
        return Math.pow(x, alpha - 1) * Math.pow(1 - x, beta - 1) / B;
    }

    /**
     * Beta function B(a,b) = Gamma(a)*Gamma(b)/Gamma(a+b)
     */
    betaFunction(a, b) {
        return Math.exp(this.logGamma(a) + this.logGamma(b) - this.logGamma(a + b));
    }

    /**
     * Log gamma function (Lanczos approximation)
     */
    logGamma(x) {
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

        if (x < 0.5) {
            return Math.log(Math.PI / Math.sin(Math.PI * x)) - this.logGamma(1 - x);
        }

        x -= 1;
        let a = c[0];
        const t = x + g + 0.5;
        for (let i = 1; i < g + 2; i++) {
            a += c[i] / (x + i);
        }

        return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
    }

    /**
     * Regularized incomplete beta function
     */
    incompleteBeta(x, a, b) {
        if (x === 0) return 0;
        if (x === 1) return 1;

        // Use continued fraction for better convergence
        const bt = Math.exp(
            this.logGamma(a + b) - this.logGamma(a) - this.logGamma(b) +
            a * Math.log(x) + b * Math.log(1 - x)
        );

        if (x < (a + 1) / (a + b + 2)) {
            return bt * this.betaContinuedFraction(x, a, b) / a;
        } else {
            return 1 - bt * this.betaContinuedFraction(1 - x, b, a) / b;
        }
    }

    /**
     * Continued fraction for incomplete beta
     */
    betaContinuedFraction(x, a, b) {
        const maxIter = 100;
        const eps = 1e-14;

        let qab = a + b;
        let qap = a + 1;
        let qam = a - 1;
        let c = 1;
        let d = 1 - qab * x / qap;

        if (Math.abs(d) < 1e-30) d = 1e-30;
        d = 1 / d;
        let h = d;

        for (let m = 1; m <= maxIter; m++) {
            const m2 = 2 * m;
            let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
            d = 1 + aa * d;
            if (Math.abs(d) < 1e-30) d = 1e-30;
            c = 1 + aa / c;
            if (Math.abs(c) < 1e-30) c = 1e-30;
            d = 1 / d;
            h *= d * c;

            aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
            d = 1 + aa * d;
            if (Math.abs(d) < 1e-30) d = 1e-30;
            c = 1 + aa / c;
            if (Math.abs(c) < 1e-30) c = 1e-30;
            d = 1 / d;
            const del = d * c;
            h *= del;

            if (Math.abs(del - 1) < eps) break;
        }

        return h;
    }

    /**
     * Normal inverse CDF (Acklam's approximation)
     */
    normalInverseCDF(p) {
        if (p <= 0) return -Infinity;
        if (p >= 1) return Infinity;

        const a = [
            -3.969683028665376e+01,
            2.209460984245205e+02,
            -2.759285104469687e+02,
            1.383577518672690e+02,
            -3.066479806614716e+01,
            2.506628277459239e+00
        ];
        const b = [
            -5.447609879822406e+01,
            1.615858368580409e+02,
            -1.556989798598866e+02,
            6.680131188771972e+01,
            -1.328068155288572e+01
        ];
        const c = [
            -7.784894002430293e-03,
            -3.223964580411365e-01,
            -2.400758277161838e+00,
            -2.549732539343734e+00,
            4.374664141464968e+00,
            2.938163982698783e+00
        ];
        const d = [
            7.784695709041462e-03,
            3.224671290700398e-01,
            2.445134137142996e+00,
            3.754408661907416e+00
        ];

        const pLow = 0.02425;
        const pHigh = 1 - pLow;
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

    /**
     * Create a patient with baseline characteristics
     */
    createPatient(id, project, parameterValues) {
        const settings = project.settings || {};
        const startAge = settings.starting_age || 50;

        // Sample patient characteristics with heterogeneity
        const patient = {
            id: id,
            age: startAge + this.randomNormal(0, 5),  // Age variation
            sex: this.random() < 0.5 ? 'male' : 'female',
            currentState: null,
            timeInState: 0,
            totalTime: 0,
            alive: true,
            history: [],
            trackers: {},
            cumulativeCosts: 0,
            cumulativeQALYs: 0,
            cumulativeLYs: 0
        };

        // Set initial state
        const states = project.states || {};
        // One draw against the cumulative (normalised) starting distribution, as the cohort model uses it.
        // Testing each state in turn with a fresh draw gave 0.75 / 0.25 for a 0.5 / 0.5 start.
        const starts = Object.entries(states).filter(([, state]) => state.initial_probability > 0);
        if (starts.length) {
            const total = starts.reduce((sum, [, state]) => sum + state.initial_probability, 0);
            const u = this.random() * total;
            let cumulative = 0;
            for (const [stateId, state] of starts) {
                cumulative += state.initial_probability;
                patient.currentState = stateId;
                if (u < cumulative) break;
            }
        }

        // Default to first state if none selected
        if (!patient.currentState) {
            patient.currentState = Object.keys(states)[0];
        }

        // Initialize trackers
        patient.trackers = {
            stateVisits: {},
            timeInStates: {},
            transitionCounts: {}
        };

        for (const stateId of Object.keys(states)) {
            patient.trackers.stateVisits[stateId] = 0;
            patient.trackers.timeInStates[stateId] = 0;
        }

        patient.trackers.stateVisits[patient.currentState] = 1;

        return patient;
    }

    /**
     * Evaluate expression with patient-specific context
     * Uses safe ExpressionParser instead of Function() constructor
     */
    evaluateExpression(expr, parameterValues, patient, cycle) {
        if (typeof expr === 'number') return expr;
        if (typeof expr !== 'string') return 0;

        // Check if it's a simple parameter reference
        if (Object.hasOwn(parameterValues, expr)) {
            return parameterValues[expr];
        }

        // Build evaluation context with numeric values only. cycle, time and age mean what they mean in the
        // cohort model; names with a leading underscore belong to this patient.
        const cycleLength = patient.cycleLength ?? 1;
        const context = {
            cycle: cycle,
            time: cycle * cycleLength,
            age: (patient.startingAge ?? patient.age) + cycle * cycleLength,
            ...parameterValues,
            _age: patient.age,   // already advanced each cycle
            _cycle: cycle,
            _time_in_state: patient.timeInState,
            _sex: patient.sex === 'male' ? 1 : 0
        };

        // Add tracker values
        for (const [key, val] of Object.entries(patient.trackers.stateVisits || {})) {
            context[`_visits_${key}`] = val;
        }
        for (const [key, val] of Object.entries(patient.trackers.timeInStates || {})) {
            context[`_time_${key}`] = val;
        }

        try {
            // Use safe ExpressionParser if available
            if (typeof ExpressionParser !== 'undefined' && ExpressionParser.evaluate) {
                const result = ExpressionParser.evaluate(expr, context);
                if (typeof result === 'number' && isFinite(result)) return result;
                this.warnUnresolved(expr);
                return 0;
            }

            // Fallback: check if it's a simple identifier in context
            const trimmed = expr.trim();
            if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(trimmed) && Object.hasOwn(context, trimmed)) {
                return context[trimmed];
            }

            // Last resort: try to parse as a number
            const num = parseFloat(expr);
            if (isNaN(num)) this.warnUnresolved(expr);
            return isNaN(num) ? 0 : num;
        } catch (e) {
            this.warnUnresolved(expr, e.message);
            return 0;
        }
    }

    /**
     * Record (once) an expression that could not be evaluated and was therefore counted as 0
     */
    warnUnresolved(expr, reason) {
        if (!this.runWarnings) this.runWarnings = new Map();
        if (!this.runWarnings.has(expr)) {
            this.runWarnings.set(expr, `"${expr}" could not be evaluated and was counted as 0${reason ? ` (${reason})` : ''}.`);
        }
    }

    /**
     * Resolve the parameters at one cycle: base values first, then the strategy overrides in that context,
     * so that expression-valued parameters and overrides ("p_base * hr") work as they do in the cohort model.
     */
    resolveParameterValues(project, overrides, cycle, cycleLength) {
        const settings = project.settings || {};
        const clock = {
            timeInState: 0,
            trackers: {},
            sex: 'male',
            cycleLength,
            startingAge: settings.starting_age ?? 50,
            age: (settings.starting_age ?? 50) + cycle * cycleLength
        };
        const resolve = (entries, values) => {
            let pending = entries.filter(([id, value]) => {
                if (typeof value === 'string') return true;
                values[id] = typeof value === 'number' ? value : 0;
                return false;
            });
            while (pending.length) {
                const next = pending.filter(([id, value]) => {
                    const known = this.runWarnings;
                    this.runWarnings = new Map();
                    const result = this.evaluateExpression(value, values, clock, cycle);
                    const failed = this.runWarnings.size > 0;
                    this.runWarnings = known;
                    if (!failed) values[id] = result;
                    return failed;
                });
                if (next.length === pending.length) {
                    for (const [id, value] of next) {
                        this.warnUnresolved(value);
                        values[id] = 0;
                    }
                    break;
                }
                pending = next;
            }
            return values;
        };
        const isUsable = value => typeof value === 'number' || typeof value === 'string';
        const overrideEntries = Object.entries(overrides || {}).filter(([, value]) => isUsable(value));
        const overridden = new Set(overrideEntries.filter(([, value]) => typeof value === 'string').map(([id]) => id));
        const base = resolve(
            Object.entries(project.parameters || {})
                .filter(([id, param]) => !(overridden.has(id) && typeof param.value === 'string'))
                .map(([id, param]) => [id, param.value]), {});
        return resolve(overrideEntries, base);
    }

    /**
     * Get transition probabilities for current state
     */
    getTransitionProbabilities(patient, project, parameterValues, cycle) {
        const transitions = project.transitions || {};
        const currentState = patient.currentState;
        const probs = {};

        // Find all transitions from current state
        let complementTo = null;
        for (const trans of Object.values(transitions)) {
            if (trans.from === currentState) {
                if (typeof trans.probability === 'string' && /^\s*(complement|c)\s*$/i.test(trans.probability)) {
                    complementTo = trans.to;   // filled in below, after the explicit transitions
                    continue;
                }
                let prob = this.evaluateExpression(trans.probability, parameterValues, patient, cycle);

                // Clamp probability
                prob = Math.max(0, Math.min(1, prob));
                probs[trans.to] = (probs[trans.to] || 0) + prob;
            }
        }

        const sum = Object.values(probs).reduce((a, b) => a + b, 0);
        if (complementTo !== null) {
            probs[complementTo] = (probs[complementTo] || 0) + Math.max(0, 1 - sum);
        }

        // Normalize if sum > 1
        if (sum > 1) {
            for (const key of Object.keys(probs)) {
                probs[key] /= sum;
            }
        }

        return probs;
    }

    /**
     * Weight of the state occupied at time point t = 0..N. Every method covers exactly N cycles of
     * person-time, as in MarkovEngine.computeCycleOutcomes:
     *   'trapezoidal'   0.5 at t = 0 and t = N, 1 in between;
     *   'start'/'none'  start-of-cycle membership, t = 0..N-1;
     *   'end'           end-of-cycle membership, t = 1..N.
     */
    withinCycleWeight(method, cycle, totalCycles) {
        if (method === 'trapezoidal') return (cycle === 0 || cycle === totalCycles) ? 0.5 : 1;
        if (method === 'end') return cycle === 0 ? 0 : 1;
        return cycle === totalCycles ? 0 : 1;
    }

    /**
     * Cost, utility and life-year weight of the patient's current state (cohort model rules)
     */
    getStatePayoff(patient, project, parameterValues, cycle) {
        const state = (project.states || {})[patient.currentState];
        if (!state) return { cost: 0, utility: 0, lyWeight: 1 };

        const label = String(state.label || patient.currentState).toLowerCase();
        const appearsDead = label.includes('dead') || label.includes('death');
        const absorbing = state.type === 'absorbing';
        const cost = this.evaluateExpression(state.cost, parameterValues, patient, cycle);
        const utility = state.utility === undefined || state.utility === null
            ? (absorbing ? 0 : 1)   // the cohort model's rule: an absorbing state without a utility is death
            : this.evaluateExpression(state.utility, parameterValues, patient, cycle);
        let lyWeight = 1;
        if (typeof state.life_year_weight === 'number' && Number.isFinite(state.life_year_weight)) {
            lyWeight = state.life_year_weight;
        } else if (absorbing && (appearsDead || utility <= 0)) {
            lyWeight = 0;
        }
        return { cost, utility, lyWeight };
    }

    /**
     * Add the discounted payoff of the state occupied at time point `cycle`
     */
    accruePayoff(patient, project, parameterValues, cycle, cycleLength, totalCycles) {
        const settings = project.settings || {};
        const weight = this.withinCycleWeight(settings.half_cycle_correction || 'trapezoidal', cycle, totalCycles);
        const payoff = this.getStatePayoff(patient, project, parameterValues, cycle);
        const discountCosts = settings.discount_rate_costs ?? guidanceDefaults.discount_rate_costs;
        const discountQalys = settings.discount_rate_qalys ?? guidanceDefaults.discount_rate_qalys;
        const discountFactorCosts = 1 / Math.pow(1 + discountCosts, cycle * cycleLength);
        const discountFactorQalys = 1 / Math.pow(1 + discountQalys, cycle * cycleLength);

        patient.cumulativeCosts += payoff.cost * cycleLength * discountFactorCosts * weight;
        patient.cumulativeQALYs += payoff.utility * cycleLength * discountFactorQalys * weight;
        patient.cumulativeLYs += payoff.lyWeight * cycleLength * discountFactorQalys * weight;
        return payoff;
    }

    /**
     * Simulate one cycle for a patient
     */
    simulateCycle(patient, project, parameterValues, cycle, cycleLength, totalCycles) {
        const states = project.states || {};
        const payoff = this.accruePayoff(patient, project, parameterValues, cycle, cycleLength, totalCycles);
        if (!patient.alive) return;   // absorbed: the state keeps its payoff but makes no further transition

        // Get transition probabilities
        const probs = this.getTransitionProbabilities(patient, project, parameterValues, cycle);

        // Sample next state
        const u = this.random();
        let cumProb = 0;
        let nextState = patient.currentState;

        for (const [toState, prob] of Object.entries(probs)) {
            cumProb += prob;
            if (u < cumProb) {
                nextState = toState;
                break;
            }
        }

        // Record history
        if (this.options.recordHistory) {
            patient.history.push({
                cycle: cycle,
                state: patient.currentState,
                nextState: nextState,
                cost: payoff.cost,
                utility: payoff.utility,
                timeInState: patient.timeInState
            });
        }

        // This cycle was spent in the current state (credit it before moving)
        patient.trackers.timeInStates[patient.currentState] =
            (patient.trackers.timeInStates[patient.currentState] || 0) + cycleLength;

        // Update state
        if (nextState !== patient.currentState) {
            // Transition occurred
            const transKey = `${patient.currentState}->${nextState}`;
            patient.trackers.transitionCounts[transKey] =
                (patient.trackers.transitionCounts[transKey] || 0) + 1;

            patient.currentState = nextState;
            patient.timeInState = 0;
            patient.trackers.stateVisits[nextState] =
                (patient.trackers.stateVisits[nextState] || 0) + 1;
        } else {
            patient.timeInState += cycleLength;
        }

        // Check if absorbing state
        if (states[nextState]?.type === 'absorbing') {
            patient.alive = false;
        }

        // Update patient age and total time
        patient.age += cycleLength;
        patient.totalTime += cycleLength;
    }

    /**
     * Run microsimulation for a single patient.
     * parameterValues: one object, or an array with the resolved values at t = 0..N.
     */
    simulatePatient(patientId, project, parameterValues) {
        const settings = project.settings || {};
        const cycleLength = settings.cycle_length || 1;
        const maxCycles = this.getCycleCount(settings);
        const valuesAt = cycle => Array.isArray(parameterValues) ? parameterValues[cycle] : parameterValues;

        const patient = this.createPatient(patientId, project, valuesAt(0));
        patient.cycleLength = cycleLength;
        patient.startingAge = settings.starting_age ?? 50;
        if ((project.states || {})[patient.currentState]?.type === 'absorbing') patient.alive = false;

        for (let cycle = 0; cycle < maxCycles; cycle++) {
            this.simulateCycle(patient, project, valuesAt(cycle), cycle, cycleLength, maxCycles);
            if (!patient.alive && this.isEmptyState((project.states || {})[patient.currentState])) return patient;
        }
        // Closing time point t = N (its weight is 0 for 'start' and 'none')
        this.accruePayoff(patient, project, valuesAt(maxCycles), maxCycles, cycleLength, maxCycles);

        return patient;
    }

    /** An absorbing state that can add nothing (no cost, utility 0): the patient can be left there */
    isEmptyState(state) {
        return !!state && !state.cost && state.utility === 0 && !state.life_year_weight;
    }

    /** Whole cycles in the horizon (rounding error such as 0.3 / 0.1 adds no extra cycle) */
    getCycleCount(settings) {
        const ratio = (settings.time_horizon || 40) / (settings.cycle_length || 1);
        const whole = Math.round(ratio);
        return Math.abs(ratio - whole) < 1e-9 * Math.max(1, whole) ? whole : Math.ceil(ratio);
    }

    /** Restart the random stream from options.seed */
    reseed() {
        if (typeof PCG32 !== 'undefined') this.rng = new PCG32(this.options.seed);
        this._rngState = this.options.seed;
    }

    /** Patients in each state at t = 0..N */
    startOccupancy(project) {
        const settings = project.settings || {};
        const points = this.getCycleCount(settings) + 1;
        const counts = {};
        for (const stateId of Object.keys(project.states || {})) counts[stateId] = new Array(points).fill(0);
        return counts;
    }

    countOccupancy(counts, patient) {
        const points = Object.values(counts)[0]?.length || 0;
        const path = patient.history;
        for (let t = 0; t < points; t++) {
            const state = t < path.length ? path[t].state : patient.currentState;
            if (counts[state]) counts[state][t]++;
        }
    }

    /** Turn the counts into the trace (proportions) and the mean undiscounted years spent in each state */
    finishOccupancy(results, counts, project, numPatients) {
        const settings = project.settings || {};
        const method = settings.half_cycle_correction || 'trapezoidal';
        results.stateTimeDistribution = {};
        for (const [stateId, perPoint] of Object.entries(counts)) {
            const trace = perPoint.map(count => count / numPatients);
            const last = trace.length - 1;
            const cycles = trace.reduce((sum, share, t) => {
                return sum + share * this.withinCycleWeight(method, t, last);
            }, 0);
            results.stateOccupancy[stateId] = trace;
            results.stateTimeDistribution[stateId] = { mean: cycles * (settings.cycle_length || 1) };
        }
    }

    /**
     * Run full microsimulation
     * Supports two call signatures:
     * 1. run(project, parameterOverrides) - single override object
     * 2. run(project, intOverrides, compOverrides) - intervention and comparator overrides
     */
    async run(project, arg2 = {}, arg3 = null) {
        const startTime = performance.now();
        const numPatients = this.options.patients;
        // The seed in force now starts the stream: the same seed gives the same run (and two strategies share
        // their random numbers). Inside a PSA the stream runs on from one iteration to the next.
        if (!this._insidePsa) this.reseed();
        // Every patient's path is needed for the state occupancy; it is kept in the results only on request
        const keepHistory = this.options.recordHistory;
        const occupancyCounts = this.startOccupancy(project);
        this.options.recordHistory = true;

        // Detect call signature and build combined parameter overrides
        let parameterOverrides = {};
        if (arg3 !== null && typeof arg3 === 'object') {
            // Called with (project, intOverrides, compOverrides)
            // Merge intervention overrides (they take priority for intervention arm)
            parameterOverrides = { ...arg2 };
        } else {
            // Called with (project, parameterOverrides)
            parameterOverrides = arg2 || {};
        }

        // Resolve parameters and overrides at every time point (expressions may use cycle, time or age)
        const settings = project.settings || {};
        const cycleLength = settings.cycle_length || 1;
        const cycleCount = this.getCycleCount(settings);
        this.runWarnings = new Map();
        const parameterValues = [];
        for (let cycle = 0; cycle <= cycleCount; cycle++) {
            parameterValues.push(this.resolveParameterValues(project, parameterOverrides, cycle, cycleLength));
        }

        // Results storage
        const results = {
            patients: [],
            summary: {
                n: numPatients,
                mean_costs: 0,
                mean_qalys: 0,
                mean_lys: 0,
                sd_costs: 0,
                sd_qalys: 0,
                median_survival: 0
            },
            stateOccupancy: {},
            transitionCounts: {}
        };

        // Initialize state occupancy tracking
        const states = project.states || {};
        for (const stateId of Object.keys(states)) {
            results.stateOccupancy[stateId] = [];
        }

        // Run simulation for each patient
        let totalCosts = 0, totalQALYs = 0, totalLYs = 0;
        const costValues = [], qalyValues = [], lyValues = [];

        for (let i = 0; i < numPatients; i++) {
            const patient = this.simulatePatient(i, project, parameterValues);
            this.countOccupancy(occupancyCounts, patient);

            // Store summary (not full patient data to save memory)
            if (this.options.recordSummary) {
                results.patients.push({
                    id: patient.id,
                    finalState: patient.currentState,
                    totalTime: patient.totalTime,
                    costs: patient.cumulativeCosts,
                    qalys: patient.cumulativeQALYs,
                    lys: patient.cumulativeLYs,
                    ...(keepHistory ? { history: patient.history } : {})
                });
            }

            // Accumulate
            totalCosts += patient.cumulativeCosts;
            totalQALYs += patient.cumulativeQALYs;
            totalLYs += patient.cumulativeLYs;

            costValues.push(patient.cumulativeCosts);
            qalyValues.push(patient.cumulativeQALYs);
            lyValues.push(patient.cumulativeLYs);

            // Aggregate transition counts
            for (const [trans, count] of Object.entries(patient.trackers.transitionCounts)) {
                results.transitionCounts[trans] = (results.transitionCounts[trans] || 0) + count;
            }

            // Progress callback
            if (this.progressCallback && (i + 1) % this.options.progressInterval === 0) {
                await this.progressCallback(i + 1, numPatients);
                await new Promise(resolve => setTimeout(resolve, 0));
            }
        }

        this.options.recordHistory = keepHistory;
        this.finishOccupancy(results, occupancyCounts, project, numPatients);

        // Calculate summary statistics
        results.summary.mean_costs = totalCosts / numPatients;
        results.summary.mean_qalys = totalQALYs / numPatients;
        results.summary.mean_lys = totalLYs / numPatients;

        // Standard deviations
        const meanCost = results.summary.mean_costs;
        const meanQaly = results.summary.mean_qalys;

        let sumSqCosts = 0, sumSqQalys = 0;
        for (let i = 0; i < numPatients; i++) {
            sumSqCosts += (costValues[i] - meanCost) ** 2;
            sumSqQalys += (qalyValues[i] - meanQaly) ** 2;
        }

        results.summary.sd_costs = Math.sqrt(sumSqCosts / (numPatients - 1));
        results.summary.sd_qalys = Math.sqrt(sumSqQalys / (numPatients - 1));

        // Confidence intervals (95%)
        const se_costs = results.summary.sd_costs / Math.sqrt(numPatients);
        const se_qalys = results.summary.sd_qalys / Math.sqrt(numPatients);
        const z = this.normalInverseCDF(0.975);

        results.summary.ci_costs_lower = results.summary.mean_costs - z * se_costs;
        results.summary.ci_costs_upper = results.summary.mean_costs + z * se_costs;
        results.summary.ci_qalys_lower = results.summary.mean_qalys - z * se_qalys;
        results.summary.ci_qalys_upper = results.summary.mean_qalys + z * se_qalys;

        // Median survival (from LY distribution)
        lyValues.sort((a, b) => a - b);
        results.summary.median_survival = lyValues[Math.floor(numPatients / 2)];

        // Percentiles
        results.summary.p25_lys = lyValues[Math.floor(numPatients * 0.25)];
        results.summary.p75_lys = lyValues[Math.floor(numPatients * 0.75)];

        results.computation_time_ms = performance.now() - startTime;
        results.seed = this.options.seed;
        results.warnings = [...this.runWarnings.values()];

        // Log to audit
        if (this.auditLogger) {
            this.auditLogger.info('microsimulation', 'Microsimulation completed', {
                patients: numPatients,
                mean_costs: results.summary.mean_costs,
                mean_qalys: results.summary.mean_qalys,
                computation_time_ms: results.computation_time_ms
            });
        }

        return results;
    }

    /**
     * Run microsimulation with PSA (outer loop PSA, inner loop patients)
     */
    async runWithPSA(project, intOverrides = {}, compOverrides = {}, psaOptions = {}) {
        this.reseed();
        this._insidePsa = true;
        try {
            return await this._runWithPSA(project, intOverrides, compOverrides, psaOptions);
        } finally {
            this._insidePsa = false;
        }
    }

    async _runWithPSA(project, intOverrides, compOverrides, psaOptions) {
        const iterations = psaOptions.iterations || 1000;
        const patientsPerIteration = psaOptions.patientsPerIteration || 1000;
        const settings = project.settings || {};
        const wtpThresholds = resolveWtpThresholds(settings);
        const primaryWtp = resolvePrimaryWtp(settings);

        const results = {
            iterations: iterations,
            patientsPerIteration: patientsPerIteration,
            intervention: { costs: [], qalys: [] },
            comparator: { costs: [], qalys: [] },
            incremental: { costs: [], qalys: [], nmb: [] },
            summary: {},
            wtp_thresholds: wtpThresholds,
            primary_wtp: primaryWtp
        };

        const params = project.parameters || {};

        for (let iter = 0; iter < iterations; iter++) {
            // Sample parameters for this iteration
            const sampledParams = {};
            for (const [paramId, param] of Object.entries(params)) {
                if (param.distribution) {
                    sampledParams[paramId] = this.sampleDistribution(param.distribution, param.value);
                } else {
                    sampledParams[paramId] = param.value;
                }
            }

            // Run microsim for intervention
            this.options.patients = patientsPerIteration;
            const intParams = { ...sampledParams };
            for (const [key, value] of Object.entries(intOverrides)) {
                if (typeof value === 'string' && Object.hasOwn(sampledParams, value)) {
                    intParams[key] = sampledParams[value];
                }
            }

            const intResults = await this.run(project, intParams);
            results.intervention.costs.push(intResults.summary.mean_costs);
            results.intervention.qalys.push(intResults.summary.mean_qalys);

            // Run microsim for comparator
            const compParams = { ...sampledParams };
            for (const [key, value] of Object.entries(compOverrides)) {
                if (typeof value === 'string' && Object.hasOwn(sampledParams, value)) {
                    compParams[key] = sampledParams[value];
                }
            }

            const compResults = await this.run(project, compParams);
            results.comparator.costs.push(compResults.summary.mean_costs);
            results.comparator.qalys.push(compResults.summary.mean_qalys);

            // Incremental
            const incCost = intResults.summary.mean_costs - compResults.summary.mean_costs;
            const incQaly = intResults.summary.mean_qalys - compResults.summary.mean_qalys;
            results.incremental.costs.push(incCost);
            results.incremental.qalys.push(incQaly);
            results.incremental.nmb.push(incQaly * primaryWtp - incCost);

            // Progress
            if (this.progressCallback) {
                await this.progressCallback(iter + 1, iterations);
            }
        }

        // Summary statistics
        const meanIncCost = results.incremental.costs.reduce((a, b) => a + b, 0) / iterations;
        const meanIncQaly = results.incremental.qalys.reduce((a, b) => a + b, 0) / iterations;
        const probCE = {};
        for (const wtp of wtpThresholds) {
            let ceCount = 0;
            for (let i = 0; i < iterations; i++) {
                const incCost = results.incremental.costs[i];
                const incQaly = results.incremental.qalys[i];
                if (incQaly * wtp - incCost >= 0) ceCount++;
            }
            probCE[wtp] = ceCount / iterations;
        }
        const primaryProb = probCE[primaryWtp];

        results.summary = {
            mean_incremental_costs: meanIncCost,
            mean_incremental_qalys: meanIncQaly,
            mean_icer: meanIncQaly !== 0 ? meanIncCost / meanIncQaly : null,   // no ICER when mean dE is 0, as PSA
            prob_ce: probCE,
            wtp_thresholds: wtpThresholds,
            primary_wtp: primaryWtp,
            prob_ce_primary: primaryProb,
            prob_ce_30k: primaryProb
        };

        return results;
    }

    /**
     * Sample from distribution
     */
sampleDistribution(dist, baseValue) {
        // Same parameterisations as PSAEngine.sampleDistribution, so that a project gives the same
        // distributions in a cohort PSA and in a microsimulation PSA. (Before, beta mean/se, gamma
        // shape/scale|rate, lognormal mean/sd, uniform and triangular entries were ignored here.)
        const type = dist && dist.type ? String(dist.type).toLowerCase() : undefined;

        switch (type) {
            case 'beta': {
                let alpha = dist.alpha, beta = dist.beta;
                if (alpha === undefined || beta === undefined) {
                    const mean = dist.mean ?? baseValue;
                    const se = dist.se ?? dist.sd ?? mean * 0.1;
                    const k = mean * (1 - mean) / (se * se) - 1;
                    alpha = mean * k;
                    beta = (1 - mean) * k;
                    if (!(alpha > 0 && beta > 0)) return mean;
                }
                return this.randomBeta(alpha, beta);
            }

            case 'gamma': {
                if (dist.shape !== undefined && (dist.scale !== undefined || dist.rate !== undefined)) {
                    return this.randomGamma(dist.shape, dist.scale !== undefined ? dist.scale : 1 / dist.rate);
                }
                const mean = dist.mean ?? baseValue;
                const se = dist.se ?? dist.sd ?? mean * 0.1;
                const shape = (mean / se) ** 2;
                const scale = (se ** 2) / mean;
                return this.randomGamma(shape, scale);
            }

            case 'normal':
            case 'gaussian':
                return this.randomNormal(dist.mean ?? baseValue, dist.sd ?? dist.se ?? baseValue * 0.1);

            case 'lognormal': {
                if (dist.meanlog !== undefined && dist.sdlog !== undefined) {
                    return Math.exp(this.randomNormal(dist.meanlog, dist.sdlog));
                }
                if (dist.mean !== undefined || dist.sd !== undefined || dist.se !== undefined) {
                    const mean = dist.mean ?? baseValue;
                    const sd = dist.sd ?? dist.se ?? mean * 0.1;
                    const sdlog = Math.sqrt(Math.log(1 + (sd * sd) / (mean * mean)));
                    return Math.exp(this.randomNormal(Math.log(mean) - sdlog * sdlog / 2, sdlog));
                }
                return Math.exp(this.randomNormal(dist.meanlog ?? Math.log(baseValue), dist.sdlog ?? 0.2));
            }

            case 'uniform': {
                const min = dist.min ?? 0, max = dist.max ?? 1;
                return min + (max - min) * this.random();
            }

            case 'triangular': {
                const lo = dist.min ?? baseValue * 0.8, mode = dist.mode ?? baseValue, hi = dist.max ?? baseValue * 1.2;
                const u = this.random(), fc = (mode - lo) / (hi - lo);
                return u < fc ? lo + Math.sqrt(u * (hi - lo) * (mode - lo)) : hi - Math.sqrt((1 - u) * (hi - lo) * (hi - mode));
            }

            default:
                return baseValue;
        }
    }

    /**
     * Sample from gamma distribution
     */
    randomGamma(shape, scale) {
        // Marsaglia and Tsang's method
        if (shape < 1) {
            return this.randomGamma(shape + 1, scale) * Math.pow(this.random(), 1 / shape);
        }

        const d = shape - 1/3;
        const c = 1 / Math.sqrt(9 * d);

        while (true) {
            let x, v;
            do {
                x = this.randomNormal(0, 1);
                v = 1 + c * x;
            } while (v <= 0);

            v = v * v * v;
            const u = this.random();

            if (u < 1 - 0.0331 * (x * x) * (x * x)) {
                return d * v * scale;
            }

            if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) {
                return d * v * scale;
            }
        }
    }
}

// Export
if (typeof window !== 'undefined') {
    window.MicrosimulationEngine = MicrosimulationEngine;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { MicrosimulationEngine };
}
