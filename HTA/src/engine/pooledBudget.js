/**
 * HTA "Evidence to model": budget impact from the Markov path's yearly cost trace, with the timing of each cohort.
 *
 * The cohort model gives, for each arm, how many people are Well and Progressed during every model year; their costs make a cost per
 * patient for each MODEL year k (undiscounted). A patient who starts in budget year s is in model year 1 in budget year s, in model year 2
 * in budget year s + 1, and so on, so the budget of calendar year y adds the starters of years 1..y, each at its own model year (cost of
 * model year y - s + 1 for the cohort that started in year s). The arithmetic of one cohort in one year (patients on the new treatment =
 * round(starters x uptake), the budget with and without the new treatment, the difference) is done by the page's BudgetImpactEngine, one
 * call per cohort and year; this module adds the cohorts up and discounts the calendar years.
 *
 * Who is eligible and who switches (the page says both): mode "new": `eligible` is the number of NEW patients starting treatment in each
 * budget year; mode "one": `eligible` is one group that all starts in year 1 and is followed. `uptake[s]` is the share of the starters of
 * year s who START on the new treatment; a cohort stays on the arm it started on. Patients already on the comparator do not switch.
 * Eligible patients are a whole number. The budget is NOT discounted unless a rate is typed (budget impact is normally undiscounted; the
 * first year is never discounted).
 *
 * Yearly cost of model year k (k = 1..N), per patient who starts in the Well state, undiscounted, from the state counts of the model:
 *   beginning:  counts at the start of the cycle          end: counts at the end of the cycle          life-table: their mean
 * The sum of the N yearly costs is the model's undiscounted cost of the arm under the same counting method (a check run on every call).
 * The first-year budget at 100% uptake is eligible x (model year 1 cost of the new treatment - of the comparator); with uptake it is
 * the first year's difference. It is the hand-off's budget_impact_year1.
 *
 * budget = { eligible, mode: 'new'|'one', uptake: [share starting on the new treatment, per budget year, 0..1], years, discountRate }
 * Reference: hub/shared/tests/unit/hta-pooled-budget-r-validation.R (base R, independent), same fixture in the node test.
 */
