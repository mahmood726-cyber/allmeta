/**
 * Section "Evidence to model" (HTA/index.html #section-pooled-model): reads the form, runs PooledModel, draws the result.
 * The pooled effect arrives either typed by hand or from the review (shared/review-path.js, entry "HTA", which fills the same
 * boxes and presses #pm-run). Nothing here calculates a statistic: pooledModel.js (Markov) or pooledTree.js (decision tree) does.
 */
(function () {
    'use strict';
    var $ = function (id) { return document.getElementById(id); };
    var WTP = [0, 10000, 20000, 25000, 30000, 35000, 40000, 50000, 75000, 100000];
    var SEED = 20261231;
    var placeholders = null;      // the model inputs as shipped, per model type; the hand-off says so while they are unchanged
    var last = null;              // { spec, det, prob, text } of the latest run

    function num(id) { var n = $(id); if (!n) return NaN; var t = String(n.value).trim().replace(/,(?=\d)/g, function (m, o, s) { return m; }); if (t === '') return NaN; return Number(t.replace(',', '.')); }
    function put(id, text) { var n = $(id); if (n) n.textContent = text; }
    function fmt(x, d) { return x === null || x === undefined || !isFinite(x) ? 'not defined' : Number(x).toLocaleString('en-GB', { minimumFractionDigits: d === undefined ? 0 : d, maximumFractionDigits: d === undefined ? 0 : d }); }
    var MARKOV_IDS = ['pm-p0', 'pm-dbg', 'pm-dprog', 'pm-c-int', 'pm-c-comp', 'pm-c-well', 'pm-c-prog', 'pm-u-well', 'pm-u-prog', 'pm-horizon', 'pm-dc', 'pm-dq', 'pm-counting'];
    var TREE_IDS = ['pm-t-p0', 'pm-t-frame', 'pm-t-u', 'pm-t-loss', 'pm-t-c-int', 'pm-t-c-comp', 'pm-t-c-event', 'pm-t-c-none'];
    var PSM_IDS = ['pm-s-target', 'pm-s-pfs-dist', 'pm-s-pfs-rate', 'pm-s-pfs-scale', 'pm-s-pfs-shape', 'pm-s-os-dist', 'pm-s-os-rate', 'pm-s-os-scale', 'pm-s-os-shape', 'pm-s-c-int', 'pm-s-c-comp', 'pm-s-c-pfs', 'pm-s-c-prog', 'pm-s-c-death', 'pm-s-u-pfs', 'pm-s-u-prog', 'pm-s-horizon', 'pm-s-cycle', 'pm-s-counting', 'pm-s-dc', 'pm-s-dq'];
    var CYCLE = { m: 1 / 12, q: 0.25, y: 1 };
    function modelType() { var n = $('pm-model-type'); return n && (n.value === 'tree' || n.value === 'psm') ? n.value : 'markov'; }
    function snapshot(type) { return (type === 'tree' ? TREE_IDS : type === 'psm' ? PSM_IDS : MARKOV_IDS).map(function (i) { return $(i).value; }).join('|'); }
    function showType() { var t = modelType(); $('pm-markov-card').style.display = t === 'markov' ? '' : 'none'; $('pm-tree-card').style.display = t === 'tree' ? '' : 'none'; $('pm-psm-card').style.display = t === 'psm' ? '' : 'none'; $('pm-bia-card').style.display = t === 'markov' ? '' : 'none'; }

    function readSpec() {
        var ef = readEffect();
        if (ef.errors.length) return { errors: ef.errors };
        return modelType() === 'tree' ? readTreeSpec(ef.effect) : modelType() === 'psm' ? readPsmSpec(ef.effect) : readMarkovSpec(ef.effect);
    }

    /** The pooled effect part of the form, shared by both model types: { errors, effect }. */
    function readEffect() {
        var errs = [], measure = $('pm-measure').value, ratio = num('pm-ratio'), lo = num('pm-lo'), hi = num('pm-hi'), k = num('pm-k');
        if (!$('pm-direction').value) return { errors: ['Say what the ratio counts: an event to avoid, or a good outcome. The model needs an event to avoid.'], effect: null };
        if ($('pm-direction').value === 'good') {
            return { errors: ['This model needs an event to avoid (progression, relapse, death). A ratio for a good outcome (response, remission, survival) would have to be turned around first, and the page does not guess that for you. Re-run the meta-analysis with the event as the outcome, or enter the ratio for the opposite event.'], effect: null };
        }
        if (!(ratio > 0)) errs.push('The pooled ratio must be a positive number (a ratio, not its logarithm).');
        if (!(lo > 0 && hi > lo)) errs.push('Give the lower and upper limit of the 95% interval as ratios, lower below upper.');
        else if (ratio > 0 && !(lo <= ratio && ratio <= hi)) errs.push('The pooled ratio lies outside its own interval.');
        if (!(k >= 1)) errs.push('Give the number of studies.');
        if ($('pm-ci').value === 'hk' && !(k >= 2)) errs.push('A Hartung-Knapp interval needs at least 2 studies.');
        if (errs.length) return { errors: errs, effect: null };
        var se = PooledModel.seFromInterval(lo, hi, k, $('pm-ci').value, 0.95);
        var tau2 = num('pm-tau2'); if (!(tau2 >= 0)) tau2 = 0;
        return { errors: [], effect: { measure: measure, logEst: Math.log(ratio), se: se, tau2: tau2, df: $('pm-ci').value === 'hk' ? k - 1 : null } };
    }

    // A blank standard error means 0 (the value is fixed); a negative or non-numeric one is kept as typed so that the model refuses it.
    function seMap(map) { var o = {}; Object.keys(map).forEach(function (k) { var el = $(map[k]), raw = el ? String(el.value).trim() : ''; o[k] = raw === '' ? 0 : num(map[k]); }); return o; }

    function readTreeSpec(effect) {
        return { effect: effect, errors: [],
            tree: { pEvent: num('pm-t-p0'), timeFrame: num('pm-t-frame'), utility: num('pm-t-u'), qalyLoss: num('pm-t-loss'),
                costs: { drugInt: num('pm-t-c-int'), drugComp: num('pm-t-c-comp'), event: num('pm-t-c-event'), noEvent: num('pm-t-c-none') } },
            uncertainty: seMap({ pEvent: 'pm-t-se-p0', utility: 'pm-t-se-u', qalyLoss: 'pm-t-se-loss', drugInt: 'pm-t-se-cint', drugComp: 'pm-t-se-ccomp', cEvent: 'pm-t-se-cevent', cNoEvent: 'pm-t-se-cnone' }) };
    }

    function readPsmSpec(effect) {
        var curve = function (p) { return $('pm-s-' + p + '-dist').value === 'exponential' ? { dist: 'exponential', rate: num('pm-s-' + p + '-rate') } : { dist: 'weibull', scale: num('pm-s-' + p + '-scale'), shape: num('pm-s-' + p + '-shape') }; };
        return { effect: effect, errors: [], target: $('pm-s-target').value, pfs: curve('pfs'), os: curve('os'),
            costs: { drugInt: num('pm-s-c-int'), drugComp: num('pm-s-c-comp'), pfs: num('pm-s-c-pfs'), prog: num('pm-s-c-prog'), death: num('pm-s-c-death') },
            utilities: { pfs: num('pm-s-u-pfs'), prog: num('pm-s-u-prog') },
            settings: { horizon: num('pm-s-horizon'), cycle: CYCLE[$('pm-s-cycle').value], counting: $('pm-s-counting').value, discountCosts: num('pm-s-dc'), discountQalys: num('pm-s-dq') },
            uncertainty: seMap({ drugInt: 'pm-s-se-cint', drugComp: 'pm-s-se-ccomp', cPfs: 'pm-s-se-cpfs', cProg: 'pm-s-se-cprog', uPfs: 'pm-s-se-upfs', uProg: 'pm-s-se-uprog' }) };
    }

    function readMarkovSpec(effect) {
        var spec = {
            effect: effect,
            baseline: { pEvent: num('pm-p0'), dBg: num('pm-dbg'), dProg: num('pm-dprog') },
            costs: { drugInt: num('pm-c-int'), drugComp: num('pm-c-comp'), well: num('pm-c-well'), prog: num('pm-c-prog') },
            utilities: { well: num('pm-u-well'), prog: num('pm-u-prog') },
            settings: { horizon: num('pm-horizon'), counting: $('pm-counting').value, discountCosts: num('pm-dc'), discountQalys: num('pm-dq') },
            uncertainty: { pEvent: num('pm-se-p0'), dBg: num('pm-se-dbg'), dProg: num('pm-se-dprog'), uWell: num('pm-se-uw'), uProg: num('pm-se-up'),
                drugInt: num('pm-se-cint'), drugComp: num('pm-se-ccomp'), cWell: num('pm-se-cwell'), cProg: num('pm-se-cprog') }
        };
        Object.keys(spec.uncertainty).forEach(function (k2) { if (!(spec.uncertainty[k2] >= 0)) spec.uncertainty[k2] = 0; });
        spec.errors = [];
        return spec;
    }

    function plot(ceac) {
        var W = 560, H = 220, m = 36, xs = ceac.map(function (c) { return c.wtp; }), xmax = xs[xs.length - 1] || 1;
        var X = function (v) { return m + (W - 2 * m) * v / xmax; }, Y = function (p) { return H - m - (H - 2 * m) * p; };
        var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('width', '100%'); svg.setAttribute('role', 'img');
        function el(n, a, t) { var e = document.createElementNS(ns, n); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); if (t !== undefined) e.textContent = t; svg.appendChild(e); return e; }
        el('line', { x1: m, y1: H - m, x2: W - m, y2: H - m, stroke: '#64748b' }); el('line', { x1: m, y1: m / 2, x2: m, y2: H - m, stroke: '#64748b' });
        [0, 0.25, 0.5, 0.75, 1].forEach(function (p) { el('text', { x: m - 6, y: Y(p) + 4, 'text-anchor': 'end', 'font-size': 10, fill: '#475569' }, String(p)); });
        xs.forEach(function (x) { el('text', { x: X(x), y: H - m + 14, 'text-anchor': 'middle', 'font-size': 10, fill: '#475569' }, x >= 1000 ? (x / 1000) + 'k' : String(x)); });
        el('polyline', { points: ceac.map(function (c) { return X(c.wtp) + ',' + Y(c.prob); }).join(' '), fill: 'none', stroke: '#1d4ed8', 'stroke-width': 2 });
        el('text', { x: W / 2, y: H - 4, 'text-anchor': 'middle', 'font-size': 11, fill: '#475569' }, 'Willingness to pay per QALY');
        el('text', { x: 10, y: m / 2, 'font-size': 11, fill: '#475569' }, 'Probability the new treatment is cost-effective');
        var box = $('pm-ceac-plot'); box.textContent = ''; box.appendChild(svg);
    }

    /** An ICER in words where its sign would mislead: a negative one can mean either option is better. */
    function icerText(dC, dQ) {
        if (dC <= 0 && dQ >= 0 && (dC < 0 || dQ > 0)) return 'new treatment dominates (no dearer, no fewer QALYs)';
        if (dC >= 0 && dQ <= 0 && (dC > 0 || dQ < 0)) return 'new treatment is dominated (no cheaper, no more QALYs)';
        if (dQ === 0) return 'not defined';
        return fmt(dC / dQ, 0) + (dQ < 0 ? ' saved per QALY lost' : '');
    }

    /** The budget-impact inputs: null when the uptake is empty (skipped); { errors } when it cannot be read; else the budget for PooledBudget. */
    function readBudget() {
        var raw = $('pm-bia-uptake').value.trim();
        if (raw === '') return null;
        var parts = raw.split(/[,;\s]+/).filter(function (x) { return x !== ''; }), up = parts.map(function (x) { return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(x) ? Number(x) / 100 : NaN; });
        if (up.some(function (u) { return !isFinite(u); })) return { errors: ['The uptake must be numbers (percentages) separated by commas.'] };
        var dr = String($('pm-bia-dr').value).trim() === '' ? 0 : num('pm-bia-dr');
        return { eligible: num('pm-pop'), mode: $('pm-bia-mode').value, uptake: up, years: num('pm-bia-years'), discountRate: dr };
    }

    function showBudget(bia) {
        var box = $('pm-bia-box'), rows = $('pm-bia-rows'); rows.textContent = ''; box.style.display = 'none';
        if (!bia || bia.errors.length) return;
        bia.rows.forEach(function (y) {
            var tr = document.createElement('tr');
            [String(y.year), fmt(y.patientsOnNew, 0), fmt(y.without, 0), fmt(y.withNew, 0), fmt(y.incremental, 0)].forEach(function (t) { var td = document.createElement('td'); td.textContent = t; tr.appendChild(td); }); rows.appendChild(tr);
        });
        var low = bia.rows.length && bia.uptakeTyped.some(function (u) { return u > 0; }) && bia.uptakeTyped.every(function (u) { return u <= 0.01; });
        put('pm-bia-note', (low ? 'CHECK THE UPTAKE: every value typed is 1% or less. It is typed as a percentage: for one fifth type 20, not 0.2. ' : '') + 'Net budget impact over ' + bia.years + ' year(s): ' + fmt(bia.total, 0) + (bia.discountRate > 0 ? ', discounted at ' + fmt(bia.discountRate * 100, 1) + '% a year (the first year is not discounted): ' + fmt(bia.totalDiscounted, 0) : ', not discounted') + '. '
            + (bia.mode === 'new' ? 'Eligible patients are NEW patients starting treatment in each year (' + fmt(bia.eligible, 0) + ' a year); the budget of each year adds up everyone who started in that or an earlier year, each at their own year since starting.' : 'Eligible patients are ONE group of ' + fmt(bia.eligible, 0) + ' who all start in year 1 and are followed; no one starts later.')
            + ' Uptake is the share of the people starting in a year who start on the new treatment; they stay on it, and patients already on the comparator do not switch. Patients are rounded to whole patients. Costs come from the model\'s state counts (deaths and progression are in them). Only the point estimate of the model is used, not the probabilistic analysis. Year 1 is the first-year budget in the hand-off.');
        box.style.display = 'block';
    }

    /** Partitioned survival: what the ratio does and does not touch, and the survival states, to set beside the Markov path. */
    function psmNote(spec, det) {
        var cr = PooledSurvival.pfsAboveOs(spec);
        return ' The hazard ratio is a proportional-hazards shift of the hazard of ' + (spec.target === 'pfs' ? 'progression-free survival only: overall survival is the same in both arms, so the extra life-years are 0 and any QALY gain comes from time spent progression-free instead of progressed.' : 'overall survival only: progression-free survival is the same curve in both arms (and cannot exceed overall survival), so extra survival time is time spent progressed unless the new arm\'s OS falls to the PFS curve.')
            + ' State membership is progression-free = the smaller of the two survival curves, progressed = OS minus that, dead = 1 minus OS. That smaller-of rule acted at ' + cr.newArm + ' of ' + cr.of + ' time points in the new treatment arm and ' + cr.comparator + ' in the comparator arm'
            + (cr.newArm + cr.comparator > 0 ? ': the typed progression-free curve lies above overall survival there, so the curves cross; check them.' : ' (the curves do not cross).')
            + ' Time is in years; a Weibull scale is in years, a rate is per year. The survival curves are typed, not fitted, and fixed in the probabilistic run. Only the log hazard ratio, the costs and the utilities are drawn.';
    }
    function showPsm(spec, det) {
        var box = $('pm-psm-box'), rows = $('pm-psm-rows'); rows.textContent = ''; box.style.display = 'none';
        if (!spec) return;
        var pct = function (a) { return fmt(a.pfs * 100, 1) + '% / ' + fmt(a.progressed * 100, 1) + '% / ' + fmt(a.dead * 100, 1) + '%'; }, yrs = function (y) { return fmt(y.pfs, 2) + ' / ' + fmt(y.progressed, 2); };
        [['New treatment', det.intervention], ['Comparator', det.comparator]].forEach(function (a) {
            var ss = PooledSurvival.stateSummary(a[1], spec), tr = document.createElement('tr');
            [a[0], pct(ss.at0), pct(ss.atHorizon), yrs(ss.years['life-table']), yrs(ss.years.beginning), yrs(ss.years.end)].forEach(function (t) { var td = document.createElement('td'); td.textContent = t; tr.appendChild(td); }); rows.appendChild(tr);
        });
        put('pm-psm-note', 'Shares are progression-free / progressed / dead. Years are undiscounted person-years in each state over the ' + spec.settings.horizon + '-year horizon under each counting rule, the same weights as the Markov model\'s; the counting rule you chose (' + spec.settings.counting + ') is the one the costs and QALYs use.');
        box.style.display = 'block';
    }

    function run() {
        // this section needs no model file: open the layout if the page is still on its drop zone, then show the section
        if (window.app && typeof window.app.showMainContent === 'function' && !$('main-content').classList.contains('active')) window.app.showMainContent();
        if (window.app && typeof window.app.navigateToSection === 'function') window.app.navigateToSection('pooled-model');
        var msg = $('pm-message'); msg.textContent = ''; $('pm-results').style.display = 'none'; last = null;
        var spec = readSpec();
        if (spec.errors.length) { msg.textContent = spec.errors.join(' '); return; }
        var n = Math.max(100, Math.min(20000, Math.floor(num('pm-iter')) || 2000));
        var tree = modelType() === 'tree', psm = modelType() === 'psm', M = tree ? PooledTree : psm ? PooledSurvival : PooledModel;
        var det = M.run(spec, null, WTP);
        if (det.errors && det.errors.length) { msg.textContent = det.errors.join(' '); return; }
        var kind = $('pm-psa-effect').value;
        if (kind === 'prediction' && !(spec.effect.tau2 > 0)) { msg.textContent = 'The prediction option needs a between-study variance above 0.'; return; }
        var prob = M.psa(spec, n, SEED, WTP, kind);
        if (prob.errors && prob.errors.length) { msg.textContent = prob.errors.join(' '); return; }
        var arms = $('pm-arms'); arms.textContent = '';
        [['New treatment', det.intervention], ['Comparator', det.comparator]].forEach(function (r) {
            var tr = document.createElement('tr'); [r[0], fmt(r[1].cost, 0), fmt(r[1].qaly, 3)].forEach(function (t) { var td = document.createElement('td'); td.textContent = t; tr.appendChild(td); }); arms.appendChild(tr);
        });
        var head = $('pm-headline'); head.textContent = '';
        [['Extra cost', fmt(det.incrementalCost, 0)], ['Extra QALYs', fmt(det.incrementalQaly, 3)],
         ['ICER (cost per QALY)', icerText(det.incrementalCost, det.incrementalQaly)],
         psm ? ['Extra life-years (discounted)', fmt(det.incrementalLifeYears, 3)] : [tree ? 'Event risk over the time frame' : 'Progression risk per year', fmt(det.pEventIntervention * 100, 1) + '% vs ' + fmt(det.pEventComparator * 100, 1) + '%']].forEach(function (p) {
            var d = document.createElement('div'); d.className = 'info-item'; var l = document.createElement('label'), v = document.createElement('div'); l.textContent = p[0]; v.textContent = p[1]; v.style.fontWeight = '600'; v.style.fontSize = '1.1rem'; d.appendChild(l); d.appendChild(v); head.appendChild(d);
        });
        put('pm-bridge', 'Probabilistic run (' + n + ' draws, seed ' + SEED + ', effect uncertainty: ' + (kind === 'prediction' ? 'prediction interval' : 'confidence interval') + '): mean extra cost ' + fmt(prob.meanDeltaCost, 0) + ', mean extra QALYs ' + fmt(prob.meanDeltaQaly, 3) + ', ICER of the means ' + icerText(prob.meanDeltaCost, prob.meanDeltaQaly) + '. The ICER is the mean cost difference over the mean QALY difference, as BCEA and dampack compute it. The effect enters on the log scale with the standard error backed out of the interval you gave (' + fmt(spec.effect.se, 4) + '), ' + (spec.effect.df ? 'drawn from a t distribution with ' + spec.effect.df + ' degrees of freedom, so the draws span the Hartung-Knapp interval.' : 'drawn from a normal distribution.')
            + (tree ? ' The ' + ({ HR: 'hazard', RR: 'risk', OR: 'odds' })[spec.effect.measure] + ' ratio is applied to the event risk over the whole time frame of ' + spec.tree.timeFrame + ' year(s)' + (spec.effect.measure === 'HR' ? ', assuming the hazards stay proportional over that time.' : '; if your trials followed people for a different length of time, a hazard ratio fits better.') + ' The tree is not discounted.' + (spec.tree.timeFrame > 1 ? ' NICE asks for costs and QALYs after the first year to be discounted at 3.5% a year, so with this time frame the result does not follow its reference case; the Markov model discounts.' : '')
                    + (spec.tree.qalyLoss > spec.tree.utility * spec.tree.timeFrame ? ' The QALY loss of the event is larger than all the QALYs an event-free patient has in the time frame, so it must include losses after it. Say so, and say whether those later losses were discounted.' : '')
                    + (num('pm-pop') > 0 && spec.tree.timeFrame > 1 ? ' No first-year budget impact is given, because the tree does not say in which year its costs fall.' : '')
                : psm ? psmNote(spec, det) : (spec.effect.measure !== 'HR' ? ' The ' + (spec.effect.measure === 'RR' ? 'risk' : 'odds') + ' ratio is applied to the risk in one year; if your trials followed people for longer or shorter, a hazard ratio fits this model better.' : ''))
            + (prob.capped ? ' In ' + prob.capped + ' draw(s) the effect was so harmful that the progression risk was held at the most possible (1 minus the risk of death).' : '')
            + (prob.skipped ? ' ' + prob.skipped + ' draw(s) were left out because progression plus death went above 1; the summaries describe the remaining ' + prob.n + '.' : ''));
        var rows = $('pm-ceac-rows'); rows.textContent = '';
        prob.ceac.forEach(function (c, i) {
            var tr = document.createElement('tr'); [fmt(c.wtp, 0), fmt(c.prob * 100, 1) + '%', fmt(c.meanInb, 0), fmt(prob.evpi[i].evpi, 0)].forEach(function (t) { var td = document.createElement('td'); td.textContent = t; tr.appendChild(td); }); rows.appendChild(tr);
        });
        plot(prob.ceac);
        put('pm-quad', 'Cost-effectiveness plane, share of draws: more costly and more effective ' + fmt(prob.quadrants.NE / prob.n * 100, 1) + '%, less costly and more effective ' + fmt(prob.quadrants.SE / prob.n * 100, 1) + '%, more costly and less effective ' + fmt(prob.quadrants.NW / prob.n * 100, 1) + '%, less costly and less effective ' + fmt(prob.quadrants.SW / prob.n * 100, 1) + '%.');
        var h = M.handoff(spec, det, prob, { population: num('pm-pop') });
        var bia = null, bud = modelType() === 'markov' ? readBudget() : null;
        if (modelType() === 'markov' && num('pm-pop') > 0) {   // the first-year budget at 100% uptake: the model's year-1 cost difference, counted the way the model counts (the same figure the budget table starts from)
            var one = PooledBudget.run(spec, { eligible: 1, mode: 'new', uptake: [1], years: 1, discountRate: 0 }), y1 = num('pm-pop') * one.year1;
            if (one.errors.length || !isFinite(y1)) { msg.textContent = 'Budget impact: ' + (one.errors.length ? one.errors.join(' ') : 'the first-year budget is too large to calculate.'); showBudget(null); return; }   // never keep a hand-off figure counted another way
            h.budget_impact_year1 = y1;
        }
        if (bud) {
            bia = bud.errors ? bud : PooledBudget.run(spec, bud);
            bia.uptakeTyped = bud.uptake;
            if (bia.errors && bia.errors.length) { msg.textContent = 'Budget impact: ' + bia.errors.join(' '); showBudget(null); return; }
            PooledBudget.applyToHandoff(h, bia);
        }
        showBudget(bia);
        put('pm-handoff-budget', h.budget_impact_year1 === undefined || h.budget_impact_year1 === null ? '' : bia ? 'budget_impact_year1 in the hand-off is the first year of the budget table above, at the uptake typed for year 1.' : 'budget_impact_year1 in the hand-off assumes that ALL eligible patients get the new treatment in year 1 (100% uptake), because no uptake was typed.');
        var flags = ['effect_from_pooled_meta_analysis', tree ? 'single_effect_on_event_risk_only' : psm ? (spec.target === 'pfs' ? 'single_effect_on_progression_free_survival_only' : 'single_effect_on_overall_survival_only') : 'single_effect_on_progression_only', kind === 'prediction' ? 'prediction_interval_in_psa' : 'confidence_interval_in_psa', 'probabilistic_sensitivity_analysis'];
        if (psm) flags.push('survival_curves_typed_and_fixed_in_psa');
        if (tree) { flags.push('decision_tree_not_discounted'); if (spec.tree.timeFrame > 1) flags.push('decision_tree_time_frame_over_1_year'); }
        else if (spec.settings.discountCosts === 0.035 && spec.settings.discountQalys === 0.035) flags.push('discount_3.5pc_costs_and_qalys');
        if (placeholders && placeholders[modelType()] === snapshot(modelType())) flags.push('placeholder_inputs_unchanged');
        var rcSpec = tree ? { settings: { horizon: spec.tree.timeFrame, discountCosts: 0, discountQalys: 0 } } : spec;
        var alive = null;
        if (psm) { var os1 = det.intervention.trace.os, os0 = det.comparator.trace.os; alive = Math.max(os1[os1.length - 1], os0[os0.length - 1]); }   // overall survival at the horizon, the larger of the two arms
        else if (!tree) { var tr = det.intervention.trace, trc = det.comparator.trace; alive = Math.max(1 - tr[tr.length - 1][2], 1 - trc[trc.length - 1][2]); }
        var rc = NiceReferenceCase.check(rcSpec, { perspective: $('pm-perspective').value, utilitySource: $('pm-utility-source').value, aliveAtHorizon: alive, tree: tree, timeFrame: tree ? spec.tree.timeFrame : undefined, laterLosses: tree && spec.tree.qalyLoss > spec.tree.utility * spec.tree.timeFrame, scenariosRun: false, psaRun: true, curvesFixed: psm, effectOn: psm ? (spec.target === 'pfs' ? 'progression-free survival' : 'overall survival') : undefined, dQaly: prob.meanDeltaQaly });
        var ul = $('pm-refcase'); ul.textContent = '';
        var label = { met: 'In line', departs: 'Departs', not_checked: 'For you to check' };
        rc.forEach(function (r) { var li = document.createElement('li'); var b = document.createElement('strong'); b.textContent = label[r.status] + ': '; li.appendChild(b); li.appendChild(document.createTextNode(r.text)); ul.appendChild(li); });
        flags = flags.concat(NiceReferenceCase.flags(rc));
        if (bia && !(bia.errors && bia.errors.length)) flags.push('budget_impact_cohort_timing');
        h.nice_reference_case_flags = flags;
        $('pm-handoff').value = JSON.stringify(h, null, 2);
        try { localStorage.setItem('hta-handoff-v1', JSON.stringify({ _schema: 'hta-handoff-v1', _savedAt: new Date().toISOString(), handoff: h })); } catch (e) { /* storage full or off: the box still holds it */ }
        $('pm-results').style.display = 'block';
        showPsm(psm ? spec : null, det);
        last = { type: tree ? 'tree' : psm ? 'psm' : 'markov', spec: spec, det: det, prob: prob, handoff: h, bia: bia, sg: null };
        sgReset();
    }

    // ---- subgroups: one pooled effect per subgroup ----------------------------------------------------------------------
    function sgCell(tr, text) { var td = document.createElement('td'); td.textContent = text; tr.appendChild(td); }
    function sgIcer(o) { return o.quadrant === 'NE' ? fmt(o.icer, 0) : o.quadrant === 'SE' ? 'New treatment dominates (less cost, more QALYs)' : o.quadrant === 'NW' ? 'Comparator dominates (more cost, fewer QALYs)' : (o.icer === null ? 'not defined' : fmt(o.icer, 0)) + ' (saves money, loses QALYs: read with care)'; }
    function sgEdited() { if (last && last.sg) { sgClear(); put('pm-sg-msg', 'Subgroups changed. Press Run subgroups for new results.'); } }
    function sgReset() { $('pm-sg-out').style.display = 'none'; put('pm-sg-msg', ''); if (last) last.sg = null; }
    function sgClear() {   // a refused run must not leave the earlier subgroup results on the page, in the hand-off or in storage
        $('pm-sg-out').style.display = 'none'; if (!last) return; last.sg = null;
        var h = last.handoff, fl = h.nice_reference_case_flags; delete h.subgroups;
        if (fl) ['subgroup_effects_typed_by_user', 'subgroup_results_exploratory'].forEach(function (f) { var i = fl.indexOf(f); if (i >= 0) fl.splice(i, 1); });
        $('pm-handoff').value = JSON.stringify(h, null, 2);
        try { localStorage.setItem('hta-handoff-v1', JSON.stringify({ _schema: 'hta-handoff-v1', _savedAt: new Date().toISOString(), handoff: h })); } catch (x) { /* storage off */ }
    }
    function sgRun() {
        put('pm-sg-msg', '');
        if (!last) { put('pm-sg-msg', 'Run the model first.'); return; }
        sgClear();
        var p = PooledSubgroup.parseLines($('sg-lines').value); if (p.errors.length) { put('pm-sg-msg', p.errors.join(' ')); return; }
        var M = last.type === 'tree' ? PooledTree : last.type === 'psm' ? PooledSurvival : PooledModel, ci = $('pm-ci').value, n = Math.min(Math.max(100, Math.floor(num('pm-iter')) || 2000), last.type === 'psm' ? 300 : 1000);
        var res = PooledSubgroup.run(M, last.spec, p.rows, { ci: ci, wtps: WTP, n: n, seed: SEED, kind: $('pm-psa-effect').value });
        if (res.errors && res.errors.length) { put('pm-sg-msg', res.errors.join(' ')); return; }
        last.sg = res; var tb = $('pm-sg-rows'); tb.textContent = '';
        var ov = last.det, oc = last.prob.ceac.filter(function (c) { return c.wtp === 30000; })[0], e = last.spec.effect;
        var rowsOut = [{ name: 'All (overall pooled effect as typed)', ratio: Math.exp(e.logEst), lo: num('pm-lo'), hi: num('pm-hi'), icer: ov.icer, quadrant: ov.quadrant, dC: ov.incrementalCost, dQ: ov.incrementalQaly, nmb: ov.nmb[30000], pce: oc ? oc.prob : null }]
            .concat(res.rows.map(function (o) { var c = o.probCE && o.probCE.filter(function (q) { return q.wtp === 30000; })[0]; return { name: o.name, ratio: o.ratio, lo: o.lo, hi: o.hi, icer: o.icer, quadrant: o.quadrant, dC: o.incrementalCost, dQ: o.incrementalQaly, nmb: o.nmb[30000], pce: c ? c.prob : null }; }));
        rowsOut.forEach(function (o) { var tr = document.createElement('tr'); sgCell(tr, o.name); sgCell(tr, fmt(o.ratio, 3) + ' (' + fmt(o.lo, 3) + ' to ' + fmt(o.hi, 3) + ')'); sgCell(tr, sgIcer(o)); sgCell(tr, fmt(o.dC, 0)); sgCell(tr, fmt(o.dQ, 3)); sgCell(tr, fmt(o.nmb, 0)); sgCell(tr, o.pce === null ? '' : fmt(o.pce * 100, 0) + '%'); tb.appendChild(tr); });
        var t = res.test;
        put('pm-sg-test', t ? 'Test for a difference between the subgroups: Q = ' + fmt(t.q, 2) + ' on ' + t.df + ' degree' + (t.df === 1 ? '' : 's') + ' of freedom, p = ' + (t.p < 0.0001 ? '<0.0001' : fmt(t.p, 4)) + '.' : res.testError || 'A test for a difference between subgroups needs at least two subgroups.');
        put('pm-sg-note', 'Each subgroup row is the whole model run again with only that subgroup\'s pooled ratio; its probability cost-effective is from up to ' + res.n + ' probabilistic draws of that subgroup\'s effect (' + (res.kind === 'prediction' ? 'prediction interval' : 'confidence interval') + ', as chosen above) with the other uncertainty as above' + (res.rows.some(function (o) { return o.skipped > 0; }) ? '; draws refused because the risks together exceed 1 are left out (' + res.rows.map(function (o) { return o.name + ': ' + o.skipped + ' of ' + res.n; }).join(', ') + ')' : '') + '. The test assumes the subgroups are separate sets of participants and takes their standard errors as typed (they come from the intervals you give and are not adjusted for variation between studies); a non-significant test does not show that the subgroups are alike. Subgroup results are exploratory: with several subgroups some will differ by chance, and a subgroup cost per QALY is only as good as that subgroup\'s effect.');
        $('pm-sg-out').style.display = 'block';
        var h = last.handoff; PooledSubgroup.applyToHandoff(h, res, { source: 'typed_by_user' });
        var fl = h.nice_reference_case_flags || (h.nice_reference_case_flags = []); ['subgroup_effects_typed_by_user', 'subgroup_results_exploratory'].forEach(function (f) { if (fl.indexOf(f) < 0) fl.push(f); });
        $('pm-handoff').value = JSON.stringify(h, null, 2);
        try { localStorage.setItem('hta-handoff-v1', JSON.stringify({ _schema: 'hta-handoff-v1', _savedAt: new Date().toISOString(), handoff: h })); } catch (x) { /* storage off */ }
    }

    function download(name, text, type) {
        var a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type: type })); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 1000);
    }
    function rScript() {
        if (!last) return '';
        if (last.type === 'tree') return rScriptTree();
        if (last.type === 'psm') return rScriptPsm();
        var s = last.spec, e = s.effect, b = s.baseline, c = s.costs, u = s.utilities, t = s.settings;
        return ['# Base-R re-run of the "Evidence to model" result of the HTA page (deterministic part). Same model, written as a matrix recursion.',
            'measure <- "' + e.measure + '"; ratio <- ' + Math.exp(e.logEst) + '; p0 <- ' + b.pEvent + '; dBg <- ' + b.dBg + '; dProg <- ' + b.dProg,
            'drugInt <- ' + c.drugInt + '; drugComp <- ' + c.drugComp + '; cWell <- ' + c.well + '; cProg <- ' + c.prog + '; uWell <- ' + u.well + '; uProg <- ' + u.prog,
            'N <- ' + t.horizon + '; counting <- "' + t.counting + '"; rc <- ' + t.discountCosts + '; rq <- ' + t.discountQalys,
            'p1 <- switch(measure, HR = 1 - (1 - p0)^ratio, RR = min(1, p0 * ratio), OR = { o <- p0 / (1 - p0) * ratio; o / (1 + o) })',
            'w <- switch(counting, "life-table" = ifelse(0:N == 0 | 0:N == N, 0.5, 1), beginning = as.numeric(0:N < N), end = as.numeric(0:N >= 1))',
            'arm <- function(pe, drug) { P <- matrix(c(1 - pe - dBg, pe, dBg, 0, 1 - dProg, dProg, 0, 0, 1), 3, 3, byrow = TRUE); x <- c(1, 0, 0); X <- matrix(0, N + 1, 3)',
            '  for (t in 0:N) { X[t + 1, ] <- x; x <- as.vector(x %*% P) }',
            '  c(cost = sum(w * (1 + rc)^-(0:N) * (X[, 1] * (cWell + drug) + X[, 2] * cProg)), qaly = sum(w * (1 + rq)^-(0:N) * (X[, 1] * uWell + X[, 2] * uProg))) }',
            'a <- arm(p1, drugInt); b <- arm(p0, drugComp); print(rbind(new = a, comparator = b)); cat("extra cost", a[1] - b[1], " extra QALYs", a[2] - b[2], " ICER", (a[1] - b[1]) / (a[2] - b[2]), "\\n")',
            'cat("page: extra cost ' + last.det.incrementalCost + ', extra QALYs ' + last.det.incrementalQaly + '\\n")', ''].join('\n');
    }

    function rScriptPsm() {
        var s = last.spec, e = s.effect, c = s.costs, u = s.utilities, t = s.settings, cv = function (x) { return x.dist === 'exponential' ? 'list(dist = "exponential", rate = ' + x.rate + ')' : 'list(dist = "weibull", scale = ' + x.scale + ', shape = ' + x.shape + ')'; };
        return ['# Base-R re-run of the "Evidence to model" partitioned survival result of the HTA page (deterministic part). Times in years, costs and utilities per year.',
            'hr <- ' + Math.exp(e.logEst) + '; target <- "' + s.target + '"; pfs <- ' + cv(s.pfs) + '; os <- ' + cv(s.os),
            'drugInt <- ' + c.drugInt + '; drugComp <- ' + c.drugComp + '; cPfs <- ' + c.pfs + '; cProg <- ' + c.prog + '; cDeath <- ' + c.death + '; uPfs <- ' + u.pfs + '; uProg <- ' + u.prog,
            'H <- ' + t.horizon + '; cl <- ' + t.cycle + '; counting <- "' + t.counting + '"; rc <- ' + t.discountCosts + '; rq <- ' + t.discountQalys,
            'S <- function(cv, t, h) if (cv$dist == "exponential") exp(-cv$rate * h * t) else exp(-h * (t / cv$scale)^cv$shape)',
            'n <- round(H / cl); t <- (0:n) * cl; k <- 0:n',
            'w <- switch(counting, "life-table" = ifelse(k == 0 | k == n, 0.5, 1), beginning = as.numeric(k < n), end = as.numeric(k >= 1))',
            'arm <- function(h, drug) { so <- S(os, t, if (target == "os") h else 1); sp <- pmin(S(pfs, t, if (target == "pfs") h else 1), so); pr <- so - sp; dead <- 1 - so',
            '  c(cost = sum(w * (1 + rc)^-t * cl * (sp * (cPfs + drug) + pr * cProg)) + sum((1 + rc)^-t[-1] * cDeath * pmax(diff(dead), 0)), qaly = sum(w * (1 + rq)^-t * cl * (sp * uPfs + pr * uProg))) }',
            'a <- arm(hr, drugInt); b <- arm(1, drugComp); print(rbind(new = a, comparator = b)); cat("extra cost", format(unname(a[1] - b[1]), digits = 15), " extra QALYs", format(unname(a[2] - b[2]), digits = 15), " ICER", format(unname((a[1] - b[1]) / (a[2] - b[2])), digits = 15), "\\n")',
            'cat("page: extra cost ' + last.det.incrementalCost + ', extra QALYs ' + last.det.incrementalQaly + '\\n")', ''].join('\n');
    }

    function rScriptTree() {
        var s = last.spec, e = s.effect, t = s.tree, c = t.costs;
        return ['# Base-R re-run of the "Evidence to model" decision tree of the HTA page (deterministic part): probabilities x payoffs, rolled back.',
            'measure <- "' + e.measure + '"; ratio <- ' + Math.exp(e.logEst) + '; p0 <- ' + t.pEvent + '; T <- ' + t.timeFrame + '; utility <- ' + t.utility + '; qalyLoss <- ' + t.qalyLoss,
            'drugInt <- ' + c.drugInt + '; drugComp <- ' + c.drugComp + '; cEvent <- ' + c.event + '; cNone <- ' + c.noEvent,
            'p1 <- if (p0 <= 0) 0 else if (p0 >= 1) { if (measure == "RR") min(1, ratio) else 1 } else switch(measure, HR = 1 - (1 - p0)^ratio, RR = min(1, p0 * ratio), OR = p0 * ratio / (1 - p0 + p0 * ratio))',
            'arm <- function(p, drug) c(cost = p * (drug + cEvent) + (1 - p) * (drug + cNone), qaly = p * (utility * T - qalyLoss) + (1 - p) * utility * T)',
            'a <- arm(p1, drugInt); b <- arm(p0, drugComp); print(rbind(new = a, comparator = b)); cat("extra cost", a[1] - b[1], " extra QALYs", a[2] - b[2], " ICER", (a[1] - b[1]) / (a[2] - b[2]), "\\n")',
            'cat("page: extra cost ' + last.det.incrementalCost + ', extra QALYs ' + last.det.incrementalQaly + '\\n")', ''].join('\n');
    }

    function init() {
        if (!$('pm-run')) return;
        placeholders = { markov: snapshot('markov'), tree: snapshot('tree'), psm: snapshot('psm') };
        showType(); $('pm-model-type').addEventListener('change', showType);
        $('pm-run').addEventListener('click', run);
        $('sg-run').addEventListener('click', sgRun);
        ['input', 'change'].forEach(function (ev) { $('sg-lines').addEventListener(ev, sgEdited); });
        // an edit after a run: the figures below no longer belong to the inputs, so they go until the model is run again
        ['input', 'change'].forEach(function (ev) { $('section-pooled-model').addEventListener(ev, function (e) {
            if (!last || !/^pm-/.test(e.target.id || '') || e.target.id === 'pm-handoff') return;
            last = null; $('pm-results').style.display = 'none'; $('pm-handoff').value = ''; put('pm-message', 'Inputs changed. Press Run model for new results.');
            try { localStorage.removeItem('hta-handoff-v1'); } catch (x) { /* storage off */ }
        }); });
        $('pm-copy').addEventListener('click', function () { var box = $('pm-handoff'); box.select(); var done = function (ok) { put('pm-copied', ok ? 'Copied.' : 'Select the text and copy it.'); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(box.value).then(function () { done(true); }, function () { done(false); }); else done(false); });
        $('pm-download').addEventListener('click', function () { if (last) download('hta-handoff.json', $('pm-handoff').value, 'application/json'); });
        $('pm-rscript').addEventListener('click', function () { if (last) download('pooled-model-check.R', rScript(), 'text/plain'); });
        var note = function () { try { var r = num('pm-ratio'), lo = num('pm-lo'), hi = num('pm-hi'), k = num('pm-k'); if (r > 0 && lo > 0 && hi > lo) put('pm-se-note', 'Implied standard error on the log scale: ' + PooledModel.seFromInterval(lo, hi, k, $('pm-ci').value, 0.95).toFixed(4) + ' (from the interval, ' + ($('pm-ci').value === 'hk' ? 't with ' + (k - 1) + ' degrees of freedom' : 'normal') + ').'); else put('pm-se-note', ''); } catch (e) { put('pm-se-note', ''); } };
        ['pm-ratio', 'pm-lo', 'pm-hi', 'pm-k', 'pm-ci'].forEach(function (id) { $(id).addEventListener('input', note); $(id).addEventListener('change', note); });
        note();
        window.HtaPooledModelUI = { run: run, modelType: modelType, rScript: rScript, last: function () { return last; } };
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
