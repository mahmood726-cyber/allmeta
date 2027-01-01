/* Page-owned reporting adapter. Reads completed results; never fits data. */
(function (global) {
  'use strict';
  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    if (![r.mu,r.lo,r.hi].every(Number.isFinite)) return {blocked:'No finite completed pool is available.'};
    var mag=Math.max(Math.abs(r.lo),Math.abs(r.hi),Math.abs(r.mu));var f=function(x){if(x!==0&&Math.abs(x)<1e-12*mag)x=0;var o=x.toFixed(3);return x!==0&&Number(o)===0?x.toPrecision(2):o;}, e=m.egg, usable=e&&Number.isFinite(e.tAlpha)&&Number.isFinite(e.p);
    return {k:m.k,measure:'GEN',model:'common',ci:'wald',coveredByExtra:['how heterogeneity'].concat(usable?['how reporting bias']:[]),
      excluded:m.warnings,
      extraMethods:usable?['Small-study effects were assessed by Egger regression of standardised effects on precision, with a t test on k-2 degrees of freedom.'].concat(m.k<10?['The test has low power with fewer than 10 studies.']:[]):[],
      resultsText:'Across '+m.k+' studies, the common-effect estimate was '+f(r.mu)+' (95% CI '+f(r.lo)+' to '+f(r.hi)+').'+(usable?' Egger intercept '+f(e.alpha)+', t = '+e.tAlpha.toFixed(2)+', p '+(e.p<0.001?'<0.001':'= '+f(e.p))+'.':'')};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"funnel-plot", slug:"funnel-plot", inputs:"[id^=\"f-\"]",
    read:function(){return global._almLastFE && global._almLastFE();}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
