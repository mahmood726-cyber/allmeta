// Upper-tail probabilities (shared/upper-tail.js): index.html loads it before the engines;
// under Node (tests, CLI) it is required here. Never compute an upper tail as 1 - CDF.
if (typeof globalThis !== 'undefined' && !globalThis.AlmTail && typeof require === 'function') {
    globalThis.AlmTail = require('../../../shared/upper-tail.js');
}

/**
 * Competing Risks Analysis Engine for HTA Survival Modeling
 *
 * Implements non-parametric cumulative incidence function (CIF) estimation
 * using the Aalen-Johansen method, Gray's test for comparing CIFs between
 * groups, Fine-Gray subdistribution hazard regression, and cause-specific
 * hazard estimation.
 *
 * Patients face multiple mutually exclusive events (e.g., death from disease,
 * death from other causes, treatment discontinuation).
 *
 * References:
 * - Aalen OO, Johansen S (1978). Scand J Stat 5:141-150.
 * - Gray RJ (1988). Ann Stat 16:1141-1154.
 * - Fine JP, Gray RJ (1999). JASA 94:496-509.
 */

var KahanSumRef = (function resolveKahanSum() {
    if (typeof globalThis !== 'undefined' && globalThis.KahanSum) {
        return globalThis.KahanSum;
    }
    if (typeof require === 'function') {
        try {
            const mod = require('../utils/kahan');
            if (mod && mod.KahanSum) return mod.KahanSum;
        } catch (err) {
            return null;
        }
    }
    return null;
})();

var PCG32Ref = (function resolvePCG32() {
    if (typeof globalThis !== 'undefined' && globalThis.PCG32) {
        return globalThis.PCG32;
    }
    if (typeof require === 'function') {
        try {
            const mod = require('../utils/pcg32');
            if (mod && mod.PCG32) return mod.PCG32;
        } catch (err) {
            return null;
        }
    }
    return null;
})();

/**
 * Stable Kahan-aware summation helper.
 * Falls back to naive sum if KahanSum is not available.
 */
function kahanSumArray(values) {
    if (KahanSumRef) {
        return KahanSumRef.sum(values);
    }
    let s = 0;
    for (let i = 0; i < values.length; i++) s += values[i];
    return s;
}

/**
 * Standard normal CDF (Abramowitz & Stegun approximation).
 */
function normalCDF(z) {
    if (z < -8) return 0;
    if (z > 8) return 1;
    const a1 = 0.254829592;
    const a2 = -0.284496736;
    const a3 = 1.421413741;
    const a4 = -1.453152027;
    const a5 = 1.061405429;
    const p = 0.3275911;
    const sign = z < 0 ? -1 : 1;
    const x = Math.abs(z) / Math.SQRT2;
    const t = 1.0 / (1.0 + p * x);
    const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
    return 0.5 * (1.0 + sign * y);
}

/**
 * Chi-squared CDF with df degrees of freedom (regularized incomplete gamma, shared/upper-tail.js).
 */
function chi2CDF(x, df) {
    if (x <= 0) return 0;
    // Regularized lower incomplete gamma (was Wilson-Hilferty: relative error in the upper tail up to 0.46).
    return AlmTail._gammaPQ(df / 2, x / 2)[0];
}

/**
 * Standard normal quantile (inverse CDF).
 * Rational approximation (Abramowitz & Stegun 26.2.23).
 * P2-10: Promoted to module-level for consistency with normalCDF.
 * @param {number} p - Probability in (0, 1)
 * @returns {number} z such that Phi(z) = p
 */
function normalQuantile(p) {
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    if (p === 0.5) return 0;

    const sign = p < 0.5 ? -1 : 1;
    const pp = p < 0.5 ? p : 1 - p;

    const t = Math.sqrt(-2 * Math.log(pp));
    const c0 = 2.515517;
    const c1 = 0.802853;
    const c2 = 0.010328;
    const d1 = 1.432788;
    const d2 = 0.189269;
    const d3 = 0.001308;

    const z = t - (c0 + c1 * t + c2 * t * t) / (1 + d1 * t + d2 * t * t + d3 * t * t * t);
    return sign * z;
}

