/* Page-owned methods spec: echoes the completed fit; does not refit data. */
(function (global) {
  'use strict';
  function build(r) {
    if (!r) return {blocked:'Run a valid analysis first.'};

    var f=r.fit, ratio=r.kind==='ratio', sc=ratio?0:Math.log(r.unit), fmt=function(x){return global.AlmPageKit.fmt(Math.exp(x+sc),4);};
    if (!f.converged || (f.quadratureCheck && f.quadratureCheck.flagged)) return {blocked:'The fit has a convergence or quadrature warning. Resolve it and rerun before reporting methods and results.'};
    if (f.k < 2) return {blocked:'At least two informative studies are needed for synthesis text.'};
    var models={'IRLN':'Poisson-normal single-rate model', 'UM.FS':'unconditional Poisson model with fixed study intercepts', 'UM.RS':'unconditional Poisson model with random study intercepts', 'CM.EL':'conditional binomial model given each study total event count'};
    return {k:f.k, measure:'GEN', coveredByExtra:['model (','how heterogeneity'],
      excluded:(f.dropped || []).map(function(i){return r.studies[i].label+' (no events in either group)';}),
      extraMethods:['We estimated a random-effects '+models[f.model]+' ('+f.model+') by maximum likelihood with '+f.nAGQ+' quadrature point(s)'+(f.nAGQ===1?' (Laplace approximation)':'')+'.',
        'Intervals on the log scale use '+(f.test==='t'?'a t distribution on k-1 degrees of freedom':'the Wald normal approximation')+' and were exponentiated. Heterogeneity was reported as tau-squared and I-squared.'],
      resultsText:'Across '+f.k+' studies, the pooled '+(ratio?'incidence rate ratio':'rate per '+r.unit+' units of person-time')+' was '+fmt(f.estimate)+' ('+Math.round(f.level*100)+'% CI '+fmt(f.lower)+' to '+fmt(f.upper)+').'};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:'Rate GLMM', slug:'rate-glmm', inputs:'#f-data, #f-kind, #f-model, #f-nagq, #f-test, #f-level, #f-unit', read:function(){return global.__almRateGlmm;}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
