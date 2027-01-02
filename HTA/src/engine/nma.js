// Upper-tail probabilities (shared/upper-tail.js): index.html loads it before the engines;
// under Node (tests, CLI) it is required here. Never compute an upper tail as 1 - CDF.
if (typeof globalThis !== 'undefined' && !globalThis.AlmTail && typeof require === 'function') {
    globalThis.AlmTail = require('../../../shared/upper-tail.js');
}

/**
 * Network Meta-Analysis (NMA) Engine for HTA Artifact Standard v0.5
 *
 * Implements Bayesian and frequentist network meta-analysis for indirect
 * treatment comparisons in health technology assessment.
 *
 * References:
 * - Dias et al. (2018) Network Meta-Analysis for Decision Making
 * - Salanti et al. (2011) Graphical methods and numerical summaries for presenting results from multiple-treatment meta-analysis
 * - Rücker & Schwarzer (2015) Ranking treatments in frequentist network meta-analysis
 * - Higgins et al. (2012) Consistency and inconsistency in network meta-analysis
 *
 * Features:
 * - Bayesian NMA using Gibbs sampling (MCMC)
 * - Frequentist NMA using graph-theoretical approach
 * - Consistency checking (node-splitting, design-by-treatment interaction)
 * - SUCRA/P-scores for treatment ranking
 * - Heterogeneity estimation (τ², I², H²)
 * - Network geometry and connectivity analysis
 * - League tables with credible/confidence intervals
 * - Comparison-adjusted funnel plots for small-study effects
 */

class NetworkMetaAnalysis {
    constructor(options = {}) {
        this.options = {
            model: 'random',           // 'fixed' or 'random' effects
            method: 'bayesian',        // 'bayesian' or 'frequentist'
            nIterations: 10000,        // MCMC iterations
            nBurnin: 2000,             // Burn-in period
            nThin: 1,                  // Thinning interval
            nChains: 2,                // Number of MCMC chains
            seed: 12345,
            priorHeterogeneity: { type: 'halfNormal', scale: 0.5 },  // Prior for τ
            priorEffect: { type: 'normal', mean: 0, sd: 100 },       // Prior for treatment effects
            referenceArm: null,        // Reference treatment (auto-selected if null)
            ...options
        };

        this.rng = this.createRNG(this.options.seed);
        this.treatments = [];
        this.studies = [];
        this.comparisons = [];
        this.results = null;
    }

