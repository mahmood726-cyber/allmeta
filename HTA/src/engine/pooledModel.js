/**
 * Pooled meta-analysis result -> two-strategy cost-effectiveness model.
 *
 * Takes a pooled effect (hazard ratio, risk ratio or odds ratio, on the log scale: estimate and standard error)
 * and applies it to the Well -> Progressed transition of a three-state cohort model (Well, Progressed, Dead)
 * for the new treatment against the comparator. Everything else (baseline risk, costs, utilities) is typed in.
 *
 * Model (annual cycles, N = horizon):
 *   comparator  Well -> Progressed = p0;  intervention  Well -> Progressed = p1 = f(p0, effect)
 *       HR: p1 = 1 - (1 - p0)^HR     RR: p1 = min(1, p0 * RR)     OR: odds(p1) = odds(p0) * OR (p1 = p0 OR / (1 - p0 + p0 OR))
 *   Well -> Dead = dBg (both arms), Progressed -> Dead = dProg (both arms), Dead absorbing.
 *   Cost per cycle: Well = cWell (+ drug cost of the arm), Progressed = cProg. Utility: uWell, uProg, Dead 0.
 *   State counts: "life-table" (half weight at t = 0 and t = N), "beginning" (t = 0..N-1) or "end" (t = 1..N),
 *   discounted (1 + r)^-t, the counting conventions of the Markov engine and of heemod.
 *
 * Probabilistic analysis: log effect ~ Normal(estimate, se^2) (or, for a prediction, se^2 + tau2), or the same location and scale
 * with a t distribution on effect.df degrees of freedom when the interval was a Hartung-Knapp one; the other inputs
 * are Beta (probabilities, utilities) and Gamma (costs) by mean and standard error. The probabilistic ICER is
 * mean(delta cost) / mean(delta QALY) as in BCEA and dampack; EVPI = E[max(INB, 0)] - max(E[INB], 0).
 *
 * Nothing here talks to the page. Reference: HTA/validation/pooled-model-reference.R (base R) and
 * HTA/validation/pooled-model-real-packages.R (heemod, dampack, BCEA, voi, run where they are installed).
 */
