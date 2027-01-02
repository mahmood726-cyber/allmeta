// Upper-tail probabilities (shared/upper-tail.js): index.html loads it before the engines;
// under Node (tests, CLI) it is required here. Never compute an upper tail as 1 - CDF.
if (typeof globalThis !== 'undefined' && !globalThis.AlmTail && typeof require === 'function') {
    globalThis.AlmTail = require('../../../shared/upper-tail.js');
}

/**
 * Survival Analysis Engine for HTA Artifact Standard v0.2
 *
 * Features:
 * - Kaplan-Meier data import (digitized or raw)
 * - Parametric distribution fitting (7 distributions)
 * - Maximum Likelihood Estimation (MLE)
 * - AIC/BIC model selection
 * - Hazard ratio application
 * - Treatment effect waning
 * - Cure fraction models
 * - Visual comparison tools
 *
 * Distributions supported:
 * - Exponential
 * - Weibull
 * - Log-Normal
 * - Log-Logistic
 * - Gompertz
 * - Generalized Gamma
 * - Spline (Royston-Parmar)
 */

class SurvivalAnalysisEngine {
    constructor() {
        this.distributions = {
            'exponential': ExponentialDistribution,
            'weibull': WeibullDistribution,
            'lognormal': LogNormalDistribution,
            'loglogistic': LogLogisticDistribution,
            'gompertz': GompertzDistribution,
            'gamma': GeneralizedGammaDistribution,
            'spline': RoystonParmarSpline
        };
    }

    /**
     * Import Kaplan-Meier data from digitized points
     * @param {Array} points - Array of {time, survival, atRisk?} objects
     * @param {Object} options - Import options
     */
    importKaplanMeier(points, options = {}) {
        const {
            timeUnit = 'months',
            interpolate = true,
            smoothing = 0
        } = options;

        // Sort by time
        const sorted = [...points].sort((a, b) => a.time - b.time);

        // Validate survival values
        let lastSurv = 1.0;
        const validated = sorted.map((p, i) => {
            if (p.survival > lastSurv) {
                // Survival increased at this time point, capping to previous value
                p.survival = lastSurv;
            }
            lastSurv = p.survival;
            return { ...p };
        });

        // Calculate events and censoring if not provided
        const kmData = this.reconstructEvents(validated, options);

        return {
            points: validated,
            events: kmData.events,
            totalPatients: kmData.totalPatients,
            totalEvents: kmData.totalEvents,
            medianSurvival: this.calculateMedian(validated),
            meanSurvival: this.calculateRestrictedMean(validated),
            timeUnit,
            raw: kmData
        };
    }

    /**
     * Reconstruct event data from KM curve points
     * Uses the algorithm from Guyot et al. (2012) BMC Medical Research Methodology
     */
    reconstructEvents(points, options = {}) {
        const numbers = points.map(p => p.atRisk);
        const complete = numbers.length > 0 && numbers.every((n, i) => Number.isFinite(n) && n >= 0 && (i === 0 || n <= numbers[i - 1]));
        // atRiskProvided: true keeps the older interval rule (censorings placed at the next point), false ignores them
        if (complete && options.atRiskProvided === undefined) return this.reconstructFromAtRisk(points);

        const { totalPatients = 100, atRiskProvided = false } = options;

        const events = [];
        let nRisk = totalPatients;

        for (let i = 0; i < points.length; i++) {
            const curr = points[i];
            const prev = i > 0 ? points[i - 1] : { time: 0, survival: 1.0 };

            // Calculate number of events in this interval
            const survRatio = prev.survival > 0 ? curr.survival / prev.survival : 0;
            const nEvents = Math.round(nRisk * (1 - survRatio));

            // Calculate censored (if at-risk numbers provided)
            let nCensored = 0;
            if (atRiskProvided && curr.atRisk !== undefined && prev.atRisk !== undefined) {
                nCensored = prev.atRisk - curr.atRisk - nEvents;
                nCensored = Math.max(0, nCensored);
            }

            if (nEvents > 0 || nCensored > 0) {
                events.push({
                    time: curr.time,
                    events: nEvents,
                    censored: nCensored,
                    atRisk: nRisk,
                    survival: curr.survival,
                    cumHazard: -Math.log(Math.max(curr.survival, 0.001))
                });
            }

            nRisk -= (nEvents + nCensored);
            nRisk = Math.max(0, nRisk);
        }

        // Patients still at risk after the last point are censored there (end of follow-up), as in
        // Guyot et al. (2012). Dropping them made every fit treat the curve as if it had reached zero.
        if (nRisk > 0 && points.length > 0) {
            const lastPoint = points[points.length - 1];
            const lastRow = events[events.length - 1];
            if (lastRow && lastRow.time === lastPoint.time) {
                lastRow.censored += nRisk;
            } else {
                events.push({
                    time: lastPoint.time,
                    events: 0,
                    censored: nRisk,
                    atRisk: nRisk,
                    survival: lastPoint.survival,
                    cumHazard: -Math.log(Math.max(lastPoint.survival, 0.001))
                });
            }
        }

        return {
            events,
            totalPatients,
            totalEvents: events.reduce((sum, e) => sum + e.events, 0)
        };
    }

    /**
     * Events and censorings when every point carries its number at risk n(t), the number still followed just
     * before t (n.risk in R's survfit): d = n (1 - S/S_previous), and whoever is neither an event nor at risk at
     * the next point was censored in between (placed at t, exact when every censoring time has its own row).
     *
     * A published risk table read at a few set times is different: n(t) counts who is left after the drops since the
     * previous row, and those drops happened somewhere in between. See isRiskTable and reconstructFromRiskTable.
     */
    reconstructFromAtRisk(points) {
        if (this.isRiskTable(points)) {
            if (!(points[0].time === 0 && points[0].survival === 1)) {
                throw new Error('The numbers at risk look like a published risk table that does not start at time 0. Add a row for time 0 with survival 1 and the number of patients at the start');
            }
            return this.reconstructFromRiskTable(points);
        }
        const events = [];
        let previous = 1;
        points.forEach((point, i) => {
            const nextAtRisk = i + 1 < points.length ? points[i + 1].atRisk : 0;
            // no more can die than leave before the next row, and none can come back when a rounded S sits above the curve
            const died = Math.max(0, Math.min(point.atRisk - nextAtRisk, Math.round(point.atRisk * (1 - (previous > 0 ? point.survival / previous : 1)))));
            const censored = Math.max(0, point.atRisk - died - nextAtRisk);
            if (died > 0 || censored > 0) {
                events.push({
                    time: point.time,
                    events: died,
                    censored,
                    atRisk: point.atRisk,
                    survival: point.survival,
                    cumHazard: -Math.log(Math.max(point.survival, 0.001))
                });
            }
            // the curve of the deaths found so far, not the rounded S of the file, so that rounding does not add up
            if (point.atRisk > 0) previous *= 1 - died / point.atRisk;
        });
        return {
            events,
            totalPatients: points[0].atRisk,
            totalEvents: events.reduce((sum, e) => sum + e.events, 0),
            fromAtRisk: true
        };
    }

