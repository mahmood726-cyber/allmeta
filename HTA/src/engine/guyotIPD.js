/**
 * Guyot IPD Reconstruction Engine
 *
 * Reconstructs individual patient data (IPD) from published Kaplan-Meier curves
 * and at-risk tables, following the algorithm of Guyot et al. (2012).
 *
 * Features:
 * - Single-arm and two-arm IPD reconstruction
 * - Validation of reconstructed vs original KM
 * - Parametric model fitting to reconstructed IPD
 * - Deterministic (seeded PRNG) output
 *
 * Reference:
 * - Guyot P, Ades AE, Ouwens MJNM, Welton NJ (2012)
 *   "Enhanced secondary analysis of survival data: reconstructing the data
 *   from published Kaplan-Meier survival curves."
 *   BMC Medical Research Methodology, 12:9. https://doi.org/10.1186/1471-2288-12-9
 *
 * The reconstruction is written from the equations of that paper (numbers in the comments below).
 *
 * Known difference from R IPDfromKM 0.1.10: equation 6 can round to minus one event on a flat piece of the
 * curve. IPDfromKM keeps the negative number, so without a risk table it can return more events than patients
 * (20 for 19 patients on the curve 1, 0.5, 0.5, 0). Here the number of events at a point is never negative.
 */

'use strict';

// Upper-tail probabilities (shared/upper-tail.js): index.html loads it before the engines; under Node it is required here.
if (typeof globalThis !== 'undefined' && !globalThis.AlmTail && typeof require === 'function') {
    globalThis.AlmTail = require('../../../shared/upper-tail.js');
}

class GuyotIPDEngine {
    constructor() {
        this.EPSILON = 1e-15;
    }

    // ─── Seeded PRNG (xoshiro128**) ────────────────────────────────────

    /**
     * Create a seeded PRNG for deterministic output
     */
    _createRNG(seed) {
        // Simple seed expansion via splitmix32
        let s = seed >>> 0;
        function splitmix32() {
            s = (s + 0x9e3779b9) >>> 0;
            let z = s;
            z = (z ^ (z >>> 16)) >>> 0;
            z = Math.imul(z, 0x85ebca6b);
            z = (z ^ (z >>> 13)) >>> 0;
            z = Math.imul(z, 0xc2b2ae35);
            z = (z ^ (z >>> 16)) >>> 0;
            return z;
        }

        let a = splitmix32(), b = splitmix32(), c = splitmix32(), d = splitmix32();

        return function xoshiro128ss() {
            const t = (b * 5) >>> 0;
            const result = (((t << 7) | (t >>> 25)) * 9) >>> 0;
            const u = (b << 9) >>> 0;
            c ^= a; d ^= b; b ^= c; a ^= d;
            c ^= u;
            d = ((d << 11) | (d >>> 21)) >>> 0;
            return result / 4294967296;
        };
    }

    // ─── Core Reconstruction ───────────────────────────────────────────

    /**
     * Reconstruct IPD from published KM curve and at-risk table
     *
     * @param {Array} kmPoints - [{time, survival}, ...] ordered by time
     * @param {Array} nRisk - [{time, nRisk}, ...] at-risk numbers
     * @param {number} totalN - total number of patients
     * @param {Object} options - {seed, method, arm}
     * @returns {Object} reconstructed IPD + validation
     */
    reconstruct(kmPoints, nRisk, totalN, options = {}) {
        const {
            seed = 12345,
            method = 'guyot',
            arm = 'treatment'
        } = options;

        if (!kmPoints || kmPoints.length < 2) {
            throw new Error('At least 2 KM points required');
        }
        if (totalN < 1) {
            throw new Error('totalN must be >= 1');
        }

        // Sort KM points by time
        const km = [...kmPoints].sort((a, b) => a.time - b.time);

        // Ensure starts at time 0 with survival 1
        if (km[0].time > 0) {
            km.unshift({ time: 0, survival: 1.0 });
        }

        // The result is deterministic: the seed is accepted for compatibility and not used.
        const ipd = this._patients(this._solveSegments(this._readCurve(km), nRisk, totalN), arm);

        // Reconstruct KM from IPD for validation
        const reconstructedKM = this._kaplanMeierFromIPD(ipd);

        // Validation metrics
        const validation = this.validateReconstruction(km, ipd);

        // Median survival
        const medianSurvival = this._computeMedian(reconstructedKM);

        return {
            ipd,
            nPatients: ipd.length,
            nEvents: ipd.filter(p => p.event === 1).length,
            nCensored: ipd.filter(p => p.event === 0).length,
            medianSurvival,
            kaplanMeier: reconstructedKM,
            validation
        };
    }

