/* Page-owned reporting adapter. Reads completed results; never fits data. */
(function (global) {
  'use strict';
  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    var f=r.fit;
    if (!f || !f.converged) return {blocked:'Resolve the convergence warning and rerun before reporting this fit.'};
    if (![f.sens.estimate,f.spec.estimate].every(Number.isFinite) || [f.sens,f.spec].some(function(x){return x.lower!=null && ![x.lower,x.upper].every(Number.isFinite);})) return {blocked:'No finite completed diagnostic result is available.'};
    var pc=function(x){return (100*x).toFixed(1)+'%';};
    var ci=function(x){return pc(x.estimate)+(x.lower==null?' (interval not available)':' ('+pc(x.lower)+' to '+pc(x.upper)+')');};
    return {k:f.k,measure:'GEN',coveredByExtra:['model (','how heterogeneity'],
      extraMethods:['Sensitivity and specificity were fitted jointly using a bivariate binomial-normal random-effects model by maximum likelihood, with '+f.nAGQ+' quadrature point(s) per dimension'+(f.nAGQ===1?' (Laplace approximation)':'')+'.',
        'Zero cells were used as observed without a continuity correction.',
        f.covarianceUsable?'Normal Wald intervals on the logit scale were back-transformed.':'Likelihood curvature did not provide usable standard errors; intervals are unavailable.'],
      resultsText:'Across '+f.k+' studies, summary sensitivity was '+ci(f.sens)+' and specificity was '+ci(f.spec)+'.'+(f.covarianceUsable?' Intervals are '+Math.round(f.level*100)+'% confidence intervals.':'')};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"dta-glmm", slug:"dta-glmm", inputs:"#f-data, #f-nagq, #f-level",
    read:function(){return global.__almDtaGlmm;}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