    /**
     * Which of the two is it? In a risk table the curve can never fall by a larger share than n does between two rows
     * (censoring only lowers n). With n(t) just before each drop, n (1 - S/S_previous) is a whole number of deaths and
     * these patients are gone at the next row. Both are checked within the rounding of S. When the file fits both
     * and S is too rounded to tell, it is a table if n falls straight after time 0 or the rows are equally spaced.
     */
    isRiskTable(points) {
        let digits = 0;
        while (digits < 10 && points.some(p => Math.abs(p.survival * 10 ** digits - Math.round(p.survival * 10 ** digits)) > 1e-7)) digits++;
        const rounding = 10 ** -digits;     // twice half a unit in the last decimal place
        let table = true, exact = true, sharp = true;
        points.forEach((point, i) => {
            const before = i > 0 ? points[i - 1] : { survival: 1 }, n = point.atRisk;
            if (!(before.survival > 0)) return;
            const kept = point.survival / before.survival, slack = rounding / before.survival + 1e-9;
            const died = n * (1 - kept);
            if (n * slack > 0.05) sharp = false;     // rounding hides whether the deaths are a whole number
            if (Math.abs(died - Math.round(died)) > n * slack) exact = false;
            if (i + 1 < points.length && died - n * slack > n - points[i + 1].atRisk) exact = false;
            if (i > 0 && kept + slack < n / before.atRisk) table = false;
        });
        if (table !== exact) return table;
        if (exact && sharp) return false;
        const gaps = points.slice(1).map((p, i) => p.time - points[i].time);
        return (points[0].time === 0 && points[0].survival === 1 && points.length > 1 && points[1].atRisk < points[0].atRisk) ||
            (table && gaps.length > 1 && gaps.every(gap => Math.abs(gap - gaps[0]) <= 1e-6 * gaps[0]));
    }

    /**
     * Events d and censorings c between two rows of a risk table, both placed at the later row. With q = 1 - S/S_previous,
     * the actuarial (life-table) relation d = q (n_previous - c / 2) and c = n_previous - n - d give
     * d = q (n_previous + n) / (2 - q), which is exact when nobody is censored.
     */
    reconstructFromRiskTable(points) {
        const events = [];
        let rest = 0;      // part of a death left over by rounding, passed on to the next row so that it does not add up
        for (let i = 1; i < points.length; i++) {
            const point = points[i], before = points[i - 1], left = before.atRisk - point.atRisk;
            const q = before.survival > 0 ? 1 - point.survival / before.survival : 0;
            rest += q * (before.atRisk + point.atRisk) / (2 - q);
            const died = Math.max(0, Math.min(left, Math.round(rest)));
            rest -= died;
            const censored = left - died + (i === points.length - 1 ? point.atRisk : 0);
            if (died > 0 || censored > 0) {
                events.push({
                    time: point.time,
                    events: died,
                    censored,
                    atRisk: before.atRisk,
                    survival: point.survival,
                    cumHazard: -Math.log(Math.max(point.survival, 0.001))
                });
            }
        }
        return {
            events,
            totalPatients: points[0].atRisk,
            totalEvents: events.reduce((sum, e) => sum + e.events, 0),
            fromAtRisk: true,
            fromRiskTable: true
        };
    }

    /**
     * Calculate median survival from KM curve
     */
    calculateMedian(points) {
        // Everyone is alive at time 0: a curve whose first digitised point is later than 0 starts at (0, 1), so a
        // first point already at or below 0.5 is interpolated from there like any other step (it used to be returned as is).
        const pts = this._anchorAtZero(points);
        for (let i = 0; i < pts.length; i++) {
            if (pts[i].survival <= 0.5) {
                if (i === 0) return pts[i].time;
                // Linear interpolation
                const prev = pts[i - 1];
                const curr = pts[i];
                if (curr.survival === prev.survival) return curr.time;
                const frac = (0.5 - prev.survival) / (curr.survival - prev.survival);
                return prev.time + frac * (curr.time - prev.time);
            }
        }
        return null; // Median not reached
    }

    /**
     * Points with the origin (time 0, survival 1) in front when the first point is later than time 0.
     */
    _anchorAtZero(points) {
        if (points.length > 0 && points[0].time > 0) return [{ time: 0, survival: 1 }, ...points];
        return points;
    }

    /**
     * Calculate restricted mean survival time (RMST)
     */
    calculateRestrictedMean(points, maxTime = null) {
        if (points.length === 0) return 0;

        // The area runs from time 0, where survival is 1. Without a point at time 0 the first interval used to be
        // left out (points (1, 0.9), (2, 0.8) gave 0.85, the area from 1 to 2 only; from 0 it is 1.8).
        const pts = this._anchorAtZero(points);
        const last = pts[pts.length - 1].time;
        let tMax = last;
        if (maxTime !== null && maxTime !== undefined) {
            // A horizon is one positive number. Text, a vector or a negative value used to be compared as it came
            // ("abc" and [1, 2] gave the unrestricted area, -1 gave 0) with nothing said.
            if (typeof maxTime !== 'number' || !Number.isFinite(maxTime) || maxTime <= 0) {
                throw new Error('RMST horizon must be one finite number greater than 0');
            }
            tMax = Math.min(maxTime, last); // no extrapolation beyond the last point
        }
        let rmst = 0;

        for (let i = 1; i < pts.length; i++) {
            const t0 = pts[i - 1].time;
            if (t0 >= tMax) break;
            const t1 = pts[i].time;
            const s0 = pts[i - 1].survival;
            let end = t1;
            let s1 = pts[i].survival;
            if (t1 > tMax) {
                // the horizon falls inside this interval: integrate up to it (the whole interval used to be dropped)
                end = tMax;
                s1 = s0 + (pts[i].survival - s0) * (tMax - t0) / (t1 - t0);
            }
            rmst += (end - t0) * (s0 + s1) / 2;
        }

        return rmst;
    }

