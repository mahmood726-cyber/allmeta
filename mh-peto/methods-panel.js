/* Reporting only: completed page state and captured display metadata. */
(function(global) {
  'use strict';
  // These adapters describe their scoped analysis explicitly; generic pooling advice is inapplicable.
  var covered=['number of studies','effect measure','model (','how heterogeneity','sensitivity analyses','how reporting bias'];
  function build(r,m) {
    m=m||{};

    if (!r || ![r.mh_est,r.mh_lo,r.mh_hi].every(Number.isFinite)) return {blocked:'No estimable Mantel-Haenszel result is available.'};
    var f=function(x){return x.toFixed(m.decimals == null ? 3 : m.decimals);};
    var methods=['The common-effect Mantel-Haenszel '+r.measure+' was calculated without a continuity correction, with a normal-approximation 95% confidence interval.'];
    var none=r.k_double_zero||0;
    if(none) methods.push(none+(none===1?' study':' studies')+' had no events, or no non-events, in both groups.');
    var result='Across '+r.k+' studies, Mantel-Haenszel '+r.measure+' was '+f(r.mh_est)+' (95% CI '+f(r.mh_lo)+' to '+f(r.mh_hi)+').';
    if(r.measure==='OR' && [r.peto_est,r.peto_lo,r.peto_hi].every(Number.isFinite)) {
      methods.push('A common-effect Peto odds ratio was also calculated without a continuity correction, with a normal-approximation 95% confidence interval.');
      result+=' Peto OR was '+f(r.peto_est)+' (95% CI '+f(r.peto_lo)+' to '+f(r.peto_hi)+').';
    }
    return {extraMethods:methods,resultsText:result,coveredByExtra:covered};
  }
  if(typeof module!=='undefined' && module.exports) module.exports=build;
  if(global.document && global.AlmMethodsPanelState) global.AlmPageMethods=global.AlmMethodsPanelState.create({
    page:"mh-peto",slug:"mh-peto",inputs:"#src, #measure",read:function(){return global._almLastMhPeto && global._almLastMhPeto();},build:build
  });
})(typeof window!=='undefined'?window:globalThis);
