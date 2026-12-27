/* copas/copas-unit-note.js -- does the displayed Copas fit depend on the unit the effects were entered in?
 *
 * shared/copas-core.js holds the port (its header names the R code). As in metasens::copas(), the optim() steps
 * and stopping rules in it are absolute numbers. The same data entered in another unit (every effect and SE
 * multiplied by a constant) can therefore give another residual-bias p, adjusted SE or adjusted estimate.
 * Decision of 24 Dec 2026: the displayed numbers stay those of the port; this file refits the same data
 * divided by the median standard error and reports when the headline results differ, so the page can say so.
 * It changes no displayed number.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AlmCopasUnitNote = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  // Differences smaller than these are not reported: 1% of the adjusted SE for the estimate,
  // 1% for the SE itself, 0.005 for the residual-bias p (the page prints p to three or four decimals).
  var TOL = { est: 0.01, se: 0.01, p: 0.005 };

  function medianSE(se) {
    var s = se.filter(function (x) { return Number.isFinite(x) && x > 0; }).sort(function (a, b) { return a - b; });
    return s.length ? s[Math.floor(s.length / 2)] : NaN;
  }
  function fin(x) { return typeof x === 'number' && Number.isFinite(x); }
  function div(x, sc) { return fin(x) ? x / sc : x; }

  // core: AlmCopasCore; args: the object passed to core.copas(); fit: what it returned.
  // -> { checked, differs, scale, entered: {TE, se, p}, standardised: {TE, se, p} (back on the entered unit), reasons }
  function check(core, args, fit) {
    var out = { checked: false, differs: false, scale: NaN, entered: null, standardised: null, reasons: [] };
    if (!core || !args || !fit || fit.refused) return out;
    var sc = medianSE(args.seTE || []);
    if (!(sc > 0)) return out;
    var a2 = {};
    for (var key in args) if (Object.prototype.hasOwnProperty.call(args, key)) a2[key] = args[key];
    a2.TE = args.TE.map(function (x) { return x / sc; });
    a2.seTE = args.seTE.map(function (x) { return x / sc; });
    a2.TE_random = div(args.TE_random, sc); a2.seTE_random = div(args.seTE_random, sc); a2.tau = div(args.tau, sc);
    if (Array.isArray(args.levels)) a2.levels = args.levels.map(function (x) { return x / sc; });
    var f2;
    try { f2 = core.copas(a2); } catch (e) { f2 = { refused: 'error' }; }
    out.checked = true; out.scale = sc;
    out.entered = { TE: fit.TE_adjust, se: fit.seTE_adjust, p: fit.pval_rsb_adj };
    if (!f2 || f2.refused) { out.differs = true; out.reasons.push('refit'); return out; }
    var s = { TE: f2.TE_adjust * sc, se: f2.seTE_adjust * sc, p: f2.pval_rsb_adj };
    out.standardised = s;
    var e = out.entered;
    function gap(name, x, y, tol) {
      if (fin(x) !== fin(y)) { out.reasons.push(name); return; }
      if (fin(x) && Math.abs(x - y) > tol) out.reasons.push(name);
    }
    var seRef = fin(s.se) && s.se > 0 ? s.se : (fin(e.se) ? e.se : NaN);
    gap('estimate', e.TE, s.TE, TOL.est * seRef);
    gap('se', e.se, s.se, TOL.se * seRef);
    gap('p', e.p, s.p, TOL.p);
    out.differs = out.reasons.length > 0;
    return out;
  }

  function fmt(x, d) { return fin(x) ? String(Number(x.toPrecision(d))) : 'not available'; }

  // Plain text for the page (set with textContent). '' when there is nothing to say.
  function message(res) {
    if (!res || !res.checked || !res.differs) return '';
    var head = 'These results depend on the unit the effects are entered in. The numbers shown follow ' +
      'metasens::copas(), whose optimiser uses fixed step sizes and stopping rules. ';
    if (!res.standardised) {
      return head + 'The same data divided by the median standard error (' + res.scale.toPrecision(3) +
        ') gave no fit. Treat the fit shown with caution.';
    }
    var e = res.entered, s = res.standardised;
    return head + 'The same data divided by the median standard error (' + res.scale.toPrecision(3) +
      ') and converted back give: adjusted estimate ' + fmt(s.TE, 4) + ' (shown: ' + fmt(e.TE, 4) +
      '), SE ' + fmt(s.se, 4) + ' (shown: ' + fmt(e.se, 4) + '), residual-bias p ' + fmt(s.p, 4) +
      ' (shown: ' + fmt(e.p, 4) + '). Neither set is more correct by construction; a result that moves ' +
      'with the unit should not be relied on.';
  }

  return { check: check, message: message, TOL: TOL, medianSE: medianSE };
});
