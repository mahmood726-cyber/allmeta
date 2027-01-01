/* Reporting only: completed page state and captured display metadata. */
(function(global) {
  'use strict';
  // These adapters describe their scoped analysis explicitly; generic pooling advice is inapplicable.
  var covered=['number of studies','effect measure','model (','how heterogeneity','sensitivity analyses','how reporting bias'];
  function build(r,m) {
    m=m||{};

    if(!r || !r.page || ![r.page.est,r.page.lo,r.page.hi].every(Number.isFinite)) return {blocked:'No estimable pooled result is available.'};
    var p=r.page, f=function(x){return x.toFixed(3);};
    var methods=['Study '+r.measure+' effects were pooled using DerSimonian-Laird random effects with normal-approximation 95% confidence intervals. Tables with a zero cell received 0.5 in each cell; double-zero studies were retained.'];
    var result='Across '+r.studies.length+' studies, pooled '+r.measure+' was '+f(p.est)+' (95% CI '+f(p.lo)+' to '+f(p.hi)+').';
    if(Number.isFinite(p.FI)) {methods.push('A greedy search changed single events to '+(p.sig?'remove':'achieve')+' statistical significance.');result+=' The fragility index was '+p.FI+'.'+(Number.isFinite(p.FQ)?' The fragility quotient was '+p.FQ.toFixed(5)+'.':'');}
    else result+=' The fragility index was not determined.';
    return {extraMethods:methods,resultsText:result,coveredByExtra:covered};
  }
  if(typeof module!=='undefined' && module.exports) module.exports=build;
  if(global.document && global.AlmMethodsPanelState) global.AlmPageMethods=global.AlmMethodsPanelState.create({
    page:"fragility",slug:"fragility",inputs:"#data, #measure",read:function(){return global.__almFragilityRState && global.__almFragilityRState();},build:build
  });
})(typeof window!=='undefined'?window:globalThis);
