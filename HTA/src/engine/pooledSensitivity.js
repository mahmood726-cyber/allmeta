/**
 * HTA "Evidence to model": deterministic one-way and two-way sensitivity analysis, tornado ranking and threshold values for the Markov
 * model of pooledModel.js. Nothing here is a model of its own: every cell is one call of PooledModel.run with some inputs replaced.
 *
 * Inputs that can be varied (key -> what it replaces): ratio (the pooled ratio, on the ratio scale; the model uses its logarithm),
 * pEvent (comparator risk of progression), dBg, dProg (deaths per cycle), drugInt, drugComp, cWell, cProg (costs per year),
 * uWell, uProg (utilities). Everything else stays at the typed value. The outcome is net monetary benefit at ONE willingness to pay:
 * nmbInt = wtp x QALYs - cost for the new treatment, nmbComp likewise for the comparator, delta = nmbInt - nmbComp = wtp x dQ - dC.
 * delta > 0: adopt the new treatment; delta < 0: keep the comparator; delta = 0 exactly: a tie (reported as its own outcome).
 *
 * One-way: n equally spaced values from lo to hi (both ends included, the same grid as dampack::run_owsa_det). Two-way: an n x m grid
 * of the same kind (dampack::run_twsa_det). Tornado: parameters ranked by the swing |delta(hi) - delta(lo)| (ties keep input order).
 * Threshold: the values inside [lo, hi] where delta changes sign, found by scanning 401 points and bisecting every sign change to
 * 1e-13 of the range; a range with no sign change reports none (it does not search outside the range you typed).
 *
 * A grid cell the model refuses, or gives a value that is not a number, stops the whole analysis and names the input and value.
 * A cell in which the new treatment's progression risk had to be held at what is left after deaths (the same policy as the
 * probabilistic run) is counted in `capped` and the page says so.
 */