class CompetingRisksEngine {
    constructor(options = {}) {
        this.options = {
            confLevel: options.confLevel ?? 0.95,
            ...options
        };
    }

    /**
     * Validate input data for competing risks analysis.
     * @param {Array} data - [{time, event}, ...]
     * @param {Array} causes - Array of event type strings
     */
    _validateData(data, causes) {
        if (!Array.isArray(data) || data.length === 0) {
            throw new Error('Data must be a non-empty array');
        }
        if (!Array.isArray(causes) || causes.length === 0) {
            throw new Error('Causes must be a non-empty array');
        }
        for (let i = 0; i < data.length; i++) {
            const d = data[i];
            if (d.time == null || typeof d.time !== 'number' || d.time < 0) {
                throw new Error(`Invalid time at index ${i}: time must be a non-negative number`);
            }
            if (d.event == null) {
                throw new Error(`Missing event at index ${i}`);
            }
            // event must be 'censored' or one of the causes
            if (d.event !== 'censored' && !causes.includes(d.event)) {
                throw new Error(`Unknown event type "${d.event}" at index ${i}. Must be one of: ${causes.join(', ')}, censored`);
            }
        }
        // Check at least 2 events per cause
        for (const cause of causes) {
            const count = data.filter(d => d.event === cause).length;
            if (count < 2) {
                throw new Error(`Cause "${cause}" has ${count} event(s); need at least 2`);
            }
        }
    }

