/* Page-owned methods spec: echoes the completed fit; does not refit data. */
(function (global) {
  'use strict';
  function build(r, metadata) {
    metadata = metadata || {};
    if (!r) return {blocked:'Run a valid analysis first.'};

    if (!r.sum) return {blocked: 'No pooled result is available.'};
    var s = r.sum, f = function(x) {
      // Same rule as the page's fmt(): no minus sign on a value that rounds to zero; a nonzero effect that rounds to zero keeps two significant digits.
      var t = x.toFixed(metadata.methodsDecimals);
      if (/^-?0(\.0*)?$/.test(t)) return Math.abs(x) >= 1e-9 ? x.toPrecision(2) : t.replace('-', '');
      return t;
    };
    return {k:r.k, measure:'GEN', model:'random', estimator:({eb:'empirical Bayes (EB)',hs:'Hunter-Schmidt (HS)'})[r.estimator] || r.estimator.toUpperCase(), ci:'hksj-floor', heterogeneity:true,
      assumption:'This text describes the modified HK pooled row, on the entered effect scale.',
      extraMethods: (metadata.inputNotes || []).concat(['Wald intervals were also computed; the prediction interval uses the unadjusted model standard error and a t distribution on k-1 degrees of freedom.']),
      resultsText:'Across '+r.k+' studies, the pooled effect was '+f(s.mu)+' (95% CI '+f(s.ciLoHKSJ)+' to '+f(s.ciHiHKSJ)+'); tau-squared '+r.tau2.toFixed(4)+', I-squared '+s.I2.toFixed(1)+'% (Q-based).'};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:'Heterogeneity', slug:'heterogeneity', inputs:'#f-data, #f-tau2', read:function(){return global._almLastFE && global._almLastFE();}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