    /**
     * Fit all parametric distributions to KM data
     * @param {Object} kmData - Imported KM data
     * @param {Object} options - Fitting options
     */
    fitAllDistributions(kmData, options = {}) {
        const {
            distributions = ['exponential', 'weibull', 'lognormal', 'loglogistic', 'gompertz', 'gamma'],
            maxIterations = 5000,
            tolerance = 1e-12
        } = options;

        const results = {};
        const events = kmData.events || kmData.raw.events;

        for (const distName of distributions) {
            try {
                const DistClass = this.distributions[distName];
                if (!DistClass) continue;

                const dist = new DistClass();
                const fit = dist.fit(events, { maxIterations, tolerance });

                // Calculate goodness-of-fit metrics
                const gof = this.calculateGoodnessOfFit(dist, events, fit);

                results[distName] = {
                    distribution: distName,
                    parameters: fit.parameters,
                    logLikelihood: fit.logLikelihood,
                    aic: gof.aic,
                    bic: gof.bic,
                    aicc: gof.aicc,
                    rmse: gof.rmse,
                    r2: gof.r2,
                    convergence: fit.convergence,
                    iterations: fit.iterations,
                    fitted: dist
                };
            } catch (err) {
                console.warn(`Failed to fit ${distName}:`, err.message);
                results[distName] = { error: err.message };
            }
        }

        // Rank by AIC
        const ranked = Object.entries(results)
            // a fit without a finite AIC (it did not converge to usable values) cannot be ranked; NaN also breaks the sort
            .filter(([_, r]) => !r.error && Number.isFinite(r.aic))
            .sort((a, b) => a[1].aic - b[1].aic)
            .map(([name, result], rank) => ({
                ...result,
                rank: rank + 1,
                deltaAIC: 0
            }));
        // Difference from the best (lowest) AIC. It used to be taken from the first distribution in the list,
        // so worse models could show 0 or a negative difference.
        for (const model of ranked) model.deltaAIC = model.aic - ranked[0].aic;
        const unranked = Object.keys(results).filter(name => !results[name].error && !Number.isFinite(results[name].aic));

        return {
            fits: results,
            ranked,
            best: ranked[0] || null,
            recommendation: this.generateRecommendation(ranked) + (unranked.length ? `\n\nNot ranked, because the fit gave no usable AIC: ${unranked.join(', ')}.` : '')
        };
    }

    /**
     * Calculate goodness-of-fit metrics
     */
    calculateGoodnessOfFit(dist, events, fit) {
        const n = events.length;
        const k = Object.keys(fit.parameters).length;
        const ll = fit.logLikelihood;
        // Sample size for BIC and AICc: the patients in the likelihood (events + censored), as R's
        // BIC(). It used to be the number of time points on the curve.
        const nObs = events.reduce((s, e) => s + e.events + e.censored, 0);

        // AIC = -2*LL + 2*k
        const aic = -2 * ll + 2 * k;

        // BIC = -2*LL + k*ln(n)
        const bic = -2 * ll + k * Math.log(nObs);

        // AICc = AIC + 2*k*(k+1)/(n-k-1) - corrected for small samples
        const aicc = nObs > k + 1 ? aic + (2 * k * (k + 1)) / (nObs - k - 1) : Infinity;

        // Calculate predicted vs observed
        let ssRes = 0;
        let ssTot = 0;
        const meanSurv = events.reduce((s, e) => s + e.survival, 0) / n;

        for (const event of events) {
            const predicted = dist.survival(event.time);
            ssRes += (event.survival - predicted) ** 2;
            ssTot += (event.survival - meanSurv) ** 2;
        }

        const r2 = 1 - ssRes / ssTot;
        const rmse = Math.sqrt(ssRes / n);

        return { aic, bic, aicc, r2, rmse };
    }

    /**
     * Generate model selection recommendation
     */
    generateRecommendation(ranked) {
        if (ranked.length === 0) return "No models could be fitted.";
        if (ranked.length === 1) return `Only ${ranked[0].distribution} converged. Use with caution.`;

        const best = ranked[0];
        const second = ranked[1];
        const deltaAIC = second.aic - best.aic;

        let recommendation = `Best fit: ${best.distribution} (AIC: ${best.aic.toFixed(2)}).\n`;

        if (deltaAIC < 2) {
            recommendation += `However, ${second.distribution} is nearly equivalent (ΔAIC: ${deltaAIC.toFixed(2)}). `;
            recommendation += `Consider clinical plausibility and hazard function shapes for final selection.`;
        } else if (deltaAIC < 10) {
            recommendation += `${second.distribution} is also reasonable (ΔAIC: ${deltaAIC.toFixed(2)}).`;
        } else {
            recommendation += `Clear preference over alternatives (ΔAIC > 10).`;
        }

        // Add clinical considerations
        recommendation += `\n\nClinical considerations:\n`;
        recommendation += `- Weibull: Monotonic hazard (increasing or decreasing)\n`;
        recommendation += `- Log-Normal/Log-Logistic: Non-monotonic hazard (rises then falls)\n`;
        recommendation += `- Gompertz: Biological aging, background mortality\n`;
        recommendation += `- Gamma: Flexible, can capture complex patterns`;

        return recommendation;
    }

    /**
     * Apply hazard ratio to a fitted distribution
     */
    applyHazardRatio(fittedDist, hr, options = {}) {
        const { waning = null } = options; // {startTime, endTime, pattern: 'linear'|'exponential'}
        if (waning && (!Number.isFinite(hr) || hr <= 0 ||
            !Number.isFinite(waning.startTime) || waning.startTime < 0 ||
            !Number.isFinite(waning.endTime) || waning.endTime <= waning.startTime ||
            ![undefined, 'linear', 'exponential'].includes(waning.pattern))) {
            throw new Error('Invalid waning schedule or hazard ratio');
        }
        const hrAt = (t) => {
            if (!waning || t <= waning.startTime) return hr;
            const p = Math.min(1, (t - waning.startTime) / (waning.endTime - waning.startTime));
            return waning.pattern === 'exponential' ? 1 + (hr - 1) * Math.exp(-3 * p) : hr + (1 - hr) * p;
        };
        const baseH = (t) => {
            const h = fittedDist.cumHazard ? fittedDist.cumHazard(t) : -Math.log(fittedDist.survival(t));
            if (!Number.isFinite(h) || h < 0) throw new Error('Cannot evaluate baseline cumulative hazard for waning');
            return h;
        };
        const cumHazard = (t) => {
            if (t <= 0) return 0;
            const ht = baseH(t);
            if (!waning || t <= waning.startTime || hr === 1) return hr * ht;
            const duration = waning.endTime - waning.startTime;
            const end = Math.min(t, waning.endTime), width = end - waning.startTime;
            // Integrate HR dH0 by parts, so even an infinite h0(0) is safe.
            // Choose the equivalent form with nonnegative terms for either HR direction.
            // u=start+width*x^2 also smooths the cumulative hazard at time zero.
            const f = (x) => {
                if (x === 0) return 0;
                const u = waning.startTime + width * x * x;
                const derivative = (1 - hr) / duration * (waning.pattern === 'exponential'
                    ? 3 * Math.exp(-3 * (u - waning.startTime) / duration) : 1);
                const hu = baseH(u);
                if (hu > ht) throw new Error('Baseline cumulative hazard must not decrease');
                return (hr < 1 ? derivative * (ht - hu) : -derivative * hu) * 2 * width * x;
            };
            const simpson = (a, b, fa, fm, fb) => (b - a) * (fa + 4 * fm + fb) / 6;
            const integrate = (a, b, fa, fm, fb, whole, tol, depth) => {
                const m = (a + b) / 2, fl = f((a + m) / 2), fr = f((m + b) / 2);
                const left = simpson(a, m, fa, fl, fm), right = simpson(m, b, fm, fr, fb);
                const delta = left + right - whole;
                if (Math.abs(delta) <= 15 * tol) return left + right + delta / 15;
                if (depth === 0) throw new Error('Waning cumulative hazard integration did not converge');
                return integrate(a, m, fa, fl, fm, left, tol / 2, depth - 1) +
                    integrate(m, b, fm, fr, fb, right, tol / 2, depth - 1);
            };
            const a = 0, b = 1;
            const fa = f(a), fm = f((a + b) / 2), fb = f(b);
            const integral = integrate(a, b, fa, fm, fb, simpson(a, b, fa, fm, fb), 1e-9, 30);
            const h = (hr < 1 ? hr : hrAt(t)) * ht + integral;
            if (!Number.isFinite(h) || h < 0) throw new Error('Cannot evaluate waning cumulative hazard');
            return h;
        };
        return {
            survival: (t) => !waning || t <= waning.startTime || hr === 1
                ? Math.pow(fittedDist.survival(t), hr) : Math.exp(-cumHazard(t)),
            hazard: (t) => fittedDist.hazard(t) * hrAt(t),
            cumHazard,
            hr,
            waning,
            baseDistribution: fittedDist
        };
    }