    /**
     * Digitised curve -> points {t, s}. Survival never rises, and a vertical drop read more than once is
     * kept as its top and its bottom. The curve starts at (0, 1), the paper's convention for the first point.
     */
    _readCurve(km) {
        const byTime = new Map();
        let s = Infinity;
        for (const p of km) {
            s = Math.min(s, p.survival);
            if (p.time < 0 || s < 0 || s > 1) continue;
            const drop = byTime.get(p.time);
            if (drop) drop.bottom = s; else byTime.set(p.time, { top: s, bottom: s });
        }
        const points = [];
        for (const [t, { top, bottom }] of byTime) {
            points.push({ t, s: top });
            if (bottom < top) points.push({ t, s: bottom });
        }
        if (!points.length || points[0].t !== 0 || points[0].s !== 1) points.unshift({ t: 0, s: 1 });
        return points;
    }

    /** The curve cut at the times of the numbers at risk: [{start, atRisk, points}], empty parts left out. */
    _segments(points, nRisk, totalN) {
        const table = [...(nRisk || [])].sort((a, b) => a.time - b.time).map(r => ({ start: r.time, atRisk: r.nRisk, points: [] }));
        if (!table.length || table[0].start > 0) table.unshift({ start: 0, atRisk: totalN, points: [] });
        while (table.length > 1 && table[table.length - 1].atRisk === 0 && table[table.length - 2].atRisk === 0) table.pop();
        for (const p of points) {
            let k = table.length - 1;
            while (k > 0 && p.t < table[k].start) k--;
            table[k].points.push(p);
        }
        // Patients known to be at risk after the last point of the curve cannot have been censored before it.
        const beyond = table[table.length - 1].points.length ? 0 : Math.min(...table.map(r => r.atRisk));
        return { segments: table.filter(r => r.points.length), beyond };
    }

    /** Steps 2 and 3: censoring times spread evenly (eq. 4, 5), then events and numbers at risk (eq. 6, 7). */
    _walk(points, after, atRisk, fitted, censored, first) {
        const from = points[0].t, width = points[points.length - 1].t - from;
        const times = [];
        if (censored > 0) for (let c = 1; c === 1 || c <= censored; c++) times.push(from + c * width / (censored + 1));
        const rows = [];
        let n = atRisk, used = 0;
        points.forEach((p, i) => {
            const until = i + 1 < points.length ? points[i + 1].t : after;
            const before = used;
            while (used < times.length && times[used] < until) used++;
            let lost = used - before;
            const events = first && i === 0 || fitted === 0 ? 0 : Math.max(0, this._roundHalfEven(n * (1 - p.s / fitted)));
            if (events) fitted *= 1 - events / n;
            const left = n - events - lost;
            rows.push({ t: p.t, events, lost: left < 0 ? n - events : lost });
            n = Math.max(0, left);
        });
        return { rows, left: n, fitted, censored: times.length };
    }

    /** Steps 1 to 6 for every segment; returns the points with their events and censored, and who is left. */
    _solveSegments(points, nRisk, totalN) {
        const { segments, beyond } = this._segments(points, nRisk, totalN);
        const rows = [], censoredSoFar = [];
        let n = segments[0].atRisk, fitted = 1, left = n;
        segments.forEach((seg, i) => {
            const next = segments[i + 1], walk = c => this._walk(seg.points, next ? next.points[0].t : Infinity, n, fitted, c, i === 0);
            let result;
            if (next) {
                // Step 1 (eq. 3): censored = expected at risk without censoring - published at risk.
                const s0 = seg.points[0].s;
                let censored = this._roundHalfEven((s0 > 0 ? n * next.points[0].s / s0 : 0) - next.atRisk);
                // Step 4 (eq. 8): correct the number censored until the published number at risk is met, or
                // until no censoring, or no survivor beyond the published number, is left to correct with.
                for (let round = 0; round < 10000; round++) {
                    result = walk(censored);
                    const excess = result.left - next.atRisk;
                    censored = result.censored + excess;
                    if (excess === 0 || (excess > 0 ? censored > n - next.atRisk : censored <= 0)) break;
                }
                censoredSoFar.push(censored);
            } else {
                // Step 6: the earlier censoring rate goes on, up to the number still at risk. The rate is the
                // mean of the earlier segments per length of the last one, the choice of R IPDfromKM (the paper
                // takes the total over all elapsed time). Without numbers at risk nobody is censored ("neither" case).
                let censored = 0;
                if (i > 0) {
                    const mean = censoredSoFar.reduce((a, c) => a + c / i, 0);
                    const end = seg.points[seg.points.length - 1].t;
                    censored = Math.min(mean * (end - seg.start) / (seg.start - segments[i - 1].start), n - beyond);
                }
                result = walk(censored);
            }
            rows.push(...result.rows);
            fitted = result.fitted;
            n = left = result.left;
        });
        return { rows, left };
    }

