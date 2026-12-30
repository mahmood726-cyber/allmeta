/* Page-owned methods spec: echoes the completed fit; does not refit data. */
(function (global) {
  'use strict';
  function build(r, metadata) {
    metadata = metadata || {};
    if (!r) return {blocked:'Run a valid analysis first.'};

    if (!r.applicable) return {blocked:r.reason};
    return {k:r.k, measure:'ZCOR', model:r.method==='FE'?'common':'random', estimator:r.method, ci:({z:'wald',knha:'hksj',adhoc:'hksj-floor'})[r.test], heterogeneity:r.method!=='FE', coveredByExtra:r.method==='FE'?['how heterogeneity']:[],
      excluded:metadata.excluded,
      extraMethods:["Correlations were transformed to Fisher's z with sampling variance 1/(n-3); pooled estimates and limits were back-transformed with tanh."].concat(r.method==='FE'?['Heterogeneity is reported as I-squared; a common-effect model assumes no between-study variance.']:[]),
      resultsText:'Across '+r.k+' studies, the pooled correlation was '+r.r.toFixed(3)+' (95% CI '+r.r_lo.toFixed(3)+' to '+r.r_hi.toFixed(3)+'); '+(r.method==='FE'?'':'tau-squared '+r.tau2_z.toFixed(4)+" on Fisher's z scale, ")+'I-squared '+r.I2.toFixed(1)+'%.'};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:'Correlation meta-analysis', slug:'correlation-ma', inputs:'#f-data, #f-method', read:function(){return global._almLastCorrMA && global._almLastCorrMA();}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