    /**
     * Create seeded random number generator
     */
    createRNG(seed) {
        // mulberry32. The generator before it multiplied a 31-bit state by 1103515245 in double precision; the
        // product passes 2^53, so its low bits were lost before the mask and the stream was not the generator
        // it was written as.
        let a = (Number.isFinite(+seed) ? +seed : 12345) >>> 0;
        const random = () => {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        return {
            random,
            normal: (mean = 0, sd = 1) => {
                const u1 = 1 - random(), u2 = random();                      // u1 in (0, 1]
                return mean + sd * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
            }
        };
    }

    /**
     * Set network data from study-level summaries
     * @param {Array} data - Array of study objects with treatment comparisons
     * @param {string} outcomeType - 'binary' or 'continuous'
     * @throws {Error} If data validation fails
     *
     * Expected format for binary:
     * [
     *   { study: 'Study1', treatment: 'A', n: 100, events: 20 },
     *   { study: 'Study1', treatment: 'B', n: 100, events: 15 },
     *   ...
     * ]
     *
     * For continuous outcomes:
     * { study: 'Study1', treatment: 'A', n: 100, mean: 10.5, sd: 2.1 }
     */
    setData(data, outcomeType = 'binary') {
        // Input validation
        if (!Array.isArray(data) || data.length === 0) {
            throw new Error('data must be a non-empty array');
        }

        for (let i = 0; i < data.length; i++) {
            const d = data[i];
            if (!d.study || !d.treatment) {
                throw new Error(`Row ${i + 1}: must have study and treatment fields`);
            }
            if (outcomeType === 'binary') {
                if (typeof d.n !== 'number' || d.n <= 0) {
                    throw new Error(`Row ${i + 1}: n must be a positive number`);
                }
                if (typeof d.events !== 'number' || d.events < 0 || d.events > d.n) {
                    throw new Error(`Row ${i + 1}: events must be between 0 and n`);
                }
            } else if (outcomeType === 'continuous') {
                if (typeof d.mean !== 'number' || isNaN(d.mean)) {
                    throw new Error(`Row ${i + 1}: mean must be a valid number`);
                }
                if (typeof d.sd !== 'number' || d.sd <= 0) {
                    throw new Error(`Row ${i + 1}: sd must be positive`);
                }
            }
        }

        this.outcomeType = outcomeType;
        this.rawData = data;

        // Extract unique treatments and studies
        this.treatments = [...new Set(data.map(d => d.treatment))];
        this.studies = [...new Set(data.map(d => d.study))];

        // Set reference treatment (most connected node)
        if (!this.options.referenceArm) {
            this.options.referenceArm = this.findMostConnectedTreatment(data);
        }

        // Reorder treatments with reference first
        const refIdx = this.treatments.indexOf(this.options.referenceArm);
        if (refIdx > 0) {
            this.treatments.splice(refIdx, 1);
            this.treatments.unshift(this.options.referenceArm);
        }

        // Process data into contrasts
        this.contrasts = this.calculateContrasts(data, outcomeType);

        // Build network structure
        this.network = this.buildNetworkStructure();

        return this;
    }

    /**
     * Find most connected treatment for reference.
     * A tie between equally connected treatments is broken by the label (smallest in plain string order),
     * never by the position of the rows: the same arms in another row order must give the same reference,
     * because the common-interaction network meta-regression is a different model for each reference.
     */
    findMostConnectedTreatment(data) {
        const byStudy = new Map(), connections = new Map();
        for (const d of data) {
            if (!byStudy.has(d.study)) byStudy.set(d.study, []);
            byStudy.get(d.study).push(d.treatment);
        }
        for (const studyTreatments of byStudy.values()) {
            for (const t of studyTreatments) {
                connections.set(t, (connections.get(t) || 0) + studyTreatments.length - 1);
            }
        }
        let best;
        for (const [t, n] of connections) {
            if (best === undefined || n > connections.get(best) || (n === connections.get(best) && String(t) < String(best))) best = t;
        }
        return best !== undefined ? best : data[0]?.treatment;
    }

    /**
     * Calculate treatment contrasts from arm-level data
     * Properly handles multi-arm trial correlations (Lu-Ades model)
     * Reference: Lu & Ades (2006), Dias et al. (2013) NICE TSD 2
     */
    calculateContrasts(data, outcomeType) {
        this.excludedStudies = [];
        const contrasts = [];
        const studyContrasts = new Map(); // Group contrasts by study for covariance

        for (const study of this.studies) {
            const studyArms = data.filter(d => d.study === study);

            if (studyArms.length < 2) continue;

            // A study with no event in any arm (or an event in every patient of every arm) says nothing about an odds
            // ratio. With the 0.5 increment its "effect" would be the ratio of the arm sizes alone, log((n2 + 0.5)/(n1 + 0.5)),
            // with weight 1/4: enough to move a sparse network by a third of a standard error. It is left out, as
            // meta::pairwise() and netmeta do by default (allstudies = FALSE), and named in excludedStudies.
            if (outcomeType === 'binary' &&
                (studyArms.every(a => a.events === 0) || studyArms.every(a => a.events === a.n))) {
                this.excludedStudies.push({ study, reason: studyArms.every(a => a.events === 0)
                    ? 'no events in any arm' : 'events in every patient of every arm' });
                continue;
            }

            // Use first arm as baseline for multi-arm studies
            const baseline = studyArms[0];
            const isMultiArm = studyArms.length > 2;
            const studyContrastList = [];

            // Calculate baseline variance for multi-arm correlation.
            // In a multi-arm study every contrast shares the baseline arm, so the 0.5 increment has to be one
            // decision for the whole study (as meta::pairwise does): if any arm has a zero cell, every arm gets it.
            // Otherwise the contrasts of one study would not add up (TE_AC != TE_AB + TE_BC) and their covariance
            // would not be the variance of the baseline arm.
            const studyAdj = (isMultiArm && outcomeType === 'binary' &&
                studyArms.some(a => a.events === 0 || a.events === a.n)) ? 0.5 : 0;
            const studyN = studyArms.reduce((t, a) => t + (Number(a.n) || 0), 0);
            // The same for SMDs: every contrast of a multi-arm study is scaled by one SD, pooled over all its arms
            // (as meta::pairwise does). With a separate pooled SD per pair, TE_AC != TE_AB + TE_BC and the
            // network estimates changed with which arm was listed first.
            let studySD = null;
            if (isMultiArm && outcomeType === 'continuous') {
                const df = studyArms.reduce((t, a) => t + (a.n - 1), 0);
                studySD = { sd: Math.sqrt(studyArms.reduce((t, a) => t + (a.n - 1) * a.sd ** 2, 0) / df), df, N: studyN };
            }
            let baselineVariance = 0;
            if (outcomeType === 'binary') {
                const a = baseline.events, b = baseline.n - baseline.events;
                const adj = isMultiArm ? studyAdj : ((a === 0 || b === 0) ? 0.5 : 0);
                baselineVariance = 1/(a + adj) + 1/(b + adj);
            } else if (outcomeType === 'continuous') {
                baselineVariance = 1 / baseline.n;
            }

            for (let i = 1; i < studyArms.length; i++) {
                const arm = studyArms[i];
                let effect, variance;

                if (outcomeType === 'binary') {
                    // Log odds ratio
                    const or = isMultiArm
                        ? this.calculateOddsRatio(
                            baseline.events + studyAdj, baseline.n - baseline.events + studyAdj,
                            arm.events + studyAdj, arm.n - arm.events + studyAdj)
                        : this.calculateOddsRatio(
                            baseline.events, baseline.n - baseline.events,
                            arm.events, arm.n - arm.events
                        );
                    // calculateOddsRatio returns baseline/arm, whereas X models
                    // d_arm - d_baseline. Match the design matrix and league
                    // table convention: log odds(arm) / odds(baseline).
                    effect = -or.logOR;
                    variance = or.variance;
                } else if (outcomeType === 'continuous') {
                    // Standardized mean difference
                    const smd = this.calculateSMD(
                        baseline.mean, baseline.sd, baseline.n,
                        arm.mean, arm.sd, arm.n,
                        studySD
                    );
                    effect = smd.d;
                    variance = smd.variance;
                } else if (outcomeType === 'hr') {
                    // Hazard ratio (log scale)
                    effect = Math.log(arm.hr);
                    variance = arm.seLogHR ? arm.seLogHR ** 2 : arm.variance;
                    // A missing standard error used to be replaced by a variance of 0.1
                    if (!Number.isFinite(effect)) throw new Error(`Study ${study}, ${arm.treatment}: the hazard ratio must be a positive number`);
                    if (!(variance > 0 && Number.isFinite(variance)) || arm.seLogHR < 0) {
                        throw new Error(`Study ${study}, ${arm.treatment}: a positive standard error of the log hazard ratio (or its variance) is needed`);
                    }
                }

                const contrast = {
                    study: study,
                    treatment1: baseline.treatment,
                    treatment2: arm.treatment,
                    effect: effect,
                    variance: variance,
                    se: Math.sqrt(variance),
                    n1: baseline.n,
                    n2: arm.n,
                    multiArm: isMultiArm,
                    armIndex: i,
                    baselineVariance: baselineVariance, // For covariance calculation
                    studyN: studyN
                };

                contrasts.push(contrast);
                studyContrastList.push(contrast);
            }

            // Store for covariance matrix construction
            if (isMultiArm) {
                studyContrasts.set(study, studyContrastList);
            }
        }

        // Calculate covariance matrix for multi-arm trials
        // Covariance between contrasts sharing baseline = variance of baseline arm
        this.contrastCovariances = new Map();
        for (const [study, contrastList] of studyContrasts) {
            if (contrastList.length > 1) {
                const covMatrix = [];
                for (let i = 0; i < contrastList.length; i++) {
                    const row = [];
                    for (let j = 0; j < contrastList.length; j++) {
                        if (i === j) {
                            row.push(contrastList[i].variance);
                        } else {
                            // Covariance = baseline variance (shared baseline arm). For SMDs the large-sample
                            // covariance of two effects sharing a control is 1/n_c + g_i g_j / (2N)
                            // (Gleser & Olkin 2009), N the study's total sample size.
                            row.push(contrastList[i].baselineVariance +
                                (outcomeType === 'continuous' && contrastList[i].studyN > 0
                                    ? contrastList[i].effect * contrastList[j].effect / (2 * contrastList[i].studyN) : 0));
                        }
                    }
                    covMatrix.push(row);
                }
                this.contrastCovariances.set(study, {
                    contrasts: contrastList,
                    covarianceMatrix: covMatrix,
                    // Calculate precision matrix (inverse of covariance)
                    precisionMatrix: this.invertMatrix(covMatrix)
                });
            }
        }

        return contrasts;
    }

    /**
     * Invert a symmetric positive definite matrix
     * Used for multi-arm trial precision matrices
     */
    invertMatrix(A) {
        const n = A.length;
        const augmented = A.map((row, i) => [...row, ...Array(n).fill(0).map((_, j) => i === j ? 1 : 0)]);

        // Gaussian elimination with partial pivoting
        for (let i = 0; i < n; i++) {
            let maxRow = i;
            for (let k = i + 1; k < n; k++) {
                if (Math.abs(augmented[k][i]) > Math.abs(augmented[maxRow][i])) {
                    maxRow = k;
                }
            }
            [augmented[i], augmented[maxRow]] = [augmented[maxRow], augmented[i]];

            const pivot = augmented[i][i];
            if (Math.abs(pivot) < 1e-10) continue;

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
     * Calculate odds ratio and variance
     */
    calculateOddsRatio(a, b, c, d) {
        // Apply 0.5 continuity correction if needed
        const adj = (a === 0 || b === 0 || c === 0 || d === 0) ? 0.5 : 0;

        const logOR = Math.log(((a + adj) * (d + adj)) / ((b + adj) * (c + adj)));
        const variance = 1/(a + adj) + 1/(b + adj) + 1/(c + adj) + 1/(d + adj);

        return { logOR, variance, or: Math.exp(logOR) };
    }

    /**
     * Calculate standardized mean difference (Hedges' g)
     */
    calculateSMD(m1, s1, n1, m2, s2, n2, study = null) {
        // Pooled SD: of the two arms, or (study = { sd, df, N }) of every arm of a multi-arm study
        const sp = study ? study.sd : Math.sqrt(((n1 - 1) * s1**2 + (n2 - 1) * s2**2) / (n1 + n2 - 2));

        // Cohen's d
        const d = (m2 - m1) / sp;

        // Hedges' correction: the exact factor J(m) = Γ(m/2) / (sqrt(m/2) Γ((m−1)/2)), m = n1 + n2 − 2,
        // as metafor::escalc("SMD"); 1 − 3/(4m − 1) is its approximation (off by about 1e-6 at m = 50)
        // and is kept only if the shared tail library is not loaded.
        const m = study ? study.df : n1 + n2 - 2;
        const J = (typeof AlmTail !== 'undefined' && AlmTail && typeof AlmTail._lgamma === 'function' && m > 1)
            ? Math.exp(AlmTail._lgamma(m / 2) - 0.5 * Math.log(m / 2) - AlmTail._lgamma((m - 1) / 2))
            : 1 - 3 / (4 * m - 1);
        const g = d * J;

        // Variance
        const variance = (n1 + n2) / (n1 * n2) + (g ** 2) / (2 * (study ? study.N : n1 + n2));

        return { d: g, variance, se: Math.sqrt(variance) };
    }

    /**
     * Build network structure for analysis
     */
    buildNetworkStructure() {
        const network = {
            nodes: this.treatments.map((t, i) => ({
                id: t,
                index: i,
                nStudies: this.contrasts.filter(c => c.treatment1 === t || c.treatment2 === t).length,
                nPatients: this.calculateTotalPatients(t)
            })),
            edges: [],
            adjacencyMatrix: [],
            designMatrix: null
        };

        // Build edges from unique comparisons
        const edgeMap = new Map();

        for (const contrast of this.contrasts) {
            const key = [contrast.treatment1, contrast.treatment2].sort().join('|');
            if (!edgeMap.has(key)) {
                edgeMap.set(key, {
                    treatment1: contrast.treatment1,
                    treatment2: contrast.treatment2,
                    nStudies: 0,
                    studies: []
                });
            }
            const edge = edgeMap.get(key);
            edge.nStudies++;
            edge.studies.push(contrast.study);
        }

        network.edges = Array.from(edgeMap.values());

        // Build adjacency matrix
        const nTreat = this.treatments.length;
        network.adjacencyMatrix = Array(nTreat).fill(null).map(() => Array(nTreat).fill(0));

        for (const edge of network.edges) {
            const i = this.treatments.indexOf(edge.treatment1);
            const j = this.treatments.indexOf(edge.treatment2);
            network.adjacencyMatrix[i][j] = edge.nStudies;
            network.adjacencyMatrix[j][i] = edge.nStudies;
        }

        // Build design matrix for NMA
        network.designMatrix = this.buildDesignMatrix();

        // Check network connectivity
        network.isConnected = this.checkConnectivity(network.adjacencyMatrix);

        return network;
    }

    /**
     * Calculate total patients for a treatment
     */
    calculateTotalPatients(treatment) {
        return this.rawData
            .filter(d => d.treatment === treatment)
            .reduce((sum, d) => sum + (d.n || 0), 0);
    }

    /**
     * Build design matrix for network meta-analysis
     */
    buildDesignMatrix() {
        const nContrasts = this.contrasts.length;
        const nBasicParams = this.treatments.length - 1;  // Reference excluded

        const X = [];

        for (const contrast of this.contrasts) {
            const row = new Array(nBasicParams).fill(0);

            const idx1 = this.treatments.indexOf(contrast.treatment1);
            const idx2 = this.treatments.indexOf(contrast.treatment2);

            // Effect is d_treatment2 - d_treatment1
            // d_reference = 0 (reference treatment)

            if (idx1 > 0) row[idx1 - 1] = -1;
            if (idx2 > 0) row[idx2 - 1] = 1;

            X.push(row);
        }

        return X;
    }

    /**
     * Why the network is not connected. A study left out because it carries no information (no events in
     * any arm, or events in everyone) may have been the only link to a treatment: say so, by name.
     */
    notConnectedMessage(tail) {
        const left = this.excludedStudies || [];
        return 'Network is not fully connected' + (left.length
            ? ' once the studies that carry no information are left out (' + left.map(x => x.study + ': ' + x.reason).join('; ') + ').'
            : '.') + ' ' + tail;
    }

    /**
     * Check if network is connected (DFS)
     */
    checkConnectivity(adjMatrix) {
        const n = adjMatrix.length;
        const visited = new Array(n).fill(false);
        const stack = [0];

        while (stack.length > 0) {
            const node = stack.pop();
            if (visited[node]) continue;
            visited[node] = true;

            for (let i = 0; i < n; i++) {
                if (adjMatrix[node][i] > 0 && !visited[i]) {
                    stack.push(i);
                }
            }
        }

        return visited.every(v => v);
    }

    /**
     * Run network meta-analysis
     */
    async run(progressCallback = null) {
        if (!this.network.isConnected) {
            throw new Error(this.notConnectedMessage('Cannot perform NMA.'));
        }

        const startTime = performance.now();

        if (this.options.method === 'bayesian') {
            this.results = await this.runBayesianNMA(progressCallback);
        } else {
            this.results = this.runFrequentistNMA();
        }

        // Add additional analyses
        this.results.sucra = this.calculateSUCRA();
        this.results.leagueTable = this.generateLeagueTable();
        this.results.consistency = await this.checkConsistency();
        this.results.heterogeneity = this.calculateHeterogeneity();
        this.results.networkGeometry = this.analyzeNetworkGeometry();
        this.results.computation_time_ms = performance.now() - startTime;

        return this.results;
    }

    /**
     * Bayesian NMA on the study contrasts.
     *
     * Model (Lu & Ades 2004; Dias et al. 2013, NICE DSU TSD 2), with the study effects integrated out:
     *   y_i ~ N(X_i d, S_i + tau^2 R_i)        one block per study
     *   S_i  within-study covariance of the study's contrasts (a multi-arm study's contrasts share its
     *        baseline arm, so the off-diagonal entries are the variance of that arm)
     *   R_i  = (I + J) / 2: random effects of a multi-arm study are correlated 0.5
     *   d ~ N(priorEffect.mean, priorEffect.sd^2); tau ~ priorHeterogeneity (half-normal, half-Cauchy or uniform)
     *   fixed effect: tau = 0.
     * Sampler: d | tau is multivariate normal and drawn exactly; tau | d by slice sampling (Neal 2003) on the
     * marginal likelihood times the prior. options.nChains chains, each of nIterations with nBurnin discarded.
     *
     * The earlier sampler was not a sampler of this model: the multi-arm covariance was computed and never
     * used; under random effects d was drawn from study effects with the marginal weights; under fixed effect
     * d was drawn from its own current value (a random walk under the prior: SD 3 on data whose answer has SD
     * 0.2); tau ignored priorHeterogeneity and stayed at its start value 0.1 when contrasts = parameters; one
     * chain was run whatever nChains said.
     */
    async runBayesianNMA(progressCallback = null) {
        const nParams = this.treatments.length - 1;
        const X = this.network.designMatrix;
        const random = this.options.model === 'random';
        const { nIterations, nBurnin } = this.options;
        const nThin = Math.max(1, Math.floor(this.options.nThin || 1));
        const nChains = Math.max(1, Math.floor(this.options.nChains || 1));
        if (!(nIterations > nBurnin)) throw new Error('nIterations must be larger than nBurnin');

        // ---- priors ----
        const pe = this.options.priorEffect || {};
        if (pe.type && pe.type !== 'normal') throw new Error(`priorEffect type "${pe.type}" is not supported (use "normal")`);
        const priorMean = Number.isFinite(pe.mean) ? pe.mean : 0;
        if (!(pe.sd > 0)) throw new Error('priorEffect.sd must be a number above 0');
        const priorPrec = 1 / (pe.sd ** 2);
        const ph = this.options.priorHeterogeneity || {};
        const phType = String(ph.type || 'halfNormal').toLowerCase().replace(/[^a-z]/g, '');
        const phScale = ph.scale !== undefined ? ph.scale : ph.upper;
        if (random && !(phScale > 0 && Number.isFinite(phScale))) throw new Error('priorHeterogeneity needs a scale (or upper limit) above 0');
        let logPriorTau, tauUpper = Infinity;
        if (phType === 'halfnormal') logPriorTau = t => -0.5 * (t / phScale) ** 2;
        else if (phType === 'halfcauchy') logPriorTau = t => -Math.log1p((t / phScale) ** 2);
        else if (phType === 'uniform') { logPriorTau = () => 0; tauUpper = phScale; }
        else if (random) throw new Error(`priorHeterogeneity type "${ph.type}" is not supported (use halfNormal, halfCauchy or uniform)`);

        // ---- one block per study: its contrasts, their within-study covariance, the random-effects pattern ----
        const byStudy = new Map();
        this.contrasts.forEach((c, k) => { if (!byStudy.has(c.study)) byStudy.set(c.study, []); byStudy.get(c.study).push(k); });
        const blocks = [...byStudy.entries()].map(([study, idx]) => {
            const q = idx.length;
            const multi = this.contrastCovariances && this.contrastCovariances.get(study);
            const S = multi && multi.covarianceMatrix.length === q
                ? multi.covarianceMatrix.map(r => r.slice())
                : idx.map((k, a) => idx.map((_, b) => (a === b ? this.contrasts[k].variance : 0)));
            for (let a = 0; a < q; a++) if (!(S[a][a] > 0) || !Number.isFinite(S[a][a])) throw new Error(`Study ${study}: a contrast has no usable variance`);
            return { idx, q, S, y: idx.map(k => this.contrasts[k].effect), Xb: idx.map(k => X[k]) };
        });
        // Cholesky factor (lower) of a small symmetric matrix; null if not positive definite
        const chol = A => {
            const n = A.length, L = Array.from({ length: n }, () => new Array(n).fill(0));
            for (let a = 0; a < n; a++) for (let b = 0; b <= a; b++) {
                let v = A[a][b]; for (let c = 0; c < b; c++) v -= L[a][c] * L[b][c];
                if (a === b) { if (!(v > 0)) return null; L[a][a] = Math.sqrt(v); } else L[a][b] = v / L[b][b];
            }
            return L;
        };
        const solveL = (L, v) => { const n = L.length, z = new Array(n); for (let a = 0; a < n; a++) { let t = v[a]; for (let c = 0; c < a; c++) t -= L[a][c] * z[c]; z[a] = t / L[a][a]; } return z; };
        const solveLt = (L, v) => { const n = L.length, z = new Array(n); for (let a = n - 1; a >= 0; a--) { let t = v[a]; for (let c = a + 1; c < n; c++) t -= L[c][a] * z[c]; z[a] = t / L[a][a]; } return z; };
        const blockChol = (b, tau) => {
            const t2 = tau * tau;
            const L = chol(b.S.map((r, a2) => r.map((v, b2) => v + t2 * (a2 === b2 ? 1 : 0.5))));
            if (!L) throw new Error('A multi-arm study has a covariance matrix that is not positive definite');
            return L;
        };
        // log marginal likelihood of tau given d (up to a constant)
        const logLik = (tau, d) => {
            let ll = 0;
            for (const b of blocks) {
                const L = blockChol(b, tau);
                const r = b.y.map((yv, a) => { let m = 0; for (let j = 0; j < nParams; j++) m += b.Xb[a][j] * d[j]; return yv - m; });
                const z = solveL(L, r);
                for (let a = 0; a < b.q; a++) ll += -Math.log(L[a][a]) - 0.5 * z[a] * z[a];
            }
            return ll;
        };
        // exact draw of d | tau
        const drawD = (tau, rng) => {
            const P = Array.from({ length: nParams }, (_, a) => { const row = new Array(nParams).fill(0); row[a] = priorPrec; return row; });
            const rhs = new Array(nParams).fill(priorPrec * priorMean);
            for (const b of blocks) {
                const L = blockChol(b, tau);
                const wy = solveLt(L, solveL(L, b.y));                                  // V^-1 y
                for (let j = 0; j < nParams; j++) {
                    const col = b.Xb.map(r => r[j]);
                    if (col.every(v => v === 0)) continue;
                    const wx = solveLt(L, solveL(L, col));                             // V^-1 X[, j]
                    for (let a = 0; a < b.q; a++) {
                        rhs[j] += col[a] * wy[a];
                        for (let l = 0; l < nParams; l++) if (b.Xb[a][l] !== 0) P[l][j] += b.Xb[a][l] * wx[a];
                    }
                }
            }
            const LP = chol(P);
            if (!LP) throw new Error('The network does not identify every treatment effect');
            const mean = solveLt(LP, solveL(LP, rhs));
            const noise = solveLt(LP, Array.from({ length: nParams }, () => rng.normal()));   // N(0, P^-1)
            return mean.map((m, j) => m + noise[j]);
        };

        const nKeep = Math.floor((nIterations - nBurnin) / nThin);
        const chains = { d: [], tau: [] };
        for (let c = 0; c < nChains; c++) {
            // each chain has its own stream; chain 0 uses the seed itself
            const rng = c === 0 ? this.rng : this.createRNG((this.options.seed + 7919 * c) >>> 0);
            const dCh = Array.from({ length: nParams }, () => []), tauCh = [];
            let tau = random ? (tauUpper < Infinity ? tauUpper : phScale) * (0.1 + 0.8 * rng.random()) : 0;
            let d = drawD(tau, rng), w = random ? Math.max(tau, 1e-8) : 1;
            for (let iter = 0; iter < nIterations; iter++) {
                if (random) {
                    // slice sampling for tau on (0, tauUpper)
                    const f = t => (t > 0 && t < tauUpper ? logLik(t, d) + logPriorTau(t) : -Infinity);
                    const level = f(tau) + Math.log(rng.random() || 1e-300);
                    let lo = tau - w * rng.random(), hi = lo + w, steps = 0;
                    while (lo > 0 && f(lo) > level && steps++ < 50) lo -= w;
                    while (hi < tauUpper && f(hi) > level && steps++ < 100) hi += w;
                    lo = Math.max(lo, 0); hi = Math.min(hi, tauUpper);
                    let shrinks = 0;
                    for (;;) {
                        const t1 = lo + rng.random() * (hi - lo);
                        if (f(t1) >= level) { tau = t1; break; }
                        if (t1 < tau) lo = t1; else hi = t1;
                        if (++shrinks > 200) break;
                    }
                    if (iter < nBurnin) w = steps > 6 ? w * 1.5 : shrinks > 4 ? w * 0.75 : w;       // width tuned during burn-in only
                }
                d = drawD(tau, rng);
                if (iter >= nBurnin && (iter - nBurnin) % nThin === 0 && tauCh.length < nKeep) {
                    for (let j = 0; j < nParams; j++) dCh[j].push(d[j]);
                    tauCh.push(tau);
                }
                if (progressCallback && iter % 500 === 0) {
                    await progressCallback(c * nIterations + iter, nChains * nIterations);
                }
            }
            chains.d.push(dCh); chains.tau.push(tauCh);
        }
        // pooled draws (all chains, in order) in the shape the summaries have always read; the chains kept apart too
        const samples = {
            d: Array.from({ length: nParams }, (_, j) => chains.d.flatMap(ch => ch[j])),
            tau: chains.tau.flat(),
            chains
        };

        // Calculate posterior summaries
        const results = this.calculatePosteriorSummaries(samples);
        results.samples = samples;
        results.method = 'bayesian';
        results.model = this.options.model;
        results.nChains = nChains;
        results.priors = { effect: { type: 'normal', mean: priorMean, sd: pe.sd },
            heterogeneity: random ? { type: phType === 'halfnormal' ? 'halfNormal' : phType === 'halfcauchy' ? 'halfCauchy' : 'uniform', scale: phScale } : null };

        // Add MCMC diagnostics (Gelman-Rubin R-hat and ESS)
        // Reference: Gelman & Rubin (1992), Brooks & Gelman (1998)
        results.mcmcDiagnostics = this.calculateMCMCDiagnostics(samples);

        return results;
    }

    /**
     * Calculate MCMC convergence diagnostics
     * Reference: Gelman & Rubin (1992) "Inference from Iterative Simulation Using Multiple Sequences"
     * Reference: Brooks & Gelman (1998) "General Methods for Monitoring Convergence"
     *
     * @param {Object} samples - MCMC samples object
     * @returns {Object} Diagnostics including R-hat, ESS, and convergence summary
     */
    calculateMCMCDiagnostics(samples) {
        const nParams = samples.d.length;
        const nSamples = samples.d[0].length;

        // Split each chain in half for split-R-hat (Vehtari et al. 2021)
        // This provides a more sensitive convergence diagnostic
        // The pooled draws hold the chains one after another; each chain is split on its own, so that R-hat
        // compares 2 x nChains pieces (it used to split the pooled draws in two, as if they were one chain).
        const nCh = samples.chains && samples.chains.tau ? samples.chains.tau.length : 1;
        const splitChains = (chain) => {
            const per = Math.floor(chain.length / nCh), half = Math.floor(per / 2), out = [];
            for (let c = 0; c < nCh; c++) { out.push(chain.slice(c * per, c * per + half)); out.push(chain.slice(c * per + half, c * per + 2 * half)); }
            return out;
        };

        const diagnostics = {
            treatmentEffects: [],
            tau: null,
            overallConverged: true,
            warnings: []
        };

        // Calculate R-hat for each treatment effect parameter
        for (let j = 0; j < nParams; j++) {
            const chains = splitChains(samples.d[j]);
            const rhat = this.gelmanRubinRhat(chains);
            const ess = this.effectiveSampleSize(samples.d[j]);

            diagnostics.treatmentEffects.push({
                parameter: `d[${j + 1}]`,
                treatment: this.treatments[j + 1],
                rhat: rhat.rhat,
                ess: ess,
                converged: rhat.converged,
                interpretation: rhat.interpretation
            });

            if (!rhat.converged) {
                diagnostics.overallConverged = false;
            }
        }

        // Calculate R-hat for tau (heterogeneity SD)
        if (samples.tau && samples.tau.length > 10 && this.options.model === 'random') {
            const tauChains = splitChains(samples.tau);
            const tauRhat = this.gelmanRubinRhat(tauChains);
            const tauESS = this.effectiveSampleSize(samples.tau);

            diagnostics.tau = {
                rhat: tauRhat.rhat,
                ess: tauESS,
                converged: tauRhat.converged,
                interpretation: tauRhat.interpretation
            };

            if (!tauRhat.converged) {
                diagnostics.overallConverged = false;
            }
        }

        // Generate warnings
        if (!diagnostics.overallConverged) {
            diagnostics.warnings.push({
                type: 'CONVERGENCE_WARNING',
                message: 'Some parameters have R-hat > 1.1, indicating potential non-convergence. Consider increasing MCMC iterations or adjusting priors.',
                severity: 'warning',
                recommendation: 'increase_iterations'
            });
        }

        const minESS = Math.min(
            ...diagnostics.treatmentEffects.map(d => d.ess),
            diagnostics.tau ? diagnostics.tau.ess : Infinity
        );
        if (minESS < 100) {
            diagnostics.warnings.push({
                type: 'LOW_ESS',
                message: `Minimum effective sample size (${minESS.toFixed(0)}) is low. Consider increasing iterations or thinning interval.`,
                severity: 'warning',
                minESS: minESS,
                recommendation: 'increase_iterations'
            });
        }

        diagnostics.summary = diagnostics.overallConverged && minESS >= 100 ?
            'MCMC chains show good convergence (all R-hat < 1.1, ESS >= 100)' :
            'MCMC convergence issues detected - interpret results with caution';

        return diagnostics;
    }

    /**
     * Gelman-Rubin R-hat statistic (split-chain version)
     * Reference: Vehtari et al. (2021) "Rank-Normalization, Folding, and Localization"
     * Values < 1.1 indicate convergence (< 1.01 recommended for publication)
     */
    gelmanRubinRhat(chains) {
        const m = chains.length;  // Number of chains
        const n = chains[0].length;  // Length of each chain

        if (m < 2 || n < 10) {
            return { rhat: null, converged: true, message: 'Insufficient samples for R-hat' };
        }

        // Calculate chain means
        const chainMeans = chains.map(chain =>
            chain.reduce((a, b) => a + b, 0) / n
        );

        // Overall mean
        const overallMean = chainMeans.reduce((a, b) => a + b, 0) / m;

        // Between-chain variance B
        let B = 0;
        for (let j = 0; j < m; j++) {
            B += (chainMeans[j] - overallMean) ** 2;
        }
        B = B * n / (m - 1);

        // Within-chain variance W
        let W = 0;
        for (let j = 0; j < m; j++) {
            let sj = 0;
            for (let i = 0; i < n; i++) {
                sj += (chains[j][i] - chainMeans[j]) ** 2;
            }
            W += sj / (n - 1);
        }
        W /= m;

        // Pooled variance estimate
        const varPlus = (n - 1) / n * W + B / n;

        // R-hat
        const rhat = W > 0 ? Math.sqrt(varPlus / W) : 1.0;

        return {
            rhat: rhat,
            B: B,
            W: W,
            converged: rhat < 1.1,
            interpretation: rhat < 1.01 ? 'Excellent convergence' :
                           rhat < 1.05 ? 'Good convergence' :
                           rhat < 1.1 ? 'Acceptable convergence' :
                           rhat < 1.2 ? 'Potential convergence issues' :
                           'Poor convergence - more iterations needed'
        };
    }

    /**
     * Effective Sample Size (ESS) using autocorrelation
     * Reference: Geyer (1992) "Practical Markov Chain Monte Carlo"
     */
    effectiveSampleSize(samples) {
        const n = samples.length;
        if (n < 10) return n;

        // Calculate mean
        const mean = samples.reduce((a, b) => a + b, 0) / n;

        // Calculate variance
        let variance = 0;
        for (let i = 0; i < n; i++) {
            variance += (samples[i] - mean) ** 2;
        }
        variance /= (n - 1);

        if (variance < 1e-10) return n;

        // Calculate autocorrelations using FFT-free method
        const maxLag = Math.min(100, Math.floor(n / 4));
        let sumRho = 0;

        for (let k = 1; k < maxLag; k++) {
            let acf = 0;
            for (let i = 0; i < n - k; i++) {
                acf += (samples[i] - mean) * (samples[i + k] - mean);
            }
            acf /= ((n - k) * variance);

            // Geyer's initial positive sequence estimator
            if (k > 1 && acf < 0) break;
            sumRho += acf;
        }

        // ESS = n / (1 + 2 * sum of positive autocorrelations)
        const ess = n / (1 + 2 * Math.max(0, sumRho));
        return Math.max(1, Math.min(n, ess));
    }

    /**
     * Sample from chi-squared distribution
     * Uses Marsaglia-Tsang gamma method to handle non-integer df
     * Chi-Sq(df) ~ Gamma(df/2, 2)
     * Reference: Marsaglia & Tsang (2000)
     */
    sampleChiSquared(df) {
        // For small integer df, use sum of squared normals (faster)
        if (Number.isInteger(df) && df <= 20) {
            let sum = 0;
            for (let i = 0; i < df; i++) {
                const z = this.rng.normal(0, 1);
                sum += z ** 2;
            }
            return sum;
        }

        // For non-integer or large df, use Gamma(df/2, 2)
        return this.sampleGamma(df / 2, 2);
    }

    /**
     * Sample from Gamma distribution using Marsaglia-Tsang method
     * Reference: Marsaglia & Tsang (2000)
     */
    sampleGamma(shape, scale) {
        if (shape < 1) {
            // For shape < 1: Gamma(a) = Gamma(a+1) * U^(1/a)
            const u = this.rng.random();
            return this.sampleGamma(shape + 1, scale) * Math.pow(u, 1 / shape);
        }

        const d = shape - 1/3;
        const c = 1 / Math.sqrt(9 * d);

        while (true) {
            let x, v;
            do {
                x = this.rng.normal(0, 1);
                v = 1 + c * x;
            } while (v <= 0);

            v = v * v * v;
            const u = this.rng.random();

            if (u < 1 - 0.0331 * x * x * x * x) {
                return Math.max(0.001, d * v * scale);
            }

            if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) {
                return Math.max(0.001, d * v * scale);
            }
        }
    }

    /**
     * Calculate posterior summaries from MCMC samples
     */
    calculatePosteriorSummaries(samples) {
        const nParams = samples.d.length;
        const treatments = this.treatments;

        // Treatment effects vs reference
        const effects = [];

        for (let j = 0; j < nParams; j++) {
            const s = samples.d[j];
            const sorted = [...s].sort((a, b) => a - b);
            const n = sorted.length;

            effects.push({
                treatment: treatments[j + 1],
                vsReference: treatments[0],
                mean: s.reduce((a, b) => a + b, 0) / n,
                median: sorted[Math.floor(n / 2)],
                sd: Math.sqrt(s.reduce((sum, x) => sum + (x - s.reduce((a, b) => a + b, 0) / n) ** 2, 0) / (n - 1)),
                ci_lower: sorted[Math.floor(n * 0.025)],
                ci_upper: sorted[Math.floor(n * 0.975)],
                prob_superior: s.filter(x => x > 0).length / n  // P(d > 0)
            });
        }

        // Tau (heterogeneity SD)
        const tauSamples = samples.tau;
        const tauSorted = [...tauSamples].sort((a, b) => a - b);
        const nTau = tauSorted.length;

        const tau = {
            mean: tauSamples.reduce((a, b) => a + b, 0) / nTau,
            median: tauSorted[Math.floor(nTau / 2)],
            ci_lower: tauSorted[Math.floor(nTau * 0.025)],
            ci_upper: tauSorted[Math.floor(nTau * 0.975)]
        };

        // Calculate I² from tau
        const avgVariance = this.contrasts.reduce((s, c) => s + c.variance, 0) / this.contrasts.length;
        const tauSq = tau.mean ** 2;
        const I2 = tauSq / (tauSq + avgVariance) * 100;

        return {
            effects,
            tau,
            tauSquared: tauSq,
            I2,
            reference: treatments[0],
            nIterations: this.options.nIterations,
            nBurnin: this.options.nBurnin
        };
    }

    /**
     * Frequentist NMA using graph-theoretical approach (Rücker method)
     */
    runFrequentistNMA() {
        if (this.network && !this.network.isConnected) throw new Error(this.notConnectedMessage('Cannot perform NMA.'));
        const X = this.network.designMatrix;
        const y = this.contrasts.map(c => c.effect);
        const V = this.contrasts.map(c => c.variance);
        const nContrasts = this.contrasts.length;
        const nParams = this.treatments.length - 1;

        // Generalised least squares: d = (X'WX)^-1 X'Wy, W = Sigma^-1.
        // Sigma is diag(V) plus, for the contrasts of one multi-arm study, their covariance (the variance of the
        // shared baseline arm, from calculateContrasts). Until 2026-12-24 W was diag(1/V): the contrasts of a
        // multi-arm study were treated as independent studies, the shared arm was counted once per contrast, and
        // the estimates changed with which arm of the study was listed first.
        const Sigma = Array(nContrasts).fill(null).map((_, k) => {
            const row = Array(nContrasts).fill(0); row[k] = V[k]; return row;
        });
        let hasCov = false;
        if (this.contrastCovariances) {
            for (const block of this.contrastCovariances.values()) {
                const idx = block.contrasts.map(c => this.contrasts.indexOf(c));
                if (idx.some(k => k < 0)) continue;
                for (let a = 0; a < idx.length; a++) {
                    for (let b = 0; b < idx.length; b++) {
                        if (a !== b) { Sigma[idx[a]][idx[b]] = block.covarianceMatrix[a][b]; hasCov = true; }
                    }
                }
            }
        }
        // W: the inverse of Sigma (exactly diag(1/V) when there is no multi-arm study, as before)
        const W = hasCov ? this.invertMatrix(Sigma)
            : Sigma.map((row, k) => row.map((_, m) => (k === m ? 1 / V[k] : 0)));

        // Build X'WX
        const XtWX = Array(nParams).fill(null).map(() => Array(nParams).fill(0));
        const XtWy = Array(nParams).fill(0);

        for (let i = 0; i < nParams; i++) {
            for (let k = 0; k < nContrasts; k++) {
                if (X[k][i] === 0) continue;
                for (let m = 0; m < nContrasts; m++) {
                    const w = W[k][m];
                    if (w === 0) continue;
                    XtWy[i] += X[k][i] * w * y[m];
                    for (let j = 0; j < nParams; j++) {
                        XtWX[i][j] += X[k][i] * w * X[m][j];
                    }
                }
            }
        }

        // Invert XtWX
        const XtWXinv = this.invertMatrix(XtWX);

        // Solve for d
        const d = Array(nParams).fill(0);
        for (let i = 0; i < nParams; i++) {
            for (let j = 0; j < nParams; j++) {
                d[i] += XtWXinv[i][j] * XtWy[j];
            }
        }

        // Variance of d
        const varD = XtWXinv;

        // Calculate Q statistic for heterogeneity
        const resid = [];
        for (let k = 0; k < nContrasts; k++) {
            let fitted = 0;
            for (let j = 0; j < nParams; j++) {
                fitted += X[k][j] * d[j];
            }
            resid.push(y[k] - fitted);
        }
        let Q = 0;
        for (let k = 0; k < nContrasts; k++) {
            for (let m = 0; m < nContrasts; m++) {
                if (W[k][m] !== 0) Q += resid[k] * W[k][m] * resid[m];
            }
        }

        const df = nContrasts - nParams;
        // df = 0 (no residual df, saturated network, Q identically 0): p = 1 as before; R pchisq(0, 0, lower.tail = FALSE) = 1, metafor QEp = 1. AlmTail (as R) gives 0 for rounding noise > 0 at df = 0, hence the guard.
        const pValue = df > 0 ? AlmTail.pchisqUpper(Q, df) : 1;

        // Estimate tau² using DerSimonian-Laird
        const tauSq = df > 0 ? Math.max(0, (Q - df) / this.calculateC(W, X, XtWXinv)) : 0;

        // Calculate I²
        const I2 = df > 0 ? Math.max(0, (Q - df) / Q * 100) : 0;

        // Build results
        const effects = [];
        for (let j = 0; j < nParams; j++) {
            const se = Math.sqrt(varD[j][j]);
            effects.push({
                treatment: this.treatments[j + 1],
                vsReference: this.treatments[0],
                mean: d[j],
                se: se,
                ci_lower: d[j] - this.normalQuantile(0.975) * se,
                ci_upper: d[j] + this.normalQuantile(0.975) * se,
                z: d[j] / se,
                pValue: 2 * AlmTail.pnormUpper(Math.abs(d[j] / se))
            });
        }

        return {
            effects,
            tau: Math.sqrt(tauSq),
            tauSquared: tauSq,
            Q,
            df,
            pValueQ: pValue,
            I2,
            reference: this.treatments[0],
            method: 'frequentist',
            // This fitter uses only within-study variance in W. A requested
            // random model must not relabel that fixed-effect calculation.
            model: 'fixed',
            requestedModel: this.options.model,
            fittedTauSquared: 0,
            heterogeneityEstimateUsedInFit: false,
            excludedStudies: (this.excludedStudies || []).slice(),
            varCov: varD  // Variance-covariance matrix for P-score calculation
        };
    }

    /**
     * Network meta-regression: fixed-effect, contrast-based, one study-level covariate.
     *
     *   y_k = X_k d + Z_k beta (x_k - centre) + e_k,   Var(e_k) = v_k (known)
     *
     * X is the NMA design matrix (basic parameters against the reference). The
     * treatment-by-covariate interaction is either
     *   'common'    - one coefficient shared by every treatment against the reference
     *                 (Dias et al., NICE DSU TSD 3, single-interaction model): Z_k = sum of row k of X,
     *                 so it cancels in a contrast between two non-reference treatments; or
     *   'treatment' - one coefficient per non-reference treatment: Z = X.
     * This is the weighted least-squares fit metafor gives with
     *   rma(yi, vi, mods = ~ 0 + X + Z:xc, method = "FE")
     * and is checked against it (hub/shared/tests/unit/hta-nmr-r-validation.*).
     * Two-arm studies only (the covariance of multi-arm contrasts is not modelled).
     * No heterogeneity variance is estimated: residual Q is reported instead.
     *
     * @param {Object|Map} covariate  study id -> covariate value
     * @param {Object} options { interaction: 'common'|'treatment', centre: number (default: mean over studies) }
     */
    runNetworkMetaRegression(covariate, options = {}) {
        const interaction = options.interaction || 'common';
        if (!['common', 'treatment'].includes(interaction)) throw new Error("interaction must be 'common' or 'treatment'");
        if (!this.contrasts || !this.network) throw new Error('Call setData() before runNetworkMetaRegression()');
        if (!this.network.isConnected) throw new Error('Network is not fully connected. Cannot perform network meta-regression.');
        if (this.contrasts.some(c => c.multiArm)) throw new Error('Network meta-regression here supports two-arm studies only.');
        const get = s => (covariate instanceof Map ? covariate.get(s) : (covariate || {})[s]);
        const x = this.contrasts.map(c => {
            const v = get(c.study);
            if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`Study ${c.study}: covariate must be a finite number`);
            return v;
        });
        const X = this.network.designMatrix, n = this.contrasts.length, nT = this.treatments.length - 1;
        const y = this.contrasts.map(c => c.effect), V = this.contrasts.map(c => c.variance);
        const centre = options.centre !== undefined ? options.centre : x.reduce((a, b) => a + b, 0) / n;
        if (typeof centre !== 'number' || !Number.isFinite(centre)) throw new Error('centre must be a finite number');
        // Work with the covariate in SD units so the normal equations stay well conditioned; coefficients are converted back below.
        const sd = Math.sqrt(x.reduce((a, b) => a + (b - centre) ** 2, 0) / n);
        if (!(sd > 0)) throw new Error('The covariate does not vary across studies.');
        const xs = x.map(v => (v - centre) / sd);
        const nB = interaction === 'common' ? 1 : nT, p = nT + nB;
        if (n < p) throw new Error(`Network meta-regression needs at least ${p} studies for ${p} coefficients; ${n} supplied.`);
        const D = X.map((row, k) => interaction === 'common'
            ? [...row, row.reduce((a, b) => a + b, 0) * xs[k]]
            : [...row, ...row.map(v => v * xs[k])]);
        const A = Array.from({ length: p }, () => new Array(p).fill(0)), b = new Array(p).fill(0);
        for (let k = 0; k < n; k++) for (let i = 0; i < p; i++) {
            if (D[k][i] === 0) continue;
            b[i] += D[k][i] * y[k] / V[k];
            for (let j = 0; j < p; j++) A[i][j] += D[k][i] * D[k][j] / V[k];
        }
        // Scale to unit diagonal before inverting, so "singular" means collinear columns and not small numbers.
        const sc = A.map((r, i) => Math.sqrt(r[i]));
        if (sc.some(v => !(v > 0))) throw new Error('A treatment-by-covariate interaction is not estimable: the covariate does not vary in the studies that inform it.');
        let inv;
        try { inv = this.invertMatrix(A.map((r, i) => r.map((v, j) => v / (sc[i] * sc[j])))); }
        catch (_) { throw new Error('A treatment-by-covariate interaction is not estimable from these studies (collinear with the treatment effects).'); }
        const cov = inv.map((r, i) => r.map((v, j) => v / (sc[i] * sc[j])));
        const coef = cov.map(r => r.reduce((a, v, j) => a + v * b[j], 0));
        let Q = 0;
        for (let k = 0; k < n; k++) Q += (y[k] - D[k].reduce((a, v, j) => a + v * coef[j], 0)) ** 2 / V[k];
        const df = n - p;
        // back to the covariate's own units
        for (let i = nT; i < p; i++) { coef[i] /= sd; for (let j = 0; j < p; j++) { cov[i][j] /= sd; cov[j][i] /= sd; } }
        const z975 = this.normalQuantile(0.975);
        const line = (est, variance, extra) => {
            const se = Math.sqrt(variance);
            return { ...extra, mean: est, se, ci_lower: est - z975 * se, ci_upper: est + z975 * se, z: est / se, pValue: 2 * AlmTail.pnormUpper(Math.abs(est / se)) };
        };
        const ref = this.treatments[0];
        const effects = Array.from({ length: nT }, (_, j) => line(coef[j], cov[j][j], { treatment: this.treatments[j + 1], vsReference: ref }));
        const interactions = Array.from({ length: nB }, (_, j) => line(coef[nT + j], cov[nT + j][nT + j],
            { treatment: interaction === 'common' ? 'all (common)' : this.treatments[j + 1], vsReference: ref }));
        // Wald test of the interaction coefficient(s): b' Cov^-1 b ~ chi-square(nB)
        const bI = coef.slice(nT), cI = cov.slice(nT).map(r => r.slice(nT));
        const sI = cI.map((r, i) => Math.sqrt(r[i]));
        const cIinv = this.invertMatrix(cI.map((r, i) => r.map((v, j) => v / (sI[i] * sI[j]))));
        let QM = 0;
        for (let i = 0; i < nB; i++) for (let j = 0; j < nB; j++) QM += (bI[i] / sI[i]) * cIinv[i][j] * (bI[j] / sI[j]);
        const self = this;
        return {
            model: 'fixed', method: 'frequentist network meta-regression', interaction, reference: ref, centre,
            effects, interactions, varCov: cov,
            Q, df, pValueQ: df > 0 ? AlmTail.pchisqUpper(Q, df) : 1,
            QM, dfM: nB, pValueQM: AlmTail.pchisqUpper(QM, nB),
            // Treatment effects against the reference at covariate value x0: d_t + beta_t (x0 - centre)
            effectsAt(x0) {
                if (typeof x0 !== 'number' || !Number.isFinite(x0)) throw new Error('x0 must be a finite number');
                const h = x0 - centre;
                return Array.from({ length: nT }, (_, j) => {
                    const bj = nT + (interaction === 'common' ? 0 : j);
                    return line(coef[j] + h * coef[bj], cov[j][j] + 2 * h * cov[j][bj] + h * h * cov[bj][bj],
                        { treatment: self.treatments[j + 1], vsReference: ref, covariate: x0 });
                });
            }
        };
    }

    /**
     * Denominator of the DerSimonian-Laird tau² of a network: tr(P E), P = W - W X (X'WX)^-1 X'W.
     * E is the correlation of the random effects of the contrasts: 1 on the diagonal, 1/2 between two contrasts of one
     * multi-arm study (they share its baseline arm). As netmeta (method.tau = "DL"); for two-arm studies as
     * the method of moments with Q as rma.mv(yi, vi, mods = ~ 0 + X)$QE (rma() of metafor 4.8-0 centres yi first, so its own DL value is wrong without an intercept). It was sum(w) - sum(w²)/sum(w), which is right only for one
     * comparison of two treatments: tau² came out far too small in a network, and changed with the order of the arms.
     */
    calculateC(W, X, XtWXinv) {
        const n = W.length, p = X[0].length;
        const WX = W.map(row => Array.from({ length: p }, (_, j) => row.reduce((s, w, m) => (w === 0 ? s : s + w * X[m][j]), 0)));
        const P = (i, j) => {
            let v = W[i][j];
            for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) v -= WX[i][a] * XtWXinv[a][b] * WX[j][b];
            return v;
        };
        let trace = 0;
        for (let i = 0; i < n; i++) trace += P(i, i);
        for (const block of (this.contrastCovariances || new Map()).values()) {
            const idx = block.contrasts.map(c => this.contrasts.indexOf(c));
            if (idx.some(k => k < 0)) continue;
            for (const i of idx) for (const j of idx) if (i !== j) trace += 0.5 * P(i, j);
        }
        return trace;
    }