    /** One record per patient: events at the curve point, censoring half-way to the next point, the rest at the end. */
    _patients({ rows, left }, arm) {
        const ipd = [], add = (count, time, event) => { for (let i = 0; i < count; i++) ipd.push({ id: 0, time, event, arm }); };
        rows.forEach((r, i) => {
            add(r.events, r.t, 1);
            add(r.lost, i + 1 < rows.length ? (r.t + rows[i + 1].t) / 2 : r.t, 0);
        });
        add(left, rows[rows.length - 1].t, 0);
        ipd.sort((a, b) => a.time - b.time || b.event - a.event);
        ipd.forEach((p, i) => { p.id = i + 1; });
        return ipd;
    }

    /** Nearest integer, halves to the even one, as R's round(). */
    _roundHalfEven(x) {
        const r = Math.round(x);
        return r - x === 0.5 && r % 2 !== 0 ? r - 1 : r;
    }

    // ─── KM from IPD ───────────────────────────────────────────────────

    /**
     * Compute Kaplan-Meier from IPD
     */
    _kaplanMeierFromIPD(ipd) {
        const sorted = [...ipd].sort((a, b) => a.time - b.time);
        const n = sorted.length;
        const km = [];
        let nAtRisk = n;
        let survival = 1.0;

        km.push({ time: 0, survival: 1.0, nRisk: n, nEvent: 0, nCensor: 0 });

        let i = 0;
        while (i < n) {
            const t = sorted[i].time;
            let events = 0;
            let censored = 0;

            while (i < n && sorted[i].time === t) {
                if (sorted[i].event === 1) events++;
                else censored++;
                i++;
            }

            if (events > 0) {
                survival *= (1 - events / nAtRisk);
                km.push({ time: t, survival, nRisk: nAtRisk, nEvent: events, nCensor: censored });
            }

            nAtRisk -= (events + censored);
        }

        return km;
    }

    /**
     * Compute median survival from KM curve
     */
    _computeMedian(km) {
        for (let i = 1; i < km.length; i++) {
            if (km[i].survival <= 0.5) {
                if (km[i - 1].survival > 0.5) {
                    // Linear interpolation
                    const frac = (km[i - 1].survival - 0.5) /
                        (km[i - 1].survival - km[i].survival + this.EPSILON);
                    return km[i - 1].time + frac * (km[i].time - km[i - 1].time);
                }
                return km[i].time;
            }
        }
        return null; // Median not reached
    }

    // ─── Two-Arm Reconstruction ────────────────────────────────────────

    /**
     * Reconstruct IPD for two-arm study
     *
     * @param {Array} treatmentKM - treatment arm KM points
     * @param {Array} controlKM - control arm KM points
     * @param {number} treatmentN - treatment arm total N
     * @param {number} controlN - control arm total N
     * @param {Object} nRisk - {treatment: [...], control: [...]}
     * @param {Object} options
     * @returns {Object} combined IPD with arm labels
     */
    reconstructTwoArm(treatmentKM, controlKM, treatmentN, controlN, nRisk = {}, options = {}) {
        const seed = options.seed || 12345;

        const treatmentIPD = this.reconstruct(treatmentKM,
            nRisk.treatment || [], treatmentN,
            { ...options, seed, arm: 'treatment' });

        const controlIPD = this.reconstruct(controlKM,
            nRisk.control || [], controlN,
            { ...options, seed: seed + 1000, arm: 'control' });

        // Combine
        const combinedIPD = [
            ...treatmentIPD.ipd,
            ...controlIPD.ipd
        ];

        // Re-assign sequential IDs
        combinedIPD.forEach((p, i) => { p.id = i + 1; });

        return {
            ipd: combinedIPD,
            nPatients: combinedIPD.length,
            treatment: {
                nPatients: treatmentIPD.nPatients,
                nEvents: treatmentIPD.nEvents,
                nCensored: treatmentIPD.nCensored,
                medianSurvival: treatmentIPD.medianSurvival,
                validation: treatmentIPD.validation
            },
            control: {
                nPatients: controlIPD.nPatients,
                nEvents: controlIPD.nEvents,
                nCensored: controlIPD.nCensored,
                medianSurvival: controlIPD.medianSurvival,
                validation: controlIPD.validation
            }
        };
    }

