/* Reporting only: completed page state and captured display metadata. */
(function(global) {
  'use strict';
  // These adapters describe their scoped analysis explicitly; generic pooling advice is inapplicable.
  // The page is given effects without their measure, so 'effect measure' stays on the list of what the reader must add.
  var covered=['number of studies','model (','how heterogeneity','sensitivity analyses','how reporting bias'];
  function build(r,m) {
    m=m||{};

    if(!r || ![r.limit_est,r.limit_ci_lo,r.limit_ci_hi].every(Number.isFinite)) return {blocked:'No finite limit estimate is available.'};
    var f=function(x){return x.toFixed(m.decimals == null ? 3 : m.decimals);};
    return {extraMethods:['Limit meta-analysis used the Rücker beta0 adjustment from radial regression with DerSimonian-Laird variance inflation and a closed-form standard error. The adjusted estimate has a normal-approximation 95% confidence interval.'],
      resultsText:'Across '+r.k+' studies, the limit estimate was '+f(r.limit_est)+' (95% CI '+f(r.limit_ci_lo)+' to '+f(r.limit_ci_hi)+').',coveredByExtra:covered};
  }
  if(typeof module!=='undefined' && module.exports) module.exports=build;
  if(global.document && global.AlmMethodsPanelState) global.AlmPageMethods=global.AlmMethodsPanelState.create({
    page:"limit-ma",slug:"limit-ma",inputs:"#src",read:function(){return global._almLastLimit && global._almLastLimit();},build:build
  });
})(typeof window!=='undefined'?window:globalThis);