    /**
     * Create cure fraction model (mixture cure model)
     */
    createCureModel(fittedDist, cureFraction) {
        // S_cure(t) = cure + (1 - cure) * S_uncured(t)
        return {
            survival: (t) => {
                return cureFraction + (1 - cureFraction) * fittedDist.survival(t);
            },
            hazard: (t) => {
                const s = fittedDist.survival(t);
                const h = fittedDist.hazard(t);
                const sCure = cureFraction + (1 - cureFraction) * s;
                return ((1 - cureFraction) * h * s) / sCure;
            },
            cureFraction,
            baseDistribution: fittedDist
        };
    }

    /**
     * Generate survival curve points for plotting
     */
    generateCurve(dist, maxTime, numPoints = 100) {
        const points = [];
        const dt = maxTime / numPoints;

        for (let i = 0; i <= numPoints; i++) {
            const t = i * dt;
            points.push({
                time: t,
                survival: dist.survival(t),
                hazard: dist.hazard ? dist.hazard(t) : null,
                cumHazard: dist.cumHazard ? dist.cumHazard(t) : -Math.log(Math.max(dist.survival(t), 1e-10))
            });
        }

        return points;
    }

    /**
     * Compare multiple survival curves
     */
    compareCurves(curves, maxTime, options = {}) {
        const { numPoints = 100, calculateDifferences = true } = options;
        const comparison = {};

        for (const [name, dist] of Object.entries(curves)) {
            comparison[name] = this.generateCurve(dist, maxTime, numPoints);
        }

        if (calculateDifferences && Object.keys(curves).length === 2) {
            const [name1, name2] = Object.keys(curves);
            const curve1 = comparison[name1];
            const curve2 = comparison[name2];

            comparison.difference = curve1.map((p, i) => ({
                time: p.time,
                survivalDiff: p.survival - curve2[i].survival,
                hazardRatio: curve2[i].hazard > 0 ? p.hazard / curve2[i].hazard : null
            }));

            // Calculate life years gained
            let lyg = 0;
            for (let i = 1; i < curve1.length; i++) {
                const dt = curve1[i].time - curve1[i - 1].time;
                const avgDiff = (curve1[i].survival - curve2[i].survival +
                               curve1[i - 1].survival - curve2[i - 1].survival) / 2;
                lyg += dt * avgDiff;
            }
            comparison.lifeYearsGained = lyg;
        }

        return comparison;
    }
}


/**
 * Exponential Distribution
 * S(t) = exp(-λt)
 * h(t) = λ (constant hazard)
 */
class ExponentialDistribution {
    constructor(lambda = null) {
        this.lambda = lambda;
        this.name = 'exponential';
        this.nParams = 1;
    }

    survival(t) {
        return Math.exp(-this.lambda * t);
    }

    hazard(t) {
        return this.lambda;
    }

    cumHazard(t) {
        return this.lambda * t;
    }

    density(t) {
        return this.lambda * Math.exp(-this.lambda * t);
    }

    fit(events, options = {}) {
        // MLE for exponential: λ = d / Σt
        // where d = total events, Σt = total person-time
        let totalEvents = 0;
        let totalTime = 0;

        for (const e of events) {
            totalEvents += e.events;
            totalTime += e.atRisk * (e.time - (events.indexOf(e) > 0 ? events[events.indexOf(e) - 1].time : 0));
        }

        // Maximum likelihood: events / total time at risk, where censored patients contribute their
        // follow-up time as well (the previous sum over event times alone ignored them).
        totalTime = events.reduce((sum, e) => sum + e.time * (e.events + e.censored), 0);
        this.lambda = totalEvents / totalTime;

        // Log-likelihood
        const ll = this.calculateLogLikelihood(events);

        return {
            parameters: { lambda: this.lambda },
            logLikelihood: ll,
            convergence: true,
            iterations: 1
        };
    }

    calculateLogLikelihood(events) {
        let ll = 0;
        for (const e of events) {
            // Contribution from events: d * log(h(t))
            if (e.events > 0) {
                ll += e.events * Math.log(this.lambda);
            }
            // Contribution from survival: -H(t) * n_at_risk
            ll -= this.lambda * e.time * (e.events + e.censored);
        }
        return ll;
    }
}


/**
 * Weibull Distribution
 * S(t) = exp(-(λt)^γ)
 * h(t) = λγ(λt)^(γ-1)
 */
class WeibullDistribution {
    constructor(lambda = null, gamma = null) {
        this.lambda = lambda;  // scale
        this.gamma = gamma;    // shape
        this.name = 'weibull';
        this.nParams = 2;
    }

    survival(t) {
        if (t <= 0) return 1;
        return Math.exp(-Math.pow(this.lambda * t, this.gamma));
    }

    hazard(t) {
        if (t <= 0) return 0;
        return this.lambda * this.gamma * Math.pow(this.lambda * t, this.gamma - 1);
    }

    cumHazard(t) {
        return Math.pow(this.lambda * t, this.gamma);
    }

    density(t) {
        return this.hazard(t) * this.survival(t);
    }