    // ─── Validation ────────────────────────────────────────────────────

    /**
     * Validate reconstructed IPD against original KM curve
     *
     * @param {Array} originalKM - [{time, survival}, ...]
     * @param {Array} reconstructedIPD - IPD array
     * @returns {Object} validation metrics
     */
    validateReconstruction(originalKM, reconstructedIPD) {
        const reconKM = Array.isArray(reconstructedIPD[0]) ? reconstructedIPD : this._kaplanMeierFromIPD(reconstructedIPD);

        let maxDeviation = 0;
        let sumSqDev = 0;
        let nCompared = 0;

        const origSorted = [...originalKM].sort((a, b) => a.time - b.time);

        for (const orig of origSorted) {
            // Find closest reconstructed time
            const reconSurv = this._interpolateKM(orig.time, reconKM);
            const dev = Math.abs(orig.survival - reconSurv);
            maxDeviation = Math.max(maxDeviation, dev);
            sumSqDev += dev * dev;
            nCompared++;
        }

        const rmse = nCompared > 0 ? Math.sqrt(sumSqDev / nCompared) : 0;

        return {
            maxDeviation,
            rmse,
            nCompared
        };
    }

    /**
     * Interpolate survival from KM at a given time
     */
    _interpolateKM(t, km) {
        if (km.length === 0) return 1;
        if (t <= km[0].time) return km[0].survival;
        if (t >= km[km.length - 1].time) return km[km.length - 1].survival;

        for (let i = 1; i < km.length; i++) {
            if (km[i].time > t) {
                // KM is a right-continuous step function: S(t) at an event time is the value after the drop
                // (this compared with >=, which returned the value before the drop)
                return km[i - 1].survival;
            }
        }
        return km[km.length - 1].survival;
    }

    // ─── Parametric Fitting ────────────────────────────────────────────

    /**
     * Fit parametric survival models to reconstructed IPD
     *
     * @param {Array} ipd - [{id, time, event}, ...]
     * @param {Array} distributions - ['weibull', 'lognormal', 'loglogistic', 'exponential']
     * @returns {Array} model fits sorted by AIC
     */
    fitSurvivalToIPD(ipd, distributions = ['weibull', 'lognormal', 'loglogistic', 'exponential']) {
        const results = [];

        for (const dist of distributions) {
            try {
                const fit = this._fitParametric(ipd, dist);
                results.push({ distribution: dist, ...fit });
            } catch (e) {
                results.push({
                    distribution: dist,
                    error: e.message,
                    aic: Infinity,
                    bic: Infinity
                });
            }
        }

        // Sort by AIC
        results.sort((a, b) => (a.aic || Infinity) - (b.aic || Infinity));

        return results;
    }

