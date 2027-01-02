/**
 * Pooled meta-analysis result (a hazard ratio) -> two-arm PARTITIONED SURVIVAL model, run by the page's PartitionedSurvivalEngine.
 *
 * The comparator's progression-free survival (PFS) and overall survival (OS) curves are typed: exponential (rate) or Weibull
 * (scale, shape; S = exp(-(t/scale)^shape), the flexsurv parametrisation), time in YEARS, costs and utilities PER YEAR. The pooled
 * hazard ratio is a proportional-hazards shift of the hazard of ONE curve of the new treatment, chosen by `target` ('pfs' or 'os'):
 * S_new(t) = S_comp(t)^HR; the other curve is the same in both arms. State membership is PFS(t) = min(S_pfs(t), S_os(t)),
 * Progressed(t) = S_os(t) - PFS(t), Dead(t) = 1 - S_os(t). The drug cost is paid per year while progression-free.
 * Only a hazard ratio is accepted: a risk or odds ratio is not a hazard ratio of a survival curve. Nothing is dropped from a
 * probabilistic run: a draw that is not a number fails the whole run.
 *
 * Probabilistic analysis: the pooled log hazard ratio from its interval (t draws for a Hartung-Knapp interval, prediction variance
 * se^2 + tau2 when asked) and the costs and utilities by mean and standard error (Gamma, Beta). The survival curves themselves are typed
 * as fixed: their uncertainty is NOT in the analysis, and the page says so.
 *
 * spec = { effect: {measure:'HR', logEst, se, tau2, df}, target: 'pfs'|'os',
 *          pfs: {dist, rate | scale, shape}, os: {dist, rate | scale, shape},
 *          costs: {drugInt, drugComp, pfs, prog, death}, utilities: {pfs, prog},
 *          settings: {horizon, cycle, counting: 'life-table'|'beginning'|'end', discountCosts, discountQalys},
 *          uncertainty: {drugInt, drugComp, cPfs, cProg, uPfs, uProg} }                  (standard errors; 0 = fixed)
 * Reference: hub/shared/tests/unit/hta-pooled-survival-r-validation.R (base R) and HTA/validation/pooled-survival-real-packages.R
 * (flexsurv, hesim, dampack, BCEA).
 */
