/**
 * HTA "Evidence to model": one pooled effect per subgroup, so that each subgroup gets its own cost per QALY.
 *
 * Every subgroup is the same model (Markov, decision tree or partitioned survival: whichever the page is on) with ONLY the pooled effect
 * replaced by that subgroup's pooled ratio and interval; baseline risk, costs, utilities and settings are shared. The subgroup's standard
 * error on the log scale comes from its interval exactly as for the overall effect (PooledModel.seFromInterval: normal, or t with k - 1
 * degrees of freedom when the interval is Hartung-Knapp and the subgroup's number of studies k is given).
 *
 * Subgroup difference (effect modification): Cochrane's test for subgroup differences, Q between = sum w_i (l_i - l_bar)^2 with
 * w_i = 1 / se_i^2 and l_bar the weighted mean of the subgroups' log ratios, on k - 1 degrees of freedom; p = upper tail of chi-square.
 * It assumes the subgroups are separate sets of participants, and uses the subgroups' standard errors as typed (it is not corrected for
 * between-study variance). Subgroup results are exploratory: with many subgroups some will differ by chance, and a subgroup cost per
 * QALY is only as good as the subgroup's effect estimate; the page says both.
 *
 * Text input, one subgroup per line: name; ratio; lower limit; upper limit [; number of studies]. The separator is a tab or a semicolon (tried in that
 * order, per line). A comma is NOT a separator: in many countries it is the decimal mark, and "1,5" must never be read as two numbers.
 */