    fit(events, options = {}) {
        const { maxIterations = 1000, tolerance = 1e-8 } = options;

        // Maximum likelihood by the profile likelihood. With d events, n_i = events + censored at t_i:
        //   for fixed γ the maximising λ has λ^γ = d / Σ n_i t_i^γ,
        //   and γ solves  d/γ + Σ d_i log t_i − d Σ n_i t_i^γ log t_i / Σ n_i t_i^γ = 0,
        // whose left side decreases in γ, so the root is bracketed and bisected to double precision.
        // (The previous damped Newton iteration used an incomplete Hessian and could run off to
        // λ ~ 1e8, γ ~ 0.04 without converging.)
        const rows = events.filter(e => e.time > 0 && (e.events + e.censored) > 0);
        const d = rows.reduce((a, e) => a + e.events, 0);
        const tMax = rows.reduce((a, e) => Math.max(a, e.time), 0);
        const sumDLog = rows.reduce((a, e) => a + e.events * Math.log(e.time / tMax), 0);
        const pieces = (g) => {
            let A = 0, B = 0;
            for (const e of rows) { const r = e.time / tMax, w = (e.events + e.censored) * Math.pow(r, g); A += w; if (r < 1) B += w * Math.log(r); }
            return { A, B };
        };
        const score = (g) => { const q = pieces(g); return d / g + sumDLog - d * q.B / q.A; };
        let converged = false, iter = 0;
        let lo = 1e-4, hi = 1;
        if (d > 0 && tMax > 0) {
            while (score(hi) > 0 && hi < 1e4) hi *= 2;
            if (score(hi) <= 0) {
                for (iter = 0; iter < 200; iter++) {
                    const mid = (lo + hi) / 2;
                    if (mid <= lo || mid >= hi) break;
                    if (score(mid) > 0) lo = mid; else hi = mid;
                }
                converged = true;
            }
        }
        this.gamma = (lo + hi) / 2;
        this.lambda = d > 0 ? Math.pow(d / pieces(this.gamma).A, 1 / this.gamma) / tMax : NaN;

        return {
            parameters: { lambda: this.lambda, gamma: this.gamma },
            logLikelihood: this.calculateLogLikelihood(events),
            convergence: converged,
            iterations: iter
        };
    }

    calculateLogLikelihood(events) {
        let ll = 0;
        for (const e of events) {
            if (e.events > 0) {
                ll += e.events * (Math.log(this.lambda) + Math.log(this.gamma) +
                                  (this.gamma - 1) * Math.log(this.lambda * e.time));
            }
            ll -= Math.pow(this.lambda * e.time, this.gamma) * (e.events + e.censored);
        }
        return ll;
    }

    calculateGradientHessian(events) {
        let dLambda = 0, dGamma = 0;
        let d2Lambda = 0, d2Gamma = 0, d2LambdaGamma = 0;

        for (const e of events) {
            const lt = this.lambda * e.time;
            const ltg = Math.pow(lt, this.gamma);
            const logLt = Math.log(Math.max(lt, 1e-10));

            if (e.events > 0) {
                dLambda += e.events * this.gamma / this.lambda;
                dGamma += e.events * (1 / this.gamma + logLt);
            }

            const n = e.events + e.censored;
            dLambda -= n * this.gamma * ltg / this.lambda;
            dGamma -= n * ltg * logLt;

            // Second derivatives (simplified)
            d2Lambda -= n * this.gamma * (this.gamma - 1) * ltg / (this.lambda * this.lambda);
            d2Gamma -= n * ltg * logLt * logLt;
        }

        return {
            gradient: [dLambda, dGamma],
            hessian: [[d2Lambda, d2LambdaGamma], [d2LambdaGamma, d2Gamma]]
        };
    }
}


/**
 * Log-Normal Distribution
 * S(t) = 1 - Φ((log(t) - μ) / σ)
 * h(t) = φ((log(t) - μ) / σ) / (σ * t * S(t))
 */
class LogNormalDistribution {
    constructor(mu = null, sigma = null) {
        this.mu = mu;      // location (log-scale mean)
        this.sigma = sigma; // scale (log-scale sd)
        this.name = 'lognormal';
        this.nParams = 2;
    }

    // Standard normal CDF
    normCDF(z) {
        const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
        const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;

        const sign = z < 0 ? -1 : 1;
        z = Math.abs(z) / Math.sqrt(2);
        const t = 1 / (1 + p * z);
        const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-z * z);
        return 0.5 * (1 + sign * y);
    }

    // Standard normal PDF
    normPDF(z) {
        return Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
    }

    survival(t) {
        if (t <= 0) return 1;
        const z = (Math.log(t) - this.mu) / this.sigma;
        return AlmTail.pnormUpper(z);
    }

    hazard(t) {
        if (t <= 0) return 0;
        const z = (Math.log(t) - this.mu) / this.sigma;
        const s = this.survival(t);
        if (s < 1e-10) return 0;
        return this.normPDF(z) / (this.sigma * t * s);
    }

    cumHazard(t) {
        const s = this.survival(t);
        return -Math.log(Math.max(s, 1e-10));
    }

    density(t) {
        if (t <= 0) return 0;
        const z = (Math.log(t) - this.mu) / this.sigma;
        return this.normPDF(z) / (this.sigma * t);
    }

    fit(events, options = {}) {
        const { maxIterations = 1000, tolerance = 1e-8 } = options;

        // Initial estimates from log-transformed event times
        const logTimes = events.flatMap(e =>
            Array(e.events).fill(Math.log(e.time))
        );

        if (logTimes.length === 0) {
            this.mu = Math.log(events[Math.floor(events.length / 2)].time);
            this.sigma = 1;
        } else {
            this.mu = logTimes.reduce((a, b) => a + b, 0) / logTimes.length;
            this.sigma = Math.sqrt(
                logTimes.reduce((s, x) => s + (x - this.mu) ** 2, 0) / logTimes.length
            ) || 1;
        }

        // Simplex optimization (Nelder-Mead)
        let params = [this.mu, Math.log(this.sigma)];
        const result = this.nelderMead(
            (p) => -this.evalLogLikelihood(events, p[0], Math.exp(p[1])),
            params,
            { maxIterations, tolerance }
        );

        this.mu = result.params[0];
        this.sigma = Math.exp(result.params[1]);

        return {
            parameters: { mu: this.mu, sigma: this.sigma },
            logLikelihood: this.calculateLogLikelihood(events),
            convergence: result.converged,
            iterations: result.iterations
        };
    }

    evalLogLikelihood(events, mu, sigma) {
        let ll = 0;
        for (const e of events) {
            const z = (Math.log(e.time) - mu) / sigma;
            if (e.events > 0) {
                ll += e.events * (Math.log(this.normPDF(z)) - Math.log(sigma) - Math.log(e.time));
            }
            const s = AlmTail.pnormUpper(z);
            if (s > 0) {
                ll += e.censored * Math.log(s);
            }
        }
        return ll;
    }

    calculateLogLikelihood(events) {
        return this.evalLogLikelihood(events, this.mu, this.sigma);
    }

    nelderMead(f, x0, options = {}) {
        const { maxIterations = 1000, tolerance = 1e-8 } = options;
        const n = x0.length;

        // Initialize simplex
        let simplex = [{ x: [...x0], fx: f(x0) }];
        for (let i = 0; i < n; i++) {
            const xi = [...x0];
            xi[i] += 0.5;
            simplex.push({ x: xi, fx: f(xi) });
        }
        simplex.sort((a, b) => a.fx - b.fx);

        let converged = false;
        let iter = 0;

        for (iter = 0; iter < maxIterations; iter++) {
            // Check convergence
            // spread relative to the size of the objective: a log-likelihood near 2000 cannot be
            // resolved below about 1e-12 in absolute terms
            const spread = simplex[n].fx - simplex[0].fx;
            if (spread < tolerance * Math.max(1, Math.abs(simplex[0].fx))) {
                converged = true;
                break;
            }

            // Centroid of best n points
            const centroid = new Array(n).fill(0);
            for (let i = 0; i < n; i++) {
                for (let j = 0; j < n; j++) {
                    centroid[j] += simplex[i].x[j] / n;
                }
            }

            // Reflection
            const xr = centroid.map((c, i) => 2 * c - simplex[n].x[i]);
            const fxr = f(xr);

            if (fxr < simplex[0].fx) {
                // Expansion
                const xe = centroid.map((c, i) => 3 * c - 2 * simplex[n].x[i]);
                const fxe = f(xe);
                if (fxe < fxr) {
                    simplex[n] = { x: xe, fx: fxe };
                } else {
                    simplex[n] = { x: xr, fx: fxr };
                }
            } else if (fxr < simplex[n - 1].fx) {
                simplex[n] = { x: xr, fx: fxr };
            } else {
                // Contraction
                const xc = centroid.map((c, i) => 0.5 * (c + simplex[n].x[i]));
                const fxc = f(xc);
                if (fxc < simplex[n].fx) {
                    simplex[n] = { x: xc, fx: fxc };
                } else {
                    // Shrink
                    for (let i = 1; i <= n; i++) {
                        simplex[i].x = simplex[i].x.map((xi, j) => 0.5 * (xi + simplex[0].x[j]));
                        simplex[i].fx = f(simplex[i].x);
                    }
                }
            }

            simplex.sort((a, b) => a.fx - b.fx);
        }

        return { params: simplex[0].x, value: simplex[0].fx, converged, iterations: iter };
    }
}


