/* Page-owned methods spec: echoes the completed fit; does not refit data. */
(function (global) {
  'use strict';
  function build(r) {
    if (!r) return {blocked:'Run a valid analysis first.'};

    var f = function(x){var v=r.ratio?Math.exp(x):x; return !isFinite(v)?'—':(Math.abs(v)>=1e6?v.toExponential(3):v.toFixed(3));}, m=r.mult, x=r.rx;
    return {k:r.k, measure:'GEN', model:'random', estimator:({EB:'empirical Bayes (EB)',HS:'Hunter-Schmidt (HS)'})[r.method] || r.method,
      ci:({z:'wald',knha:'hksj',adhoc:'hksj-floor'})[r.test], heterogeneity:true, excluded:r.excluded,
      assumption:'The random-effects methods sentence describes the additive comparator. UWLS is the highlighted primary row. Results are '+(r.ratio?'exponentiated; standard errors and heterogeneity remain on the analysis scale.':'on the entered effect scale.'),
      coveredByExtra:r.test==='t'?['confidence interval']:[],
      extraMethods:['The multiplicative unrestricted weighted least-squares (UWLS) estimate uses inverse sampling-variance weights and variance multiplier phi = Q/(k-1), without a floor; its interval uses t with k-1 degrees of freedom. A common-effect inverse-variance estimate with a Wald interval was also computed.'].concat(r.test==='t'?['The additive random-effects interval uses the unadjusted model standard error and t with k-1 degrees of freedom.']:[]),
      resultsText:'Across '+r.k+' studies, the UWLS estimate was '+f(m.mu)+' (95% CI '+f(m.ciLo)+' to '+f(m.ciHi)+'); phi '+m.phi.toFixed(3)+'. The additive random-effects estimate was '+f(x.mu)+' (95% CI '+f(x.ciLo)+' to '+f(x.ciHi)+').'};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    after:'#alm-userw', page:'Multiplicative meta-analysis', slug:'multiplicative-ma', inputs:'#data, #scale, #tau2method, #retest, #re-details', read:function(){return global.__almMultiplicativeMethods;}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
