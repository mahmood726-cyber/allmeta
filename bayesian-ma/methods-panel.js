/* Reporting only: uses completed page results and their captured settings. */
(function (global) {
  'use strict';

  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    if (![r.mu,r.lo,r.hi,m.mu0,m.tau0].every(Number.isFinite)) return {blocked:'No finite posterior and saved prior are available.'};
    var fixed = m.tauMethod === '0', f = function(x){return x.toFixed(3);};
    var strategy = fixed ? 'A common-effect normal likelihood was used.' : m.tauMethod === 'PM' ? (r.k > 1 ? 'The normal likelihood used a plug-in between-study variance estimated by Paule-Mandel.' : 'With one study the plug-in between-study variance was set to zero.') : 'The normal likelihood used the supplied between-study variance.';
    return {k:r.k, measure:'GEN', coveredByExtra:['model (','how heterogeneity'],
      extraMethods:['A conjugate normal analysis used a normal prior with mean '+m.mu0+' and SD '+m.tau0+'.',strategy,
        'The posterior mean and central 95% normal credible interval are reported.'+(fixed?'':' The selected variance is treated as known; uncertainty in it is not integrated.')],
      resultsText:'Across '+r.k+(r.k===1?' study':' studies')+', the posterior mean was '+f(r.mu)+' (95% credible interval '+f(r.lo)+' to '+f(r.hi)+').'+(fixed?'':' Tau-squared '+m.page.tau2.toFixed(4)+'.')};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document && global.AlmMethodsPanelState) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"bayesian-ma", slug:"bayesian-ma", inputs:"#f-data, #f-mu0, #f-tau0, #f-tau-method, #f-tau2-manual, #f-threshold, #f-rope",
    read:function(){return global._almLastBayes && global._almLastBayes();}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
