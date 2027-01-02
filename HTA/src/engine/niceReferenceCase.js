/**
 * Checks the model's settings against the NICE reference case (Methods manual PMG36, economic evaluation) as the page reads it.
 * It reports; it never blocks a run and never decides for the user. Each item is "met", "departs" or "not_checked" (the page
 * cannot tell). Reference: https://www.nice.org.uk/process/pmg36/chapter/economic-evaluation-2/
 *
 * Items: perspective (NHS and PSS costs), discount rate 3.5% for costs and QALYs, time horizon long enough to capture all
 * important differences (here: how many people are still alive at the end of the horizon), outcome in QALYs with utilities
 * from a named source, uncertainty by probabilistic sensitivity analysis, structural scenarios, evidence from a systematic
 * review, and a pointer to cost-comparison if the QALY difference is about zero.
 *
 * Two rules changed in 2026, so older copies of the manual give other values:
 *   - threshold: 25,000 to 35,000 pounds per QALY, before that 20,000 to 30,000
 *     (https://indepth.nice.org.uk/changes-to-nices-cost-effectiveness-thresholds/index.html);
 *   - utilities: NICE published an interim methods statement on 27 August 2026 adopting the EQ-5D-5L value set (in place of the
 *     3L set used before). NICE's FAQ (https://www.nice.org.uk/what-nice-does/faqs/the-eq-5d-5l) ties it to topics that start
 *     their evaluation after the updated methods apply (for technology appraisals, after the invitation to participate), not to a
 *     calendar date. Which topics are covered is read from the statement itself; the page does not decide it. Read again when
 *     the manual is next updated.
 */
