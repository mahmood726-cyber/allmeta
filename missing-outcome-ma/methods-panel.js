/* Reporting only: uses completed page results and their captured settings. */
(function (global) {
  'use strict';
  var K = global.AlmPageKit || (typeof require !== 'undefined' ? require('./page-kit.js') : null);
  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    var s=r.main,o=r.opts;
    if (!s || !s.common || ![s.common.te,s.common.lower,s.common.upper].every(Number.isFinite)) return {blocked:'No finite completed common-effect result is available.'};
    var f=function(x){return K.fmt(o.sm==='RD'?x:Math.exp(x),4);}, pct=Math.round(o.level*100);
    var row=function(x){return f(x.te)+' ('+pct+'% CI '+f(x.lower)+' to '+f(x.upper)+')';};
    var methods=['This text covers the main selected missing-outcome assumption: '+s.methodLabel+'.',
      'A common-effect inverse-variance estimate with a normal Wald interval was computed on the '+(o.sm==='RD'?'risk-difference':'log '+(o.sm==='RR'?'risk-ratio':'odds-ratio'))+' scale.'];
    if(o.method==='IMOR') methods.push('The assumed missingness odds ratios were '+o.imorE+' in the experimental arm and '+o.imorC+' in the control arm.');
    if(s.corrected.length && o.method!=='GH') methods.push('Zero-cell correction was applied in '+s.corrected.length+' trials using '+(o.incr==='standard'?'(events + 0.5) / (n + 1)':'(events + 0.5) / (n + 0.5)')+'.');
    var text='Across '+s.k+' estimable '+(s.k===1?'trial':'trials')+', common-effect '+o.sm+' '+row(s.common)+'.';
    if(s.random && [s.random.te,s.random.lower,s.random.upper,s.random.tau2].every(Number.isFinite)) {
      methods.push('The random-effects comparison used '+o.tau2Method+' between-study variance estimation and '+(o.hk?'unfloored Hartung-Knapp t intervals on k-1 degrees of freedom':'normal Wald intervals')+'.');
      text+=' Random-effects '+o.sm+' '+row(s.random)+'; tau-squared '+K.fmt(s.random.tau2,4)+', I-squared '+(s.I2*100).toFixed(1)+'%.';
    }
    return {k:s.k, measure:o.sm,coveredByExtra:['model (','how heterogeneity'],extraMethods:methods,
      excluded:(s.notEstimable||[]).map(function(x){return x+': effect not estimable';}),resultsText:text};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document && global.AlmMethodsPanelState) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"missing-outcome-ma", slug:"missing-outcome-ma", inputs:"[aria-label=Inputs] input, [aria-label=Inputs] select, #f-data",
    read:function(){return global.__almMissingOutcome;}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
