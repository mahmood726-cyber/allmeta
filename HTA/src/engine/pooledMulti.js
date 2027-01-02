/**
 * Multi-strategy model for "Evidence to model": three or more strategies in the Markov cohort model, driven by treatment effects
 * against a reference (as a network meta-analysis gives them: log ratios with a covariance). Nothing here is a new statistic:
 * each strategy is one PooledModel arm (PooledModel.runArm); this file adds the joint draw of the effects, the incremental analysis
 * (strong and extended dominance, ICER frontier), CEAC and CEAF across strategies, and EVPI across strategies.
 *
 * Strategy 1 is the reference (the comparator). Strategies 2..n carry logEst = log ratio against the reference. The covariance
 * of those n-1 log ratios is `cov` (n-1 by n-1); without it the effects are treated as independent, and the result says so.
 */
(function (root) {
    'use strict';
    var PM = function () { return root.PooledModel || (typeof module !== 'undefined' && module.exports && require('./pooledModel.js')); };
    var MAX_STRATEGIES = 8, MIN_BETA_SHAPE = 0.1, MIN_GAMMA_SHAPE = 0.1;
    function isNum(x) { return typeof x === 'number' && isFinite(x); }

    // ---- incremental analysis: the algorithm of dampack::calculate_icers -------------------------------------------------
    /** Status 'ND' (on the frontier), 'D' (strongly dominated) or 'ED' (extended dominance) for every strategy, in the input order, with the ICERs of the frontier. */
    function frontier(names, cost, effect) {
        var n = names.length, idx = [], i, j;
        for (i = 0; i < n; i++) idx.push(i);
        idx.sort(function (a, b) { return cost[a] - cost[b] || effect[b] - effect[a] || a - b; });   // cost ascending, ties by effect descending
        var status = new Array(n), dom = {};
        for (i = 0; i < n; i++) status[i] = 'ND';
        for (i = 0; i < n - 1; i++) for (j = i + 1; j < n; j++) if (effect[idx[j]] <= effect[idx[i]]) dom[idx[j]] = true;   // later (dearer) and no better than an earlier one
        Object.keys(dom).forEach(function (k) { status[+k] = 'D'; });
        var ed = {}, nd, icers, incC, incE, pass;
        for (pass = 0; pass <= n; pass++) {
            nd = idx.filter(function (k) { return !dom[k] && !ed[k]; });
            icers = []; incC = []; incE = [];
            for (i = 0; i < nd.length; i++) {
                incC.push(i === 0 ? null : cost[nd[i]] - cost[nd[i - 1]]); incE.push(i === 0 ? null : effect[nd[i]] - effect[nd[i - 1]]);
                icers.push(i === 0 ? null : incC[i] / incE[i]);
            }
            if (nd.length <= 2) break;
            var found = false;
            for (i = 1; i < nd.length - 1; i++) if (icers[i] > icers[i + 1]) { ed[nd[i]] = true; found = true; }
            if (!found) break;
        }
        Object.keys(ed).forEach(function (k) { status[+k] = 'ED'; });
        var icer = new Array(n), ic = new Array(n), ie = new Array(n);
        for (i = 0; i < n; i++) { icer[i] = null; ic[i] = null; ie[i] = null; }
        nd.forEach(function (k, p) { icer[k] = icers[p]; ic[k] = incC[p]; ie[k] = incE[p]; });
        return { status: status, icer: icer, incCost: ic, incEffect: ie, frontier: nd.map(function (k) { return names[k]; }), order: nd };
    }

    // ---- validation -----------------------------------------------------------------------------------------------------
    function shim(spec) {
        var st = spec.strategies || [];
        return { effect: { measure: (spec.effect || {}).measure, logEst: 0, se: 0 }, baseline: spec.baseline, settings: spec.settings,
            costs: { drugInt: st.length ? st[0].drug : NaN, drugComp: st.length ? st[0].drug : NaN, well: (spec.costs || {}).well, prog: (spec.costs || {}).prog }, utilities: spec.utilities,
            uncertainty: Object.assign({}, spec.uncertainty || {}, { drugInt: 0, drugComp: 0, drug: 0 }) };
    }
    function cholesky(a) {   // lower factor of a symmetric positive semi-definite matrix, or null
        var m = a.length, L = [], i, j, k, s, scale = 0;
        for (i = 0; i < m; i++) scale = Math.max(scale, Math.abs(a[i][i]));
        for (i = 0; i < m; i++) { L.push(new Array(m).fill(0)); }
        for (j = 0; j < m; j++) {
            s = a[j][j]; for (k = 0; k < j; k++) s -= L[j][k] * L[j][k];
            if (s < -1e-10 * Math.max(scale, 1e-300)) return null;
            L[j][j] = s > 1e-14 * Math.max(scale, 1e-300) ? Math.sqrt(s) : 0;
            for (i = j + 1; i < m; i++) {
                s = a[i][j]; for (k = 0; k < j; k++) s -= L[i][k] * L[j][k];
                if (L[j][j] === 0) { if (Math.abs(s) > 1e-8 * Math.max(scale, 1e-300)) return null; L[i][j] = 0; } else L[i][j] = s / L[j][j];
            }
        }
        return L;
    }
    function covOf(spec) {
        var m = spec.strategies.length - 1, i, j, c = [];
        for (i = 0; i < m; i++) { c.push([]); for (j = 0; j < m; j++) c[i].push(spec.cov ? spec.cov[i][j] : (i === j ? spec.strategies[i + 1].se * spec.strategies[i + 1].se : 0)); }
        return c;
    }
    /** needDraws: the standard errors of the effects are needed only when draws are made (and no covariance is given). */
    function validate(spec, needDraws) {
        var errs = PM().validate(shim(spec)).filter(function (e) { return !/pooled effect|new treatment cost|comparator cost/.test(e); });
        var st = spec.strategies;
        if (!Array.isArray(st) || st.length < 2 || st.length > MAX_STRATEGIES) { errs.push('Give between 2 and ' + MAX_STRATEGIES + ' strategies (the first is the reference).'); return errs; }
        var seen = new Set(), m = st.length - 1;
        st.forEach(function (s, i) {
            if (!s.name || typeof s.name !== 'string' || !s.name.trim()) errs.push('Strategy ' + (i + 1) + ' has no name.');
            else if (seen.has(s.name)) errs.push('The name "' + s.name + '" is used twice.'); else seen.add(s.name);
            if (!isNum(s.drug)) errs.push('The drug cost of "' + s.name + '" is not a number.');
            if (i > 0) {
                if (!isNum(s.logEst)) errs.push('The effect of "' + s.name + '" (log scale) is not a number.');
                if (needDraws && !spec.cov && !(isNum(s.se) && s.se >= 0)) errs.push('The standard error of the effect of "' + s.name + '" must be a number of at least 0.');
            }
        });
        if (spec.cov) {
            var okShape = Array.isArray(spec.cov) && spec.cov.length === m && spec.cov.every(function (r) { return Array.isArray(r) && r.length === m && r.every(isNum); });
            if (!okShape) errs.push('The covariance of the effects must be a ' + m + ' by ' + m + ' matrix of numbers (one row and column for each strategy after the first).');
            else {
                var sym = spec.cov.every(function (r, i) { return r.every(function (v, j) { return Math.abs(v - spec.cov[j][i]) <= 1e-9 * Math.max(1e-300, Math.abs(v), Math.abs(spec.cov[j][i])) + 1e-15; }); });
                if (!sym) errs.push('The covariance matrix of the effects is not symmetric.');
                else if (spec.cov.some(function (r, i) { return r[i] < 0; }) || !cholesky(spec.cov)) errs.push('The covariance matrix of the effects is not positive semi-definite (a variance is negative, or the correlations are impossible); check it.');
            }
        }
        var tau2 = (spec.effectExtra || {}).tau2;
        if (tau2 !== undefined && tau2 !== null && !(isNum(tau2) && tau2 >= 0)) errs.push('tau2 must be a number of at least 0.');
        var df = (spec.effectExtra || {}).df; if (df !== undefined && df !== null && !(isNum(df) && df > 0)) errs.push('The degrees of freedom must be a number above 0.');
        var q = spec.uncertainty || {};
        if (q.drug !== undefined && q.drug !== null) {
            if (!Array.isArray(q.drug) || q.drug.length !== st.length) errs.push('Give one standard error of the drug cost for each strategy.');
            else q.drug.forEach(function (se, i) {
                if (!(isNum(se) && se >= 0)) errs.push('The standard error of the drug cost of "' + st[i].name + '" must be a number of at least 0.');
                else if (se > 0 && !(st[i].drug > 0)) errs.push('The drug cost of "' + st[i].name + '" is ' + (st[i].drug < 0 ? 'negative' : 'zero') + ', so its standard error must be 0.');
                else if (se > 0 && !(Math.pow(st[i].drug / se, 2) >= MIN_GAMMA_SHAPE)) errs.push('The standard error of the drug cost of "' + st[i].name + '" is too large (the Gamma distribution it implies is almost all at 0); make it smaller, or 0 to keep it fixed.');
            });
        }
        [['cWell', (spec.costs || {}).well], ['cProg', (spec.costs || {}).prog]].forEach(function (x) { if (q[x[0]] > 0 && isNum(x[1]) && x[1] > 0 && !(Math.pow(x[1] / q[x[0]], 2) >= MIN_GAMMA_SHAPE)) errs.push('The standard error of ' + x[0] + ' is too large (the Gamma distribution it implies is almost all at 0).'); });
        [['pEvent', (spec.baseline || {}).pEvent], ['dBg', (spec.baseline || {}).dBg], ['dProg', (spec.baseline || {}).dProg], ['uWell', (spec.utilities || {}).well], ['uProg', (spec.utilities || {}).prog]].forEach(function (x) {
            if (q[x[0]] > 0 && isNum(x[1]) && x[1] > 0 && x[1] < 1) { var b = PM().betaFrom(x[1], q[x[0]]); if (!b || !(b.a >= MIN_BETA_SHAPE && b.b >= MIN_BETA_SHAPE)) errs.push('The standard error of ' + x[0] + ' is too large for a value of ' + x[1] + ' (the Beta distribution it implies is too extreme).'); }
        });
        return errs;
    }

    // ---- one set of inputs ---------------------------------------------------------------------------------------------
    /** Deterministic point or one draw. draw keys (all optional): logEffect [n-1], pEvent, dBg, dProg, uWell, uProg, cWell, cProg, drug [n]. A key that is present but not a number is refused. */
    function run(spec, draw) {
        var errs = validate(spec);
        if (errs.length) return { errors: errs };
        var pm = PM(), d = draw || {}, has = function (k) { return Object.prototype.hasOwnProperty.call(d, k); }, st = spec.strategies, n = st.length, j;
        var g = function (k, fb) { return has(k) ? d[k] : fb; };
        var vals = { pEvent: g('pEvent', spec.baseline.pEvent), dBg: g('dBg', spec.baseline.dBg), dProg: g('dProg', spec.baseline.dProg), cWell: g('cWell', spec.costs.well), cProg: g('cProg', spec.costs.prog), uWell: g('uWell', spec.utilities.well), uProg: g('uProg', spec.utilities.prog) };
        if (!Object.keys(vals).every(function (k) { return isNum(vals[k]); })) return { errors: ['A value in the inputs or in a draw is not a number.'] };
        var le = has('logEffect') ? d.logEffect : st.slice(1).map(function (s) { return s.logEst; });
        if (!Array.isArray(le) || le.length !== n - 1 || !le.every(isNum)) return { errors: ['The effects of the strategies are not all numbers.'] };
        var drug = has('drug') ? d.drug : st.map(function (s) { return s.drug; });
        if (!Array.isArray(drug) || drug.length !== n || !drug.every(isNum)) return { errors: ['The drug costs are not all numbers.'] };
        var pe = [vals.pEvent], capped = [false];
        for (j = 1; j < n; j++) {
            var p = pm.applyEffect(spec.effect.measure, vals.pEvent, Math.exp(le[j - 1]));
            if (vals.pEvent + vals.dBg <= 1 && p + vals.dBg > 1) { p = 1 - vals.dBg; capped.push(true); } else capped.push(false);   // held at the most that is possible, never dropped
            pe.push(p);
        }
        if (vals.pEvent + vals.dBg > 1) return { errors: ['Progression plus background death exceeds 1 in a cycle.'] };
        var cost = [], qaly = [], trace = [];
        for (j = 0; j < n; j++) {
            var a = pm.runArm({ pe: pe[j], dBg: vals.dBg, dProg: vals.dProg, cWell: vals.cWell + drug[j], cProg: vals.cProg, uWell: vals.uWell, uProg: vals.uProg }, spec.settings);
            cost.push(a.cost); qaly.push(a.qaly); trace.push(a.trace);
        }
        if (!cost.every(isNum) || !qaly.every(isNum)) return { errors: ['The model gave a value that is not a number; check the inputs.'] };
        var fr = frontier(st.map(function (s) { return s.name; }), cost, qaly);
        if (!fr.icer.concat(fr.incCost, fr.incEffect).every(function (v) { return v === null || isNum(v); })) return { errors: ['A cost per QALY gained is too large to be a number; check the costs and the effects.'] };
        return { errors: [], pe: pe, cost: cost, qaly: qaly, trace: trace, capped: capped, frontier: fr };
    }

    // ---- draws ------------------------------------------------------------------------------------------------------------
    function sample(spec, n, seed, kind) {
        var pm = PM(), rng = pm.makeRng(seed), u = spec.uncertainty || {}, st = spec.strategies, m = st.length - 1, i, j, k;
        var cov = covOf(spec), ex = spec.effectExtra || {}, tau2 = ex.tau2 || 0;
        if (kind === 'prediction') for (i = 0; i < m; i++) for (j = 0; j < m; j++) cov[i][j] += i === j ? tau2 : tau2 / 2;   // a new study: each contrast varies by tau2, two contrasts share the reference arm (covariance tau2/2)
        var L = cholesky(cov), df = isNum(ex.df) && ex.df > 0 ? ex.df : null;
        var bp = pm.betaFrom(spec.baseline.pEvent, u.pEvent), bd = pm.betaFrom(spec.baseline.dProg, u.dProg), bb = pm.betaFrom(spec.baseline.dBg, u.dBg);
        var bw = pm.betaFrom(spec.utilities.well, u.uWell), bq = pm.betaFrom(spec.utilities.prog, u.uProg);
        var gw = pm.gammaFrom(spec.costs.well, u.cWell), gp = pm.gammaFrom(spec.costs.prog, u.cProg);
        var gd = st.map(function (s, i2) { return pm.gammaFrom(s.drug, u.drug ? u.drug[i2] : 0); });
        var out = [];
        for (k = 0; k < n; k++) {
            var z = [], le = [];
            for (i = 0; i < m; i++) z.push(rng.normal(0, 1));
            var scale = df ? 1 / Math.sqrt(rng.gamma(df / 2, 2) / df) : 1;
            for (i = 0; i < m; i++) { var s = 0; for (j = 0; j <= i; j++) s += L[i][j] * z[j]; le.push(st[i + 1].logEst + s * scale); }
            var dr = { logEffect: le };
            if (bp) dr.pEvent = rng.beta(bp.a, bp.b); if (bd) dr.dProg = rng.beta(bd.a, bd.b); if (bb) dr.dBg = rng.beta(bb.a, bb.b);
            if (bw) dr.uWell = rng.beta(bw.a, bw.b); if (bq) dr.uProg = rng.beta(bq.a, bq.b);
            if (gw) dr.cWell = rng.gamma(gw.shape, gw.scale); if (gp) dr.cProg = rng.gamma(gp.shape, gp.scale);
            if (gd.some(function (x) { return !!x; })) dr.drug = gd.map(function (x, i2) { return x ? rng.gamma(x.shape, x.scale) : st[i2].drug; });
            out.push(dr);
        }
        return out;
    }

    // ---- summaries across strategies -----------------------------------------------------------------------------------------
    /** cost, qaly: S arrays of n numbers. Returns means, the frontier of the means, and for each willingness to pay: mean NMB, CEAC (n probabilities), CEAF, EVPI. */
    function summarise(names, cost, qaly, wtps) {
        var S = cost.length, n = names.length, i, j, mC = new Array(n).fill(0), mQ = new Array(n).fill(0);
        for (i = 0; i < S; i++) for (j = 0; j < n; j++) { mC[j] += cost[i][j]; mQ[j] += qaly[i][j]; }
        for (j = 0; j < n; j++) { mC[j] /= S; mQ[j] /= S; }
        var ceac = [], ceaf = [], ceafStrategy = [], evpi = [], meanNmb = [];
        wtps.forEach(function (w) {
            var cnt = new Array(n).fill(0), mN = new Array(n).fill(0), best = 0;
            for (i = 0; i < S; i++) {
                var bi = 0, bv = -Infinity;
                for (j = 0; j < n; j++) { var v = w * qaly[i][j] - cost[i][j]; mN[j] += v; if (v > bv) { bv = v; bi = j; } }
                cnt[bi]++; best += bv;
            }
            var bm = 0; for (j = 0; j < n; j++) { mN[j] /= S; if (mN[j] > mN[bm]) bm = j; }
            ceac.push(cnt.map(function (c) { return c / S; })); ceafStrategy.push(bm + 1); ceaf.push(cnt[bm] / S); meanNmb.push(mN); evpi.push(best / S - mN[bm]);
        });
        return { n: S, names: names, meanCost: mC, meanQaly: mQ, frontier: frontier(names, mC, mQ), wtp: wtps.slice(), meanNmb: meanNmb, ceac: ceac, ceaf: ceaf, ceafStrategy: ceafStrategy, evpi: evpi };
    }

    /** Full probabilistic run. A draw that fails fails the run (nothing dropped, nothing replaced). */
    function psa(spec, nDraws, seed, wtps, kind) {
        var errs = validate(spec, true);
        if (errs.length) return { errors: errs };
        var draws = sample(spec, nDraws, seed, kind), cost = [], qaly = [], capped = 0, i;
        for (i = 0; i < draws.length; i++) {
            var r = run(spec, draws[i]);
            if (r.errors.length) return { errors: ['Probabilistic draw ' + (i + 1) + ' gave no usable value (' + r.errors[0] + ') so the analysis is not reported; nothing was skipped or replaced.'] };
            cost.push(r.cost); qaly.push(r.qaly); if (r.capped.some(Boolean)) capped++;
        }
        var s = summarise(spec.strategies.map(function (x) { return x.name; }), cost, qaly, wtps);
        if (![].concat(s.meanCost, s.meanQaly, s.evpi).every(isNum)) return { errors: ['A mean over the probabilistic draws is too large to be a number; check the costs.'] };
        if (!s.frontier.icer.every(function (v) { return v === null || isNum(v); }) || !s.frontier.incCost.every(function (v) { return v === null || isNum(v); })) return { errors: ['A cost per QALY gained is too large to be a number; check the costs and the effects.'] };
        s.errors = []; s.capped = capped; s.draws = draws; s.cost = cost; s.qaly = qaly; s.kind = kind;
        return s;
    }

    /** Hand-off, backward compatible: the pairwise fields are for the strategy with the highest mean net benefit at 30,000 against the reference; every strategy is in `strategies`. */
    function handoff(spec, det, prob, opts) {
        opts = opts || {};
        var at = function (w, key) { var p = prob.wtp.indexOf(w); return p < 0 ? null : key(p); };
        var names = prob.names, n = names.length, p30 = prob.wtp.indexOf(30000), bi = 1, j;
        if (p30 >= 0) for (j = 1; j < n; j++) if (prob.meanNmb[p30][j] > prob.meanNmb[p30][bi]) bi = j;
        var inb = function (w) { return at(w, function (p) { return prob.meanNmb[p][bi] - prob.meanNmb[p][0]; }); };
        var pce = function (w) {   // probability that the strategy has the higher net benefit than the reference, over the draws
            if (!prob.cost || !prob.cost.length) return null;
            var c = 0, i; for (i = 0; i < prob.cost.length; i++) if (w * (prob.qaly[i][bi] - prob.qaly[i][0]) - (prob.cost[i][bi] - prob.cost[i][0]) >= 0) c++;
            return c / prob.cost.length;
        };
        var dC = prob.meanCost[bi] - prob.meanCost[0], dQ = prob.meanQaly[bi] - prob.meanQaly[0];
        return {
            source: 'hta', comparator: names[0], intervention: names[bi],
            icer_per_qaly: dQ !== 0 ? dC / dQ : null, nmb_at_20k: inb(20000), nmb_at_30k: inb(30000), nmb_at_25k: inb(25000), nmb_at_35k: inb(35000),
            prob_ce_20k: pce(20000), prob_ce_30k: pce(30000), prob_ce_25k: pce(25000), prob_ce_35k: pce(35000),
            incremental_cost: dC, incremental_qaly: dQ, budget_impact_year1: null,
            model_type: 'markov_cohort_multistrategy', discount_rate: spec.settings.discountCosts, horizon_years: spec.settings.horizon,
            strategies: {
                names: names, reference: names[0], mean_cost: prob.meanCost, mean_qaly: prob.meanQaly, frontier: prob.frontier.frontier, status: prob.frontier.status,
                icer_on_frontier: prob.frontier.icer, wtp: prob.wtp, ceac: prob.ceac, ceaf: prob.ceaf, ceaf_strategy: prob.ceafStrategy.map(function (k) { return names[k - 1]; }), evpi: prob.evpi,
                pairwise_fields_are_for: names[bi]
            },
            nice_reference_case_flags: []
        };
    }

    var api = { frontier: frontier, validate: validate, run: run, sample: sample, summarise: summarise, psa: psa, handoff: handoff, cholesky: cholesky, MAX_STRATEGIES: MAX_STRATEGIES };
    root.PooledMulti = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