(function (root) {
    'use strict';
    var PERSPECTIVES = ['nhs_pss', 'societal', 'payer_other', 'not_stated'];
    var UTILITY_SOURCES = ['eq5d_5l_uk', 'eq5d_3l_uk', 'other_tariff', 'mapped', 'other_measure', 'not_stated'];

    function item(id, status, text) { return { id: id, status: status, text: text }; }
    function pct(x) { return String(Number((x * 100).toFixed(4))) + '%'; }   // 0.07 * 100 is 7.000000000000001
    function near(a, b) { return Math.abs(a - b) < 1e-9; }

    /**
     * opts: { perspective, utilitySource, aliveAtHorizon (share, 0..1, in the longer-lived arm), scenariosRun (bool),
     *         tree (bool) and timeFrame (years) for a decision tree, which has no cohort trace and is not discounted, and
     *         laterLosses (bool: the QALY loss of the event is larger than the time frame can hold, so part of it falls later),
     *         dQaly (mean incremental QALYs), psaRun (bool), curvesFixed (bool: survival curves not varied in the psa), effectOn (what the one effect acts on; default progression), systematicReview (bool: the user says so; a pooled effect alone does not show it) }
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
        if (opts.tree) {
            var tf = opts.timeFrame;
            if (tf <= 1 && opts.laterLosses) out.push(item('discount', 'not_checked', 'The time frame is a year or less, but the QALY loss of the event is larger than the time frame can hold, so part of it falls later. NICE asks for later QALYs to be discounted at 3.5% a year; the page cannot tell whether that was done.'));
            else out.push(item('discount', tf <= 1 ? 'met' : 'departs', tf <= 1 ? 'The time frame is a year or less, so a decision tree needs no discounting.'
                : 'The time frame is ' + tf + ' years and this tree is not discounted. NICE asks for costs and QALYs after the first year to be discounted at 3.5% a year; use the Markov model for a longer horizon.'));
        } else out.push(item('discount', d35 ? 'met' : 'departs', d35 ? 'Costs and QALYs are both discounted at 3.5% a year.'
            : 'Discount rates are ' + pct(s.discountCosts) + ' for costs and ' + pct(s.discountQalys) + ' for QALYs. The reference case is 3.5% for both (1.5% for both only in the special cases NICE describes).'));
        if (opts.tree) out.push(item('horizon', 'not_checked', 'A decision tree covers a short time frame (' + opts.timeFrame + ' year(s)) and has no cohort trace, so the page cannot tell whether it is long enough. NICE asks for a horizon long enough to reflect all important differences in costs and outcomes; a short one needs a reason.'));
        else if (typeof opts.aliveAtHorizon === 'number' && isFinite(opts.aliveAtHorizon)) {
            var a = opts.aliveAtHorizon, lifetime = a < 0.01;
            out.push(item('horizon', lifetime ? 'met' : 'departs', lifetime
                ? 'Fewer than 1% of the cohort are alive at the end of the ' + s.horizon + '-year horizon, so it is close to a lifetime horizon.'
                : (Math.round(a * 1000) / 10) + '% of the cohort is still alive after ' + s.horizon + ' years. NICE asks for a horizon long enough to reflect all important differences in costs and outcomes, usually a lifetime when survival or lasting benefit differs. A shorter one needs a reason. (The 1% limit used here is this page\'s own, not NICE\'s.)'));
        } else out.push(item('horizon', 'not_checked', 'The share of the cohort alive at the end of the horizon was not available.'));
        out.push(item('outcome', 'met', 'Health effects are in QALYs.'));
        out.push(item('utilities', opts.utilitySource === 'eq5d_5l_uk' ? 'met' : opts.utilitySource === 'not_stated' || !opts.utilitySource || opts.utilitySource === 'eq5d_3l_uk' ? 'not_checked' : 'departs',
            opts.utilitySource === 'eq5d_5l_uk' ? 'Utilities are EQ-5D-5L with the UK value set, which NICE made the preferred approach for adults in its interim methods statement of 27 August 2026, for topics that start their evaluation under it. An earlier topic may still use EQ-5D-3L values.'
                : opts.utilitySource === 'eq5d_3l_uk' ? 'Utilities are EQ-5D-3L with the UK tariff, the set NICE used before. Its interim methods statement of 27 August 2026 makes EQ-5D-5L with the UK value set the preferred approach for adults, for topics that start their evaluation under it (for technology appraisals, after the invitation to participate). Check in the statement which applies to yours.'
                : opts.utilitySource === 'not_stated' || !opts.utilitySource ? 'The source of the utilities has not been stated. NICE prefers EQ-5D valued by the UK general population (EQ-5D-5L under the interim methods statement of 27 August 2026).'
                : 'The utilities are not EQ-5D with UK values. NICE asks for the reasons and for the effect on the results to be shown.'));
        out.push(item('psa', !opts.psaRun || opts.curvesFixed ? 'departs' : 'met', opts.psaRun ? (opts.curvesFixed ? 'The survival curves are fixed in the probabilistic sensitivity analysis: only the hazard ratio, the costs and the utilities vary, so the uncertainty shown is too small. ' : '') + 'Uncertainty is shown by a probabilistic sensitivity analysis, with the acceptability curve. The table gives the probability of being cost-effective at 25,000 and 35,000 per QALY, NICE\'s range since 2026 in pounds, and at 20,000 and 30,000, the range before.' : 'No probabilistic sensitivity analysis was run.'));
        out.push(item('scenarios', opts.scenariosRun ? 'met' : 'departs', opts.scenariosRun ? 'Structural scenario analyses were run.' : 'No structural scenario analyses (other model structures, other ways of extrapolating the effect beyond the evidence) were run on this page. ' + (opts.tree ? 'This tree applies one effect to the risk of one event.' : 'This model applies one effect to ' + (opts.effectOn || 'progression') + ' only and for the whole horizon.')));
        out.push(item('evidence', opts.systematicReview ? 'met' : 'not_checked', opts.systematicReview ? 'The treatment effect comes from a systematic review.' : 'The treatment effect is a pooled result. NICE asks for evidence from a systematic review; the page cannot tell whether these trials were found by one.'));
        if (typeof opts.dQaly === 'number' && isFinite(opts.dQaly) && Math.abs(opts.dQaly) < 0.005)
            out.push(item('cost_comparison', 'not_checked', 'The mean QALY difference is about zero, so the ICER is not stable. If the treatment gives similar or better health than one NICE already recommends, at similar or lower cost, a cost-comparison analysis may fit better.'));
        return out;
    }
    /** Ids for the hand-off: "reference_case_<id>_departs" / "..._not_checked"; items that are met are not listed. */
    function flags(items) { return items.filter(function (i) { return i.status !== 'met'; }).map(function (i) { return 'reference_case_' + i.id + '_' + i.status; }); }

    var api = { check: check, flags: flags, PERSPECTIVES: PERSPECTIVES, UTILITY_SOURCES: UTILITY_SOURCES };
    if (typeof window !== 'undefined') window.NiceReferenceCase = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.NiceReferenceCase = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