/**
 * Log-Logistic Distribution
 * S(t) = 1 / (1 + (λt)^γ)
 * h(t) = λγ(λt)^(γ-1) / (1 + (λt)^γ)
 */
class LogLogisticDistribution {
    constructor(lambda = null, gamma = null) {
        this.lambda = lambda;  // scale
        this.gamma = gamma;    // shape
        this.name = 'loglogistic';
        this.nParams = 2;
    }

    survival(t) {
        if (t <= 0) return 1;
        return 1 / (1 + Math.pow(this.lambda * t, this.gamma));
    }

    hazard(t) {
        if (t <= 0) return 0;
        const lt = this.lambda * t;
        return (this.lambda * this.gamma * Math.pow(lt, this.gamma - 1)) / (1 + Math.pow(lt, this.gamma));
    }

    cumHazard(t) {
        return Math.log(1 + Math.pow(this.lambda * t, this.gamma));
    }

    density(t) {
        return this.hazard(t) * this.survival(t);
    }

    fit(events, options = {}) {
        const { maxIterations = 1000, tolerance = 1e-8 } = options;

        // Initial estimates from median
        const medianEvent = events.find(e => e.survival <= 0.5) || events[Math.floor(events.length / 2)];
        this.lambda = 1 / medianEvent.time;
        this.gamma = 1;

        // Nelder-Mead optimization
        const lognormal = new LogNormalDistribution();
        const result = lognormal.nelderMead(
            (p) => -this.evalLogLikelihood(events, Math.exp(p[0]), Math.exp(p[1])),
            [Math.log(this.lambda), Math.log(this.gamma)],
            { maxIterations, tolerance }
        );

        this.lambda = Math.exp(result.params[0]);
        this.gamma = Math.exp(result.params[1]);

        return {
            parameters: { lambda: this.lambda, gamma: this.gamma },
            logLikelihood: this.calculateLogLikelihood(events),
            convergence: result.converged,
            iterations: result.iterations
        };
    }

    evalLogLikelihood(events, lambda, gamma) {
        let ll = 0;
        for (const e of events) {
            const lt = lambda * e.time;
            const ltg = Math.pow(lt, gamma);

            if (e.events > 0) {
                ll += e.events * (Math.log(lambda) + Math.log(gamma) + (gamma - 1) * Math.log(lt) - Math.log(1 + ltg));
            }
            ll -= (e.events + e.censored) * Math.log(1 + ltg);
        }
        return ll;
    }

    calculateLogLikelihood(events) {
        return this.evalLogLikelihood(events, this.lambda, this.gamma);
    }
}


/**
 * Gompertz Distribution
 * S(t) = exp(-(b/a)(exp(at) - 1))
 * h(t) = b * exp(at)
 */
class GompertzDistribution {
    constructor(a = null, b = null) {
        this.a = a;  // shape (aging rate)
        this.b = b;  // scale (baseline hazard)
        this.name = 'gompertz';
        this.nParams = 2;
    }

    survival(t) {
        if (t <= 0) return 1;
        return Math.exp(-this.cumHazard(t));
    }

    hazard(t) {
        return this.b * Math.exp(this.a * t);
    }

    cumHazard(t) {
        return this.a === 0 ? this.b * t : this.b * (Math.expm1(this.a * t) / this.a);
    }

    density(t) {
        return this.hazard(t) * this.survival(t);
    }

    fit(events, options = {}) {
        const { maxIterations = 1000, tolerance = 1e-8 } = options;

        // Initial estimates
        this.a = 0.1;
        this.b = 0.01;

        // Nelder-Mead optimization
        const lognormal = new LogNormalDistribution();
        const result = lognormal.nelderMead(
            (p) => -this.evalLogLikelihood(events, p[0], Math.exp(p[1])),
            [this.a, Math.log(this.b)],
            { maxIterations, tolerance }
        );

        this.a = result.params[0];
        this.b = Math.exp(result.params[1]);

        return {
            parameters: { a: this.a, b: this.b },
            logLikelihood: this.calculateLogLikelihood(events),
            convergence: result.converged,
            iterations: result.iterations
        };
    }

    evalLogLikelihood(events, a, b) {
        let ll = 0;
        for (const e of events) {
            if (e.events > 0) {
                ll += e.events * (Math.log(b) + a * e.time);
            }
            const H = a === 0 ? b * e.time : b * (Math.expm1(a * e.time) / a);
            ll -= (e.events + e.censored) * H;
        }
        return ll;
    }

    calculateLogLikelihood(events) {
        return this.evalLogLikelihood(events, this.a, this.b);
    }
}


/**
 * Generalized Gamma Distribution
 * Flexible 3-parameter distribution that includes Weibull, Gamma, and Log-Normal as special cases
 */
class GeneralizedGammaDistribution {
    constructor(mu = null, sigma = null, Q = null) {
        this.mu = mu;      // location
        this.sigma = sigma; // scale
        this.Q = Q;        // shape (Q=0 is log-normal, Q=1 is Weibull, Q=σ is gamma)
        this.name = 'gamma';
        this.nParams = 3;
    }

    // Incomplete gamma function (regularized)
    gammainc(a, x) {
        if (x < 0 || a <= 0) return 0;
        if (x === 0) return 0;

        // Use series expansion for small x
        if (x < a + 1) {
            let sum = 1 / a;
            let term = 1 / a;
            for (let n = 1; n < 100; n++) {
                term *= x / (a + n);
                sum += term;
                if (Math.abs(term) < 1e-10) break;
            }
            return sum * Math.exp(-x + a * Math.log(x) - this.lgamma(a));
        }

        // Use continued fraction for large x
        return 1 - this.gammainc_upper(a, x);
    }