(function (root) {
    'use strict';

    function PM() { return typeof PooledModel !== 'undefined' ? PooledModel : root.PooledModel; }
    function Engine() { return typeof PartitionedSurvivalEngine !== 'undefined' ? PartitionedSurvivalEngine : root.PartitionedSurvivalEngine; }
    /** The engine, without its extrapolation summary (median, RMST and landmark survival by a search over time: unused here, and most of the run time of a draw). */
    function makeEngine() { var e = new (Engine())(); e.getExtrapolationInfo = function () { return null; }; return e; }
    function isNum(x) { return typeof x === 'number' && isFinite(x); }
    var CYCLES = [1 / 12, 0.25, 1], COUNTING = { 'life-table': 'trapezoidal', beginning: 'start', end: 'end' }, MAX_HORIZON = 50, MIN_BETA_SHAPE = 0.1, MIN_GAMMA_SHAPE = 0.1;

    /** The cycle length as one of the three allowed values (a value typed or stored with fewer digits, such as 0.0833333333333333, is the month: the engine rounds its cycle count UP, so 12.0000000000000004 cycles would become 13). */
    function canonCycle(c) { var i; for (i = 0; i < CYCLES.length; i++) if (isNum(c) && Math.abs(c - CYCLES[i]) < 1e-9) return CYCLES[i]; return NaN; }
    function norm(spec) { var c = canonCycle(spec.settings.cycle); return c === spec.settings.cycle ? spec : Object.assign({}, spec, { settings: Object.assign({}, spec.settings, { cycle: c }) }); }

    function curveErrors(c, name) {
        var e = [];
        if (!c || (c.dist !== 'exponential' && c.dist !== 'weibull')) return [name + ' curve: choose exponential or Weibull.'];
        if (c.dist === 'exponential') { if (!(isNum(c.rate) && c.rate > 0)) e.push(name + ' curve: the rate must be a number above 0 (events per year).'); }
        else {
            if (!(isNum(c.scale) && c.scale > 0)) e.push(name + ' curve: the Weibull scale must be a number above 0 (years).');
            if (!(isNum(c.shape) && c.shape > 0)) e.push(name + ' curve: the Weibull shape must be a number above 0.');
        }
        return e;
    }

    function validate(spec) {
        var errs = [], e = spec.effect || {}, c = spec.costs || {}, u = spec.utilities || {}, s = spec.settings || {}, q = spec.uncertainty || {};
        if (e.measure !== 'HR') errs.push('A partitioned survival model needs a hazard ratio; a risk ratio or an odds ratio is not the ratio of two survival curves.');
        if (!isNum(e.logEst)) errs.push('The pooled effect (log scale) is not a number.');
        else if (!isNum(Math.exp(e.logEst)) || Math.exp(e.logEst) === 0) errs.push('The pooled hazard ratio is too far from 1 to be used.');
        if (!(isNum(e.se) && e.se >= 0)) errs.push('The standard error of the pooled effect must be a number of at least 0.');
        if (e.tau2 !== undefined && e.tau2 !== null && !(isNum(e.tau2) && e.tau2 >= 0)) errs.push('tau2 must be a number of at least 0.');
        if (spec.target !== 'pfs' && spec.target !== 'os') errs.push('Say which curve the hazard ratio acts on: progression-free survival or overall survival.');
        errs = errs.concat(curveErrors(spec.pfs, 'Progression-free survival'), curveErrors(spec.os, 'Overall survival'));
        if (!(isNum(s.horizon) && Math.floor(s.horizon) === s.horizon && s.horizon >= 1 && s.horizon <= MAX_HORIZON)) errs.push('The horizon must be a whole number of years from 1 to ' + MAX_HORIZON + '.');
        if (!isNum(canonCycle(s.cycle))) errs.push('The cycle length must be a month, a quarter or a year.');
        if (!COUNTING[s.counting]) errs.push('The counting method must be half-cycle (life-table), start of cycle or end of cycle.');
        ['discountCosts', 'discountQalys'].forEach(function (k) { if (!(isNum(s[k]) && s[k] >= 0 && s[k] < 1)) errs.push('The discount rate must be a number from 0 up to (not including) 1.'); });
        [['drugInt', 'Drug cost of the new treatment'], ['drugComp', 'Drug cost of the comparator'], ['pfs', 'Other cost per year when progression-free'], ['prog', 'Cost per year when progressed'], ['death', 'Cost of death']].forEach(function (x) {
            if (!isNum(c[x[0]])) errs.push(x[1] + ' is not a number.');
        });
        ['pfs', 'prog'].forEach(function (k) { if (!(isNum(u[k]) && u[k] >= 0 && u[k] <= 1)) errs.push('The utility when ' + (k === 'pfs' ? 'progression-free' : 'progressed') + ' must be a number from 0 to 1.'); });
        Object.keys(q).forEach(function (k) { if (q[k] !== undefined && q[k] !== null && !(isNum(q[k]) && q[k] >= 0)) errs.push('The standard error for ' + k + ' must be a number of at least 0.'); });
        [['uPfs', u.pfs, 'utility when progression-free'], ['uProg', u.prog, 'utility when progressed']].forEach(function (x) {
            if (q[x[0]] > 0 && isNum(x[1])) {
                if (!(q[x[0]] * q[x[0]] < x[1] * (1 - x[1]))) errs.push('The standard error of the ' + x[2] + ' is too large for a value of ' + x[1] + '; make it smaller, or 0 to keep the value fixed.');
                else { var bt = PM().betaFrom(x[1], q[x[0]]); if (!bt || !(bt.a >= MIN_BETA_SHAPE && bt.b >= MIN_BETA_SHAPE)) errs.push('The standard error of the ' + x[2] + ' is too large for a value of ' + x[1] + ' (the Beta distribution it implies is too extreme to draw from); make it smaller, or 0 to keep the value fixed.'); }
            }
        });
        [['drugInt', c.drugInt, 'drug cost of the new treatment'], ['drugComp', c.drugComp, 'drug cost of the comparator'], ['cPfs', c.pfs, 'other cost per year when progression-free'], ['cProg', c.prog, 'cost per year when progressed']].forEach(function (x) {
            if (q[x[0]] > 0 && !(x[1] > 0)) errs.push('The ' + x[2] + ' is ' + (x[1] < 0 ? 'negative' : 'zero') + ', so its standard error must be 0.');
            else if (q[x[0]] > 0 && isNum(x[1]) && !(Math.pow(x[1] / q[x[0]], 2) >= MIN_GAMMA_SHAPE)) errs.push('The standard error of the ' + x[2] + ' is too large for a value of ' + x[1] + ' (the Gamma distribution it implies is almost all at 0); make it smaller, or 0 to keep the value fixed.');
        });
        return errs;
    }

    function params(c) { return c.dist === 'exponential' ? { rate: c.rate } : { scale: c.scale, shape: c.shape }; }
    /** The curve with the hazard ratio applied: S(t)^hr, written as the same family with changed parameters (exponential rate*hr; Weibull scale*hr^(-1/shape)). Raising a survival value that has already underflowed to 0 would lose the new arm's survival. */
    function shifted(c, hr) {
        if (hr === 1) return params(c);
        return c.dist === 'exponential' ? { rate: c.rate * hr } : { scale: c.scale * Math.pow(hr, -1 / c.shape), shape: c.shape };
    }

    /** One arm as a project for PartitionedSurvivalEngine. pt: { hr, drug, cPfs, cProg, uPfs, uProg }. */
    function project(spec, hr, drug, pt) {
        var s = spec.settings, pfsHr = spec.target === 'pfs' ? hr : 1, osHr = spec.target === 'os' ? hr : 1;   // the ratio is applied to the curve's own parameters, so the engine's hr stays 1
        return { settings: { time_horizon: s.horizon, cycle_length: s.cycle, discount_rate_costs: s.discountCosts, discount_rate_qalys: s.discountQalys, half_cycle_correction: COUNTING[s.counting] },
            parameters: { os_distribution: spec.os.dist, os_params: shifted(spec.os, osHr), os_hr: 1, pfs_distribution: spec.pfs.dist, pfs_params: shifted(spec.pfs, pfsHr), pfs_hr: 1,
                c_pfs: pt.cPfs + drug, c_progressed: pt.cProg, c_death: spec.costs.death, u_pfs: pt.uPfs, u_progressed: pt.uProg } };
    }

    /** Typed values, or one probabilistic draw: a key that is absent from the draw falls back to the typed value; one that is present is used as it is. */
    function point(spec, draw) {
        var d = draw || {}, c = spec.costs, u = spec.utilities, g = function (k, fb) { return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : fb; };
        var lg = g('logEffect', spec.effect.logEst);
        return { hr: isNum(lg) ? Math.exp(lg) : NaN, drugInt: g('drugInt', c.drugInt), drugComp: g('drugComp', c.drugComp), cPfs: g('cPfs', c.pfs), cProg: g('cProg', c.prog), uPfs: g('uPfs', u.pfs), uProg: g('uProg', u.prog) };
    }

    function arm(engine, proj) {
        var r = engine.run(proj, {});
        return { cost: r.total_costs, qaly: r.total_qalys, lifeYears: r.life_years, trace: r.trace, cycles: r.cycles };
    }

    /** Deterministic run (or one draw). Returns arm totals, increments, ICER and net monetary benefit at each willingness to pay. */
    function run(spec, draw, wtps, engine) {
        var errs = validate(spec);
        if (errs.length) return { errors: errs };
        spec = norm(spec);
        var nn = draw ? PM().firstNonNumber([draw]) : null;   // a present draw value that is not a number is refused here too, by name
        if (nn) return { errors: ['The draw has a value that is not a number for "' + nn.key + '"; it is not replaced by the typed value.'], reason: 'nonnumber', nonNumber: nn };
        var pt = point(spec, draw), eng = engine || makeEngine();
        if (!isNum(pt.hr) || pt.hr <= 0) return { errors: ['The hazard ratio is not a usable number; check the inputs.'] };
        // the engine reads a missing or NaN cost as 0 (`x || 0`), so a value that is not a number must be stopped here, not passed on
        if (!['drugInt', 'drugComp', 'cPfs', 'cProg', 'uPfs', 'uProg'].every(function (k) { return isNum(pt[k]); })) return { errors: ['A cost or utility is not a number; check the inputs.'] };
        var a = arm(eng, project(spec, pt.hr, pt.drugInt, pt)), b = arm(eng, project(spec, 1, pt.drugComp, pt));
        var dC = a.cost - b.cost, dQ = a.qaly - b.qaly;
        if (!isNum(dC) || !isNum(dQ)) return { errors: ['The model gave a value that is not a number; check the inputs.'] };
        var out = { errors: [], intervention: a, comparator: b, incrementalCost: dC, incrementalQaly: dQ, incrementalLifeYears: a.lifeYears - b.lifeYears, ratio: pt.hr,
            icer: dQ !== 0 ? dC / dQ : null, nmb: {} };
        if (out.icer !== null && !isNum(out.icer)) return { errors: ['The cost per QALY is too large to be a number (almost no QALY difference); check the inputs.'] };
        (wtps || []).forEach(function (w) { out.nmb[w] = w * dQ - dC; });
        out.quadrant = dC >= 0 ? (dQ >= 0 ? 'NE' : 'NW') : (dQ >= 0 ? 'SE' : 'SW');
        return out;
    }

    /** Where the typed progression-free curve lies above the overall survival curve, it is held at it (membership = the smaller of the two): how often. */
    function pfsAboveOs(spec) {
        spec = norm(spec);
        var eng = new (Engine())(), hr = Math.exp(spec.effect.logEst), fn = function (c, h) { return eng.buildSurvivalFunction(c.dist, shifted(c, h), 1); };
        var pfC = fn(spec.pfs, 1), osC = fn(spec.os, 1), pfN = fn(spec.pfs, spec.target === 'pfs' ? hr : 1), osN = fn(spec.os, spec.target === 'os' ? hr : 1);
        var n = Math.round(spec.settings.horizon / spec.settings.cycle), k, t, a = 0, b = 0;
        for (k = 0; k <= n; k++) { t = k * spec.settings.cycle; if (pfN(t) > osN(t) + 1e-12) a++; if (pfC(t) > osC(t) + 1e-12) b++; }
        return { newArm: a, comparator: b, of: n + 1 };
    }

    function weights(counting, n) {
        var w = [], k;
        for (k = 0; k <= n; k++) w.push(counting === 'life-table' ? (k === 0 || k === n ? 0.5 : 1) : counting === 'beginning' ? (k < n ? 1 : 0) : (k >= 1 ? 1 : 0));
        return w;
    }

    /**
     * What an arm's trace says about the states, to set beside the Markov path: the share in each state at time 0 and at the horizon, and
     * the undiscounted years in each state under each of the three counting rules (weights of the counting rule x cycle length x the share
     * in the state at each time point, the same weights as the cost and QALY sums).
     */
    function stateSummary(arm, spec) {
        spec = norm(spec);
        var tr = arm.trace, n = tr.cycles.length - 1, cl = spec.settings.cycle, at = function (k) { return { pfs: tr.pfs[k], progressed: tr.progressed[k], dead: tr.dead[k] }; }, out = { at0: at(0), atHorizon: at(n), years: {} };
        Object.keys(COUNTING).forEach(function (m) {
            var w = weights(m, n), a = 0, b = 0, k;
            for (k = 0; k <= n; k++) { a += w[k] * cl * tr.pfs[k]; b += w[k] * cl * tr.progressed[k]; }
            out.years[m] = { pfs: a, progressed: b, alive: a + b };
        });
        return out;
    }

    /** n draws, in a fixed order: effect, then the two drug costs, the other two costs, the two utilities. */
    function sample(spec, n, seed, kind) {
        var pm = PM(), rng = pm.makeRng(seed), u = spec.uncertainty || {}, e = spec.effect, c = spec.costs, ut = spec.utilities, out = [], i;
        var sd = kind === 'prediction' ? Math.sqrt(e.se * e.se + (e.tau2 || 0)) : e.se, df = isNum(e.df) && e.df > 0 ? e.df : null;
        var gi = pm.gammaFrom(c.drugInt, u.drugInt), gc = pm.gammaFrom(c.drugComp, u.drugComp), gp = pm.gammaFrom(c.pfs, u.cPfs), gg = pm.gammaFrom(c.prog, u.cProg);
        var bf = pm.betaFrom(ut.pfs, u.uPfs), bq = pm.betaFrom(ut.prog, u.uProg);
        for (i = 0; i < n; i++) {
            var d = { logEffect: pm.drawEffect(rng, e.logEst, sd, df) };
            if (gi) d.drugInt = rng.gamma(gi.shape, gi.scale); if (gc) d.drugComp = rng.gamma(gc.shape, gc.scale);
            if (gp) d.cPfs = rng.gamma(gp.shape, gp.scale); if (gg) d.cProg = rng.gamma(gg.shape, gg.scale);
            if (bf) d.uPfs = rng.beta(bf.a, bf.b); if (bq) d.uProg = rng.beta(bq.a, bq.b);
            out.push(d);
        }
        return out;
    }

    /** Full probabilistic run: draws -> increments -> summaries (PooledModel.summarise: ICER of the means, CEAC, EVPI, plane). */
    function psa(spec, n, seed, wtps, kind) {
        var errs = validate(spec);
        if (errs.length) return { errors: errs };
        return psaDraws(norm(spec), sample(norm(spec), n, seed, kind), wtps);
    }

    /** The run on ready-made draws. A draw value that is not a number refuses the whole run, naming the input. */
    function psaDraws(spec, draws, wtps) {
        var errs = validate(spec);
        if (errs.length) return { errors: errs };
        spec = norm(spec);
        var nn = PM().firstNonNumber(draws);
        if (nn) return { errors: [PM().nonNumberMessage(nn, draws.length)], skipped: 0, nonNumber: nn };
        var eng = makeEngine(), dC = [], dQ = [], bad = 0, i, r;
        for (i = 0; i < draws.length; i++) {
            r = run(spec, draws[i], [], eng);
            if (r.errors && r.errors.length) { bad++; continue; }
            dC.push(r.incrementalCost); dQ.push(r.incrementalQaly);
        }
        if (bad > 0) return { errors: [bad + ' of ' + draws.length + ' probabilistic draws gave a value that is not a number (too large to calculate, or an input distribution that cannot be drawn from), so the analysis is not reported. Check the standard errors and the costs.'], skipped: bad };
        if (dC.length === 0) return { errors: ['There are no probabilistic draws to summarise.'], skipped: 0 };
        var s = PM().summarise(dC, dQ, wtps);
        if (![s.meanDeltaCost, s.meanDeltaQaly].every(isNum)) return { errors: ['A mean over the probabilistic draws is too large to be a number; check the costs.'], skipped: 0 };
        if (s.icer !== null && s.icer !== undefined && !isNum(s.icer)) return { errors: ['The cost per QALY of the probabilistic means is too large to be a number (almost no QALY difference); check the inputs.'], skipped: 0 };
        s.skipped = 0; s.capped = 0; s.draws = draws; s.dC = dC; s.dQ = dQ; s.errors = [];
        return s;
    }

    /** Cost of the first year alone (states counted at the start of each cycle, undiscounted, one-off death cost included) in each arm. */
    function firstYearCost(spec) {
        spec = norm(spec);
        var one = { effect: spec.effect, target: spec.target, pfs: spec.pfs, os: spec.os, costs: spec.costs, utilities: spec.utilities, uncertainty: {},
            settings: { horizon: 1, cycle: spec.settings.cycle, counting: 'beginning', discountCosts: 0, discountQalys: 0 } };
        var r = run(one, null, []);
        return r.errors && r.errors.length ? null : { intervention: r.intervention.cost, comparator: r.comparator.cost };
    }

    /** Hand-off to the Evidence to Decision page. The first-year budget is the first year's cost difference at 100% uptake, as for the Markov model. */
    function handoff(spec, det, prob, opts) {
        opts = opts || {};
        var h = PM().handoff({ settings: { discountCosts: spec.settings.discountCosts, horizon: spec.settings.horizon } },
            { intervention: { year1Cost: 0 }, comparator: { year1Cost: 0 } }, prob, opts), y1 = isNum(opts.population) ? firstYearCost(spec) : null;
        h.model_type = 'partitioned_survival_2arm'; h.discount_rate = spec.settings.discountCosts; h.horizon_years = spec.settings.horizon;
        var bud = y1 && isNum(opts.population) && opts.population >= 0 && Math.floor(opts.population) === opts.population ? opts.population * (y1.intervention - y1.comparator) : null;
        h.budget_impact_year1 = isNum(bud) ? bud : null;   // a population that is not a whole number of 0 or more, or a budget too large to be a number, is not exported
        return h;
    }

    var api = { validate: validate, run: run, sample: sample, psa: psa, psaDraws: psaDraws, handoff: handoff, pfsAboveOs: pfsAboveOs, stateSummary: stateSummary, weights: weights, firstYearCost: firstYearCost, project: project, CYCLES: CYCLES, COUNTING: COUNTING, MAX_HORIZON: MAX_HORIZON };
    if (typeof window !== 'undefined') window.PooledSurvival = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.PooledSurvival = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