    /**
     * Invert matrix using Gaussian elimination
     */
    invertMatrix(A) {
        const n = A.length;
        const augmented = A.map((row, i) => {
            const newRow = [...row];
            for (let j = 0; j < n; j++) {
                newRow.push(i === j ? 1 : 0);
            }
            return newRow;
        });

        // Forward elimination
        for (let i = 0; i < n; i++) {
            // Find pivot
            let maxRow = i;
            for (let k = i + 1; k < n; k++) {
                if (Math.abs(augmented[k][i]) > Math.abs(augmented[maxRow][i])) {
                    maxRow = k;
                }
            }
            [augmented[i], augmented[maxRow]] = [augmented[maxRow], augmented[i]];

            // Scale pivot row
            const pivot = augmented[i][i];
            if (Math.abs(pivot) < 1e-10) {
                throw new Error('Matrix is singular');
            }
            for (let j = 0; j < 2 * n; j++) {
                augmented[i][j] /= pivot;
            }

            // Eliminate column
            for (let k = 0; k < n; k++) {
                if (k !== i) {
                    const factor = augmented[k][i];
                    for (let j = 0; j < 2 * n; j++) {
                        augmented[k][j] -= factor * augmented[i][j];
                    }
                }
            }
        }

        // Extract inverse
        return augmented.map(row => row.slice(n));
    }