(function (root) {
    'use strict';

    function PM() { return typeof PooledModel !== 'undefined' ? PooledModel : root.PooledModel; }
    function isNum(x) { return typeof x === 'number' && isFinite(x); }

    var PARAMS = [
        { key: 'ratio', label: 'Pooled ratio', kind: 'ratio', min: 0, max: Infinity, openMin: true },
        { key: 'pEvent', label: 'Comparator risk of progression per year', kind: 'prob', min: 0, max: 1 },
        { key: 'dBg', label: 'Death per year when Well', kind: 'prob', min: 0, max: 1 },
        { key: 'dProg', label: 'Death per year when Progressed', kind: 'prob', min: 0, max: 1 },
        { key: 'drugInt', label: 'New treatment cost per year', kind: 'cost', min: 0, max: Infinity },
        { key: 'drugComp', label: 'Comparator cost per year', kind: 'cost', min: 0, max: Infinity },
        { key: 'cWell', label: 'Other cost per year, Well', kind: 'cost', min: 0, max: Infinity },
        { key: 'cProg', label: 'Cost per year, Progressed', kind: 'cost', min: 0, max: Infinity },
        { key: 'uWell', label: 'Utility, Well', kind: 'utility', min: 0, max: 1 },
        { key: 'uProg', label: 'Utility, Progressed', kind: 'utility', min: 0, max: 1 }
    ];
    var BY_KEY = {}; PARAMS.forEach(function (p) { BY_KEY[p.key] = p; });
    var MAX_POINTS = 101, MAX_GRID = 25, SCAN = 401;

    /** The typed value of each input, in the order of PARAMS. */
    function baseValues(spec) {
        var b = spec.baseline, c = spec.costs, u = spec.utilities;
        return { ratio: Math.exp(spec.effect.logEst), pEvent: b.pEvent, dBg: b.dBg, dProg: b.dProg, drugInt: c.drugInt, drugComp: c.drugComp, cWell: c.well, cProg: c.prog, uWell: u.well, uProg: u.prog };
    }

    /** Placeholder ranges, NOT estimates: the pooled ratio gets `ratioInterval` ([lo, hi] of its interval) when given; every other input is
     *  varied by +-20% of its typed value (held inside its own bounds). An input typed as 0 has no range. They are yours to change. */
    function defaultRanges(spec, ratioInterval) {
        var base = baseValues(spec), out = [];
        PARAMS.forEach(function (p) {
            var v = base[p.key], lo, hi;
            if (p.key === 'ratio' && ratioInterval && ratioInterval[0] > 0 && ratioInterval[1] > ratioInterval[0]) { lo = ratioInterval[0]; hi = ratioInterval[1]; }
            else {
                lo = Math.min(v * 0.8, v * 1.2); hi = Math.max(v * 0.8, v * 1.2); if (p.max !== Infinity) hi = Math.min(hi, p.max); lo = Math.max(lo, p.min);
                // the two risks that leave the Well state must together stay at or below 1 (the model refuses a range that breaks this)
                if (p.key === 'pEvent') hi = Math.min(hi, 1 - base.dBg); if (p.key === 'dBg') hi = Math.min(hi, 1 - base.pEvent);
                if (!(hi > lo)) { lo = v; hi = v; }   // nothing valid to vary (a typed 0, or a value the model does not allow): not varied
            }
            out.push({ key: p.key, label: p.label, base: v, lo: lo, hi: hi, varied: hi > lo });
        });
        return out;
    }

    function checkRange(r, base) {
        var p = BY_KEY[r && r.key];
        if (!p) return 'Unknown input "' + (r && r.key) + '".';
        if (!isNum(r.lo) || !isNum(r.hi)) return 'The range of "' + p.label + '" must be two numbers.';
        if (!(r.lo < r.hi)) return 'The range of "' + p.label + '" must have its low value below its high value.';
        if (r.lo < p.min || (p.openMin && r.lo <= p.min) || r.hi > p.max) return 'The range of "' + p.label + '" must lie ' + (p.kind === 'ratio' ? 'above 0.' : 'from ' + p.min + (p.max === Infinity ? ' upwards.' : ' to ' + p.max + '.'));
        if (base && p.key === 'pEvent' && r.hi + base.dBg > 1) return 'The range of "' + p.label + '" reaches a risk that, with the death risk when Well, exceeds 1 in a cycle.';
        if (base && p.key === 'dBg' && r.hi + base.pEvent > 1) return 'The range of "' + p.label + '" reaches a death risk that, with the progression risk, exceeds 1 in a cycle.';
        return null;
    }

    function draw(key, v) { var d = {}; if (key === 'ratio') d.logEffect = Math.log(v); else d[key] = v; return d; }

    /** One model run with some inputs replaced: { errors } or { nmbInt, nmbComp, delta, dC, dQ, icer, capped }. */
    function point(spec, overrides, wtp) {
        var d = {}, k;
        for (k in overrides) if (Object.prototype.hasOwnProperty.call(overrides, k)) Object.assign(d, draw(k, overrides[k]));
        var r = PM().run(spec, d, []);
        if (r.errors && r.errors.length) return { errors: r.errors };
        var nmbInt = wtp * r.intervention.qaly - r.intervention.cost, nmbComp = wtp * r.comparator.qaly - r.comparator.cost, delta = wtp * r.incrementalQaly - r.incrementalCost;
        if (![nmbInt, nmbComp, delta].every(isNum)) return { errors: ['The net monetary benefit is too large to be a number; check the costs and the willingness to pay.'] };
        return { nmbInt: nmbInt, nmbComp: nmbComp, delta: delta, dC: r.incrementalCost, dQ: r.incrementalQaly, icer: r.icer, capped: !!r.capped };
    }

    function grid(lo, hi, n) { var o = [], i; for (i = 0; i < n; i++) o.push(i === n - 1 ? hi : lo + (hi - lo) * i / (n - 1)); return o; }
    function decision(delta) { return delta > 0 ? 'adopt' : delta < 0 ? 'comparator' : 'tie'; }
    function label(key) { return BY_KEY[key].label; }

    function checkCommon(spec, wtp) {
        var errs = PM().validate(spec);
        if (errs.length) return errs;
        if (!(isNum(wtp) && wtp >= 0)) return ['The willingness to pay per QALY must be a number, 0 or more.'];
        return [];
    }

    /** Delta at one value of one input, for thresholds and the tornado. Returns a number, or throws an Error naming the input. */
    function deltaAt(spec, key, v, wtp) {
        var o = {}; o[key] = v; var p = point(spec, o, wtp);
        if (p.errors) throw new Error('"' + label(key) + '" = ' + v + ': ' + p.errors.join(' '));
        return p;
    }

    /** Bisect every sign change of delta(key) on [lo, hi]. Returns [{ value, from, to }] (from/to: the decision below and above). */
    function thresholds(spec, key, lo, hi, wtp) {
        var xs = grid(lo, hi, SCAN), ds = xs.map(function (x) { return deltaAt(spec, key, x, wtp).delta; }), out = [], i, a, b, fa, m, fm, it;
        if (ds.every(function (d) { return d === 0; })) return [];   // the input makes no difference at all: no value of it is a threshold
        for (i = 0; i < SCAN; i++) {
            if (ds[i] === 0) {
                if (i === 0) out.push({ value: xs[0], from: 'tie', to: SCAN > 1 ? decision(ds[1]) : 'tie', exact: true });
                else if (ds[i - 1] !== 0) {   // delta is exactly 0 here and not at the scan value before: find where it first becomes 0 (a single point stays at this scan value)
                    a = xs[i - 1]; b = xs[i];
                    for (it = 0; it < 200 && (b - a) > 1e-13 * (hi - lo); it++) { m = (a + b) / 2; if (deltaAt(spec, key, m, wtp).delta === 0) b = m; else a = m; }
                    out.push({ value: b, from: decision(ds[i - 1]), to: i < SCAN - 1 ? decision(ds[i + 1]) : 'tie', exact: b === xs[i] });
                }
                continue;
            }
            if (i > 0 && ds[i - 1] !== 0 && ((ds[i - 1] < 0) !== (ds[i] < 0))) {
                a = xs[i - 1]; b = xs[i]; fa = ds[i - 1];
                for (it = 0; it < 200 && (b - a) > 1e-13 * (hi - lo); it++) { m = (a + b) / 2; fm = deltaAt(spec, key, m, wtp).delta; if (fm === 0) { a = b = m; break; } if ((fm < 0) === (fa < 0)) { a = m; fa = fm; } else b = m; }
                out.push({ value: (a + b) / 2, from: decision(ds[i - 1]), to: decision(ds[i]), exact: false });
            }
        }
        return out;
    }

    /** One-way analysis of the inputs in `ranges` ([{ key, lo, hi }]) at one willingness to pay. */
    function owsa(spec, ranges, wtp, n) {
        var errs = checkCommon(spec, wtp), base = baseValues(spec), out = { errors: [], wtp: wtp, n: n, params: [], capped: 0 };
        if (errs.length) return { errors: errs };
        if (!(n >= 3 && n <= MAX_POINTS && n === Math.floor(n))) return { errors: ['The number of values per input must be a whole number from 3 to ' + MAX_POINTS + '.'] };
        if (!Array.isArray(ranges) || ranges.length === 0) return { errors: ['Choose at least one input to vary.'] };
        var seen = {}, bad = null; ranges.forEach(function (r) { if (!bad) bad = checkRange(r, base); if (r && seen[r.key]) bad = bad || 'Input "' + r.key + '" is listed twice.'; if (r) seen[r.key] = 1; });
        if (bad) return { errors: [bad] };
        var b0 = point(spec, {}, wtp);
        if (b0.errors) return { errors: b0.errors };
        out.base = { nmbInt: b0.nmbInt, nmbComp: b0.nmbComp, delta: b0.delta, decision: decision(b0.delta), icer: b0.icer };
        try {
            ranges.forEach(function (r) {
                var vals = grid(r.lo, r.hi, n), cells = vals.map(function (v) { var c = deltaAt(spec, r.key, v, wtp); if (c.capped) out.capped++; return c; }), dl = cells[0].delta, dh = cells[n - 1].delta;
                out.params.push({ key: r.key, label: label(r.key), base: base[r.key], lo: r.lo, hi: r.hi, values: vals, nmbInt: cells.map(function (c) { return c.nmbInt; }), nmbComp: cells.map(function (c) { return c.nmbComp; }), delta: cells.map(function (c) { return c.delta; }),
                    deltaLo: dl, deltaHi: dh, swing: Math.abs(dh - dl), thresholds: thresholds(spec, r.key, r.lo, r.hi, wtp) });
            });
        } catch (e) { return { errors: [e.message] }; }
        out.params.forEach(function (p, i) { p.order = i; p.flips = p.thresholds.length > 0; });
        out.tornado = out.params.slice().sort(function (a, b) { return b.swing - a.swing || a.order - b.order; }).map(function (p) { return p.key; });
        return out;
    }

    /** Two-way analysis: an n x m grid of two different inputs. cells[i][j]: i indexes a (rows), j indexes b (columns). */
    function twsa(spec, a, b, wtp, n, m) {
        var errs = checkCommon(spec, wtp), base = baseValues(spec), baseA = Object.assign({}, base), baseB = Object.assign({}, base);
        if (errs.length) return { errors: errs };
        // the two risks are checked against each other at their most favourable combination (a cell that cannot be valid is refused by the model, by name)
        if (a && b && a.key === 'pEvent' && b.key === 'dBg' && isNum(b.lo)) baseA.dBg = b.lo; if (a && b && a.key === 'dBg' && b.key === 'pEvent' && isNum(b.lo)) baseA.pEvent = b.lo;
        if (a && b && b.key === 'pEvent' && a.key === 'dBg' && isNum(a.lo)) baseB.dBg = a.lo; if (a && b && b.key === 'dBg' && a.key === 'pEvent' && isNum(a.lo)) baseB.pEvent = a.lo;
        if (!a || !b || a.key === b.key) return { errors: ['Choose two different inputs for the two-way analysis.'] };
        [n, m].forEach(function (g) { if (!(g >= 3 && g <= MAX_GRID && g === Math.floor(g))) errs.push('The two-way grid must be a whole number from 3 to ' + MAX_GRID + ' values per input.'); });
        var bad = checkRange(a, baseA) || checkRange(b, baseB); if (bad) errs.push(bad);
        if (errs.length) return { errors: errs };
        var xs = grid(a.lo, a.hi, n), ys = grid(b.lo, b.hi, m), delta = [], dec = [], capped = 0, adopt = 0, i, j, c, o;
        try {
            for (i = 0; i < n; i++) { delta.push([]); dec.push([]); for (j = 0; j < m; j++) { o = {}; o[a.key] = xs[i]; o[b.key] = ys[j]; c = point(spec, o, wtp); if (c.errors) throw new Error('"' + label(a.key) + '" = ' + xs[i] + ' with "' + label(b.key) + '" = ' + ys[j] + ': ' + c.errors.join(' ')); if (c.capped) capped++; delta[i].push(c.delta); dec[i].push(decision(c.delta)); if (c.delta > 0) adopt++; } }
        } catch (e) { return { errors: [e.message] }; }
        return { errors: [], wtp: wtp, a: { key: a.key, label: label(a.key), values: xs }, b: { key: b.key, label: label(b.key), values: ys }, delta: delta, decision: dec, shareAdopt: adopt / (n * m), capped: capped };
    }

    /** Adds the analysis to the hand-off. Nothing existing changes. */
    function applyToHandoff(h, one, two, meta) {
        if (!one || (one.errors && one.errors.length)) return h;
        meta = meta || {};
        h.sensitivity_deterministic = {
            wtp_per_qaly: one.wtp, points_per_input: one.n, ranges_are_placeholders: !!meta.rangesArePlaceholders, base_decision: one.base.decision, base_net_benefit_difference: one.base.delta,
            tornado_order: one.tornado.slice(),
            one_way: one.params.map(function (p) { return { input: p.key, base: p.base, low: p.lo, high: p.hi, net_benefit_difference_at_low: p.deltaLo, net_benefit_difference_at_high: p.deltaHi, swing: p.swing,
                decision_flips_in_range: p.flips, thresholds: p.thresholds.map(function (t) { return { value: t.value, below: t.from, above: t.to }; }) }; }),
            two_way: two && !(two.errors && two.errors.length) ? { input_rows: two.a.key, input_columns: two.b.key, rows: two.a.values.length, columns: two.b.values.length, share_of_grid_adopting_new_treatment: two.shareAdopt } : null,
            cells_with_risk_held_at_most_possible: one.capped + (two && two.capped ? two.capped : 0)
        };
        return h;
    }

    var api = { PARAMS: PARAMS, baseValues: baseValues, defaultRanges: defaultRanges, checkRange: checkRange, point: point, grid: grid, owsa: owsa, twsa: twsa, thresholds: thresholds, applyToHandoff: applyToHandoff, MAX_POINTS: MAX_POINTS, MAX_GRID: MAX_GRID, SCAN: SCAN };
    if (typeof window !== 'undefined') window.PooledSensitivity = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.PooledSensitivity = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
