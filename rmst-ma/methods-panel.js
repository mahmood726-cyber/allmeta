/* Reporting only: uses completed page results and their captured settings. */
(function (global) {
  'use strict';

  // The page's horizon note also advises the reader; the text to paste only states what was found.
  function horizon(h) {
    if (!h) return [];
    if (h.status === 'none') return ['The restriction horizon of the trials was not recorded in the data entered.'];
    if (h.status === 'differ') return [h.text.replace(/; restrict to one horizon[^.]*\. The pooled numbers[^.]*\./, '.')];
    if (h.status === 'missing') return [h.text.replace(/ The page cannot check[\s\S]*$/, '')];
    return [h.text];
  }
  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    if (![r.mu,r.ciLo,r.ciHi].every(Number.isFinite)) return {blocked:'No finite pooled result is available.'};
    var fixed = r.method === 'FE', f = function(x){return x.toFixed(3);};
    return {k:r.k, measure:'MD', model:fixed?'common':'random', estimator:fixed?undefined:r.method, ci:'wald', heterogeneity:!fixed,
      coveredByExtra:fixed?['how heterogeneity']:[],
      excluded:(m.rejected || []).map(function(x){return 'line '+x.line+': '+x.reason;}),
      extraMethods:['Restricted mean survival time differences were pooled on the entered time scale.'].concat(horizon(m.horizon)),
      resultsText:'Across '+r.k+' trials, the pooled RMST difference was '+f(r.mu)+' (95% CI '+f(r.ciLo)+' to '+f(r.ciHi)+').'+(fixed?'':' Tau-squared '+r.tau2.toFixed(4)+', I-squared '+r.I2.toFixed(1)+'%.')};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document && global.AlmMethodsPanelState) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"rmst-ma", slug:"rmst-ma", inputs:"#f-data, #f-method",
    read:function(){return global._almLastRMST && global._almLastRMST();}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
