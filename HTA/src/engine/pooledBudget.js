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
    function run(spec, budget) {
        var errs = PM().validate(spec);
        if (errs.length) return { errors: errs };
        errs = validate(spec, budget);
        if (errs.length) return { errors: errs };
        var det = PM().run(spec, null, []);
        if (det.errors && det.errors.length) return { errors: det.errors };
        var counting = spec.settings.counting, c = spec.costs, H = budget.years, eng = new (Engine())(), k, y, s;
        var yInt = yearlyCost(det.intervention.trace, c.well + c.drugInt, c.prog, counting);
        var yComp = yearlyCost(det.comparator.trace, c.well + c.drugComp, c.prog, counting);
        // the check that makes the yearly series the model's own: its sum is the model's undiscounted arm cost, under the same counting
        var undisc = PM().run(Object.assign({}, spec, { settings: Object.assign({}, spec.settings, { discountCosts: 0 }) }), null, []);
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
        return { errors: [], mode: budget.mode, eligible: budget.eligible, uptake: budget.uptake.slice(), years: H, discountRate: budget.discountRate, yearlyCostInt: yInt, yearlyCostComp: yComp,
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
        }
        return h;
    }

    var api = { yearlyCost: yearlyCost, validate: validate, run: run, applyToHandoff: applyToHandoff, MAX_YEARS: MAX_YEARS };
    if (typeof window !== 'undefined') window.PooledBudget = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.PooledBudget = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
