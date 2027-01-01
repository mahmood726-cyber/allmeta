/* Page-owned reporting adapter. Reads completed results; never fits data. */
(function (global) {
  'use strict';
  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    if (![r.d_indirect_AB,r.lo_AB,r.hi_AB,r.p_AB].every(Number.isFinite)) return {blocked:'No finite completed indirect estimate and interval are available.'};
    var fmt=function(x){return x!==0&&(Math.abs(x)<0.0005||Math.abs(x)>=1e6)?x.toExponential(3):x.toFixed(3);};
    var display=function(x){return fmt(r.scale==='log'?Math.exp(x):x);};
    return {k:r.n_studies, measure:'GEN', coveredByExtra:['model (','how heterogeneity'],
      extraMethods:['The Bucher indirect comparison subtracted the '+r.B+' versus '+r.commonComparator+' contrast from the '+r.A+' versus '+r.commonComparator+' contrast, assuming independent source contrasts and adding their variances. Intervals use the normal Wald approximation.',
        r.n_studies!=null?'Imported direct contrasts were pooled by common-effect inverse variance.':'Direct contrast estimates and standard errors were supplied.',
        r.scale==='log'?'Contrasts were on the log scale; estimates and limits were exponentiated.':'Contrasts were on the additive input scale.'],
      resultsText:'The indirect '+r.A+' versus '+r.B+' estimate was '+display(r.d_indirect_AB)+' (95% CI '+display(r.lo_AB)+' to '+display(r.hi_AB)+'); p '+(r.p_AB===0?'< 0.0001':'= '+fmt(r.p_AB))+'.'};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"bucher", slug:"bucher", inputs:"#treatA, #treatB, #treatC, #dAC, #seAC, #dBC, #seBC, #scale",
    read:function(){return global._almLastBucher && global._almLastBucher();}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
