/* Reporting only: uses completed page results and their captured settings. */
(function (global) {
  'use strict';

  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    if (![r.mu,r.ci_lb_z,r.ci_ub_z].every(Number.isFinite)) return {blocked:'No finite completed REML result is available.'};
    var f=function(x){return x.toFixed(m.decimals == null ? 3 : m.decimals);};
    var methods=['The headline three-level model was fitted by restricted maximum likelihood (REML), with normal Wald confidence intervals for the pooled effect.'];
    if(r.sigma2_between_fixed) methods.push('All effects came from one study; the between-study component was fixed at zero.');
    else if(!r.variance_split_identified) methods.push('Only the total variance was identified; the within-study and between-study split was not estimated separately.');
    return {k:r.J, measure:'GEN',coveredByExtra:['model (','how heterogeneity'],excluded:m.excluded||[],extraMethods:methods.concat(m.warnings||[]),
      resultsText:'Across '+r.k+' effects in '+r.J+' studies, the pooled effect was '+f(r.mu)+' (95% CI '+f(r.ci_lb_z)+' to '+f(r.ci_ub_z)+').'};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document && global.AlmMethodsPanelState) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"multilevel-ma", slug:"multilevel-ma", inputs:"#src",
    read:function(){return global._almLastMlma && global._almLastMlma();}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