    /**
     * Ranking direction, read the same way by SUCRA and P-scores: options.rankingDirection 'higher' (default) or
     * 'lower'. An unrecognised one is refused.
     */
    lowerIsBetter() {
        const dir = this.options.rankingDirection === undefined || this.options.rankingDirection === null ? 'higher' : String(this.options.rankingDirection).trim().toLowerCase();
        if (dir !== 'higher' && dir !== 'lower') throw new Error('rankingDirection must be "higher" or "lower"');
        return dir === 'lower';
    }

    /**
     * Calculate SUCRA (Surface Under the Cumulative RAnking curve) scores
     */
    calculateSUCRA() {
        if (!this.results?.samples?.d) {
            // Frequentist: use point estimates
            return this.calculatePScores();
        }

        const nTreatments = this.treatments.length;
        const nSamples = this.results.samples.d[0].length;
        const lowerBetter = this.lowerIsBetter();

        // For each sample, rank all treatments
        const rankCounts = Array(nTreatments).fill(null).map(() =>
            Array(nTreatments).fill(0)
        );

        for (let s = 0; s < nSamples; s++) {
            // Get effects for this sample (include reference = 0)
            const effects = [0, ...this.results.samples.d.map(d => d[s])];

            // Rank treatments: higher is better unless options.rankingDirection is 'lower'
            const ranked = effects.map((e, i) => ({ effect: e, idx: i }))
                .sort((a, b) => (lowerBetter ? a.effect - b.effect : b.effect - a.effect));

            ranked.forEach((t, rank) => {
                rankCounts[t.idx][rank]++;
            });
        }

        // Calculate SUCRA for each treatment
        const sucra = [];

        for (let i = 0; i < nTreatments; i++) {
            let cumulativeProb = 0;
            let sumCumulative = 0;

            for (let r = 0; r < nTreatments - 1; r++) {
                cumulativeProb += rankCounts[i][r] / nSamples;
                sumCumulative += cumulativeProb;
            }

            const sucraScore = sumCumulative / (nTreatments - 1) * 100;

            sucra.push({
                treatment: this.treatments[i],
                sucra: sucraScore,
                meanRank: rankCounts[i].reduce((sum, count, rank) => sum + count * (rank + 1), 0) / nSamples,
                probBest: rankCounts[i][0] / nSamples * 100,
                rankProbabilities: rankCounts[i].map(c => c / nSamples * 100)
            });
        }

        return sucra.sort((a, b) => b.sucra - a.sucra);
    }

