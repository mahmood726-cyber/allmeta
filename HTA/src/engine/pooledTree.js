/**
 * Pooled meta-analysis result -> two-strategy DECISION TREE (short horizon).
 *
 * The same pooled effect as HTA/src/engine/pooledModel.js (a hazard, risk or odds ratio on the log scale: estimate and standard
 * error), applied to the event risk of one chance node. The roll-back is done by the page's own DecisionTreeEngine
 * (HTA/src/engine/decisionTree.js); the effect arithmetic (applyEffect), the draws of the pooled effect, the summaries
 * (ICER of the means, CEAC, EVPI) and the interval-to-standard-error step are PooledModel's, so the two model types cannot drift.
 *
 * Tree (time frame T years, no discounting):
 *   decision  ->  New treatment  ->  chance(event p1, no event 1 - p1)     p1 = applyEffect(measure, p0, exp(logEffect))
 *             ->  Comparator     ->  chance(event p0, no event 1 - p0)
 *   event     payoff  cost = drug of the arm + cEvent      QALYs = utility * T - qalyLoss
 *   no event  payoff  cost = drug of the arm + cNoEvent    QALYs = utility * T
 * p0 is a probability over the whole time frame (not a rate). Probabilistic analysis: the pooled log effect from its interval
 * (t draws for a Hartung-Knapp interval, the prediction variance se^2 + tau2 when asked), Beta for the probability and the
 * utility, Gamma for the QALY loss and the costs, by mean and standard error. Nothing is dropped from a probabilistic run: a
 * probability cannot leave [0, 1] here, so every draw is a valid tree; a draw that is not a number fails the whole run.
 *
 * spec = { effect: {measure, logEst, se, tau2, df},
 *          tree:   {pEvent, timeFrame, utility, qalyLoss, costs: {drugInt, drugComp, event, noEvent}},
 *          uncertainty: {pEvent, utility, qalyLoss, drugInt, drugComp, cEvent, cNoEvent} }       (standard errors; 0 = fixed)
 * Nothing here talks to the page. Reference: hub/shared/tests/unit/hta-pooled-tree-r-validation.R (base R) and
 * HTA/validation/pooled-tree-real-packages.R (dampack, BCEA, voi, rdecision).
 */
