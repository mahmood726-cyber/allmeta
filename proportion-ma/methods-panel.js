/* Page-owned reporting adapter. Reads completed results; never fits data. */
(function (global) {
  'use strict';
  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    if (![r.poolP,r.poolLo,r.poolHi].every(Number.isFinite)) return {blocked:'No finite completed proportion estimate and interval are available.'};
    var fixed = r.tauEstimator === 'FE', pct = function(x){return (100*x).toFixed(1)+'%';};
    return {k:r.k, measure:({ft:'PFT',logit:'PLO',raw:'PRAW'})[r.transform], model:fixed?'common':'random', estimator:fixed?undefined:r.tauEstimator, ci:'wald',
      coveredByExtra:fixed?['how heterogeneity']:[], heterogeneity:!fixed,
      extraMethods:['Proportions were analysed using '+({ft:'the Freeman-Tukey double-arcsine transformation with harmonic-mean sample size for the inverse transformation',logit:'the logit transformation',raw:'the untransformed proportion scale'})[r.transform]+'.',
        r.transform==='ft'?'Pooled estimates and limits were back-transformed.':(m.boundaryCount ? 'Boundary proportions used a 0.5 correction to the event count and 1 to the total. ' : 'No continuity correction was needed. ')+'Pooled limits were '+(r.transform==='logit'?'back-transformed.':'clipped to [0, 1].')],
      resultsText:'Across '+r.k+' studies, the pooled proportion was '+pct(r.poolP)+' (95% CI '+pct(r.poolLo)+' to '+pct(r.poolHi)+').'+(fixed?'':' Tau-squared '+r.tau2.toFixed(4)+', I-squared '+r.i2.toFixed(1)+'%.')};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"proportion-ma", slug:"proportion-ma", inputs:"#src, #trans, #tau-est",
    read:function(){return global._almLastPropMA && global._almLastPropMA();}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