    gammainc_upper(a, x) {
        let f = 1e-30;
        let c = 1e-30;
        let d = 0;

        for (let i = 1; i < 100; i++) {
            const an = i * (a - i);
            const bn = (2 * i - 1) + x - a;
            d = bn + an * d;
            if (Math.abs(d) < 1e-30) d = 1e-30;
            c = bn + an / c;
            if (Math.abs(c) < 1e-30) c = 1e-30;
            d = 1 / d;
            const delta = c * d;
            f *= delta;
            if (Math.abs(delta - 1) < 1e-10) break;
        }

        return f * Math.exp(-x + a * Math.log(x) - this.lgamma(a));
    }

    lgamma(x) {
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

    survival(t) {
        if (t <= 0) return 1;
        const lognormalLimit = () => new LogNormalDistribution(this.mu, this.sigma).survival(t);
        // Q -> 0 is the log-normal. The gamma form is used down to |Q| = 1e-5 (shape 1e10), where it
        // differs from the log-normal by about 1e-6; the old switch at 0.001 left a jump of 1e-4.
        if (Math.abs(this.Q) < 1e-5) return lognormalLimit();

        // Prentice (1974) form, as flexsurv::pgengamma: with w = (log t − μ)/σ,
        //   exp(Q w) / Q² ~ Gamma(shape 1/Q², rate 1);  Q > 0: S = upper tail,  Q < 0: S = lower tail.
        // (The argument used to be Q² exp(Q w), which is not this distribution.)
        const w = (Math.log(t) - this.mu) / this.sigma;
        const Q2 = this.Q * this.Q;
        const u = Math.exp(this.Q * w) / Q2;
        const S = this.Q > 0 ? AlmTail.pgammaUpper(u, 1 / Q2) : AlmTail._gammaPQ(1 / Q2, u)[0];
        return Number.isNaN(S) ? lognormalLimit() : S;
    }

    hazard(t) {
        if (t <= 0) return 0;
        const s = this.survival(t);
        if (s < 1e-10) return 0;
        return this.density(t) / s;
    }

    density(t) {
        if (t <= 0) return 0;
        // flexsurv::dgengamma: with a = 1/Q²,
        //   log f = log|Q| − log(σ t) + a log a − lgamma(a) + a (Q w − exp(Q w)).
        const w = (Math.log(t) - this.mu) / this.sigma;
        const x = this.Q * w;
        if (Math.abs(this.Q) < 0.05) {
            // Small |Q|: the terms above are each ~1/Q² and cancel. Stirling's series for lgamma(a) gives
            //   log f = −log(σ t) − ½ log(2π) − Q²/12 + Q⁶/360 − (exp(x) − 1 − x)/Q²,   x = Q w,
            // which is the log-normal density at Q = 0 (the last term tends to w²/2).
            let g;                                   // (exp(x) − 1 − x) / Q²
            if (Math.abs(x) < 0.1) {
                let term = 0.5, sum = 0.5;           // w² (1/2 + x/6 + x²/24 + ...)
                for (let k = 3; k < 30; k++) { term *= x / k; sum += term; if (Math.abs(term) < 1e-18) break; }
                g = w * w * sum;
            } else {
                g = (Math.expm1(x) - x) / (this.Q * this.Q);
            }
            const Q2s = this.Q * this.Q;
            return Math.exp(-Math.log(this.sigma * t) - 0.5 * Math.log(2 * Math.PI) - Q2s / 12 + Q2s * Q2s * Q2s / 360 - g);
        }
        const Q2 = this.Q * this.Q;
        const logf = Math.log(Math.abs(this.Q)) - Math.log(this.sigma) - Math.log(t) -
                     AlmTail._lgamma(1 / Q2) - Math.log(Q2) / Q2 +
                     (x - Math.exp(x)) / Q2;

        return Math.exp(logf);
    }

    cumHazard(t) {
        return -Math.log(Math.max(this.survival(t), 1e-10));
    }

    fit(events, options = {}) {
        const { maxIterations = 1000, tolerance = 1e-8 } = options;

        // Start from the log-normal fit (Q = 0) and from the Weibull fit (Q = 1: μ = −log λ, σ = 1/γ),
        // the two special cases, and keep the better optimum; each is restarted once from where it stopped.
        const lognorm = new LogNormalDistribution();
        lognorm.fit(events, options);
        const starts = [[lognorm.mu, Math.log(lognorm.sigma), 0.1]];
        const weib = new WeibullDistribution();
        weib.fit(events, options);
        if (weib.lambda > 0 && weib.gamma > 0 && Number.isFinite(weib.lambda) && Number.isFinite(weib.gamma)) {
            starts.push([-Math.log(weib.lambda), -Math.log(weib.gamma), 1]);
            // a third start further along the ridge sigma * Q = constant that Weibull-like data produce
            starts.push([-Math.log(weib.lambda), -Math.log(weib.gamma) - Math.log(3), 3]);
        }
        // Negative Q (heavy right tail): the likelihood can have a second, higher mode far from the
        // log-normal one, on the ridge sigma * |Q| = constant, so start along that ridge as well.
        for (const q of [-1, -3, -10, -25]) {
            starts.push([lognorm.mu, Math.log(lognorm.sigma) - Math.log(Math.abs(q)), q]);
        }
        const objective = (p) => -this.evalLogLikelihood(events, p[0], Math.exp(p[1]), p[2]);
        let result = null;
        for (const start of starts) {
            let r = lognorm.nelderMead(objective, start, { maxIterations, tolerance });
            let fx = objective(r.params);
            // the simplex can stall on the curved ridge of this likelihood: restart until it stops improving
            for (let restart = 0; restart < 12; restart++) {
                const again = lognorm.nelderMead(objective, r.params, { maxIterations, tolerance });
                const fxAgain = objective(again.params);
                const gain = fx - fxAgain;
                if (fxAgain < fx) { r = again; fx = fxAgain; }
                if (!(gain > 1e-10 * Math.max(1, Math.abs(fx)))) break;
            }
            if (!result || fx < result.fx) result = { ...r, fx };
        }

        this.mu = result.params[0];
        this.sigma = Math.exp(result.params[1]);
        this.Q = result.params[2];

        return {
            parameters: { mu: this.mu, sigma: this.sigma, Q: this.Q },
            logLikelihood: this.calculateLogLikelihood(events),
            convergence: result.converged,
            iterations: result.iterations
        };
    }

    evalLogLikelihood(events, mu, sigma, Q) {
        const oldMu = this.mu, oldSigma = this.sigma, oldQ = this.Q;
        this.mu = mu; this.sigma = sigma; this.Q = Q;

        let ll = 0;
        for (const e of events) {
            // A zero density or survival makes the data impossible: the log-likelihood is −∞ (reported as a
            // large negative number so the optimiser can compare it). Skipping the term scored it as 0.
            if (e.events > 0) {
                const d = this.density(e.time);
                ll += d > 0 ? e.events * Math.log(d) : -1e300;
            }
            if (e.censored > 0) {
                const s = this.survival(e.time);
                ll += s > 0 ? e.censored * Math.log(s) : -1e300;
            }
        }

        this.mu = oldMu; this.sigma = oldSigma; this.Q = oldQ;
        return Number.isFinite(ll) ? ll : -1e300;
    }

    calculateLogLikelihood(events) {
        return this.evalLogLikelihood(events, this.mu, this.sigma, this.Q);
    }
}


/**
 * Royston-Parmar Spline Model
 * Flexible spline-based survival model
 */
class RoystonParmarSpline {
    constructor(knots = null, gammas = null, scale = 'hazard') {
        this.knots = knots;    // spline knots on log time scale
        this.gammas = gammas;  // spline coefficients
        this.scale = scale;    // 'hazard', 'odds', or 'normal'
        this.name = 'spline';
        this.nParams = null;   // depends on number of knots
    }