(function (root) {
    'use strict';

    var MEASURES = ['HR', 'RR', 'OR'];
    var COUNTING = ['life-table', 'beginning', 'end'];

    function isNum(x) { return typeof x === 'number' && isFinite(x); }

    /** Probability in the intervention arm from the comparator's and the pooled effect (a ratio, not logged). */
    function applyEffect(measure, p0, ratio) {
        if (MEASURES.indexOf(measure) >= 0) { if (p0 <= 0) return 0; if (p0 >= 1) return measure === 'RR' ? Math.min(1, ratio) : 1; }   // end points stay end points (pow(1, Infinity) is NaN in JavaScript); a risk ratio still scales a risk of 1
        if (measure === 'HR') return 1 - Math.pow(1 - p0, ratio);
        if (measure === 'RR') return Math.min(1, p0 * ratio);
        if (measure === 'OR') {   // odds(p1) = odds(p0) * OR; the end points and an infinite ratio are handled so that no Infinity / Infinity (NaN) arises
            if (p0 >= 1) return 1; if (p0 <= 0) return 0;
            var odds = p0 / (1 - p0) * ratio; return odds === Infinity ? 1 : odds / (1 + odds);
        }
        throw new Error('Unknown effect measure: ' + measure);
    }

    function validate(spec) {
        var errs = [];
        var e = spec.effect || {};
        if (MEASURES.indexOf(e.measure) < 0) errs.push('Effect measure must be HR, RR or OR.');
        if (!isNum(e.logEst)) errs.push('The pooled effect (log scale) is not a number.');
        if (!(isNum(e.se) && e.se >= 0)) errs.push('The standard error of the pooled effect must be a number of at least 0.');
        var b = spec.baseline || {};
        ['pEvent', 'dBg', 'dProg'].forEach(function (k) { if (!(isNum(b[k]) && b[k] >= 0 && b[k] <= 1)) errs.push('Baseline ' + k + ' must be a probability from 0 to 1.'); });
        if (isNum(b.pEvent) && b.pEvent <= 0 && e.measure === 'OR') errs.push('A baseline risk of 0 cannot be changed by an odds ratio.');
        if (isNum(b.pEvent) && isNum(b.dBg) && b.pEvent + b.dBg > 1) errs.push('Baseline progression plus background death exceeds 1 in a cycle.');
        var s = spec.settings || {};
        if (!(isNum(s.horizon) && s.horizon >= 1 && Math.floor(s.horizon) === s.horizon)) errs.push('The horizon must be a whole number of years, at least 1.');
        if (COUNTING.indexOf(s.counting) < 0) errs.push('Counting must be life-table, beginning or end.');
        ['discountCosts', 'discountQalys'].forEach(function (k) { if (!(isNum(s[k]) && s[k] > -1 && s[k] < 1)) errs.push(k + ' must be a rate between -1 and 1.'); });
        var c = spec.costs || {};
        ['drugInt', 'drugComp', 'well', 'prog'].forEach(function (k) { if (!isNum(c[k])) errs.push('Cost ' + k + ' is not a number.'); });
        var u = spec.utilities || {};
        ['well', 'prog'].forEach(function (k) { if (!(isNum(u[k]) && u[k] <= 1)) errs.push('Utility ' + k + ' must be a number no higher than 1.'); });
        // a standard error that no Beta or Gamma distribution can have is refused: the input would otherwise be held fixed without a word
        var q = spec.uncertainty || {}, beta = [['pEvent', b.pEvent, 'progression risk'], ['dBg', b.dBg, 'death when Well'], ['dProg', b.dProg, 'death when Progressed'], ['uWell', u.well, 'utility when Well'], ['uProg', u.prog, 'utility when Progressed']];
        beta.forEach(function (x) { if (q[x[0]] > 0 && isNum(x[1]) && !(q[x[0]] * q[x[0]] < x[1] * (1 - x[1]))) errs.push('The standard error of the ' + x[2] + ' is too large for a value of ' + x[1] + '; make it smaller, or 0 to keep the value fixed.'); });
        [['cWell', c.well, 'other cost when Well'], ['cProg', c.prog, 'cost when Progressed'], ['drugInt', c.drugInt, 'new treatment cost'], ['drugComp', c.drugComp, 'comparator cost']].forEach(function (x) { if (q[x[0]] > 0 && !(x[1] > 0)) errs.push('The ' + x[2] + ' is ' + (x[1] < 0 ? 'negative' : 'zero') + ', so its standard error must be 0.'); });
        if (e.tau2 !== undefined && e.tau2 !== null && !(isNum(e.tau2) && e.tau2 >= 0)) errs.push('tau2 must be a number of at least 0.');
        var uq = spec.uncertainty || {};
        Object.keys(uq).forEach(function (k) { if (uq[k] !== undefined && uq[k] !== null && !(isNum(uq[k]) && uq[k] >= 0)) errs.push('The standard error for ' + k + ' must be a number of at least 0.'); });
        return errs;
    }

    function weights(counting, N) {
        var w = [], t;
        for (t = 0; t <= N; t++) {
            if (counting === 'life-table') w.push(t === 0 || t === N ? 0.5 : 1);
            else if (counting === 'beginning') w.push(t < N ? 1 : 0);
            else w.push(t >= 1 ? 1 : 0);
        }
        return w;
    }

    /** One arm. p: { pe (Well->Progressed), dBg, dProg, cWell, cProg, uWell, uProg }. Returns totals and the trace. */
    function runArm(p, settings) {
        var N = settings.horizon, w = weights(settings.counting, N);
        var well = 1, prog = 0, cost = 0, qaly = 0, trace = [], year1Cost = 0, t;  // year1Cost: undiscounted cost of the first cycle, state counted at its start
        for (t = 0; t <= N; t++) {
            trace.push([well, prog, 1 - well - prog]);
            var dc = Math.pow(1 + settings.discountCosts, -t), dq = Math.pow(1 + settings.discountQalys, -t);
            var cStep = well * p.cWell + prog * p.cProg, qStep = well * p.uWell + prog * p.uProg;
            cost += w[t] * dc * cStep; qaly += w[t] * dq * qStep;
            var nWell = well * (1 - p.pe - p.dBg), nProg = prog * (1 - p.dProg) + well * p.pe;
            if (t === 0) year1Cost = cStep;
            well = nWell; prog = nProg;
        }
        return { cost: cost, qaly: qaly, trace: trace, year1Cost: year1Cost };
    }

    /** Parameters of one set of inputs (a deterministic point or one PSA draw). */
    function point(spec, draw) {
        var d = draw || {};
        var ratio = Math.exp(Object.prototype.hasOwnProperty.call(d, 'logEffect') ? d.logEffect : spec.effect.logEst);
        // A value that is PRESENT in the draw is used as it is: a draw value that is not a number must never be read as the typed value (it would
        // report a run the draws did not make). It flows through to the run, which refuses, and psa refuses first with the input's name.
        var g = function (k, fallback) { return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : fallback; };
        var p0 = g('pEvent', spec.baseline.pEvent);
        var common = { dBg: g('dBg', spec.baseline.dBg), dProg: g('dProg', spec.baseline.dProg),
            cProg: g('cProg', spec.costs.prog), uWell: g('uWell', spec.utilities.well), uProg: g('uProg', spec.utilities.prog) };
        var cWell = g('cWell', spec.costs.well);
        var comp = Object.assign({ pe: p0, cWell: cWell + g('drugComp', spec.costs.drugComp) }, common);
        var inter = Object.assign({ pe: applyEffect(spec.effect.measure, p0, ratio), cWell: cWell + g('drugInt', spec.costs.drugInt) }, common);
        return { comp: comp, inter: inter, ratio: ratio };
    }

    /** Deterministic run. Returns arm totals, increments, ICER and net monetary benefit at each willingness to pay. */
    function run(spec, draw, wtps) {
        var errs = validate(spec);
        if (errs.length) return { errors: errs };
        var nn = draw ? firstNonNumber([draw]) : null;   // a present draw value that is not a number is refused here too, by name, whoever calls run
        if (nn) return { errors: ['The draw has a value that is not a number for "' + nn.key + '"; it is not replaced by the typed value.'], reason: 'nonnumber', nonNumber: nn };
        var pt = point(spec, draw);
        // A draw far out in the effect's harmful tail can ask for more progression than there are people left after deaths. It is
        // held at that most, not dropped: dropping only the harmful draws would flatter the new treatment.
        var capped = !!draw && pt.comp.pe + pt.comp.dBg <= 1 && pt.inter.dBg <= 1 && pt.inter.pe + pt.inter.dBg > 1;
        if (capped) pt.inter.pe = 1 - pt.inter.dBg;
        else if (pt.comp.pe + pt.comp.dBg > 1 || pt.inter.pe + pt.inter.dBg > 1) return { errors: ['Progression plus background death exceeds 1 in a cycle.'], reason: 'progression' };
        var a = runArm(pt.inter, spec.settings), b = runArm(pt.comp, spec.settings);
        var dC = a.cost - b.cost, dQ = a.qaly - b.qaly;
        if (!isNum(dC) || !isNum(dQ)) return { errors: ['The model gave a value that is not a number; check the inputs.'], reason: 'nonnumber' };
        var out = { errors: [], capped: capped, intervention: a, comparator: b, incrementalCost: dC, incrementalQaly: dQ, ratio: pt.ratio,
            pEventIntervention: pt.inter.pe, pEventComparator: pt.comp.pe, icer: dQ !== 0 ? dC / dQ : null, nmb: {} };
        (wtps || []).forEach(function (w) { out.nmb[w] = w * dQ - dC; });
        out.quadrant = dC >= 0 ? (dQ >= 0 ? 'NE' : 'NW') : (dQ >= 0 ? 'SE' : 'SW');
        return out;
    }

    // ---- sampling -------------------------------------------------------------------------------------------------
    function betaFrom(mean, se) { // method of moments; se 0 means fixed
        if (!(se > 0)) return null;
        var v = se * se, k = mean * (1 - mean) / v - 1;
        return k > 0 ? { a: mean * k, b: (1 - mean) * k } : null;
    }
    function gammaFrom(mean, se) {
        if (!(se > 0) || !(mean > 0)) return null;
        return { shape: mean * mean / (se * se), scale: se * se / mean };
    }

    /**
     * One draw of the pooled log effect: normal with sd, or, for a Hartung-Knapp interval (df = k - 1), t-distributed so the draws span
     * the interval they came from (a normal draw with that se spans far less than the interval: 46% of it for 3 studies).
     * t = z / sqrt(chi2_df / df). Shared by every model type that is driven by the pooled effect.
     */
    function drawEffect(rng, logEst, sd, df) {
        var z = sd > 0 ? rng.normal(logEst, sd) : logEst;
        if (df && sd > 0) z = logEst + (z - logEst) / Math.sqrt(rng.gamma(df / 2, 2) / df);
        return z;
    }
    function makeRng(seed) { return new (typeof PCG32 !== 'undefined' ? PCG32 : root.PCG32)(seed || 20261231); }

    /** n draws. spec.uncertainty: { pEvent, dProg, dBg, uWell, uProg (se), cWell, cProg, drugInt, drugComp (se) }. */
    function sample(spec, n, seed, kind) {
        var rng = makeRng(seed), u = spec.uncertainty || {}, e = spec.effect, out = [], i;
        var sd = kind === 'prediction' ? Math.sqrt(e.se * e.se + (e.tau2 || 0)) : e.se;
        var df = isNum(e.df) && e.df > 0 ? e.df : null;   // degrees of freedom of the interval the se came from (Hartung-Knapp: k - 1); none = normal
        var bp = betaFrom(spec.baseline.pEvent, u.pEvent), bd = betaFrom(spec.baseline.dProg, u.dProg), bb = betaFrom(spec.baseline.dBg, u.dBg);
        var bw = betaFrom(spec.utilities.well, u.uWell), bq = betaFrom(spec.utilities.prog, u.uProg);
        var gw = gammaFrom(spec.costs.well, u.cWell), gp = gammaFrom(spec.costs.prog, u.cProg);
        var gi = gammaFrom(spec.costs.drugInt, u.drugInt), gc = gammaFrom(spec.costs.drugComp, u.drugComp);
        for (i = 0; i < n; i++) {
            var d = { logEffect: drawEffect(rng, e.logEst, sd, df) };
            if (bp) d.pEvent = rng.beta(bp.a, bp.b); if (bd) d.dProg = rng.beta(bd.a, bd.b); if (bb) d.dBg = rng.beta(bb.a, bb.b);
            if (bw) d.uWell = rng.beta(bw.a, bw.b); if (bq) d.uProg = rng.beta(bq.a, bq.b);
            if (gw) d.cWell = rng.gamma(gw.shape, gw.scale); if (gp) d.cProg = rng.gamma(gp.shape, gp.scale);
            if (gi) d.drugInt = rng.gamma(gi.shape, gi.scale); if (gc) d.drugComp = rng.gamma(gc.shape, gc.scale);
            out.push(d);
        }
        return out;
    }

    /** Summaries of increments (arrays dC, dQ): means, ICER (mean/mean), CEAC, EVPI, plane quadrants. */
    function summarise(dC, dQ, wtps) {
        var n = dC.length, mC = 0, mQ = 0, i;
        for (i = 0; i < n; i++) { mC += dC[i]; mQ += dQ[i]; }
        mC /= n; mQ /= n;
        var ceac = [], evpi = [], quad = { NE: 0, NW: 0, SE: 0, SW: 0 };
        wtps.forEach(function (w) {
            var pos = 0, sumPos = 0, mInb = 0;
            for (i = 0; i < n; i++) { var inb = w * dQ[i] - dC[i]; mInb += inb; if (inb >= 0) { pos++; sumPos += inb; } }
            mInb /= n;
            ceac.push({ wtp: w, prob: pos / n, meanInb: mInb });
            evpi.push({ wtp: w, evpi: sumPos / n - Math.max(mInb, 0) });
        });
        for (i = 0; i < n; i++) quad[dC[i] >= 0 ? (dQ[i] >= 0 ? 'NE' : 'NW') : (dQ[i] >= 0 ? 'SE' : 'SW')]++;
        return { n: n, meanDeltaCost: mC, meanDeltaQaly: mQ, icer: mQ !== 0 ? mC / mQ : null, ceac: ceac, evpi: evpi, quadrants: quad };
    }

    /** Full probabilistic run: draws -> increments -> summaries. */
    function psa(spec, n, seed, wtps, kind) {
        var errs = validate(spec);
        if (errs.length) return { errors: errs };
        return psaDraws(spec, sample(spec, n, seed, kind), wtps);
    }

    /** First draw value that is present but not a finite number: { index, key } or null. Shared by the Markov, tree and survival runs. */
    function firstNonNumber(draws) {
        var i, k, d, keys;
        for (i = 0; i < draws.length; i++) { d = draws[i]; if (d === null || d === undefined) continue; keys = Object.getOwnPropertyNames(d); for (k = 0; k < keys.length; k++) if (!isNum(d[keys[k]])) return { index: i, key: keys[k] }; }
        return null;
    }
    function nonNumberMessage(b, total) {
        return 'Probabilistic draw ' + (b.index + 1) + ' of ' + total + ' has a value that is not a number for "' + b.key + '" (a standard error too large to draw from, or an input that overflows), so the analysis is not reported. Draws are never replaced by the typed value or left out for this. Check the standard errors and the costs.';
    }

    /** The run on ready-made draws (so it can be tested with draws of any kind). A draw value that is not a number refuses the whole run. */
    function psaDraws(spec, draws, wtps) {
        var errs = validate(spec);
        if (errs.length) return { errors: errs };
        var bad = firstNonNumber(draws);
        if (bad) return { errors: [nonNumberMessage(bad, draws.length)], skipped: 0, nonNumber: bad };
        var dC = [], dQ = [], skipped = 0, capped = 0, nonNum = 0;
        draws.forEach(function (d) {
            var r = run(spec, d, []);
            // only the structural case is skipped (and counted); any other failure (a value that is not a number, an overflow) refuses the run
            if (r.errors && r.errors.length) { if (r.reason === 'progression') { skipped++; return; } nonNum++; return; }
            if (r.capped) capped++;
            dC.push(r.incrementalCost); dQ.push(r.incrementalQaly);
        });
        if (nonNum > 0) return { errors: [nonNum + ' of ' + draws.length + ' probabilistic draws gave a value that is not a number (too large to calculate), so the analysis is not reported. Draws are never replaced by the typed value or left out for this. Check the standard errors and the costs.'], skipped: skipped };
        if (dC.length === 0) return { errors: ['Every probabilistic draw was rejected (progression plus background death above 1), so there is nothing to summarise.'], skipped: skipped };
        var s = summarise(dC, dQ, wtps);
        s.skipped = skipped; s.capped = capped; s.draws = draws; s.dC = dC; s.dQ = dQ; s.errors = [];
        return s;
    }

    /** Hand-off to the Evidence to Decision page. Fields it cannot fill are null. */
    function handoff(spec, det, prob, opts) {
        opts = opts || {};
        var at = function (arr, w, key) { var r = arr.filter(function (x) { return x.wtp === w; })[0]; return r ? r[key] : null; };
        return {
            source: 'hta', comparator: opts.comparator || 'Comparator', intervention: opts.intervention || 'Intervention',
            icer_per_qaly: prob.icer, nmb_at_20k: at(prob.ceac, 20000, 'meanInb'), nmb_at_30k: at(prob.ceac, 30000, 'meanInb'),
            nmb_at_25k: at(prob.ceac, 25000, 'meanInb'), nmb_at_35k: at(prob.ceac, 35000, 'meanInb'),
            prob_ce_25k: at(prob.ceac, 25000, 'prob'), prob_ce_35k: at(prob.ceac, 35000, 'prob'),
            prob_ce_20k: at(prob.ceac, 20000, 'prob'), prob_ce_30k: at(prob.ceac, 30000, 'prob'),
            incremental_cost: prob.meanDeltaCost, incremental_qaly: prob.meanDeltaQaly,
            budget_impact_year1: isNum(opts.population) ? opts.population * (det.intervention.year1Cost - det.comparator.year1Cost) : null,
            model_type: 'markov_cohort_3state', discount_rate: spec.settings.discountCosts, horizon_years: spec.settings.horizon,
            nice_reference_case_flags: []
        };
    }


    // ---- the pooled result as the page receives it: estimate and interval, not a standard error ----------------------
    function lgamma(x) { // Lanczos, g = 7, 9 terms: about 1e-15 relative for x > 0
        var g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
        if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
        x -= 1; var a = c[0], t = x + g + 0.5, i; for (i = 1; i < 9; i++) a += c[i] / (x + i);
        return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
    }
    function betacf(a, b, x) { var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap, m, h, aa, del; if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; h = d;
        for (m = 1; m <= 300; m++) { var m2 = 2 * m; aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; h *= d * c;
            aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; del = d * c; h *= del; if (Math.abs(del - 1) < 3e-16) break; } return h; }
    function ibeta(x, a, b) { if (x <= 0) return 0; if (x >= 1) return 1; var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
        return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b; }
    function tCdf(t, df) { var x = df / (df + t * t), p = 0.5 * ibeta(x, df / 2, 0.5); return t > 0 ? 1 - p : p; }
    /** Upper-tail critical value: the t quantile at p (df finite) by bisection, exact to ~1e-12. df = Infinity gives the normal quantile. */
    function qt(p, df) {
        var lo = 0, hi = 1e4, i, mid;
        if (!(p > 0.5 && p < 1)) throw new Error('qt: p must be in (0.5, 1)');
        var cdf = df === Infinity ? function (t) { return 0.5 * erfc(-t / Math.SQRT2); } : function (t) { return tCdf(t, df); };
        for (i = 0; i < 200; i++) { mid = (lo + hi) / 2; if (cdf(mid) < p) lo = mid; else hi = mid; }
        return (lo + hi) / 2;
    }
    function erfc(x) { // via the regularised upper incomplete gamma Q(1/2, x^2): series below x^2 < 1.5, continued fraction above
        var z = Math.abs(x), a = 0.5, x2 = z * z, r, i;
        if (x2 === 0) return 1;
        if (x2 < a + 1) { var sum = 1 / a, del = sum, ap = a; for (i = 0; i < 500; i++) { ap += 1; del *= x2 / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-17) break; }
            r = 1 - sum * Math.exp(-x2 + a * Math.log(x2) - lgamma(a)); }
        else { var b = x2 + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d, an; for (i = 1; i < 500; i++) { an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; var del2 = d * c; h *= del2; if (Math.abs(del2 - 1) < 1e-16) break; }
            r = Math.exp(-x2 + a * Math.log(x2) - lgamma(a)) * h; }
        return x >= 0 ? r : 2 - r;
    }
    /**
     * The standard error implied by a pooled ratio's interval: (ln hi - ln lo) / (2 q). q is the normal 97.5% point for a Wald
     * interval and the t point with k - 1 degrees of freedom for a Hartung-Knapp interval ("hk" or "floor"). The
     * probabilistic analysis draws from a normal distribution with this standard error. For a Hartung-Knapp interval of few
     * studies that is narrower than the interval itself (t with k - 1 degrees of freedom); the page says so.
     */
    function seFromInterval(lo, hi, k, ci, level) {
        var p = 1 - (1 - (level || 0.95)) / 2;
        if (!(lo > 0 && hi > lo)) throw new Error('Interval limits must be positive ratios with lower < upper.');
        var q = (ci === 'hk' || ci === 'floor') && k >= 2 ? qt(p, k - 1) : qt(p, Infinity);
        return (Math.log(hi) - Math.log(lo)) / (2 * q);
    }

    var api = { drawEffect: drawEffect, makeRng: makeRng, betaFrom: betaFrom, gammaFrom: gammaFrom, isNum: isNum, qt: qt, seFromInterval: seFromInterval, applyEffect: applyEffect, validate: validate, run: run, runArm: runArm, sample: sample, summarise: summarise, psa: psa, psaDraws: psaDraws, firstNonNumber: firstNonNumber, nonNumberMessage: nonNumberMessage, handoff: handoff, MEASURES: MEASURES, COUNTING: COUNTING };
    if (typeof window !== 'undefined') window.PooledModel = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.PooledModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
