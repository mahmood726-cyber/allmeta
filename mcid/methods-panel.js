/* Reporting only: completed page state and captured display metadata. */
(function(global) {
  'use strict';
  // These adapters describe their scoped analysis explicitly; generic pooling advice is inapplicable.
  var covered=['number of studies','effect measure','model (','how heterogeneity','sensitivity analyses','how reporting bias'];
  function build(r,m) {
    m=m||{};

    if(!r || !m.rows || !m.rows.length || m.rows.some(function(x){return !Number.isFinite(x.value);})) return {blocked:'No calculated thresholds are available.'};
    return {extraMethods:['Thresholds were calculated using the following entered-data rules: '+m.rows.map(function(x){return x.method;}).join('; ')+'. These are threshold calculations, not pooled treatment-effect estimates.'],
      resultsText:m.rows.map(function(x){return x.method+': '+x.display+'.';}).join(' '),coveredByExtra:covered};
  }
  if(typeof module!=='undefined' && module.exports) module.exports=build;
  if(global.document && global.AlmMethodsPanelState) global.AlmPageMethods=global.AlmMethodsPanelState.create({
    page:"mcid",slug:"mcid",inputs:"#d-sd, #d-sem, #a-somewhat, #a-none, #ni-hist, #ni-frac",read:function(){return global.__almLastMcid && global.__almLastMcid();},build:build
  });
})(typeof window!=='undefined'?window:globalThis);