    /**
     * Calculate P-scores for frequentist NMA (Rücker & Schwarzer 2015)
     * Uses proper variance-covariance structure for indirect comparisons.
     * options.rankingDirection sets which end is best, as in calculateSUCRA().
     */
    calculatePScores() {
        const sign = this.lowerIsBetter() ? -1 : 1;
        const nTreatments = this.treatments.length;
        const nParams = nTreatments - 1;
        const effects = [0, ...this.results.effects.map(e => e.mean)];

        // Get variance-covariance matrix (reference treatment has 0 variance)
        const varCov = this.results.varCov;

        // Build full variance-covariance matrix including reference
        // Reference (index 0) has 0 variance and 0 covariance with others
        const fullVarCov = Array(nTreatments).fill(null).map(() =>
            Array(nTreatments).fill(0)
        );

        if (varCov && varCov.length > 0) {
            for (let i = 0; i < nParams; i++) {
                for (let j = 0; j < nParams; j++) {
                    // Offset by 1 since reference is at index 0
                    fullVarCov[i + 1][j + 1] = varCov[i][j];
                }
            }
        } else {
            // Fallback: use diagonal (independence assumption)
            const ses = [0, ...this.results.effects.map(e => e.se || 0.1)];
            for (let i = 0; i < nTreatments; i++) {
                fullVarCov[i][i] = ses[i] ** 2;
            }
        }

        const pScores = [];

        for (let i = 0; i < nTreatments; i++) {
            let sumP = 0;

            for (let j = 0; j < nTreatments; j++) {
                if (i !== j) {
                    const diff = sign * (effects[i] - effects[j]);

                    // Var(θ_i - θ_j) = Var(θ_i) + Var(θ_j) - 2*Cov(θ_i, θ_j)
                    // Reference: Rücker & Schwarzer (2015), Biometrical Journal
                    const varDiff = fullVarCov[i][i] + fullVarCov[j][j]
                                  - 2 * fullVarCov[i][j];
                    // An arbitrary variance floor changes ranks for precise
                    // data. Use the fitted covariance, with its zero-variance
                    // limit only for a genuinely deterministic comparison.
                    sumP += varDiff > 0 ? this.normalCDF(diff / Math.sqrt(varDiff))
                        : (diff === 0 ? 0.5 : (diff > 0 ? 1 : 0));
                }
            }

            const pScore = sumP / (nTreatments - 1) * 100;

            pScores.push({
                treatment: this.treatments[i],
                pScore: pScore,
                sucra: pScore,  // P-score is frequentist analog of SUCRA
                meanRank: nTreatments - pScore / 100 * (nTreatments - 1)
            });
        }

        return pScores.sort((a, b) => b.pScore - a.pScore);
    }