    /**
     * Fit a single parametric distribution via MLE
     */
    _fitParametric(ipd, distribution) {
        const n = ipd.length;
        const nEvents = ipd.filter(p => p.event === 1).length;
        if (nEvents === 0) throw new Error('No events to fit');

        const times = ipd.map(p => Math.max(p.time, 1e-10));
        const events = ipd.map(p => p.event);

        switch (distribution) {
            case 'exponential': {
                // MLE: lambda = nEvents / sum(times)
                const totalTime = times.reduce((a, b) => a + b, 0);
                const lambda = nEvents / totalTime;
                const logLik = nEvents * Math.log(lambda) - lambda * totalTime;
                const nPar = 1;
                return {
                    parameters: { lambda },
                    logLik,
                    aic: -2 * logLik + 2 * nPar,
                    bic: -2 * logLik + nPar * Math.log(n),
                    median: Math.log(2) / lambda
                };
            }
            case 'weibull':
            case 'lognormal':
            case 'loglogistic': {
                // Censored maximum likelihood in u = (a, log b) by damped Newton on central-difference derivatives.
                // weibull: scale = exp(a), shape = b; lognormal: mu = a, sigma = b; loglogistic: alpha = exp(a), beta = b.
                // (The log-normal and log-logistic "fits" that stood here used the event times only and ignored
                // censoring; the Weibull loop moved the shape by 0.1 x score and could stop short.)
                const upper = z => AlmTail.pnormUpper(z);   // exact upper tail
                const lt = times.map(Math.log);
                const ll = u => {
                    const a = u[0], b = Math.exp(u[1]);
                    let v = 0;
                    for (let i = 0; i < n; i++) {
                        if (distribution === 'weibull') {
                            const h = Math.exp(b * (lt[i] - a));
                            v += events[i] === 1 ? Math.log(b) - a + (b - 1) * (lt[i] - a) - h : -h;
                        } else if (distribution === 'lognormal') {
                            const z = (lt[i] - a) / b;
                            v += events[i] === 1 ? -0.5 * z * z - Math.log(b) - lt[i] - 0.5 * Math.log(2 * Math.PI) : Math.log(Math.max(upper(z), 1e-300));
                        } else {
                            const l1 = Math.log1p(Math.exp(b * (lt[i] - a)));
                            v += events[i] === 1 ? Math.log(b) - a + (b - 1) * (lt[i] - a) - 2 * l1 : -l1;
                        }
                    }
                    return Number.isFinite(v) ? v : -1e300;
                };
                const le = lt.filter((_, i) => events[i] === 1);
                let u = [le.reduce((s, v) => s + v, 0) / le.length, 0];
                let fu = ll(u);
                for (let iter = 0; iter < 200; iter++) {
                    const h = [1e-4 * (1 + Math.abs(u[0])), 1e-4 * (1 + Math.abs(u[1]))];
                    const e = (i, j) => ll([u[0] + i * h[0], u[1] + j * h[1]]);
                    const g = [(e(1, 0) - e(-1, 0)) / (2 * h[0]), (e(0, 1) - e(0, -1)) / (2 * h[1])];
                    const H00 = (e(1, 0) - 2 * fu + e(-1, 0)) / (h[0] * h[0]);
                    const H11 = (e(0, 1) - 2 * fu + e(0, -1)) / (h[1] * h[1]);
                    const H01 = (e(1, 1) - e(1, -1) - e(-1, 1) + e(-1, -1)) / (4 * h[0] * h[1]);
                    let moved = false, stepMax = 0;
                    for (let lam = 0; lam < 1e8; lam = lam === 0 ? 1e-4 : lam * 10) {
                        const A = -H00 + lam * (1 + Math.abs(H00)), D = -H11 + lam * (1 + Math.abs(H11)), B = -H01;
                        const det = A * D - B * B;
                        if (!(det > 0) || !(A > 0)) continue;
                        const s0 = (D * g[0] - B * g[1]) / det, s1 = (A * g[1] - B * g[0]) / det;
                        const cand = [u[0] + s0, u[1] + s1], fc = ll(cand);
                        if (fc >= fu - 1e-12) { u = cand; fu = fc; moved = true; stepMax = Math.max(Math.abs(s0), Math.abs(s1)); break; }
                    }
                    if (!moved || stepMax < 1e-10) break;
                }
                const a = u[0], b = Math.exp(u[1]);
                const nPar = 2;
                const parameters = distribution === 'weibull' ? { shape: b, scale: Math.exp(a) }
                    : distribution === 'lognormal' ? { mu: a, sigma: b } : { alpha: Math.exp(a), beta: b };
                return {
                    parameters,
                    logLik: fu,
                    aic: -2 * fu + 2 * nPar,
                    bic: -2 * fu + nPar * Math.log(n),
                    median: distribution === 'weibull' ? Math.exp(a) * Math.pow(Math.log(2), 1 / b) : Math.exp(a)
                };
            }
            default:
                throw new Error(`Unknown distribution: ${distribution}`);
        }
    }

    /**
     * Standard normal CDF
     */
    _normalCDF(x) {
        const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
        const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
        const sign = x < 0 ? -1 : 1;
        const t = 1.0 / (1.0 + p * Math.abs(x));
        const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x / 2);
        return 0.5 * (1.0 + sign * y);
    }
}

// Export
if (typeof window !== 'undefined') {
    window.GuyotIPDEngine = GuyotIPDEngine;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { GuyotIPDEngine };
}
