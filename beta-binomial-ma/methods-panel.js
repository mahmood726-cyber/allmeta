/* Reporting only: uses completed page results and their captured settings. */
(function (global) {
  'use strict';

  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    if (!r.ok || !Number.isFinite(r.OR) || !r.profile || [r.profile.OR_lo,r.profile.OR_hi].some(function(x){return x == null || Number.isNaN(x);})) return {blocked:'No completed profile-likelihood result is available.'};
    var f = function(x){return x===Infinity?'∞':x===0?'0':x.toFixed(3);};
    return {k:r.k, measure:'OR', coveredByExtra:['model (','how heterogeneity'],
      extraMethods:['A beta-binomial arm-level likelihood was fitted by maximum likelihood with a shared treatment log odds ratio and intra-arm correlation rho. Arms were treated as independent, ignoring their pairing within studies.',
        'The odds ratio interval uses profile likelihood. Double-zero studies were retained without a continuity correction.' ],
      resultsText:'Across '+r.k+' studies ('+r.double_zero+' double-zero, kept), the odds ratio was '+r.OR.toFixed(3)+' (profile 95% CI '+f(r.profile.OR_lo)+' to '+f(r.profile.OR_hi)+').'+(r.boundary?' Rho was 0 (boundary); the fit equals the pooled binomial model.':'')+(r.profile.lo_open || r.profile.hi_open?' The profile interval is open on at least one side.':'')};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document && global.AlmMethodsPanelState) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"beta-binomial-ma", slug:"beta-binomial-ma", inputs:"#src",
    read:function(){return global.__almLastBetaBinomial;}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
