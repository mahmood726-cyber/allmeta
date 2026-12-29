/* Reporting only: completed page state and captured display metadata. */
(function(global) {
  'use strict';
  // These adapters describe their scoped analysis explicitly; generic pooling advice is inapplicable.
  var covered=['number of studies','effect measure','model (','how heterogeneity','sensitivity analyses','how reporting bias'];
  function build(r,m) {
    m=m||{};

    if(!r || !Number.isFinite(r.single_study_total_n)) return {blocked:'No calculated sample size is available.'};
    var method=r.outcome==='continuous'?'standardised mean difference':r.binary_method==='pooled'?'pooled-variance binary approximation':'arcsine (Cohen h) binary approximation';
    var hasRIS=Number.isFinite(r.ris_total_n) && Number.isFinite(r.d2_pct);
    var q=m.inputs, pct=function(x){return Number((x*100).toPrecision(6))+'%';}, assumed='';
    if(q) assumed=' It assumed '+(r.outcome==='continuous'?'a mean difference of '+q.md+' with a standard deviation of '+q.sdC:'a control event rate of '+pct(q.p0)+' and a relative risk reduction of '+pct(q.rrr))+', with '+q.ratio+' participant'+(q.ratio===1?'':'s')+' in the experimental group for each control participant.';
    return {extraMethods:['Sample size was calculated using a two-sided normal approximation and the '+method+', with alpha '+r.alpha+' and target power '+r.power+'.'+assumed+(hasRIS?' Required information size used the entered diversity D-squared of '+r.d2_pct+'% and upward rounding.':'')],
      resultsText:'The single-study total sample size was '+r.single_study_total_n+'.'+(hasRIS?' The diversity-adjusted required information size was '+r.ris_total_n+'.':''),coveredByExtra:covered};
  }
  if(typeof module!=='undefined' && module.exports) module.exports=build;
  if(global.document && global.AlmMethodsPanelState) global.AlmPageMethods=global.AlmMethodsPanelState.create({
    page:"powerma",slug:"powerma",inputs:"#outcome, #alpha, #power, #ratio, #i2, #d2, #p0, #rrr, #md, #sd-c, #binary-method",read:function(){return global.__almLastPowerMA && global.__almLastPowerMA();},build:build
  });
})(typeof window!=='undefined'?window:globalThis);