(function (root) {
    'use strict';

    function PM() { return typeof PooledModel !== 'undefined' ? PooledModel : root.PooledModel; }
    function Engine() { return typeof BudgetImpactEngine !== 'undefined' ? BudgetImpactEngine : root.BudgetImpactEngine; }
    function isNum(x) { return typeof x === 'number' && isFinite(x); }
    var MAX_YEARS = 10;

    /** Yearly cost per patient of one arm (cycles 1..N), from its trace of [Well, Progressed, Dead] at times 0..N. */
    function yearlyCost(trace, cWell, cProg, counting) {
        var N = trace.length - 1, out = [], y, a, b, ca, cb;
        for (y = 1; y <= N; y++) {
            a = trace[y - 1]; b = trace[y];
            ca = a[0] * cWell + a[1] * cProg; cb = b[0] * cWell + b[1] * cProg;
            out.push(counting === 'beginning' ? ca : counting === 'end' ? cb : (ca + cb) / 2);
        }
        return out;
    }

    var DRAW_KEYS = ['logEffect', 'pEvent', 'dBg', 'dProg', 'uWell', 'uProg', 'cWell', 'cProg', 'drugInt', 'drugComp'];
    /** The part of a budget draw that belongs to the model. Uptake (a list) and eligible belong to the budget; the model refuses a draw value that is not a number. */
    function modelDraw(d) { if (!d) return null; var o = {}; DRAW_KEYS.forEach(function (k) { if (Object.prototype.hasOwnProperty.call(d, k)) o[k] = d[k]; }); return o; }
    /** The costs the model used: the draw's value where the draw has one, else the typed value. */
    function effectiveCosts(c, draw) {
        var d = draw || {}, pick = function (k, typed) { return isNum(d[k]) ? d[k] : typed; };
        return { well: pick('cWell', c.well), prog: pick('cProg', c.prog), drugInt: pick('drugInt', c.drugInt), drugComp: pick('drugComp', c.drugComp) };
    }

    function sum(a) { var s = 0, i; for (i = 0; i < a.length; i++) s += a[i]; return s; }

    function validate(spec, budget) {
        var errs = [], b = budget || {}, N = spec && spec.settings ? spec.settings.horizon : NaN, i;
        if (!(isNum(b.eligible) && b.eligible >= 0 && Math.floor(b.eligible) === b.eligible)) errs.push('The number of eligible patients must be a whole number, 0 or more.');
        if (b.mode !== 'new' && b.mode !== 'one') errs.push('Say whether the eligible patients are new patients each year or one group followed.');
        if (!(isNum(b.years) && Math.floor(b.years) === b.years && b.years >= 1 && b.years <= MAX_YEARS)) errs.push('The budget horizon must be a whole number of years from 1 to ' + MAX_YEARS + '.');
        else if (isNum(N) && b.years > N) errs.push('The budget horizon (' + b.years + ' years) is longer than the model horizon (' + N + ' years); lengthen the model horizon or shorten the budget.');
        if (!Array.isArray(b.uptake) || b.uptake.length === 0) errs.push('Give the uptake of the new treatment for each budget year.');
        else {
            if (isNum(b.years) && b.uptake.length !== b.years) errs.push('Give one uptake value for each of the ' + b.years + ' budget years (you gave ' + b.uptake.length + ').');
            for (i = 0; i < b.uptake.length; i++) if (!(isNum(b.uptake[i]) && b.uptake[i] >= 0 && b.uptake[i] <= 1)) { errs.push('Each uptake value must be a number from 0 to 1 (0% to 100%).'); break; }
        }
        if (!(isNum(b.discountRate) && b.discountRate >= 0 && b.discountRate <= 1)) errs.push('The budget discount rate must be a number from 0 to 1 (0 for undiscounted).');
        return errs;
    }

    /**
     * Budget impact for the point estimate of a Markov spec. Returns { errors } or the yearly table (patients started on the new treatment,
     * budget without and with it, difference, discounted difference), the yearly cost series, totals, peak year and year1 / year1At100.
     */
    function run(spec, budget, draw) {
        draw = modelDraw(draw);
        var errs = PM().validate(spec);
        if (errs.length) return { errors: errs };
        errs = validate(spec, budget);
        if (errs.length) return { errors: errs };
        var det = PM().run(spec, draw || null, []);
        if (det.errors && det.errors.length) return { errors: det.errors };
        var counting = spec.settings.counting, c = effectiveCosts(spec.costs, draw), H = budget.years, eng = new (Engine())(), k, y, s;
        var yInt = yearlyCost(det.intervention.trace, c.well + c.drugInt, c.prog, counting);
        var yComp = yearlyCost(det.comparator.trace, c.well + c.drugComp, c.prog, counting);
        // the check that makes the yearly series the model's own: its sum is the model's undiscounted arm cost, under the same counting
        var undisc = PM().run(Object.assign({}, spec, { settings: Object.assign({}, spec.settings, { discountCosts: 0 }) }), draw || null, []);
        if (undisc.errors && undisc.errors.length) return { errors: undisc.errors };
        var tol = 1e-9 * Math.max(1, Math.abs(undisc.intervention.cost), Math.abs(undisc.comparator.cost));
        if (Math.abs(sum(yInt) - undisc.intervention.cost) > tol || Math.abs(sum(yComp) - undisc.comparator.cost) > tol) return { errors: ['The yearly costs do not add up to the model cost; this is a defect, not an input problem.'] };
        var rows = [], started = [], total = 0, totalDisc = 0, patientYears = 0, peak = -Infinity, peakYear = 1;
        try {
            for (s = 1; s <= H; s++) started.push(0);
            for (y = 1; y <= H; y++) {
                var without = 0, withNew = 0, onNew = 0;
                for (s = 1; s <= y; s++) {
                    var starters = budget.mode === 'new' || s === 1 ? budget.eligible : 0;
                    if (starters === 0) continue;
                    k = y - s + 1;   // the cohort that started in year s is in model year k in budget year y
                    var r = eng.run({ population: starters, incidence: starters, timeHorizon: 1, uptake: [budget.uptake[s - 1]], discountRate: 0, offsets: {},
                        newTx: { drugCost: yInt[k - 1], adminCost: 0, monitoringCost: 0, aeCost: 0 }, currentTx: { drugCost: yComp[k - 1], adminCost: 0, monitoringCost: 0, aeCost: 0 } }).yearlyBudget[0];
                    without += r.worldWithoutCost; withNew += r.worldWithCost; onNew += r.patients; if (k === 1) started[s - 1] = r.patients;
                }
                var inc = withNew - without, disc = inc / Math.pow(1 + budget.discountRate, y - 1);
                if (![without, withNew, inc, disc].every(isNum)) return { errors: ['The budget is too large to calculate; check the number of patients and the costs.'] };
                rows.push({ year: y, patientsOnNew: onNew, without: without, withNew: withNew, incremental: inc, discounted: disc });
                total += inc; totalDisc += disc; patientYears += onNew;
                if (disc > peak) { peak = disc; peakYear = y; }
            }
        } catch (e) { return { errors: [String(e && e.message || e).replace(/^BIA validation errors:\s*-?\s*/, '')] }; }
        var y1at100 = budget.eligible * (yInt[0] - yComp[0]);
        if (![total, totalDisc, patientYears, y1at100, rows[0].incremental].every(isNum)) return { errors: ['The budget is too large to calculate; check the number of patients and the costs.'] };
        return { errors: [], capped: !!det.capped, mode: budget.mode, eligible: budget.eligible, uptake: budget.uptake.slice(), years: H, discountRate: budget.discountRate, yearlyCostInt: yInt, yearlyCostComp: yComp,
            patientsStarted: started, rows: rows, total: total, totalDiscounted: totalDisc, peakYear: peakYear, patientYears: patientYears,
            year1: rows[0].incremental, year1At100: y1at100 };
    }

    /** Hand-off: the first-year budget comes from this analysis (with the typed uptake); the cohort table is added. */
    function applyToHandoff(h, bia) {
        if (bia && bia.errors && bia.errors.length === 0) {
            h.budget_impact_year1 = bia.year1;
            h.budget_impact = { years: bia.years, eligible_basis: bia.mode === 'new' ? 'new_patients_each_year' : 'one_group_followed', eligible: bia.eligible, uptake_of_starters: bia.uptake.slice(),
                discount_rate: bia.discountRate, net_by_year: bia.rows.map(function (r) { return r.incremental; }), net_total: bia.total, net_total_discounted: bia.totalDiscounted };
            if (h.nice_reference_case_flags.indexOf('budget_impact_cohort_timing') < 0) h.nice_reference_case_flags.push('budget_impact_cohort_timing');
            if (bia.psa && bia.psa.errors && bia.psa.errors.length === 0) {
                var q = bia.psa, sm = q.summary, pick = function (o) { return { mean: o.mean, q025: o.q025, q50: o.q50, q975: o.q975 }; };
                h.budget_impact_probabilistic = { draws: q.n, seed: q.seed, effect_uncertainty: q.kind, uptake_sd: q.unc.uptakeSe, uptake_correlation: q.unc.uptakeCorrelation, eligible_sd: q.unc.eligibleSe,
                    net_by_year: sm.years.map(function (y) { return { mean: y.mean, q025: y.q025, q50: y.q50, q975: y.q975, prob_negative: y.probNegative }; }), net_total: pick(sm.total), net_total_discounted: pick(sm.totalDiscounted),
                    threshold: sm.threshold, prob_total_above_threshold: sm.pExceed, peak_year_most_often: sm.peakYearMode, draws_with_effect_held_at_most_possible_progression: q.capped };
                if (h.nice_reference_case_flags.indexOf('budget_impact_probabilistic') < 0) h.nice_reference_case_flags.push('budget_impact_probabilistic');
            }
        }
        return h;
    }

    // ---- probabilistic budget impact -------------------------------------------------------------------------------------
    // Each draw changes the Markov inputs (the same draws as the cost-effectiveness run: effect, baseline risks, utilities, costs), the uptake
    // of every budget year and the number of eligible patients, and the whole budget is calculated again from that draw.
    //   uptake: share of starters on the new treatment in year y ~ Beta with the typed value as its mean and `uptakeSe` as its SD
    //           (a year typed as 0 or 1, or uptakeSe 0, is fixed). uptakeCorrelation 'independent': a separate draw for each year;
    //           'shared': one uniform number per draw, each year's uptake is that quantile of its own Beta (years rise and fall together).
    //   eligible ~ Gamma(mean = typed, SD = eligibleSe), rounded to the nearest whole number (halves up), at least 1; eligibleSe 0 = fixed.
    // unc = { uptakeSe, uptakeCorrelation: 'independent'|'shared', eligibleSe }; the drug and state cost uncertainty is in spec.uncertainty.
    function lnGamma(x) {   // Lanczos, g = 7, 9 terms: about 1e-15 relative for x > 0
        var g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7], a, t, i;
        if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lnGamma(1 - x);
        x -= 1; a = c[0]; t = x + g + 0.5; for (i = 1; i < 9; i++) a += c[i] / (x + i);
        return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
    }
    function betaCf(x, a, b) {   // continued fraction of the incomplete beta (modified Lentz)
        var tiny = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap, m, m2, aa, del, h;
        if (Math.abs(d) < tiny) d = tiny; d = 1 / d; h = d;
        for (m = 1; m <= 500; m++) {
            m2 = 2 * m; aa = m * (b - m) * x / ((qam + m2) * (a + m2));
            d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; h *= d * c;
            aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
            d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; del = d * c; h *= del;
            if (Math.abs(del - 1) < 1e-15) return h;
        }
        return NaN;   // did not converge: the caller refuses, never a made-up number
    }
    /** Regularised incomplete beta I_x(a, b). */
    function incBeta(x, a, b) {
        if (x <= 0) return 0; if (x >= 1) return 1;
        var bt = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
        return x < (a + 1) / (a + b + 2) ? bt * betaCf(x, a, b) / a : 1 - bt * betaCf(1 - x, b, a) / b;
    }
    /**
     * Quantile of Beta(a, b): bisection on ln x (so a tiny quantile, as for a shape below 1, keeps its relative accuracy); for u above a half
     * the mirror image 1 - Q(1 - u; b, a) is used. Returns NaN when the incomplete beta could not be calculated.
     */
    function betaQuantile(u, a, b) {
        if (!(u >= 0 && u <= 1) || !(a > 0) || !(b > 0) || !isFinite(a) || !isFinite(b)) return NaN;
        if (u === 0) return 0; if (u === 1) return 1;
        if (u > 0.5) { var m = betaQuantile(1 - u, b, a); return m === m ? 1 - m : NaN; }
        var lo = -745, hi = 0, mid, i, v;
        for (i = 0; i < 300; i++) {
            mid = (lo + hi) / 2; v = incBeta(Math.exp(mid), a, b);
            if (v !== v) return NaN;
            if (v < u) lo = mid; else hi = mid;
            if (hi - lo < 1e-15) break;
        }
        return Math.exp((lo + hi) / 2);
    }
    function betaMoments(mean, se) { if (!(se > 0) || !(mean > 0 && mean < 1)) return null; var k = mean * (1 - mean) / (se * se) - 1; return k > 0 ? { a: mean * k, b: (1 - mean) * k } : false; }
    function quantile7(sorted, p) { var n = sorted.length, h = (n - 1) * p, lo = Math.floor(h), hi = Math.ceil(h); return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]); }

    function validateUnc(budget, unc) {
        var errs = [], u = unc || {}, i, m;
        if (!(isNum(u.uptakeSe) && u.uptakeSe >= 0 && u.uptakeSe <= 0.5)) errs.push('The uncertainty of the uptake (its standard deviation as a share, 0 to 0.5) must be a number; 0 keeps the typed uptake fixed.');
        else if (u.uptakeSe > 0 && budget && Array.isArray(budget.uptake)) for (i = 0; i < budget.uptake.length; i++) {
            m = betaMoments(budget.uptake[i], u.uptakeSe);
            if (m === false || (m && (m.a < 0.1 || m.b < 0.1 || m.a > 1e5 || m.b > 1e5))) { errs.push('The uncertainty of the uptake is too large for the uptake typed for year ' + (i + 1) + ' (a share cannot vary that much around that value, or so little that a Beta distribution is not worth drawing); make it smaller or larger, or 0 to keep it fixed.'); break; }
        }
        if (u.uptakeCorrelation !== 'independent' && u.uptakeCorrelation !== 'shared') errs.push('Say whether the uptake of the years varies independently or together.');
        if (!(isNum(u.eligibleSe) && u.eligibleSe >= 0)) errs.push('The uncertainty of the number of eligible patients must be a number of at least 0; 0 keeps it fixed.');
        else if (u.eligibleSe > 0) {
            if (!(budget && budget.eligible > 0)) errs.push('The number of eligible patients cannot vary when it is 0.');
            else if (Math.pow(budget.eligible / u.eligibleSe, 2) < 0.1 || Math.pow(budget.eligible / u.eligibleSe, 2) > 1e10) errs.push('The uncertainty of the number of eligible patients is too large, or so small that it is not worth drawing, for that number; change it, or use 0 to keep it fixed.');
        }
        return errs;
    }

    /** n draws: the model's draws (PooledModel.sample, same seed) plus uptake and eligible from an independent stream of the same seed. */
    function sampleBudget(spec, budget, unc, n, seed, kind) {
        var pm = PM(), base = pm.sample(spec, n, seed, kind), rng = new (typeof PCG32 !== 'undefined' ? PCG32 : root.PCG32)(((seed || 20261231) ^ 0x9e3779b9) >>> 0), H = budget.years, i, y, m = [], g = null, out = [];
        for (y = 0; y < H; y++) m.push(unc.uptakeSe > 0 ? betaMoments(budget.uptake[y], unc.uptakeSe) : null);
        if (unc.eligibleSe > 0) g = { shape: Math.pow(budget.eligible / unc.eligibleSe, 2), scale: unc.eligibleSe * unc.eligibleSe / budget.eligible };
        for (i = 0; i < n; i++) {
            var d = base[i], up = [], common = unc.uptakeCorrelation === 'shared' ? rng.uniform(0, 1) : null;
            for (y = 0; y < H; y++) up.push(m[y] ? (common === null ? rng.beta(m[y].a, m[y].b) : betaQuantile(common, m[y].a, m[y].b)) : budget.uptake[y]);
            d.uptake = up; d.eligible = g ? Math.max(1, Math.floor(rng.gamma(g.shape, g.scale) + 0.5)) : budget.eligible;
            out.push(d);
        }
        return out;
    }

    function stats(a) { var s = a.slice().sort(function (x, y) { return x - y; }), mu = 0, i; for (i = 0; i < a.length; i++) mu += a[i] / a.length; return { mean: mu, q025: quantile7(s, 0.025), q50: quantile7(s, 0.5), q975: quantile7(s, 0.975) }; }

    /** Summary of per-draw results: incremental[S][H], total[S], totalDiscounted[S]. threshold (optional): proportion of draws with total > threshold. */
    function summariseDraws(perDraw, threshold) {
        var S = perDraw.total.length, H = perDraw.incremental[0].length, y, i, years = [], counts = [], best = 0;
        for (y = 0; y < H; y++) {
            var col = perDraw.incremental.map(function (r) { return r[y]; }), st = stats(col); st.probNegative = col.filter(function (v) { return v < 0; }).length / S; years.push(st); counts.push(0);
        }
        for (i = 0; i < S; i++) { var row = perDraw.incremental[i], by = 0; for (y = 1; y < H; y++) if (row[y] > row[by]) by = y; counts[by]++; }
        for (y = 1; y < H; y++) if (counts[y] > counts[best]) best = y;
        return { years: years, total: stats(perDraw.total), totalDiscounted: stats(perDraw.totalDiscounted),
            pExceed: isNum(threshold) ? perDraw.total.filter(function (v) { return v > threshold; }).length / S : null, peakYearMode: best + 1, threshold: isNum(threshold) ? threshold : null };
    }

    /**
     * Probabilistic budget impact. Any draw that cannot be calculated fails the whole run (nothing dropped or replaced).
     * Returns { errors } or { errors: [], n, seed, kind, unc, perDraw, summary, draws, capped }.
     */
    function psa(spec, budget, unc, n, seed, kind, opts) {
        var errs = PM().validate(spec).concat(validate(spec, budget));
        if (errs.length) return { errors: errs };
        errs = validateUnc(budget, unc);
        if (errs.length) return { errors: errs };
        if (!(isNum(n) && n >= 2 && Math.floor(n) === n && n <= 100000)) return { errors: ['The number of probabilistic draws must be a whole number from 2 to 100000.'] };
        if (kind === 'prediction' && !(spec.effect && spec.effect.tau2 > 0)) return { errors: ['The prediction option needs a between-study variance above 0.'] };
        var draws = sampleBudget(spec, budget, unc, n, seed, kind), per = { incremental: [], worldWithout: [], worldWith: [], total: [], totalDiscounted: [], year1: [] }, capped = 0, i, r;
        for (i = 0; i < draws.length; i++) {
            var d = draws[i], bad = null, kk;
            for (kk = 0; kk < DRAW_KEYS.length; kk++) if (d[DRAW_KEYS[kk]] !== undefined && !isNum(d[DRAW_KEYS[kk]])) { bad = DRAW_KEYS[kk]; break; }
            if (bad === null && !(isNum(d.eligible) && d.eligible >= 0)) bad = 'eligible';
            if (bad === null && !(Array.isArray(d.uptake) && d.uptake.length === budget.years && d.uptake.every(function (v) { return isNum(v) && v >= 0 && v <= 1; }))) bad = 'uptake';
            if (bad !== null) return { errors: ['Probabilistic draw ' + (i + 1) + ' has a value that is not a number (' + bad + ') so the analysis is not reported; nothing was skipped or replaced. Check the standard errors typed.'] };
            r = run(spec, { eligible: d.eligible, mode: budget.mode, uptake: d.uptake, years: budget.years, discountRate: budget.discountRate }, d);
            if (r.errors.length) return { errors: ['Probabilistic draw ' + (i + 1) + ' gave no usable budget (' + r.errors[0] + ') so the analysis is not reported; nothing was skipped or replaced.'] };
            per.incremental.push(r.rows.map(function (x) { return x.incremental; })); per.worldWithout.push(r.rows.map(function (x) { return x.without; })); per.worldWith.push(r.rows.map(function (x) { return x.withNew; }));
            per.total.push(r.total); per.totalDiscounted.push(r.totalDiscounted); per.year1.push(r.year1);
            if (r.capped) capped++;
        }
        var sm = summariseDraws(per, opts && opts.threshold);
        var flat = [].concat(sm.total.mean, sm.total.q025, sm.total.q50, sm.total.q975, sm.totalDiscounted.mean, sm.totalDiscounted.q025, sm.totalDiscounted.q50, sm.totalDiscounted.q975);
        sm.years.forEach(function (y) { flat.push(y.mean, y.q025, y.q50, y.q975); });
        if (!flat.every(isNum)) return { errors: ['A summary of the budget over the draws is too large to be a number; check the costs and the number of patients.'] };
        return { errors: [], n: n, seed: seed, kind: kind || 'confidence', unc: { uptakeSe: unc.uptakeSe, uptakeCorrelation: unc.uptakeCorrelation, eligibleSe: unc.eligibleSe }, perDraw: per, summary: sm, draws: draws, capped: capped };
    }

    var api = { yearlyCost: yearlyCost, validate: validate, run: run, applyToHandoff: applyToHandoff, MAX_YEARS: MAX_YEARS,
        MAX_PSA_DRAWS: 5000, psa: psa, sampleBudget: sampleBudget, validateUnc: validateUnc, summariseDraws: summariseDraws, betaQuantile: betaQuantile, incBeta: incBeta, quantile7: quantile7 };
    if (typeof window !== 'undefined') window.PooledBudget = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.PooledBudget = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
