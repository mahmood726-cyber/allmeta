/**
 * Checks the model's settings against the NICE reference case (Methods manual PMG36, economic evaluation) as the page reads it.
 * It reports; it never blocks a run and never decides for the user. Each item is "met", "departs" or "not_checked" (the page
 * cannot tell). Reference: https://www.nice.org.uk/process/pmg36/chapter/economic-evaluation-2/
 *
 * Items: perspective (NHS and PSS costs), discount rate 3.5% for costs and QALYs, time horizon long enough to capture all
 * important differences (here: how many people are still alive at the end of the horizon), outcome in QALYs with utilities
 * from a named source, uncertainty by probabilistic sensitivity analysis, results at 20,000 and 30,000 per QALY, structural
 * scenarios, evidence from a systematic review (the pooled effect), and cost-comparison if the QALY difference is about zero.
 */
(function (root) {
    'use strict';
    var PERSPECTIVES = ['nhs_pss', 'societal', 'payer_other', 'not_stated'];
    var UTILITY_SOURCES = ['eq5d_uk_tariff', 'other_tariff', 'mapped', 'not_stated'];

    function item(id, status, text) { return { id: id, status: status, text: text }; }
    function near(a, b) { return Math.abs(a - b) < 1e-9; }

    /**
     * opts: { perspective, utilitySource, aliveAtHorizon (share, 0..1, in the longer-lived arm), scenariosRun (bool),
     *         dQaly (mean incremental QALYs), psaRun (bool), pooledEffect (bool) }
     */
    function check(spec, opts) {
        opts = opts || {};
        var s = spec.settings, out = [];
        out.push(item('perspective',
            opts.perspective === 'nhs_pss' ? 'met' : opts.perspective === 'not_stated' || !opts.perspective ? 'not_checked' : 'departs',
            opts.perspective === 'nhs_pss' ? 'Costs are from the NHS and Personal Social Services perspective.'
                : opts.perspective === 'not_stated' || !opts.perspective ? 'The perspective on costs has not been stated. NICE asks for NHS and Personal Social Services costs.'
                : 'The costs are not from the NHS and Personal Social Services perspective that NICE asks for in its reference case.'));
        var d35 = near(s.discountCosts, 0.035) && near(s.discountQalys, 0.035);
        out.push(item('discount', d35 ? 'met' : 'departs', d35 ? 'Costs and QALYs are both discounted at 3.5% a year.'
            : 'Discount rates are ' + (s.discountCosts * 100) + '% for costs and ' + (s.discountQalys * 100) + '% for QALYs. The reference case is 3.5% for both (1.5% for both only in the special cases NICE describes).'));
        if (typeof opts.aliveAtHorizon === 'number' && isFinite(opts.aliveAtHorizon)) {
            var a = opts.aliveAtHorizon, lifetime = a < 0.01;
            out.push(item('horizon', lifetime ? 'met' : 'departs', lifetime
                ? 'Fewer than 1% of the cohort are alive at the end of the ' + s.horizon + '-year horizon, so it is close to a lifetime horizon.'
                : (Math.round(a * 1000) / 10) + '% of the cohort is still alive after ' + s.horizon + ' years. NICE asks for a horizon long enough to capture all important differences in costs and outcomes, usually lifetime for lasting benefit; say what happens after the horizon.'));
        } else out.push(item('horizon', 'not_checked', 'The share of the cohort alive at the end of the horizon was not available.'));
        out.push(item('outcome', 'met', 'Health effects are in QALYs.'));
        out.push(item('utilities', opts.utilitySource === 'eq5d_uk_tariff' ? 'met' : opts.utilitySource === 'not_stated' || !opts.utilitySource ? 'not_checked' : 'departs',
            opts.utilitySource === 'eq5d_uk_tariff' ? 'Utilities are EQ-5D with the UK tariff, as the reference case prefers.'
                : opts.utilitySource === 'not_stated' || !opts.utilitySource ? 'The source of the utilities has not been stated. NICE prefers EQ-5D valued with the UK general-population tariff.'
                : 'The utilities are not EQ-5D with the UK tariff. NICE asks for the reasons and for the effect on the results to be shown.'));
        out.push(item('psa', opts.psaRun ? 'met' : 'departs', opts.psaRun ? 'Uncertainty is shown by a probabilistic sensitivity analysis, with the acceptability curve and the probability of being cost-effective at 20,000 and 30,000 per QALY.' : 'No probabilistic sensitivity analysis was run.'));
        out.push(item('scenarios', opts.scenariosRun ? 'met' : 'departs', opts.scenariosRun ? 'Structural scenario analyses were run.' : 'No structural scenario analyses (other model structures, other ways of extrapolating the effect beyond the evidence) were run on this page. This model applies one effect to progression only and for the whole horizon.'));
        out.push(item('evidence', opts.pooledEffect ? 'met' : 'not_checked', opts.pooledEffect ? 'The treatment effect comes from a pooled meta-analysis.' : 'The source of the treatment effect has not been stated.'));
        if (typeof opts.dQaly === 'number' && isFinite(opts.dQaly) && Math.abs(opts.dQaly) < 0.005)
            out.push(item('cost_comparison', 'departs', 'The mean QALY difference is about zero. NICE may consider a cost-comparison route instead of a cost-per-QALY result; the ICER is not stable here.'));
        return out;
    }
    /** Ids for the hand-off: "reference_case_<id>_departs" / "..._not_checked"; items that are met are not listed. */
    function flags(items) { return items.filter(function (i) { return i.status !== 'met'; }).map(function (i) { return 'reference_case_' + i.id + '_' + i.status; }); }

    var api = { check: check, flags: flags, PERSPECTIVES: PERSPECTIVES, UTILITY_SOURCES: UTILITY_SOURCES };
    if (typeof window !== 'undefined') window.NiceReferenceCase = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.NiceReferenceCase = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
