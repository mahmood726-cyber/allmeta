/**
 * HTA "Evidence to model": EVPPI of the POOLED EFFECT (partial value of information). How much of the expected value of perfect
 * information (EVPI) would be removed if only the pooled effect were known exactly, with everything else left uncertain?
 *
 * Two estimators on the same probabilistic draws, for the two-option decision (treat with the new treatment, or not), at each willingness to
 * pay w, with y_i = w * dQ_i - dC_i the incremental net benefit of draw i and theta_i its pooled log effect:
 *   EVPI     = mean max(y_i, 0) - max(mean y_i, 0)
 *   EVPPI    = mean max(f_i, 0) - max(mean f_i, 0), f_i = the fit of y on a natural cubic spline of theta (ordinary least squares, knots at the
 *              quantiles (0..df)/df of theta, so df - 1 interior knots; Strong, Oakley and Brennan 2014; the span of splines::ns(theta, df) + intercept)
 *   EVPPI_so = the block estimator of Strong and Oakley: the draws ordered by theta are cut into B blocks of equal size; mean over blocks of
 *              max(block mean of y, 0), minus max(mean y, 0). It is biased upward when blocks are small; it is shown as a cross-check.
 * Nothing is dropped: a draw that cannot be calculated refuses the whole analysis. Refused too: a pooled effect with no spread or fewer
 * distinct values than the spline needs. Reference: hub/shared/tests/unit/hta-pooled-evppi-r-validation.R (base R), and voi::evppi / voi::evpi in
 * HTA/validation/pooled-evppi-real-packages.R.
 */