    /**
     * Generate league table of all pairwise comparisons
     */
    generateLeagueTable() {
        const nTreatments = this.treatments.length;
        const table = Array(nTreatments).fill(null).map(() =>
            Array(nTreatments).fill(null)
        );

        // Get all treatment effects (vs reference)
        const effects = { [this.treatments[0]]: { mean: 0, ci_lower: 0, ci_upper: 0 } };
        for (const e of this.results.effects) {
            effects[e.treatment] = {
                mean: e.mean,
                ci_lower: e.ci_lower,
                ci_upper: e.ci_upper
            };
        }

        // Calculate all pairwise comparisons
        for (let i = 0; i < nTreatments; i++) {
            for (let j = 0; j < nTreatments; j++) {
                if (i === j) {
                    table[i][j] = { treatment: this.treatments[i], isSelf: true };
                } else {
                    // Effect of treatment[j] vs treatment[i]
                    const diff = effects[this.treatments[j]].mean - effects[this.treatments[i]].mean;

                    // Calculate SE using proper covariance structure
                    // Var(j-i) = Var(j-ref) + Var(i-ref) - 2*Cov(j-ref, i-ref)
                    // Reference: Salanti et al. (2011), Annals of Internal Medicine
                    let seDiff;
                    if (this.results.varCov && i !== 0 && j !== 0) {
                        // Both treatments compared to reference - use covariance
                        const varI = this.results.varCov[i - 1][i - 1];
                        const varJ = this.results.varCov[j - 1][j - 1];
                        const covIJ = this.results.varCov[i - 1][j - 1];
                        seDiff = Math.sqrt(varI + varJ - 2 * covIJ);
                    } else if (this.results.varCov && (i === 0 || j === 0)) {
                        // One treatment is reference - SE is just the non-reference treatment's SE
                        const idx = i === 0 ? j - 1 : i - 1;
                        seDiff = Math.sqrt(this.results.varCov[idx][idx]);
                    } else {
                        // Bayesian or no covariance - use posterior samples or approximate
                        const seI = (effects[this.treatments[i]].ci_upper - effects[this.treatments[i]].ci_lower) / (2 * this.normalQuantile(0.975));
                        const seJ = (effects[this.treatments[j]].ci_upper - effects[this.treatments[j]].ci_lower) / (2 * this.normalQuantile(0.975));
                        // For Bayesian, use conservative independence assumption
                        // Better: compute from posterior samples if available
                        if (this.results.samples && i !== 0 && j !== 0) {
                            // Calculate difference directly from posterior samples
                            const samplesI = this.results.samples.d[i - 1];
                            const samplesJ = this.results.samples.d[j - 1];
                            const diffSamples = samplesI.map((v, k) => samplesJ[k] - v);
                            const meanDiff = diffSamples.reduce((a, b) => a + b, 0) / diffSamples.length;
                            const varDiff = diffSamples.reduce((s, x) => s + (x - meanDiff) ** 2, 0) / (diffSamples.length - 1);
                            seDiff = Math.sqrt(varDiff);
                        } else {
                            seDiff = Math.sqrt(seI**2 + seJ**2);
                        }
                    }

                    table[i][j] = {
                        comparison: `${this.treatments[j]} vs ${this.treatments[i]}`,
                        effect: diff,
                        effectExponentiated: Math.exp(diff),  // OR or HR
                        ci_lower: diff - this.normalQuantile(0.975) * seDiff,
                        ci_upper: diff + this.normalQuantile(0.975) * seDiff,
                        significant: (diff - this.normalQuantile(0.975) * seDiff > 0) || (diff + this.normalQuantile(0.975) * seDiff < 0)
                    };
                }
            }
        }

        return {
            treatments: this.treatments,
            table,
            format: this.outcomeType === 'binary' ? 'logOR' :
                    this.outcomeType === 'hr' ? 'logHR' : 'SMD'
        };
    }

