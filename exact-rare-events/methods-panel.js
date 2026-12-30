/* Reporting only: completed page state and captured display metadata. */
(function(global) {
  'use strict';
  // These adapters describe their scoped analysis explicitly; generic pooling advice is inapplicable.
  var covered=['number of studies','effect measure','model (','how heterogeneity','sensitivity analyses','how reporting bias'];
  function build(r,m) {
    m=m||{};

    if(!r || !r.result) return {blocked:'Run a valid exact analysis first.'};
    var g=r.result, o=r.opts, s=m.fullPrecision?g.converged:g;
    if(!s || !Number.isFinite(s.mean) || !s.ci || s.ci.some(function(x){return typeof x!=='number'||Number.isNaN(x);})) return {blocked:'No exact estimate and interval are available.'};
    var K=global.AlmPageKit || require('./page-kit.js'), tx=o.exp?Math.exp:function(x){return x;}, f=function(x){return K.fmt(tx(x),4);};
    var methods=['Common-effect odds ratios were combined using mid-p confidence distributions from conditional noncentral hypergeometric distributions, with empirical-Bayes weights and no continuity correction. The estimate is the median of the combined confidence distribution. '+(m.fullPrecision?'The displayed full-precision solution was used.':'Quantiles were solved with tolerance 0.001 on the odds-ratio scale, matching the R gmeta rule.')];
    return {extraMethods:methods,resultsText:'Across '+r.studies.length+' studies, the combined '+(o.exp?'odds ratio':'log odds ratio')+' was '+f(s.mean)+' ('+Math.round(o.level*100)+'% interval '+f(s.ci[0])+' to '+f(s.ci[1])+').',coveredByExtra:covered};
  }
  if(typeof module!=='undefined' && module.exports) module.exports=build;
  if(global.document && global.AlmMethodsPanelState) global.AlmPageMethods=global.AlmMethodsPanelState.create({
    page:"exact-rare-events",slug:"exact-rare-events",inputs:"#f-data, #f-level, #f-exp",read:function(){return global.__almExact;},build:build
  });
})(typeof window!=='undefined'?window:globalThis);