(function (root) {
    'use strict';

    function PM() { return typeof PooledModel !== 'undefined' ? PooledModel : root.PooledModel; }
    function isNum(x) { return typeof x === 'number' && isFinite(x); }
    var MAX_SUBGROUPS = 12;

    function parseLines(text) {
        var rows = [], errs = [], names = Object.create(null);
        String(text === null || text === undefined ? '' : text).split(/\r?\n/).forEach(function (line, i) {
            if (!/\S/.test(line)) return;
            var sep = line.indexOf('\t') >= 0 ? '\t' : ';', f = line.split(sep).map(function (t) { return t.trim(); }), where = 'Line ' + (i + 1) + ': ';
            if (f.length < 4 || f.length > 5) { errs.push(where + 'give name, ratio, lower limit, upper limit (and optionally the number of studies), separated by a tab or a semicolon; a comma is not a separator.'); return; }
            var name = f[0], ratio = Number(f[1]), lo = Number(f[2]), hi = Number(f[3]), k = f.length === 5 ? Number(f[4]) : null;
            if ([f[1], f[2], f[3], f.length === 5 ? f[4] : '0'].some(function (t) { return /,/.test(t); })) { errs.push(where + 'a number contains a comma: write decimals with a point.'); return; }
            if (!name || name.length > 60) { errs.push(where + 'the name must be 1 to 60 characters.'); return; }
            if (names[name.toLowerCase()]) { errs.push(where + 'the name "' + name + '" is used twice.'); return; }
            if ([f[1], f[2], f[3]].some(function (t) { return t === ''; }) || !(isNum(ratio) && isNum(lo) && isNum(hi))) { errs.push(where + 'ratio and limits must be numbers.'); return; }
            if (!(lo > 0 && hi > lo && lo <= ratio && ratio <= hi)) { errs.push(where + 'needs 0 < lower limit <= ratio <= upper limit, with the limits different.'); return; }
            if (f.length === 5 && !(isNum(k) && k >= 1 && k === Math.floor(k))) { errs.push(where + 'the number of studies must be a whole number, 1 or more.'); return; }
            names[name.toLowerCase()] = 1; rows.push({ name: name, ratio: ratio, lo: lo, hi: hi, k: k });
        });
        if (!errs.length && rows.length < 1) errs.push('Give at least one subgroup.');
        if (!errs.length && rows.length > MAX_SUBGROUPS) errs.push('At most ' + MAX_SUBGROUPS + ' subgroups.');
        return { rows: errs.length ? [] : rows, errors: errs };
    }

    function lnGamma(x) {   // Lanczos, g = 7
        var c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
        if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
        x -= 1; var a = c[0], t = x + 7.5, i; for (i = 1; i < 9; i++) a += c[i] / (x + i);
        return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
    }
    /** Upper tail of chi-square with df degrees of freedom: Q(df / 2, q / 2), series for small x, continued fraction for large. */
    function chisqUpper(q, df) {
        if (!(q >= 0) || !(df >= 1)) return NaN;
        if (q === 0) return 1;
        var a = df / 2, x = q / 2, i, s, term, f, C, D, del, tiny = 1e-300;
        if (x < a + 1) { s = 1 / a; term = s; for (i = 1; i < 2000; i++) { term *= x / (a + i); s += term; if (Math.abs(term) < Math.abs(s) * 1e-16) break; } return Math.max(0, Math.min(1, 1 - s * Math.exp(-x + a * Math.log(x) - lnGamma(a)))); }
        // modified Lentz continued fraction for the upper incomplete gamma function
        var b = x + 1 - a; C = 1 / tiny; D = 1 / b; f = D;
        for (i = 1; i < 2000; i++) { var an = -i * (i - a); b += 2; D = an * D + b; if (Math.abs(D) < tiny) D = tiny; C = b + an / C; if (Math.abs(C) < tiny) C = tiny; D = 1 / D; del = C * D; f *= del; if (Math.abs(del - 1) < 1e-16) break; }
        return Math.max(0, Math.min(1, Math.exp(-x + a * Math.log(x) - lnGamma(a)) * f));
    }

    function withEffect(spec, r, ci) {
        var se = PM().seFromInterval(r.lo, r.hi, r.k, ci, 0.95), e = spec.effect;
        return Object.assign({}, spec, { effect: { measure: e.measure, logEst: Math.log(r.ratio), se: se, tau2: e.tau2, df: (ci === 'hk' || ci === 'floor') && r.k >= 2 ? r.k - 1 : null } });
    }

    /** M is PooledModel, PooledTree or PooledSurvival (whichever matches `spec`). opts: { ci, wtps, n (0 = no probabilistic run), seed, thresholdWtp }. */
    function run(M, spec, rows, opts) {
        opts = opts || {}; var wtps = opts.wtps || [], n = opts.n || 0, ci = opts.ci || 'z', out = [], i, r, s, det, prob, errs = [];
        if (!Array.isArray(rows) || rows.length < 1) return { errors: ['Give at least one subgroup.'] };
        if (rows.length > MAX_SUBGROUPS) return { errors: ['At most ' + MAX_SUBGROUPS + ' subgroups.'] };
        for (i = 0; i < rows.length; i++) {
            r = rows[i];
            try { s = withEffect(spec, r, ci); } catch (e) { return { errors: ['Subgroup "' + r.name + '": ' + e.message] }; }
            if (!(s.effect.se >= 1e-9 && isFinite(s.effect.se))) return { errors: ['Subgroup "' + r.name + '": the interval is too narrow to give a standard error (its log width must be at least about 0.000000005).'] };
            if ((ci === 'hk' || ci === 'floor') && !(r.k >= 2)) return { errors: ['Subgroup "' + r.name + '": a Hartung-Knapp interval needs its number of studies (2 or more).'] };
            det = M.run(s, null, wtps); if (det.errors && det.errors.length) return { errors: ['Subgroup "' + r.name + '": ' + det.errors.join(' ')] };
            prob = null;
            if (n > 0) { prob = M.psa(s, n, opts.seed, wtps, opts.kind || 'confidence'); if (prob.errors && prob.errors.length) return { errors: ['Subgroup "' + r.name + '": ' + prob.errors.join(' ')] }; }
            out.push({ name: r.name, ratio: r.ratio, lo: r.lo, hi: r.hi, k: r.k, se: s.effect.se, logRatio: s.effect.logEst, icer: det.icer, incrementalCost: det.incrementalCost, incrementalQaly: det.incrementalQaly, nmb: det.nmb, quadrant: det.quadrant,
                probCE: prob ? prob.ceac.map(function (c) { return { wtp: c.wtp, prob: c.prob }; }) : null, draws: prob ? prob.dC.length : 0, skipped: prob ? prob.skipped : 0, capped: prob ? prob.capped : 0 });
        }
        var test = null, testError = null;
        if (out.length >= 2) {
            var sw = 0, swl = 0, q = 0, w;
            out.forEach(function (o) { w = 1 / (o.se * o.se); sw += w; swl += w * o.logRatio; }); var lbar = swl / sw;
            out.forEach(function (o) { w = 1 / (o.se * o.se); q += w * (o.logRatio - lbar) * (o.logRatio - lbar); });
            test = { q: q, df: out.length - 1, p: chisqUpper(q, out.length - 1) };
            if (![test.q, test.p].every(isNum)) { test = null; testError = 'The test could not be computed for these subgroups.'; }
        }
        return { errors: errs, rows: out, test: test, testError: testError, wtps: wtps, n: n, ci: ci, kind: opts.kind || 'confidence' };
    }

    /** Adds the subgroup block to the hand-off. Nothing existing changes. */
    function applyToHandoff(h, res, meta) {
        if (!res || (res.errors && res.errors.length) || !res.rows) return h;
        var at = 30000;
        h.subgroups = { source: meta && meta.source || 'typed_by_user', effect_interval_method: res.ci === 'hk' ? 'hartung_knapp' : 'wald', probabilistic_draws_requested: res.n, effect_draws: res.kind === 'prediction' ? 'prediction_interval' : 'confidence_interval', exploratory: true,
            rows: res.rows.map(function (o) { var b = o.probCE && o.probCE.filter(function (c) { return c.wtp === at; })[0]; return { name: o.name, ratio: o.ratio, ci_lower: o.lo, ci_upper: o.hi, studies: o.k, icer_per_qaly: o.icer, incremental_cost: o.incrementalCost, incremental_qaly: o.incrementalQaly, nmb_at_30k: o.nmb[at] === undefined ? null : o.nmb[at], prob_cost_effective_at_30k: b ? b.prob : null, quadrant: o.quadrant, draws_used: o.draws, draws_refused: o.skipped }; }),
            difference_test: res.test ? { method: 'cochran_q_between_subgroups', q: res.test.q, df: res.test.df, p: res.test.p } : null };
        return h;
    }

    var api = { parseLines: parseLines, run: run, chisqUpper: chisqUpper, withEffect: withEffect, applyToHandoff: applyToHandoff, MAX_SUBGROUPS: MAX_SUBGROUPS };
    if (typeof window !== 'undefined') window.PooledSubgroup = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.PooledSubgroup = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