    /**
     * Check consistency: node-splitting by back-calculation, and the global design-by-treatment test.
     *
     * Node-splitting (Koenig et al. 2013; Dias et al. 2010; netmeta::netsplit): for a comparison with direct
     * evidence, the network estimate is the precision-weighted mean of the direct and the indirect one, so
     *   1/Var(indirect) = 1/Var(network) - 1/Var(direct)
     *   indirect        = Var(indirect) * (network/Var(network) - direct/Var(direct))
     * and, the two being independent, Var(direct - indirect) = Var(direct) + Var(indirect). Every pair of arms of a
     * multi-arm study is direct evidence. "A vs B" is the effect of B against A, whichever arm a study lists first.
     * A comparison without indirect evidence cannot be tested: indirect, difference and pValue are null.
     *
     * Global test (Higgins et al. 2012; netmeta decomp.design): the residual sum of squares of the consistency model
     * minus that of the model with separate effects for each design (set of treatments compared).
     *
     * The network is refitted here by generalised least squares: using the fitted model's tau squared (zero for a common-effect fit).
     *
     * Until 2026-12-26 "indirect" was the network estimate, direct effects ignored the order of a study's arms, and
     * the global test assumed a correlation of 0.5 between comparisons sharing a treatment.
     */
    async checkConsistency() {
        const tau2 = this.results.model === 'random' || (this.results.method === 'bayesian' && this.options.model !== 'fixed') ? (this.results.tauSquared || 0) : 0;
        const nParams = this.treatments.length - 1;

        // One block per study: its contrasts, their covariance (random effects of a multi-arm study correlate 0.5)
        const byStudy = new Map();
        for (const c of this.contrasts) {
            if (!byStudy.has(c.study)) byStudy.set(c.study, []);
            byStudy.get(c.study).push(c);
        }
        const blocks = [...byStudy.entries()].map(([study, list]) => {
            const multi = this.contrastCovariances && this.contrastCovariances.get(study);
            const S = list.map((c, a) => list.map((_, b) => (a === b ? c.variance + tau2
                : (multi ? multi.covarianceMatrix[a][b] : 0) + tau2 / 2)));
            const design = [...new Set(list.flatMap(c => [c.treatment1, c.treatment2]))].sort();
            // 1/S for a two-arm study, as in the main fit: invertMatrix refuses a variance below 1e-10
            const W = S.length === 1 ? [[1 / S[0][0]]] : this.invertMatrix(S);
            return { list, S, W, y: list.map(c => c.effect), design };
        });

        // Generalised least squares of a set of blocks on basic parameters against treatments[0] of `trts`
        const gls = (set, trts) => {
            const p = trts.length - 1;
            const A = Array.from({ length: p }, () => new Array(p).fill(0));
            const h = new Array(p).fill(0);
            let yWy = 0;
            for (const { list, W, y } of set) {
                const X = list.map(c => trts.slice(1).map(t => (t === c.treatment2 ? 1 : 0) - (t === c.treatment1 ? 1 : 0)));
                for (let k = 0; k < y.length; k++) for (let m = 0; m < y.length; m++) {
                    yWy += y[k] * W[k][m] * y[m];
                    for (let i = 0; i < p; i++) {
                        h[i] += X[k][i] * W[k][m] * y[m];
                        for (let j = 0; j < p; j++) A[i][j] += X[k][i] * W[k][m] * X[m][j];
                    }
                }
            }
            const V = this.invertMatrix(A);
            const d = V.map(row => row.reduce((s, v, j) => s + v * h[j], 0));
            return { d, V, rss: yWy - d.reduce((s, v, j) => s + v * h[j], 0) };
        };
        const net = gls(blocks, this.treatments);

        // Direct evidence: every pair of arms of every study, oriented to the alphabetical order of the pair
        const direct = new Map();
        const addDirect = (t1, t2, effect, variance) => {
            if (t1 === t2) return; // two arms of one study with the same treatment
            const swap = t1 > t2;
            const key = JSON.stringify(swap ? [t2, t1] : [t1, t2]);
            if (!direct.has(key)) direct.set(key, { w: 0, wy: 0 });
            const e = direct.get(key);
            e.w += 1 / variance;
            e.wy += (swap ? -effect : effect) / variance;
        };
        for (const { list, S } of blocks) {
            list.forEach((c, a) => {
                addDirect(c.treatment1, c.treatment2, c.effect, S[a][a]);
                for (let b = a + 1; b < list.length; b++) {
                    addDirect(c.treatment2, list[b].treatment2, list[b].effect - c.effect, S[a][a] + S[b][b] - 2 * S[a][b]);
                }
            });
        }

        const results = [];
        for (const [key, e] of direct) {
            const [t1, t2] = JSON.parse(key);
            const directEffect = e.wy / e.w;
            const directVar = 1 / e.w;

            const c = this.treatments.slice(1).map(t => (t === t2 ? 1 : 0) - (t === t1 ? 1 : 0));
            const nmaEffect = c.reduce((s, v, i) => s + v * net.d[i], 0);
            const nmaVar = c.reduce((s, v, i) => s + v * c.reduce((r, u, j) => r + net.V[i][j] * u, 0), 0);

            const row = {
                comparison: `${t1} vs ${t2}`,
                direct: { effect: directEffect, se: Math.sqrt(directVar) },
                indirect: null, difference: null, seDifference: null, z: null, pValue: null, inconsistent: false
            };
            // Share of the network precision that is not direct; zero (up to rounding) without indirect evidence
            const indirectPrecision = 1 / nmaVar - e.w;
            if (indirectPrecision * nmaVar > 1e-8) {
                const indirectVar = 1 / indirectPrecision;
                const indirectEffect = indirectVar * (nmaEffect / nmaVar - directEffect * e.w);
                row.indirect = { effect: indirectEffect, se: Math.sqrt(indirectVar) };
                row.difference = directEffect - indirectEffect;
                row.seDifference = Math.sqrt(directVar + indirectVar);
                row.z = row.difference / row.seDifference;
                row.pValue = 2 * AlmTail.pnormUpper(Math.abs(row.z));
                row.inconsistent = row.pValue < 0.05;
            }
            results.push(row);
        }

        // Global design-by-treatment test
        const designs = new Map();
        for (const b of blocks) {
            const key = JSON.stringify(b.design);
            if (!designs.has(key)) designs.set(key, []);
            designs.get(key).push(b);
        }
        let withinRss = 0, designParams = 0;
        for (const set of designs.values()) {
            withinRss += gls(set, set[0].design).rss;
            designParams += set[0].design.length - 1;
        }
        const df = designParams - nParams;
        const Q = df > 0 ? Math.max(0, net.rss - withinRss) : 0;
        const pValue = df > 0 ? AlmTail.pchisqUpper(Q, df) : 1;

        return {
            nodeSplitting: results,
            globalTest: {
                Q,
                df,
                pValue,
                hasInconsistency: pValue < 0.05,
                method: df > 0 ? 'design-by-treatment' : 'none',
                note: df > 0 ? 'Design-by-treatment interaction test (Higgins et al. 2012)'
                    : 'No closed loop of different designs: inconsistency cannot be tested'
            }
        };
    }

    /**
     * Calculate heterogeneity statistics
     */
    calculateHeterogeneity() {
        const tau = this.results.tau;
        const tauSq = this.results.tauSquared;
        const I2 = this.results.I2;

        // H² = I²/(1-I²)
        const H2 = I2 < 100 ? I2 / (100 - I2) : Infinity;

        // Prediction interval for a new study effect
        // Reference: Higgins et al. (2009), IntHout et al. (2016)
        // Should use t(k-2) distribution, not z, for proper coverage
        const avgEffect = this.results.effects.reduce((s, e) => s + e.mean, 0) / this.results.effects.length;
        const avgSE = this.results.effects.reduce((s, e) => s + (e.se ?? e.sd ?? 0), 0) / this.results.effects.length;
        const predictionSE = Math.sqrt(avgSE**2 + tauSq);

        // Number of comparisons for df
        const k = this.results.effects.length;
        const df = Math.max(1, k - 2);
        // t-quantile for 95% prediction interval
        const tCrit = this.tQuantile(0.975, df);

        return {
            tau: typeof tau === 'object' ? tau.mean : tau,
            tauSquared: tauSq,
            tauCI: typeof tau === 'object' ? [tau.ci_lower, tau.ci_upper] : null,
            I2: I2,
            H2: H2,
            Q: this.results.Q,
            pValueQ: this.results.pValueQ,
            predictionInterval: {
                lower: avgEffect - tCrit * predictionSE,
                upper: avgEffect + tCrit * predictionSE,
                df: df,
                method: 't-distribution'
            },
            interpretation: this.interpretHeterogeneity(I2)
        };
    }

    /**
     * Interpret heterogeneity level
     */
    interpretHeterogeneity(I2) {
        if (I2 < 25) return 'Low heterogeneity';
        if (I2 < 50) return 'Moderate heterogeneity';
        if (I2 < 75) return 'Substantial heterogeneity';
        return 'Considerable heterogeneity';
    }

