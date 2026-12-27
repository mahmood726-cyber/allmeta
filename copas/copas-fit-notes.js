/* copas/copas-fit-notes.js -- what the optimiser did at each point of the orthogonal line, in words.
 *
 * metasens::copas() (and shared/copas-core.js, which reproduces it) can show a standard error that was
 * not computed at the point it is printed beside: where the finite-difference Hessian is not positive
 * definite the standard error is NaN and the previous point's value is used instead. R's only trace is
 * a "NaNs produced" warning; the page showed nothing. The same goes for a non-zero convergence code of
 * R's optimiser and for a fit that stopped with an error and kept the previous fit's values.
 *
 * notes(fit) changes no number. It returns
 *   { adjust: string | null,   // about the adjusted estimate's own SE, CI and p-value
 *     table:  string | null,   // about the points of the line
 *     marks:  boolean[] }      // per ordered point: its SE (and CI) was not computed there
 * Pure, no DOM; Node-testable (hub/shared/tests/unit/rbug-pb-a-copas-carried-se.test.mjs). Text only: render with
 * textContent.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AlmCopasFitNotes = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  function count(a) { var n = 0; (a || []).forEach(function (v) { if (v !== 0) n++; }); return n; }
  function notes(fit) {
    var out = { adjust: null, table: null, marks: [] };
    if (!fit || fit.refused || !Array.isArray(fit.seTE_source)) return out;
    var src = fit.seTE_source, n = src.length, i, carried = 0, diagonal = 0;
    for (i = 0; i < n; i++) {
      out.marks.push(src[i].kind !== 'hessian');
      if (src[i].kind === 'carried') carried++;
      if (src[i].kind === 'diagonal') diagonal++;
    }
    var prob = function (ix) { return Number(fit.publprob[ix - 1]).toFixed(3); };
    if (fit.sel_adj && src[fit.sel_adj - 1]) {
      var s = src[fit.sel_adj - 1];
      if (s.kind === 'carried')
        out.adjust = 'The standard error of the adjusted effect was not computed at the selected point ' +
          '(publication probability ' + prob(fit.sel_adj) + '): the curvature of the likelihood there is not ' +
          'positive, so no standard error exists at that point. As in metasens, the standard error shown is ' +
          'the one of the point with publication probability ' + prob(s.from) + '. The CI and the p-value of ' +
          'the adjusted effect are built from it and are not those of the selected point.';
      else if (s.kind === 'diagonal')
        out.adjust = 'The standard error of the adjusted effect is an approximation: the curvature of the ' +
          'likelihood at the selected point could not be inverted, so, as in metasens, only its first diagonal ' +
          'element was used. The CI and the p-value of the adjusted effect are built from it.';
    }
    var parts = [];
    if (carried > 0)
      parts.push('At ' + carried + ' of the ' + n + ' points (marked \u2020) the standard error and the CI ' +
        'were not computed at that point: the curvature of the likelihood there is not positive, and, as in ' +
        'metasens, the standard error of the previous point is shown (R reports only "NaNs produced").');
    if (diagonal > 0)
      parts.push('At ' + diagonal + ' of the ' + n + ' points (marked \u2020) the standard error is an approximation: ' +
        'the curvature of the likelihood could not be inverted, so, as in metasens, only its first diagonal ' +
        'element was used.');
    var c4 = count(fit.convergence_slope), c5 = count(fit.convergence_rsb);
    if (c4 + c5 > 0)
      parts.push('The optimiser did not report convergence at ' +
        (c4 ? c4 + ' estimate' + (c4 > 1 ? 's' : '') : '') + (c4 && c5 ? ' and ' : '') +
        (c5 ? c5 + ' residual-bias fit' + (c5 > 1 ? 's' : '') : '') +
        ' of the line (R\u2019s L-BFGS-B code other than 0; metasens does not show it). ' +
        'Those values may be inaccurate.');
    var tf = fit.optim_try_failures || {}, failed = (tf.contour || 0) + (tf.slope || 0) + (tf.rsb || 0);
    if (failed > 0)
      parts.push(failed + ' of the likelihood fits stopped with an error and took the previous fit\u2019s values, ' +
        'as they do in metasens.');
    if (parts.length) out.table = parts.join(' ');
    return out;
  }
  return { notes: notes };
});