    /**
     * Compute cumulative incidence functions (CIF) using the Aalen-Johansen estimator.
     *
     * CIF_k(t) = sum_{t_j <= t} S(t_j-) * (d_kj / n_j)
     * where S(t-) is the overall Kaplan-Meier survival just before time t.
     *
     * @param {Array} data - [{time, event}, ...]
     * @param {Array} causes - Event type strings (excluding 'censored')
     * @returns {Object} { [cause]: [{time, cif, se, lower, upper}], overallSurvival: [{time, surv}] }
     */
    cumulativeIncidence(data, causes) {
        this._validateData(data, causes);

        const confLevel = this.options.confLevel;
        const zAlpha = this._zQuantile((1 + confLevel) / 2);

        // Collect unique event times (sorted)
        const allTimes = [...new Set(data.map(d => d.time))].sort((a, b) => a - b);

        // Build risk table: at each time, count events of each type + censored
        const n = data.length;
        // Sort data by time
        const sorted = [...data].sort((a, b) => a.time - b.time);

        // Build event-time summary
        const timeSummary = [];
        for (const t of allTimes) {
            const atTime = sorted.filter(d => d.time === t);
            const summary = { time: t, censored: 0 };
            for (const c of causes) {
                summary[c] = 0;
            }
            for (const d of atTime) {
                if (d.event === 'censored') {
                    summary.censored++;
                } else {
                    summary[d.event]++;
                }
            }
            timeSummary.push(summary);
        }

        // Compute CIF using Aalen-Johansen
        const result = {};
        for (const c of causes) {
            result[c] = [];
        }
        result.overallSurvival = [];

        let survPrev = 1.0; // S(t-) — overall KM survival just before current time
        let atRisk = n;

        // Aalen CIF variance with cross-terms (delta-method form)
        // Var(CIF_k(t)) = sum_{s<=t} [ S(s-)^2 * d_k(n-d_k) / (n^2*(n-1))
        //                  + CIF_k_remainder(s)^2 * d*(n-d) / (n^2*(n-1))
        //                  - 2 * S(s-) * CIF_k_remainder(s) * d_k * d / (n^2*(n-1)) ]
        // where d = total failures, d_k = cause-k failures, n = at risk,
        // CIF_k_remainder(s) = CIF_k(t) - CIF_k(s) (future CIF accumulated after s)
        //
        // Since CIF_k_remainder depends on the final CIF, we use a two-pass approach:
        // Pass 1: compute CIF values at each time point
        // Pass 2: compute variances using the full CIF trajectory

        const cifAccum = {};
        for (const c of causes) {
            cifAccum[c] = 0;
        }

        // Pass 1: collect CIF trajectory and time-point data
        const trajectory = []; // [{time, atRisk, totalFailures, dk:{}, survPrev, cifSnap:{}, survCurrent}]

        for (const ts of timeSummary) {
            const t = ts.time;
            if (atRisk <= 0) break;

            // Total events at this time
            let totalEvents = ts.censored;
            for (const c of causes) {
                totalEvents += ts[c];
            }
            const totalFailures = totalEvents - ts.censored;

            // CIF increment for each cause
            const dk = {};
            for (const c of causes) {
                dk[c] = ts[c];
                if (dk[c] > 0) {
                    const increment = survPrev * (dk[c] / atRisk);
                    cifAccum[c] += increment;
                }
            }

            // Update overall survival: S(t) = S(t-) * (1 - d/n) where d = total failures
            const survCurrent = survPrev * (1 - totalFailures / atRisk);

            // Snapshot CIF values at this time
            const cifSnap = {};
            for (const c of causes) {
                cifSnap[c] = cifAccum[c];
            }

            trajectory.push({
                time: t,
                atRisk: atRisk,
                totalFailures: totalFailures,
                dk: dk,
                survPrev: survPrev,
                cifSnap: cifSnap,
                survCurrent: survCurrent,
                censored: ts.censored
            });

            // Update at-risk: remove all events and censored at this time
            atRisk -= (totalFailures + ts.censored);
            survPrev = Math.max(0, survCurrent);
        }

        // Final CIF values for each cause
        const cifFinal = {};
        for (const c of causes) {
            cifFinal[c] = trajectory.length > 0
                ? trajectory[trajectory.length - 1].cifSnap[c]
                : 0;
        }

        // Pass 2: variance of each CIF by the Aalen (1978) estimator, as cmprsk::cuminc (subroutine cinc).
        // Running sums v1, v2, v3 over the event times; Var(F_k(t)) = v1 + F_k(t)^2 v3 - 2 F_k(t) v2.
        // (The formula that stood here was up to 50% off cmprsk's standard error, also with no censoring.)
        const run = {};
        for (const c of causes) run[c] = { f: 0, v1: 0, v2: 0, v3: 0, v: 0 };
        for (let tIdx = 0; tIdx < trajectory.length; tIdx++) {
            const step = trajectory[tIdx];
            const rs = step.atRisk, nd = step.totalFailures, fk = step.survPrev;
            for (const c of causes) {
                const r = run[c];
                const nd1 = step.dk[c], nd2 = nd - nd1;
                if (nd > 0) {
                    const fkn = fk * (rs - nd) / rs;
                    if (nd1 > 0) r.f += fk * nd1 / rs;
                    if (nd2 > 0 && fkn > 0) {
                        const t5 = nd2 > 1 ? 1 - (nd2 - 1) / (rs - 1) : 1;
                        const t6 = fk * fk * t5 * nd2 / (rs * rs);
                        const t3 = 1 / fkn, t4 = r.f / fkn;
                        r.v1 += t4 * t4 * t6; r.v2 += t3 * t4 * t6; r.v3 += t3 * t3 * t6;
                    }
                    if (nd1 > 0) {
                        const t5 = nd1 > 1 ? 1 - (nd1 - 1) / (rs - 1) : 1;
                        const t6 = fk * fk * t5 * nd1 / (rs * rs);
                        const t3 = fkn > 0 ? 1 / fkn : 0, t4 = 1 + t3 * r.f;
                        r.v1 += t4 * t4 * t6; r.v2 += t3 * t4 * t6; r.v3 += t3 * t3 * t6;
                        r.v = r.v1 + r.f * r.f * r.v3 - 2 * r.f * r.v2;
                    }
                }
                const cif = step.cifSnap[c];
                const se = Math.sqrt(Math.max(0, r.v));
                result[c].push({
                    time: step.time,
                    cif: cif,
                    se: se,
                    lower: Math.max(0, cif - zAlpha * se),
                    upper: Math.min(1, cif + zAlpha * se)
                });
            }

            result.overallSurvival.push({
                time: step.time,
                surv: Math.max(0, step.survCurrent)
            });
        }

        return result;
    }