    /**
     * Analyze network geometry
     */
    analyzeNetworkGeometry() {
        const nTreatments = this.treatments.length;
        const nEdges = this.network.edges.length;
        const nStudies = this.studies.length;

        // Maximum possible edges
        const maxEdges = nTreatments * (nTreatments - 1) / 2;

        // Network density
        const density = nEdges / maxEdges;

        // Average degree
        const degrees = this.treatments.map(t =>
            this.network.edges.filter(e => e.treatment1 === t || e.treatment2 === t).length
        );
        const avgDegree = degrees.reduce((a, b) => a + b, 0) / nTreatments;

        // Find bridges (edges whose removal disconnects the network)
        const bridges = this.findBridges();

        return {
            nTreatments,
            nEdges,
            nStudies,
            nContrasts: this.contrasts.length,
            density,
            avgDegree,
            minDegree: Math.min(...degrees),
            maxDegree: Math.max(...degrees),
            isConnected: this.network.isConnected,
            bridges,
            hasBridges: bridges.length > 0,
            networkType: this.classifyNetwork()
        };
    }

    /**
     * Find bridge edges in the network
     */
    findBridges() {
        const bridges = [];
        const adjMatrix = this.network.adjacencyMatrix;
        const n = adjMatrix.length;

        // Try removing each edge and check connectivity
        for (const edge of this.network.edges) {
            const i = this.treatments.indexOf(edge.treatment1);
            const j = this.treatments.indexOf(edge.treatment2);

            // Temporarily remove edge
            const temp = adjMatrix[i][j];
            adjMatrix[i][j] = 0;
            adjMatrix[j][i] = 0;

            if (!this.checkConnectivity(adjMatrix)) {
                bridges.push(edge);
            }

            // Restore edge
            adjMatrix[i][j] = temp;
            adjMatrix[j][i] = temp;
        }

        return bridges;
    }

    /**
     * Classify network structure
     */
    classifyNetwork() {
        const nTreatments = this.treatments.length;
        const nEdges = this.network.edges.length;
        const maxEdges = nTreatments * (nTreatments - 1) / 2;

        if (nEdges === maxEdges) return 'Complete (all treatments compared)';
        if (nEdges === nTreatments - 1) return 'Star (hub-and-spoke)';
        if (nEdges === nTreatments) return 'Ring';
        if (nEdges < nTreatments) return 'Sparse';
        return 'Partial';
    }

    /**
     * Standard normal CDF
     */
    normalCDF(z) {
        // Exact to double precision when the shared tail library is loaded (the page loads it before the
        // engines); the polynomial below is accurate to about 1e-7 only.
        if (typeof AlmTail !== 'undefined' && AlmTail && typeof AlmTail.pnormUpper === 'function') return AlmTail.pnormUpper(-z);
        const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
        const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;

        const sign = z < 0 ? -1 : 1;
        z = Math.abs(z) / Math.sqrt(2);
        const t = 1 / (1 + p * z);
        const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-z * z);
        return 0.5 * (1 + sign * y);
    }

    /**
     * t-distribution quantile function
     * Uses approximation for numerical stability
     */
    tQuantile(p, df) {
        if (df <= 0) return NaN;
        if (p <= 0) return -Infinity;
        if (p >= 1) return Infinity;
        if (p === 0.5) return 0;

        // For large df, use normal approximation
        if (df > 1000) {
            return this.normalQuantile(p);
        }

        // Newton-Raphson iteration starting from normal quantile
        let x = this.normalQuantile(p);

        for (let iter = 0; iter < 20; iter++) {
            const cdf = this.tCDF(x, df);
            const pdf = this.tPDF(x, df);
            if (Math.abs(pdf) < 1e-15) break;

            const delta = (cdf - p) / pdf;
            x -= delta;

            if (Math.abs(delta) < 1e-10) break;
        }

        return x;
    }

    /**
     * t-distribution CDF
     */
    tCDF(x, df) {
        const t2 = x * x;
        const p = df / (df + t2);

        if (x >= 0) {
            return 1 - 0.5 * this.regularizedBeta(p, df / 2, 0.5);
        } else {
            return 0.5 * this.regularizedBeta(p, df / 2, 0.5);
        }
    }

    /**
     * t-distribution PDF
     */
    tPDF(x, df) {
        const coeff = Math.exp(this.logGamma((df + 1) / 2) - this.logGamma(df / 2));
        return coeff / (Math.sqrt(df * Math.PI) * Math.pow(1 + x * x / df, (df + 1) / 2));
    }

    /**
     * Normal quantile (inverse CDF)
     */
    normalQuantile(p) {
        if (p <= 0) return -Infinity;
        if (p >= 1) return Infinity;

        // Rational approximation for central region
        const a = [
            -3.969683028665376e+01, 2.209460984245205e+02,
            -2.759285104469687e+02, 1.383577518672690e+02,
            -3.066479806614716e+01, 2.506628277459239e+00
        ];
        const b = [
            -5.447609879822406e+01, 1.615858368580409e+02,
            -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01
        ];
        const c = [
            -7.784894002430293e-03, -3.223964580411365e-01,
            -2.400758277161838e+00, -2.549732539343734e+00,
            4.374664141464968e+00, 2.938163982698783e+00
        ];
        const d = [
            7.784695709041462e-03, 3.224671290700398e-01,
            2.445134137142996e+00, 3.754408661907416e+00
        ];

        const pLow = 0.02425;
        const pHigh = 1 - pLow;

        let q, r;

        if (p < pLow) {
            q = Math.sqrt(-2 * Math.log(p));
            return (((((c[0]*q + c[1])*q + c[2])*q + c[3])*q + c[4])*q + c[5]) /
                   ((((d[0]*q + d[1])*q + d[2])*q + d[3])*q + 1);
        } else if (p <= pHigh) {
            q = p - 0.5;
            r = q * q;
            return (((((a[0]*r + a[1])*r + a[2])*r + a[3])*r + a[4])*r + a[5])*q /
                   (((((b[0]*r + b[1])*r + b[2])*r + b[3])*r + b[4])*r + 1);
        } else {
            q = Math.sqrt(-2 * Math.log(1 - p));
            return -(((((c[0]*q + c[1])*q + c[2])*q + c[3])*q + c[4])*q + c[5]) /
                    ((((d[0]*q + d[1])*q + d[2])*q + d[3])*q + 1);
        }
    }

    /**
     * Regularized incomplete beta function
     */
    regularizedBeta(x, a, b) {
        if (x <= 0) return 0;
        if (x >= 1) return 1;

        // Use continued fraction for numerical stability
        const bt = Math.exp(
            this.logGamma(a + b) - this.logGamma(a) - this.logGamma(b) +
            a * Math.log(x) + b * Math.log(1 - x)
        );

        if (x < (a + 1) / (a + b + 2)) {
            return bt * this.betaCF(x, a, b) / a;
        } else {
            return 1 - bt * this.betaCF(1 - x, b, a) / b;
        }
    }

    /**
     * Continued fraction for incomplete beta
     */
    betaCF(x, a, b) {
        const FPMIN = 1e-30;
        const EPS = 1e-10;
        const ITMAX = 200;

        const qab = a + b;
        const qap = a + 1;
        const qam = a - 1;

        let c = 1;
        let d = 1 - qab * x / qap;
        if (Math.abs(d) < FPMIN) d = FPMIN;
        d = 1 / d;
        let h = d;

        for (let m = 1; m <= ITMAX; m++) {
            const m2 = 2 * m;

            // Even step
            let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
            d = 1 + aa * d;
            if (Math.abs(d) < FPMIN) d = FPMIN;
            c = 1 + aa / c;
            if (Math.abs(c) < FPMIN) c = FPMIN;
            d = 1 / d;
            h *= d * c;

            // Odd step
            aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
            d = 1 + aa * d;
            if (Math.abs(d) < FPMIN) d = FPMIN;
            c = 1 + aa / c;
            if (Math.abs(c) < FPMIN) c = FPMIN;
            d = 1 / d;
            const delta = d * c;
            h *= delta;

            if (Math.abs(delta - 1) < EPS) break;
        }

        return h;
    }

    /**
     * Chi-squared CDF
     */
    chiSquaredCDF(x, df) {
        if (x <= 0) return 0;
        return this.regularizedGammaP(df / 2, x / 2);
    }

    /**
     * Regularized incomplete gamma P(a, x)
     */
    regularizedGammaP(a, x) {
        if (x < 0 || a <= 0) return 0;
        if (x === 0) return 0;

        if (x < a + 1) {
            let sum = 1 / a;
            let term = 1 / a;
            for (let n = 1; n < 100; n++) {
                term *= x / (a + n);
                sum += term;
                if (Math.abs(term) < 1e-10) break;
            }
            return sum * Math.exp(-x + a * Math.log(x) - this.logGamma(a));
        } else {
            return 1 - this.regularizedGammaQ(a, x);
        }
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
     * Generate comparison-adjusted funnel plot data
     */
    generateFunnelPlot() {
        const data = [];

        for (const contrast of this.contrasts) {
            // Get expected effect from NMA
            const idx1 = this.treatments.indexOf(contrast.treatment1);
            const idx2 = this.treatments.indexOf(contrast.treatment2);

            let expectedEffect;
            if (idx1 === 0) {
                expectedEffect = this.results.effects.find(e => e.treatment === contrast.treatment2)?.mean ?? 0;
            } else if (idx2 === 0) {
                expectedEffect = -(this.results.effects.find(e => e.treatment === contrast.treatment1)?.mean ?? 0);
            } else {
                const d1 = this.results.effects.find(e => e.treatment === contrast.treatment1)?.mean ?? 0;
                const d2 = this.results.effects.find(e => e.treatment === contrast.treatment2)?.mean ?? 0;
                expectedEffect = d2 - d1;
            }

            // Comparison-adjusted: observed - expected
            const adjustedEffect = contrast.effect - expectedEffect;

            data.push({
                study: contrast.study,
                comparison: `${contrast.treatment1} vs ${contrast.treatment2}`,
                effect: contrast.effect,
                adjustedEffect: adjustedEffect,
                se: contrast.se,
                invSE: 1 / contrast.se,
                expectedEffect: expectedEffect
            });
        }

        return {
            data,
            reference: 0,  // Centered at expected effect
            confidenceBands: [
                { level: 0.95, z: this.normalQuantile(0.975) },
                { level: 0.99, z: this.normalQuantile(0.995) }
            ]
        };
    }
}

// Export for browser and Node.js
if (typeof window !== 'undefined') {
    window.NetworkMetaAnalysis = NetworkMetaAnalysis;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { NetworkMetaAnalysis };
}