    // Basis functions for restricted cubic splines
    basisFunction(x, knots) {
        const k = knots.length;
        const basis = [1, x];  // Intercept and linear term

        for (let j = 0; j < k - 2; j++) {
            const kj = knots[j];
            const kk1 = knots[k - 2];
            const kk = knots[k - 1];

            const term1 = Math.max(0, x - kj) ** 3;
            const term2 = ((kk - kj) / (kk - kk1)) * Math.max(0, x - kk1) ** 3;
            const term3 = ((kk1 - kj) / (kk - kk1)) * Math.max(0, x - kk) ** 3;

            basis.push(term1 - term2 + term3);
        }

        return basis;
    }

    // Derivative of basis functions
    basisDerivative(x, knots) {
        const k = knots.length;
        const dbasis = [0, 1];

        for (let j = 0; j < k - 2; j++) {
            const kj = knots[j];
            const kk1 = knots[k - 2];
            const kk = knots[k - 1];

            let term = 0;
            if (x > kj) term += 3 * (x - kj) ** 2;
            if (x > kk1) term -= 3 * ((kk - kj) / (kk - kk1)) * (x - kk1) ** 2;
            if (x > kk) term += 3 * ((kk1 - kj) / (kk - kk1)) * (x - kk) ** 2;

            dbasis.push(term);
        }

        return dbasis;
    }

    survival(t) {
        if (t <= 0) return 1;
        const logT = Math.log(t);
        const basis = this.basisFunction(logT, this.knots);
        const eta = basis.reduce((sum, b, i) => sum + b * (this.gammas[i] || 0), 0);

        if (this.scale === 'hazard') {
            return Math.exp(-Math.exp(eta));
        } else if (this.scale === 'odds') {
            return 1 / (1 + Math.exp(eta));
        } else {
            // Normal scale
            const lognorm = new LogNormalDistribution();
            return AlmTail.pnormUpper(eta);
        }
    }

    hazard(t) {
        if (t <= 0) return 0;
        const logT = Math.log(t);
        const basis = this.basisFunction(logT, this.knots);
        const dbasis = this.basisDerivative(logT, this.knots);

        const eta = basis.reduce((sum, b, i) => sum + b * (this.gammas[i] || 0), 0);
        const deta = dbasis.reduce((sum, b, i) => sum + b * (this.gammas[i] || 0), 0);

        if (this.scale === 'hazard') {
            return (deta / t) * Math.exp(eta);
        } else if (this.scale === 'odds') {
            const expEta = Math.exp(eta);
            return (deta / t) * expEta / ((1 + expEta) ** 2 * (1 / (1 + expEta)));
        } else {
            const lognorm = new LogNormalDistribution();
            const s = this.survival(t);
            return s > 0 ? lognorm.normPDF(eta) * deta / (t * s) : 0;
        }
    }

    cumHazard(t) {
        return -Math.log(Math.max(this.survival(t), 1e-10));
    }

    density(t) {
        return this.hazard(t) * this.survival(t);
    }

    fit(events, options = {}) {
        const { maxIterations = 1000, tolerance = 1e-8, nKnots = 3 } = options;

        // Set knots at quantiles of log event times
        const logTimes = events.flatMap(e => Array(e.events).fill(Math.log(e.time))).sort((a, b) => a - b);

        if (logTimes.length < nKnots) {
            throw new Error('Not enough events to fit spline model');
        }

        this.knots = [];
        for (let i = 0; i < nKnots; i++) {
            const idx = Math.floor((i + 1) * logTimes.length / (nKnots + 1));
            this.knots.push(logTimes[idx]);
        }

        // Initial gammas
        this.gammas = new Array(nKnots).fill(0);
        this.gammas[0] = -2;  // Intercept for reasonable survival
        this.gammas[1] = 0.5; // Linear term
        this.nParams = nKnots;

        // Nelder-Mead optimization
        const lognorm = new LogNormalDistribution();
        const result = lognorm.nelderMead(
            // inadmissible coefficients get a large finite value: the simplex sort cannot order Infinity - Infinity
            (p) => { const ll = this.evalLogLikelihood(events, p); return Number.isFinite(ll) ? -ll : 1e300; },
            this.gammas,
            { maxIterations, tolerance }
        );

        this.gammas = result.params;

        return {
            parameters: { knots: this.knots, gammas: this.gammas, scale: this.scale },
            logLikelihood: this.calculateLogLikelihood(events),
            convergence: result.converged,
            iterations: result.iterations
        };
    }

    evalLogLikelihood(events, gammas) {
        const oldGammas = this.gammas;
        this.gammas = gammas;

        // A spline whose hazard is not positive at an observed event time is not a survival model: its
        // likelihood is zero. The term used to be skipped instead, so such coefficients scored better than
        // any admissible fit (an event's log hazard is usually negative) and the search ended there, with
        // survival of 1 at every time and a log-likelihood near 0.
        let ll = 0;
        for (const e of events) {
            if (e.events > 0) {
                const h = this.hazard(e.time);
                if (!(h > 0)) { ll = -Infinity; break; }
                ll += e.events * Math.log(h);
            }
            ll -= (e.events + e.censored) * this.cumHazard(e.time);
        }

        this.gammas = oldGammas;
        return Number.isNaN(ll) ? -Infinity : ll;
    }

    calculateLogLikelihood(events) {
        return this.evalLogLikelihood(events, this.gammas);
    }
}


// Export for use in browser and Node.js
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        SurvivalAnalysisEngine,
        ExponentialDistribution,
        WeibullDistribution,
        LogNormalDistribution,
        LogLogisticDistribution,
        GompertzDistribution,
        GeneralizedGammaDistribution,
        RoystonParmarSpline
    };
}

// Browser global
if (typeof window !== 'undefined') {
    window.SurvivalAnalysisEngine = SurvivalAnalysisEngine;
    window.SurvivalDistributions = {
        Exponential: ExponentialDistribution,
        Weibull: WeibullDistribution,
        LogNormal: LogNormalDistribution,
        LogLogistic: LogLogisticDistribution,
        Gompertz: GompertzDistribution,
        GeneralizedGamma: GeneralizedGammaDistribution,
        RoystonParmar: RoystonParmarSpline
    };
}