    /**
     * Gray's test for equality of CIFs between groups.
     *
     * Uses a weighted log-rank-type statistic on the subdistribution hazard.
     *
     * @param {Array} groups - [{name, data: [{time, event}]}, ...]
     * @param {string} cause - The cause to test
     * @returns {Object} {statistic, df, pValue, cause}
     */
    grayTest(groups, cause) {
        if (!Array.isArray(groups) || groups.length < 2) {
            throw new Error('Gray\'s test requires at least 2 groups');
        }
        if (!cause) {
            throw new Error('Must specify a cause for Gray\'s test');
        }

        const K = groups.length; // number of groups

        // Gray's (1988) K-sample test with rho = 0, as cmprsk::cuminc (subroutine crst): the score compares
        // each group's cause-specific increments with the pooled subdistribution hazard, weighted by the
        // group's "risk set" R_g(t) = n_g(t) (1 - F1_g(t-)) / S_g(t-), with the variance from the same routine.
        // (What stood here was a log-rank test on a risk set that kept competing events for ever, with a
        // hypergeometric variance; its statistic was up to several times off Gray's.)
        const pooled = [];
        for (let g = 0; g < K; g++) {
            for (const d of groups[g].data) {
                pooled.push({ y: d.time, m: d.event === 'censored' ? 0 : (d.event === cause ? 1 : 2), g: g });
            }
        }
        pooled.sort((a, b) => a.y - b.y);
        const n = pooled.length;
        if (!pooled.some(d => d.m === 1)) {
            return { statistic: 0, df: K - 1, pValue: 1, cause };
        }
        const K1 = K - 1;
        const rs = new Array(K).fill(0);
        for (const d of pooled) rs[d.g]++;
        const sc = new Array(K1).fill(0);
        const Vm = Array.from({ length: K1 }, () => new Array(K1).fill(0));
        let f1m = new Array(K).fill(0), f1 = new Array(K).fill(0);
        let skmm = new Array(K).fill(1), skm = new Array(K).fill(1);
        const v3 = new Array(K).fill(0);
        const v2 = Array.from({ length: K1 }, () => new Array(K).fill(0));
        const cmat = Array.from({ length: K }, () => new Array(K).fill(0));
        let fm = 0, f = 0, ll = 0;
        while (ll < n) {
            let lu = ll;
            while (lu + 1 < n && pooled[lu + 1].y <= pooled[ll].y) lu++;
            const d = [new Array(K).fill(0), new Array(K).fill(0), new Array(K).fill(0)];
            for (let i = ll; i <= lu; i++) d[pooled[i].m][pooled[i].g]++;
            let nd1 = 0, nd2 = 0;
            for (let i = 0; i < K; i++) { nd1 += d[1][i]; nd2 += d[2][i]; }
            if (nd1 > 0 || nd2 > 0) {
                let tr = 0, tq = 0;
                for (let i = 0; i < K; i++) {
                    if (rs[i] <= 0) continue;
                    const td = d[1][i] + d[2][i];
                    skm[i] = skmm[i] * (rs[i] - td) / rs[i];
                    f1[i] = f1m[i] + skmm[i] * d[1][i] / rs[i];
                    tr += rs[i] / skmm[i];
                    tq += rs[i] * (1 - f1m[i]) / skmm[i];
                }
                f = fm + nd1 / tr;
                const a = Array.from({ length: K }, () => new Array(K).fill(0));
                for (let i = 0; i < K; i++) {
                    if (rs[i] <= 0) continue;
                    const t1 = rs[i] / skmm[i];
                    a[i][i] = t1 * (1 - t1 / tr);
                    if (a[i][i] !== 0) cmat[i][i] += a[i][i] * nd1 / (tr * (1 - fm));
                    for (let j = i + 1; j < K; j++) {
                        if (rs[j] <= 0) continue;
                        a[i][j] = -t1 * rs[j] / (skmm[j] * tr);
                        if (a[i][j] !== 0) cmat[i][j] += a[i][j] * nd1 / (tr * (1 - fm));
                    }
                }
                for (let i = 1; i < K; i++) for (let j = 0; j < i; j++) { a[i][j] = a[j][i]; cmat[i][j] = cmat[j][i]; }
                for (let i = 0; i < K1; i++) {
                    if (rs[i] > 0) sc[i] += d[1][i] - nd1 * rs[i] * (1 - f1m[i]) / (skmm[i] * tq);
                }
                if (nd1 > 0) {
                    for (let k = 0; k < K; k++) {
                        if (rs[k] <= 0) continue;
                        const t4 = skm[k] > 0 ? 1 - (1 - f) / skm[k] : 1;
                        const t5 = nd1 > 1 ? 1 - (nd1 - 1) / (tr * skmm[k] - 1) : 1;
                        const t3 = t5 * skmm[k] * nd1 / (tr * rs[k]);
                        v3[k] += t4 * t4 * t3;
                        for (let i = 0; i < K1; i++) {
                            const t1 = a[i][k] - t4 * cmat[i][k];
                            v2[i][k] += t1 * t4 * t3;
                            for (let j = 0; j <= i; j++) Vm[i][j] += t1 * (a[j][k] - t4 * cmat[j][k]) * t3;
                        }
                    }
                }
                if (nd2 > 0) {
                    for (let k = 0; k < K; k++) {
                        if (skm[k] <= 0 || d[2][k] <= 0) continue;
                        const t4 = (1 - f) / skm[k];
                        const t5 = d[2][k] > 1 ? 1 - (d[2][k] - 1) / (rs[k] - 1) : 1;
                        const t3 = t5 * skmm[k] * skmm[k] * d[2][k] / (rs[k] * rs[k]);
                        v3[k] += t4 * t4 * t3;
                        for (let i = 0; i < K1; i++) {
                            const t1 = t4 * cmat[i][k];
                            v2[i][k] -= t1 * t4 * t3;
                            for (let j = 0; j <= i; j++) Vm[i][j] += t1 * (t4 * cmat[j][k]) * t3;
                        }
                    }
                }
            }
            if (lu >= n - 1) break;
            for (let i = ll; i <= lu; i++) rs[pooled[i].g]--;
            fm = f; f1m = f1.slice(); skmm = skm.slice();
            ll = lu + 1;
        }
        for (let i = 0; i < K1; i++) {
            for (let j = 0; j <= i; j++) {
                for (let k = 0; k < K; k++) {
                    Vm[i][j] += cmat[i][k] * cmat[j][k] * v3[k] + cmat[i][k] * v2[j][k] + cmat[j][k] * v2[i][k];
                }
                Vm[j][i] = Vm[i][j];
            }
        }
        // statistic = s' V^-1 s (Gaussian elimination with partial pivoting)
        const df = K1;
        let statistic = NaN;
        {
            const A = Vm.map((row, i) => [...row, sc[i]]);
            let ok = true;
            for (let col = 0; col < K1 && ok; col++) {
                let piv = col;
                for (let r = col + 1; r < K1; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
                if (!(Math.abs(A[piv][col]) > 0)) { ok = false; break; }
                [A[col], A[piv]] = [A[piv], A[col]];
                for (let r = 0; r < K1; r++) {
                    if (r === col) continue;
                    const fac = A[r][col] / A[col][col];
                    for (let j = col; j <= K1; j++) A[r][j] -= fac * A[col][j];
                }
            }
            if (ok) {
                statistic = 0;
                for (let i = 0; i < K1; i++) statistic += sc[i] * A[i][K1] / A[i][i];
                if (statistic < 0) statistic = 0;
            }
        }
        if (!Number.isFinite(statistic)) {
            // the variance matrix is singular (for example a group with no patients at risk): no test
            return { statistic: null, df: df, pValue: null, cause: cause };
        }

        // p-value from chi-squared distribution
        const pValue = AlmTail.pchisqUpper(statistic, df);

        return {
            statistic: statistic,
            df: df,
            pValue: pValue,
            cause: cause
        };
    }

    /**
     * Fine-Gray subdistribution hazard regression (single covariate).
     *
     * Estimates the subdistribution hazard ratio for a binary covariate.
     * Uses a score-based estimator.
     *
     * @param {Array} data - [{time, event, covariate}, ...]
     * @param {string} cause - Target cause
     * @returns {Object} {hr, se, lower, upper, pValue, beta}
     */
    fineGray(data, cause) {
        if (!cause) {
            throw new Error('Must specify a cause for Fine-Gray regression');
        }
        if (!data || data.length < 5) {
            throw new Error('Fine-Gray regression requires at least 5 observations');
        }

        // Validate covariate presence
        for (let i = 0; i < data.length; i++) {
            if (data[i].covariate == null || typeof data[i].covariate !== 'number') {
                throw new Error(`Missing or non-numeric covariate at index ${i}`);
            }
        }

        const confLevel = this.options.confLevel;
        const zAlpha = this._zQuantile((1 + confLevel) / 2);

        // Sort by time
        // Fine & Gray (1999) as cmprsk::crr (subroutines crrfsv, crrvv), one covariate, one censoring group:
        // patients with a competing event stay in the risk set after it with weight G(t-)/G(T_j-), where G is
        // the Kaplan-Meier estimate of the censoring distribution, and the standard error is the robust
        // (sandwich) one. (The fit that stood here gave those patients weight 1 and used the model-based
        // standard error: that is Fine-Gray only when nobody is censored.)
        const sorted = [...data].sort((a, b) => a.time - b.time);
        const n = sorted.length;
        const t2 = sorted.map(d => d.time);
        const ici = sorted.map(d => d.event === 'censored' ? 0 : (d.event === cause ? 1 : 2));
        const x = sorted.map(d => d.covariate);
        const totalCauseEvents = ici.filter(v => v === 1).length;
        if (totalCauseEvents < 2) {
            throw new Error(`Need at least 2 events for cause "${cause}"`);
        }
        // censoring Kaplan-Meier just before each time
        const G = new Array(n);
        {
            let g = 1, i = 0;
            while (i < n) {
                let j = i, nCens = 0;
                while (j < n && t2[j] === t2[i]) { if (ici[j] === 0) nCens++; j++; }
                for (let k = i; k < j; k++) G[k] = g;
                g *= 1 - nCens / (n - i);
                i = j;
            }
        }
        const ev = [];
        for (let i = 0; i < n; i++) if (ici[i] === 1) ev.push(i);
        // S0, S1, S2 of the weighted risk set at the time of event i
        const sums = (i, b) => {
            let S0 = 0, S1 = 0, S2 = 0;
            for (let j = 0; j < n; j++) {
                let w;
                if (t2[j] >= t2[i]) w = Math.exp(b * x[j]);
                else if (ici[j] > 1) w = Math.exp(b * x[j]) * G[i] / G[j];
                else continue;
                S0 += w; S1 += w * x[j]; S2 += w * x[j] * x[j];
            }
            return [S0, S1, S2];
        };
        let beta = 0;
        const maxIter = 50;
        const tol = 1e-10;
        let info = 0;
        for (let iter = 0; iter < maxIter; iter++) {
            let score = 0;
            info = 0;
            for (const i of ev) {
                const [S0, S1, S2] = sums(i, beta);
                const xbar = S1 / S0;
                score += x[i] - xbar;
                info += S2 / S0 - xbar * xbar;
            }
            if (!(Math.abs(info) > 1e-15)) break;
            const step = score / info;
            beta += step;
            if (Math.abs(step) < tol) break;
        }
        const hr = Math.exp(beta);
        // information and robust variance at the estimate
        const e = x.map(v => Math.exp(beta * v));
        const xb0 = new Array(n).fill(0), xb1 = new Array(n).fill(0);
        info = 0;
        for (const i of ev) {
            const [S0, S1, S2] = sums(i, beta);
            xb0[i] = S0; xb1[i] = S1;
            info += S2 / S0 - (S1 / S0) * (S1 / S0);
        }
        let v2sum = 0, ss2 = 0, qu = 0, lc = 0, icrsk = n;
        // running sums over patients with a competing event before the current time: sum e/G and sum x e/G
        let compA = 0, compB = 0, compPtr = 0;
        for (let i = 0; i < n; i++) {
            let st1 = 0;
            for (const j of ev) {
                let twt;
                if (t2[j] <= t2[i]) twt = e[i];
                else if (ici[i] > 1) twt = e[i] * G[j] / G[i];
                else continue;
                st1 -= (x[i] - xb1[j] / xb0[j]) * twt / xb0[j];
            }
            if (ici[i] === 1) st1 += x[i] - xb1[i] / xb0[i];
            if (i === 0 || t2[i] > t2[i - 1]) {
                while (compPtr < n && t2[compPtr] < t2[i]) {
                    if (ici[compPtr] > 1) { compA += e[compPtr] / G[compPtr]; compB += x[compPtr] * e[compPtr] / G[compPtr]; }
                    compPtr++;
                }
                let anyCensored = false, last = i;
                for (let j = i; j < n && t2[j] === t2[i]; j++) { if (ici[j] === 0) anyCensored = true; last = j; }
                if (anyCensored) {
                    qu = 0;
                    for (const j1 of ev) {
                        if (j1 < lc) continue;
                        qu += (G[j1] * compB - xb1[j1] * G[j1] * compA / xb0[j1]) / xb0[j1];
                    }
                    for (let j = i; j <= last; j++) if (ici[j] === 0) ss2 -= qu / (icrsk * icrsk);
                }
            }
            let st2 = ss2;
            if (ici[i] === 0) st2 += qu / icrsk;
            st1 += st2;
            v2sum += st1 * st1;
            if (i < n - 1 && t2[i + 1] > t2[i]) { icrsk -= (i - lc + 1); lc = i + 1; }
        }
        const seBetaNaive = info > 0 ? 1 / Math.sqrt(info) : Infinity;
        const seBeta = info > 0 ? Math.sqrt(v2sum) / info : Infinity;
        const seHR = hr * seBeta; // delta method

        const lower = Math.exp(beta - zAlpha * seBeta);
        const upper = Math.exp(beta + zAlpha * seBeta);
        const zStat = beta / seBeta;
        const pValue = 2 * AlmTail.pnormUpper(Math.abs(zStat));

        return {
            hr: hr,
            beta: beta,
            se: seHR,
            seBeta: seBeta,
            seBetaNaive: seBetaNaive,
            lower: lower,
            upper: upper,
            pValue: pValue
        };
    }

    /**
     * Cause-specific hazard estimation at each event time.
     *
     * h_k(t) = d_k(t) / n(t) where only events of type k count as failures;
     * all other events are treated as censored.
     *
     * @param {Array} data - [{time, event}, ...]
     * @param {string} cause - Target cause
     * @returns {Array} [{time, hazard, cumHazard, atRisk, events}]
     */
    causeSpecificHazard(data, cause) {
        if (!cause) {
            throw new Error('Must specify a cause');
        }
        if (!Array.isArray(data) || data.length === 0) {
            throw new Error('Data must be a non-empty array');
        }

        for (let i = 0; i < data.length; i++) {
            if (data[i].time < 0) {
                throw new Error(`Negative time at index ${i}`);
            }
        }

        // Sort by time
        const sorted = [...data].sort((a, b) => a.time - b.time);

        // Unique event times for the target cause
        const causeEventTimes = [...new Set(
            sorted.filter(d => d.event === cause).map(d => d.time)
        )].sort((a, b) => a - b);

        let atRisk = sorted.length;
        let cumHazard = 0;
        const results = [];
        let processedIdx = 0;

        for (const t of causeEventTimes) {
            // Remove subjects with times before t (all types)
            while (processedIdx < sorted.length && sorted[processedIdx].time < t) {
                atRisk--;
                processedIdx++;
            }

            if (atRisk <= 0) break;

            // Count cause-specific events and all events at time t
            let causeEvents = 0;
            let allEventsAtT = 0;
            let tempIdx = processedIdx;
            while (tempIdx < sorted.length && sorted[tempIdx].time === t) {
                allEventsAtT++;
                if (sorted[tempIdx].event === cause) {
                    causeEvents++;
                }
                tempIdx++;
            }

            const hazard = causeEvents / atRisk;
            cumHazard += hazard;

            results.push({
                time: t,
                hazard: hazard,
                cumHazard: cumHazard,
                atRisk: atRisk,
                events: causeEvents
            });

            // Remove all subjects at time t from risk set
            atRisk -= allEventsAtT;
            processedIdx = tempIdx;
        }

        return results;
    }

    /**
     * z-quantile for given probability p.
     * P2-10: Delegates to module-level normalQuantile for consistency with normalCDF.
     */
    _zQuantile(p) {
        return normalQuantile(p);
    }
}

// Export
if (typeof window !== 'undefined') {
    window.CompetingRisksEngine = CompetingRisksEngine;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { CompetingRisksEngine, normalCDF, normalQuantile };
}
