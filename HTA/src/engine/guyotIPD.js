/* SPDX-License-Identifier: GPL-2.0-only
 * Ported in part or in full from: IPDfromKM 0.1.10 (GPL-2 only).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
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
 *   BMC Medical Research Methodology, 12:9.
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

        // Guyot et al. (2012), as implemented in IPDfromKM::getIPD. The result is deterministic: the seed is
        // accepted for compatibility and no longer used.
        const ipd = this._guyot(km, nRisk, totalN, arm);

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
     * The Guyot et al. (2012) algorithm, following IPDfromKM 0.1.10 (preprocess without its outlier filter,
     * then getIPD) line by line. Arrays are 1-based to mirror the R source.
     *
     * For each interval between two numbers-at-risk, the number censored is adjusted until the reconstructed
     * number at risk at the start of the next interval equals the published one; events at each curve point
     * are d = round(n * (1 - S / S_last)); censoring times are spread evenly over the interval.
     * (What stood here took events = round(n_at_risk * (1 - S_end / S_start)) with the number at risk
     * interpolated linearly, without the adjustment loop: it was not Guyot's algorithm.)
     */
    _guyot(km, nRisk, totalN, arm) {
        // R's round(): halves go to the even integer
        const rnd = x => { const f = Math.floor(x), d = x - f; return d < 0.5 ? f : (d > 0.5 ? f + 1 : (f % 2 === 0 ? f : f + 1)); };
        // --- preprocess
        const pts = km.map(p => ({ t: p.time, s: p.survival })).sort((a, b) => a.t - b.t);
        for (let i = 1; i < pts.length; i++) if (pts[i].s > pts[i - 1].s) pts[i].s = pts[i - 1].s;
        const TT = [undefined], SS = [undefined];
        for (let i = 0; i < pts.length;) {
            let j = i, hi = -Infinity, lo = Infinity;
            while (j < pts.length && pts[j].t === pts[i].t) { hi = Math.max(hi, pts[j].s); lo = Math.min(lo, pts[j].s); j++; }
            for (const sv of (hi === lo ? [hi] : [hi, lo])) {
                if (sv >= 0 && sv <= 1 && pts[i].t >= 0) { TT.push(pts[i].t); SS.push(sv); }
            }
            i = j;
        }
        if (TT.length === 1 || TT[1] !== 0 || SS[1] !== 1) { TT.splice(1, 0, 0); SS.splice(1, 0, 1); }
        const total = TT.length - 1;
        let trisk = [0], nrisk = [totalN];
        if (nRisk && nRisk.length > 0) {
            const sorted = [...nRisk].sort((a, b) => a.time - b.time);
            trisk = sorted.map(r => r.time); nrisk = sorted.map(r => r.nRisk);
            if (trisk[0] > 0) { trisk.unshift(0); nrisk.unshift(totalN); }
            let nint = nrisk.length;
            while (nint > 1 && nrisk[nint - 1] === 0 && nrisk[nint - 2] === 0) nint--;
            trisk = trisk.slice(0, nint); nrisk = nrisk.slice(0, nint);
        }
        const lower = [undefined], upper = [undefined], tRisk = [undefined], nR = [undefined];
        let prevIv = -1;
        for (let k = 1; k <= total; k++) {
            let iv = 0;
            for (let i = 1; i < trisk.length; i++) if (TT[k] >= trisk[i]) iv = i;
            if (iv !== prevIv) { lower.push(k); upper.push(k); tRisk.push(trisk[iv]); nR.push(nrisk[iv]); prevIv = iv; }
            else upper[upper.length - 1] = k;
        }
        const ninterval = lower.length - 1;
        const endpts = Math.max(...tRisk.slice(1)) < Math.max(...trisk) ? Math.min(...nrisk) : null;
        // --- getIPD
        const ncensor = new Array(ninterval + 1).fill(0), lasti = new Array(ninterval + 1).fill(1);
        const cen = new Array(total + 2).fill(0), nhat = new Array(total + 2).fill(nR[1] + 1);
        const d = new Array(total + 2).fill(0), KMhat = new Array(total + 2).fill(1);
        const estCen = (ncen, i) => {
            const k = upper[i] - lower[i] + 1;
            const out = new Array(k).fill(0);
            if (ncen > 0) {
                const count = Math.max(1, Math.floor(ncen));
                const ct = [];
                for (let j = 1; j <= count; j++) ct.push(TT[lower[i]] + j * (TT[upper[i]] - TT[lower[i]]) / (ncen + 1));
                let m = 0;
                for (let j = lower[i]; j <= upper[i]; j++) {
                    out[m++] = ct.filter(c => TT[j] <= c && (j === total || c < TT[j + 1])).length;
                }
            }
            return [out, out.reduce((a, b) => a + b, 0)];
        };
        const sweep = (i, las, lastInterval) => {
            for (let k = lower[i]; k <= upper[i]; k++) {
                if (k === 1) { d[k] = 0; KMhat[k] = 1; }
                else {
                    d[k] = KMhat[las] !== 0 ? rnd(nhat[k] * (1 - SS[k] / KMhat[las])) : 0;
                    KMhat[k] = KMhat[las] * (1 - d[k] / nhat[k]);
                }
                nhat[k + 1] = nhat[k] - d[k] - cen[k];
                if (nhat[k + 1] < 0) { nhat[k + 1] = 0; if (lastInterval) cen[k] = nhat[k] - d[k]; }
                if (d[k] !== 0) las = k;
            }
            return las;
        };
        let las = 1;
        for (let i = 1; i < ninterval; i++) {
            ncensor[i] = rnd(nR[i] * SS[lower[i + 1]] / SS[lower[i]] - nR[i + 1]);
            let guard = 0;
            while (((nhat[lower[i + 1]] > nR[i + 1] && ncensor[i] < nR[i] - nR[i + 1] + 1) ||
                    (nhat[lower[i + 1]] < nR[i + 1] && ncensor[i] > 0)) && guard++ < 10000) {
                const ec = estCen(ncensor[i], i);
                for (let k = lower[i]; k <= upper[i]; k++) cen[k] = ec[0][k - lower[i]];
                ncensor[i] = ec[1];
                nhat[lower[i]] = nR[i];
                las = sweep(i, lasti[i], false);
                ncensor[i] += nhat[lower[i + 1]] - nR[i + 1];
            }
            nR[i + 1] = nhat[lower[i + 1]];
            lasti[i + 1] = las;
        }
        if (ninterval > 1) {
            let meanC = 0;
            for (let i = 1; i < ninterval; i++) meanC += ncensor[i] / (ninterval - 1);
            ncensor[ninterval] = Math.min(
                meanC * (TT[total] - tRisk[ninterval]) / (tRisk[ninterval] - tRisk[ninterval - 1]),
                nR[ninterval] - (endpts === null ? 0 : endpts));
        }
        {
            const ec = estCen(ncensor[ninterval], ninterval);
            for (let k = lower[ninterval]; k <= upper[ninterval]; k++) cen[k] = ec[0][k - lower[ninterval]];
            nhat[lower[ninterval]] = nR[ninterval];
            sweep(ninterval, lasti[ninterval], true);
        }
        // --- one row per patient: events at the curve point, censored half-way to the next point
        const ipd = [];
        for (let i = 1; i <= total; i++) {
            for (let e = 0; e < d[i]; e++) ipd.push({ id: 0, time: TT[i], event: 1, arm });
            const tc = i < total ? (TT[i] + TT[i + 1]) / 2 : TT[i];
            for (let c = 0; c < cen[i]; c++) ipd.push({ id: 0, time: tc, event: 0, arm });
        }
        for (let c = 0; c < nhat[total + 1]; c++) ipd.push({ id: 0, time: TT[total], event: 0, arm });
        ipd.sort((a, b) => a.time - b.time || b.event - a.event);
        ipd.forEach((p, i) => { p.id = i + 1; });
        return ipd;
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