(function (root) {
    'use strict';

    function PM() { return typeof PooledModel !== 'undefined' ? PooledModel : root.PooledModel; }
    function Engine() { return typeof DecisionTreeEngine !== 'undefined' ? DecisionTreeEngine : root.DecisionTreeEngine; }
    function isNum(x) { return typeof x === 'number' && isFinite(x); }
    var MAX_TIME_FRAME = 5, MIN_BETA_SHAPE = 0.1;

    function validate(spec) {
        var errs = [], pm = PM(), e = spec.effect || {}, t = spec.tree || {}, c = t.costs || {}, q = spec.uncertainty || {};
        if (pm.MEASURES.indexOf(e.measure) < 0) errs.push('Effect measure must be HR, RR or OR.');
        if (!isNum(e.logEst)) errs.push('The pooled effect (log scale) is not a number.');
        if (!(isNum(e.se) && e.se >= 0)) errs.push('The standard error of the pooled effect must be a number of at least 0.');
        if (e.tau2 !== undefined && e.tau2 !== null && !(isNum(e.tau2) && e.tau2 >= 0)) errs.push('tau2 must be a number of at least 0.');
        if (!(isNum(t.pEvent) && t.pEvent >= 0 && t.pEvent <= 1)) errs.push('The comparator event risk must be a probability from 0 to 1.');
        if (!(isNum(t.timeFrame) && t.timeFrame > 0 && t.timeFrame <= MAX_TIME_FRAME)) errs.push('The time frame must be a number of years above 0 and at most ' + MAX_TIME_FRAME + '; for a longer horizon use the Markov model.');
        if (!(isNum(t.utility) && t.utility <= 1 && t.utility >= 0)) errs.push('The utility while event-free must be a number from 0 to 1.');
        if (!(isNum(t.qalyLoss) && t.qalyLoss >= 0)) errs.push('The QALY loss of the event must be a number of at least 0.');
        [['drugInt', 'Cost of the new treatment'], ['drugComp', 'Cost of the comparator'], ['event', 'Cost of the event'], ['noEvent', 'Cost without the event']].forEach(function (x) {
            if (!isNum(c[x[0]])) errs.push(x[1] + ' is not a number.');
        });
        Object.keys(q).forEach(function (k) { if (q[k] !== undefined && q[k] !== null && !(isNum(q[k]) && q[k] >= 0)) errs.push('The standard error for ' + k + ' must be a number of at least 0.'); });
        // a standard error that no Beta or Gamma distribution can have is refused: the input would otherwise be held fixed without a word
        [['pEvent', t.pEvent, 'comparator event risk'], ['utility', t.utility, 'utility']].forEach(function (x) {
            if (q[x[0]] > 0 && isNum(x[1]) && !(q[x[0]] * q[x[0]] < x[1] * (1 - x[1]))) errs.push('The standard error of the ' + x[2] + ' is too large for a value of ' + x[1] + '; make it smaller, or 0 to keep the value fixed.');
            else if (q[x[0]] > 0 && isNum(x[1]) && x[1] > 0 && x[1] < 1) {
                var bt = pm.betaFrom(x[1], q[x[0]]);   // a Beta with a shape this small cannot be drawn from without losing the draw to a rounding error
                if (!bt || !(bt.a >= MIN_BETA_SHAPE && bt.b >= MIN_BETA_SHAPE)) errs.push('The standard error of the ' + x[2] + ' is too large for a value of ' + x[1] + ' (the Beta distribution it implies is too extreme to draw from); make it smaller, or 0 to keep the value fixed.');
            }
        });
        [['qalyLoss', t.qalyLoss, 'QALY loss of the event'], ['drugInt', c.drugInt, 'cost of the new treatment'], ['drugComp', c.drugComp, 'cost of the comparator'], ['cEvent', c.event, 'cost of the event'], ['cNoEvent', c.noEvent, 'cost without the event']].forEach(function (x) {
            if (q[x[0]] > 0 && !(x[1] > 0)) errs.push('The ' + x[2] + ' is ' + (x[1] < 0 ? 'negative' : 'zero') + ', so its standard error must be 0.');
        });
        return errs;
    }

    /** The tree as DecisionTreeEngine nodes. Payoffs and probabilities are placeholders here; every evaluation overrides them. */
    function buildEngine() {
        var E = Engine(), t = new E({ precision: 12 });
        t.createDecisionNode('d', 'Choice of treatment');
        ['int', 'comp'].forEach(function (a) {
            t.createChanceNode('c_' + a, a === 'int' ? 'New treatment' : 'Comparator');
            t.createTerminalNode('t_' + a + '_event', 'Event');
            t.createTerminalNode('t_' + a + '_none', 'No event');
            t.addChild('d', 'c_' + a, { label: a === 'int' ? 'New treatment' : 'Comparator', strategyName: a === 'int' ? 'New treatment' : 'Comparator' });
            t.addChild('c_' + a, 't_' + a + '_event', { probability: 0.5, label: 'Event' });
            t.addChild('c_' + a, 't_' + a + '_none', { probability: 0.5, label: 'No event' });
        });
        t.setRoot('d');
        return t;
    }

    /** Parameters of one set of inputs (the typed values, or one probabilistic draw). */
    function point(spec, draw) {
        // a key that is absent from the draw falls back to the typed value; a key that is present is used as it is, so that a draw that is
        // not a number reaches the result as one (and is refused there) instead of being replaced by the typed value without a word
        var d = draw || {}, t = spec.tree, c = t.costs, g = function (k, fb) { return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : fb; };
        var ratio = Math.exp(g('logEffect', spec.effect.logEst)), p0 = g('pEvent', t.pEvent);
        return { ratio: ratio, p0: p0, p1: PM().applyEffect(spec.effect.measure, p0, ratio), u: g('utility', t.utility), loss: g('qalyLoss', t.qalyLoss),
            drugInt: g('drugInt', c.drugInt), drugComp: g('drugComp', c.drugComp), cEvent: g('cEvent', c.event), cNone: g('cNoEvent', c.noEvent), T: t.timeFrame };
    }

    function evaluate(engine, pt) {
        var qNone = pt.u * pt.T, par = { decisionCriterion: 'qaly' };
        [['int', pt.p1, pt.drugInt], ['comp', pt.p0, pt.drugComp]].forEach(function (a) {
            par['c_' + a[0] + '.prob_0'] = a[1]; par['c_' + a[0] + '.prob_1'] = 1 - a[1];
            par['t_' + a[0] + '_event.cost'] = a[2] + pt.cEvent; par['t_' + a[0] + '_event.qaly'] = qNone - pt.loss;
            par['t_' + a[0] + '_none.cost'] = a[2] + pt.cNone; par['t_' + a[0] + '_none.qaly'] = qNone;
        });
        // the engine's roll-back for the root node (rollBack() itself also lists optimal paths and every strategy, work this model does not use)
        var sr = engine._rollBackRecursive(engine.rootId, par, new Map()).strategyResults;
        engine.invalidateCache();   // its cache is keyed by the parameter set: a probabilistic run would otherwise keep every draw
        return { intervention: { cost: sr[0].cost, qaly: sr[0].qaly }, comparator: { cost: sr[1].cost, qaly: sr[1].qaly } };
    }

    /** Deterministic run (or one draw). Returns arm totals, increments, ICER and net monetary benefit at each willingness to pay. */
    function run(spec, draw, wtps, engine) {
        var errs = validate(spec);
        if (errs.length) return { errors: errs };
        var nn = draw ? PM().firstNonNumber([draw]) : null;   // a present draw value that is not a number is refused here too, by name
        if (nn) return { errors: ['The draw has a value that is not a number for "' + nn.key + '"; it is not replaced by the typed value.'], reason: 'nonnumber', nonNumber: nn };
        var pt = point(spec, draw), r = evaluate(engine || buildEngine(), pt);
        var dC = r.intervention.cost - r.comparator.cost, dQ = r.intervention.qaly - r.comparator.qaly;
        if (!isNum(dC) || !isNum(dQ)) return { errors: ['The model gave a value that is not a number; check the inputs.'] };
        var out = { errors: [], intervention: r.intervention, comparator: r.comparator, incrementalCost: dC, incrementalQaly: dQ, ratio: pt.ratio,
            pEventIntervention: pt.p1, pEventComparator: pt.p0, icer: dQ !== 0 ? dC / dQ : null, nmb: {} };
        (wtps || []).forEach(function (w) { out.nmb[w] = w * dQ - dC; });
        out.quadrant = dC >= 0 ? (dQ >= 0 ? 'NE' : 'NW') : (dQ >= 0 ? 'SE' : 'SW');
        return out;
    }

    /** n draws, in a fixed order: effect, event risk, utility, QALY loss, then the four costs. */
    function sample(spec, n, seed, kind) {
        var pm = PM(), rng = pm.makeRng(seed), u = spec.uncertainty || {}, e = spec.effect, t = spec.tree, c = t.costs, out = [], i;
        var sd = kind === 'prediction' ? Math.sqrt(e.se * e.se + (e.tau2 || 0)) : e.se;
        var df = isNum(e.df) && e.df > 0 ? e.df : null;
        var bp = pm.betaFrom(t.pEvent, u.pEvent), bu = pm.betaFrom(t.utility, u.utility), gl = pm.gammaFrom(t.qalyLoss, u.qalyLoss);
        var gi = pm.gammaFrom(c.drugInt, u.drugInt), gc = pm.gammaFrom(c.drugComp, u.drugComp), ge = pm.gammaFrom(c.event, u.cEvent), gn = pm.gammaFrom(c.noEvent, u.cNoEvent);
        for (i = 0; i < n; i++) {
            var d = { logEffect: pm.drawEffect(rng, e.logEst, sd, df) };
            if (bp) d.pEvent = rng.beta(bp.a, bp.b); if (bu) d.utility = rng.beta(bu.a, bu.b); if (gl) d.qalyLoss = rng.gamma(gl.shape, gl.scale);
            if (gi) d.drugInt = rng.gamma(gi.shape, gi.scale); if (gc) d.drugComp = rng.gamma(gc.shape, gc.scale);
            if (ge) d.cEvent = rng.gamma(ge.shape, ge.scale); if (gn) d.cNoEvent = rng.gamma(gn.shape, gn.scale);
            out.push(d);
        }
        return out;
    }

    /** Full probabilistic run: draws -> increments -> summaries (PooledModel.summarise: ICER of the means, CEAC, EVPI, plane). */
    function psa(spec, n, seed, wtps, kind) {
        var errs = validate(spec);
        if (errs.length) return { errors: errs };
        return psaDraws(spec, sample(spec, n, seed, kind), wtps);
    }

    /** The run on ready-made draws. A draw value that is not a number refuses the whole run, naming the input. */
    function psaDraws(spec, draws, wtps) {
        var errs = validate(spec);
        if (errs.length) return { errors: errs };
        var nn = PM().firstNonNumber(draws);
        if (nn) return { errors: [PM().nonNumberMessage(nn, draws.length)], skipped: 0, nonNumber: nn };
        var engine = buildEngine(), dC = [], dQ = [], bad = 0, i, r;
        for (i = 0; i < draws.length; i++) {
            r = run(spec, draws[i], [], engine);
            // A draw that is not a number is never skipped: dropping them would keep only the draws that happen to be finite, and the
            // ones lost (very large costs, an overflowing ratio) are not a random subset. The run fails as a whole instead.
            if (r.errors && r.errors.length) { bad++; continue; }
            dC.push(r.incrementalCost); dQ.push(r.incrementalQaly);
        }
        if (bad > 0) return { errors: [bad + ' of ' + draws.length + ' probabilistic draws gave a value that is not a number (too large to calculate, or an input distribution that cannot be drawn from), so the analysis is not reported. Check the standard errors and the costs.'], skipped: bad };
        if (dC.length === 0) return { errors: ['There are no probabilistic draws to summarise.'], skipped: 0 };
        var s = PM().summarise(dC, dQ, wtps);
        if (![s.meanDeltaCost, s.meanDeltaQaly].every(isNum)) return { errors: ['A mean over the probabilistic draws is too large to be a number; check the costs.'], skipped: 0 };
        s.skipped = 0; s.capped = 0; s.draws = draws; s.dC = dC; s.dQ = dQ; s.errors = [];
        return s;
    }

    /** Hand-off to the Evidence to Decision page. The tree's costs fall inside its time frame, so a first-year budget exists only when T <= 1. */
    function handoff(spec, det, prob, opts) {
        opts = opts || {};
        var h = PM().handoff({ settings: { discountCosts: 0, horizon: spec.tree.timeFrame } },
            { intervention: { year1Cost: 0 }, comparator: { year1Cost: 0 } }, prob, opts);
        h.model_type = 'decision_tree_2arm'; h.discount_rate = spec.tree.timeFrame <= 1 ? null : 0; h.horizon_years = spec.tree.timeFrame;
        h.budget_impact_year1 = isNum(opts.population) && spec.tree.timeFrame <= 1 ? opts.population * (det.intervention.cost - det.comparator.cost) : null;
        return h;
    }

    var api = { validate: validate, run: run, sample: sample, psa: psa, psaDraws: psaDraws, handoff: handoff, buildEngine: buildEngine, MAX_TIME_FRAME: MAX_TIME_FRAME };
    if (typeof window !== 'undefined') window.PooledTree = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.PooledTree = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
