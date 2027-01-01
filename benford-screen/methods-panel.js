/* Reporting only: completed page state and captured display metadata. */
(function(global) {
  'use strict';
  // These adapters describe their scoped analysis explicitly; generic pooling advice is inapplicable.
  var covered=['number of studies','effect measure','model (','how heterogeneity','sensitivity analyses','how reporting bias'];
  function build(r,m) {
    m=m||{};

    if(!r || !r.ok || ![r.mad,r.chi2,r.chi2p].every(Number.isFinite)) return {blocked:'No completed first-digit screen is available.'};
    var p=r.chi2p===0?'< 0.0001':'= '+(r.chi2p<1e-4?r.chi2p.toExponential(1):r.chi2p.toFixed(4));
    return {extraMethods:['First digits of finite non-zero values were compared with Benford probabilities using mean absolute deviation and a chi-squared goodness-of-fit test with '+r.df+' degrees of freedom. This screen does not establish data fabrication.'+(m.skipped?' '+m.skipped+' nonnumeric '+(m.skipped===1?'token was':'tokens were')+' excluded.':'')],
      resultsText:'Across '+r.n+' values, first-digit MAD was '+r.mad.toFixed(4)+' ('+r.madClass+'); chi-squared was '+r.chi2.toFixed(1)+', p '+p+'.'+(r.n<30?' The sample was too small for a reliable screen.':''),coveredByExtra:covered};
  }
  if(typeof module!=='undefined' && module.exports) module.exports=build;
  if(global.document && global.AlmMethodsPanelState) global.AlmPageMethods=global.AlmMethodsPanelState.create({
    page:"benford-screen",slug:"benford-screen",inputs:"#f-data, #f-comma",read:function(){return global.__lastBenford;},build:build
  });
})(typeof window!=='undefined'?window:globalThis);