(function (root) {
    'use strict';
    function isNum(x) { return typeof x === 'number' && isFinite(x); }
    var DEFAULT_DF = 5, MIN_DRAWS = 200, MAX_DRAWS = 100000;

    function quantile7(sorted, p) { var n = sorted.length, h = (n - 1) * p, lo = Math.floor(h), hi = Math.ceil(h); return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]); }

    /** Restricted (natural) cubic spline basis with knots t[0..K-1]: intercept, x, then K-2 cubic terms (Harrell). x is on its own scale. */
    function rcsBasis(x, t) {
        var K = t.length, tK = t[K - 1], tK1 = t[K - 2], t1 = t[0], rows = [], i, j, xi, r, p3 = function (v) { return v > 0 ? v * v * v : 0; }, norm = (tK - t1) * (tK - t1);
        for (i = 0; i < x.length; i++) {
            xi = x[i]; r = [1, xi];
            for (j = 0; j < K - 2; j++) r.push((p3(xi - t[j]) - p3(xi - tK1) * (tK - t[j]) / (tK - tK1) + p3(xi - tK) * (tK1 - t[j]) / (tK - tK1)) / norm);
            rows.push(r);
        }
        return rows;
    }

    /** Least-squares fit by Householder QR: returns the fitted values, or null when the columns are numerically dependent. */
    function lsFit(X, y) {
        var n = X.length, p = X[0].length, k, i, j, s, norm, vk, tau, d = [], cn = new Array(p);
        for (j = 0; j < p; j++) { s = 0; for (i = 0; i < n; i++) s += X[i][j] * X[i][j]; cn[j] = Math.sqrt(s); if (!(cn[j] > 0) || !isFinite(cn[j])) return null; }
        X = X.map(function (r) { return r.map(function (v, q) { return v / cn[q]; }); });   // unit columns first: the rank test then does not depend on the scale of a column
        var A = X.map(function (r) { return r.slice(); }), b = y.slice();
        for (k = 0; k < p; k++) {
            s = 0; for (i = k; i < n; i++) s += A[i][k] * A[i][k]; norm = Math.sqrt(s);
            if (!(norm > 1e-10)) return null;
            if (A[k][k] > 0) norm = -norm;
            d.push(norm); vk = A[k][k] - norm; A[k][k] = vk;
            tau = 0; for (i = k; i < n; i++) tau += A[i][k] * A[i][k]; if (!(tau > 0)) return null;
            for (j = k + 1; j < p; j++) { s = 0; for (i = k; i < n; i++) s += A[i][k] * A[i][j]; s = 2 * s / tau; for (i = k; i < n; i++) A[i][j] -= s * A[i][k]; }
            s = 0; for (i = k; i < n; i++) s += A[i][k] * b[i]; s = 2 * s / tau; for (i = k; i < n; i++) b[i] -= s * A[i][k];
        }
        for (k = 0; k < p; k++) if (!(Math.abs(d[k]) > 1e-10)) return null;
        var beta = new Array(p);
        for (k = p - 1; k >= 0; k--) { s = b[k]; for (j = k + 1; j < p; j++) s -= A[k][j] * beta[j]; beta[k] = s / d[k]; }
        return X.map(function (r) { var f = 0, q; for (q = 0; q < p; q++) f += r[q] * beta[q]; return f; });
    }

    function meanOf(a) { var s = 0, i, n = a.length; for (i = 0; i < n; i++) s += a[i] / n; return s; }
    function maxPos(a) { var s = 0, i, n = a.length; for (i = 0; i < n; i++) if (a[i] > 0) s += a[i] / n; return s; }

    /** Blocks for the block estimator: the divisor of n nearest to n / 50 with block size from 25 to 200, else (n not divisible) n / 50 with the remainder in the last block. */
    function defaultBlocks(n) {
        var best = null, b, target = n / 50;
        for (b = 2; b <= Math.floor(n / 25); b++) if (n % b === 0 && n / b <= 200 && (best === null || Math.abs(b - target) < Math.abs(best - target))) best = b;
        return best !== null ? best : Math.max(2, Math.round(target));
    }

    function validateInput(theta, dC, dQ, wtps, opts) {
        var errs = [], n = theta && theta.length, o = opts || {}, df = o.df === undefined ? DEFAULT_DF : o.df;
        if (!Array.isArray(theta) || !Array.isArray(dC) || !Array.isArray(dQ) || dC.length !== n || dQ.length !== n) return ['The draws of the pooled effect, the extra cost and the extra QALYs must be lists of the same length.'];
        if (!(n >= MIN_DRAWS && n <= MAX_DRAWS)) errs.push('EVPPI needs between ' + MIN_DRAWS + ' and ' + MAX_DRAWS + ' probabilistic draws (you have ' + n + ').');
        if (!(isNum(df) && Math.floor(df) === df && df >= 3 && df <= 10)) errs.push('The number of spline degrees of freedom must be a whole number from 3 to 10.');
        if (!Array.isArray(wtps) || wtps.length === 0 || !wtps.every(function (w) { return isNum(w) && w >= 0; })) errs.push('The willingness to pay values must be numbers of at least 0.');
        if (!theta.every(isNum) || !dC.every(isNum) || !dQ.every(isNum)) errs.push('A draw is not a number, so the analysis is not reported; nothing was skipped or replaced.');
        if (o.blocks !== undefined && !(isNum(o.blocks) && Math.floor(o.blocks) === o.blocks && o.blocks >= 2 && o.blocks <= n / 2)) errs.push('The number of blocks must be a whole number from 2 to half the number of draws.');
        return errs;
    }

    /**
     * EVPI and EVPPI of theta at each willingness to pay. Returns { errors } or { errors: [], n, df, blocks, blockRemainder, knots, wtp, evpi, evppi, evppiBlocks, share, fitted }.
     * fitted: the regression fit of y on theta at each wtp (one list per wtp), kept so the fit can be checked.
     */
    function evppiFromDraws(theta, dC, dQ, wtps, opts) {
        var errs = validateInput(theta, dC, dQ, wtps, opts);
        if (errs.length) return { errors: errs };
        var o = opts || {}, n = theta.length, df = o.df === undefined ? DEFAULT_DF : o.df, B = o.blocks === undefined ? defaultBlocks(n) : o.blocks, i, k;
        var sorted = theta.slice().sort(function (a, b) { return a - b; }), lo = sorted[0], hi = sorted[n - 1];
        if (!(hi > lo)) return { errors: ['The pooled effect has no spread across the draws (its standard error is 0), so its value of information is 0 by construction and is not estimated.'] };
        var knotsRaw = []; for (k = 0; k <= df; k++) knotsRaw.push(quantile7(sorted, k / df));
        for (k = 1; k < knotsRaw.length; k++) if (!(knotsRaw[k] > knotsRaw[k - 1])) return { errors: ['Too many draws share the same pooled effect for a spline with ' + df + ' degrees of freedom (its knots are not distinct).'] };
        var sc = function (v) { return (v - lo) / (hi - lo); }, knots = knotsRaw.map(sc), X = rcsBasis(theta.map(sc), knots);
        var order = []; for (i = 0; i < n; i++) order.push(i);
        order.sort(function (a, b) { return theta[a] - theta[b] || a - b; });   // stable: ties in theta keep the order the draws came in
        var m = Math.floor(n / B), res = { errors: [], n: n, df: df, blocks: B, blockRemainder: n - m * B, knots: knotsRaw, wtp: wtps.slice(), evpi: [], evppi: [], evppiBlocks: [], share: [], fitted: [] };
        wtps.forEach(function (w) {
            var y = new Array(n), big = 0; for (i = 0; i < n; i++) { y[i] = w * dQ[i] - dC[i]; if (!isNum(y[i])) { res.errors.push('The net benefit of a draw is too large to be a number; check the costs and the QALYs.'); return; } big = Math.max(big, Math.abs(y[i])); }
            if (big === 0) { res.evpi.push(0); res.evppi.push(0); res.evppiBlocks.push(0); res.share.push(null); res.fitted.push(y.slice()); return; }
            for (i = 0; i < n; i++) y[i] /= big;   // work on a unit scale and scale the results back: no overflow, no loss of the rank test
            var evpi = maxPos(y) - Math.max(meanOf(y), 0);
            var f = lsFit(X, y);
            if (f === null) { res.errors.push('The spline could not be fitted (the columns are numerically dependent); lower the degrees of freedom.'); return; }
            var evppi = maxPos(f) - Math.max(meanOf(f), 0), sum = 0, b, s, cnt;
            for (b = 0; b < B; b++) { s = 0; cnt = b === B - 1 ? n - m * (B - 1) : m; for (i = 0; i < cnt; i++) s += y[order[b * m + i]]; s /= cnt; sum += (s > 0 ? s : 0) * cnt / n; }   // each block weighted by its size, so an unequal last block cannot make the value negative
            var so = sum - Math.max(meanOf(y), 0), back = function (v) { return v * big; }, vals = [back(evpi), back(evppi), back(so)];
            if (!vals.every(isNum)) { res.errors.push('The value of information is too large to be a number; check the costs and the QALYs.'); return; }
            res.evpi.push(vals[0]); res.evppi.push(vals[1]); res.evppiBlocks.push(vals[2]); res.share.push(vals[0] > 0 ? vals[1] / vals[0] : null); res.fitted.push(f.map(back));
        });
        return res.errors.length ? { errors: res.errors } : res;
    }

    /**
     * EVPPI of the pooled effect for a model object (PooledModel / PooledTree / PooledSurvival: validate, sample, run): the draws are made
     * and run here, the same way the page's probabilistic analysis makes them. A draw with no usable result refuses the whole analysis.
     */
    function psa(model, spec, n, seed, wtps, kind, opts) {
        var errs = model.validate(spec);
        if (errs.length) return { errors: errs };
        if (!(isNum(n) && n >= MIN_DRAWS && n <= MAX_DRAWS && Math.floor(n) === n)) return { errors: ['EVPPI needs between ' + MIN_DRAWS + ' and ' + MAX_DRAWS + ' probabilistic draws.'] };
        var draws = model.sample(spec, n, seed, kind), theta = [], dC = [], dQ = [], i, r;
        for (i = 0; i < draws.length; i++) {
            r = model.run(spec, draws[i], []);
            if (r.errors && r.errors.length) return { errors: ['Probabilistic draw ' + (i + 1) + ' gave no usable value (' + r.errors[0] + ') so the analysis is not reported; nothing was skipped or replaced.'] };
            if (!isNum(draws[i].logEffect)) return { errors: ['Probabilistic draw ' + (i + 1) + ' has no pooled effect.'] };
            theta.push(draws[i].logEffect); dC.push(r.incrementalCost); dQ.push(r.incrementalQaly);
        }
        var out = evppiFromDraws(theta, dC, dQ, wtps, opts);
        if (out.errors.length === 0) { out.seed = seed; out.kind = kind || 'confidence'; out.theta = theta; out.dC = dC; out.dQ = dQ; }
        return out;
    }

    /** Hand-off: a new block; every existing field is left as it is. */
    function applyToHandoff(h, ev) {
        if (!ev || !ev.errors || ev.errors.length) return h;
        h.evppi_pooled_effect = { method: 'natural_cubic_spline_regression', degrees_of_freedom: ev.df, draws: ev.n, seed: ev.seed === undefined ? null : ev.seed, effect_uncertainty: ev.kind || null, block_estimator_blocks: ev.blocks,
            by_wtp: ev.wtp.map(function (w, i) { return { wtp: w, evpi: ev.evpi[i], evppi: ev.evppi[i], evppi_block_estimator: ev.evppiBlocks[i], share_of_evpi: ev.share[i] }; }) };
        if (h.nice_reference_case_flags && h.nice_reference_case_flags.indexOf('evppi_pooled_effect_estimated') < 0) h.nice_reference_case_flags.push('evppi_pooled_effect_estimated');
        return h;
    }

    var api = { evppiFromDraws: evppiFromDraws, psa: psa, applyToHandoff: applyToHandoff, defaultBlocks: defaultBlocks, rcsBasis: rcsBasis, lsFit: lsFit, quantile7: quantile7, DEFAULT_DF: DEFAULT_DF, MIN_DRAWS: MIN_DRAWS, MAX_DRAWS: MAX_DRAWS };
    if (typeof window !== 'undefined') window.PooledEvppi = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.PooledEvppi = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
