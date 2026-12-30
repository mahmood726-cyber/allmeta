/* Page-owned methods spec: echoes the completed fit; does not refit data. */
(function (global) {
  'use strict';
  function build(r) {
    if (!r) return {blocked:'Run a valid analysis first.'};

    var ps = r.profile.filter(function(p){return Number.isFinite(p.est);});
    if (!ps.length) return {blocked:'No quantile has a finite pooled result.'};
    return {measure:'GEN', coveredByExtra:['number of studies','model (','how heterogeneity'],
      assumption:'This text describes the QTE profile, not the separate pooling-medians panel.',
      extraMethods:['Quantile treatment effects were pooled separately at each quantile by inverse-variance random-effects meta-analysis, estimating tau-squared by the DerSimonian-Laird method. Intervals use the Wald normal approximation. Heterogeneity is reported as tau-squared and I-squared per quantile. Missing estimate/SE pairs were omitted only at the affected quantile; the number used is reported for each quantile.'].concat(r.wald ? ['Profile flatness was tested using adjacent-quantile contrasts and a multivariate Wald chi-square test with diagonal cross-quantile covariance.'] : []),
      resultsText:ps.map(function(p){return 'At quantile '+p.q+', '+p.k+(p.k===1?' study':' studies')+' gave a pooled QTE of '+p.est.toFixed(3)+' (95% CI '+p.ciLo.toFixed(3)+' to '+p.ciHi.toFixed(3)+').';}).join(' ')};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:'Quantile meta-analysis', slug:'quantile-ma', inputs:'#f-data, #f-quantiles', read:function(){return global.__lastQMA;}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
