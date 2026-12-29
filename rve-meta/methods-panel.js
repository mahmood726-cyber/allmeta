/* Reporting only: uses completed page results and their captured settings. */
(function (global) {
  'use strict';
  function format(x,d,se) {
    if (!(Math.abs(se)>0 && Math.abs(se)<1e-3)) return x.toFixed(d);
    if (x===0) return '0';
    return Math.abs(x)>=1e-3 && Math.abs(x)<1e5 ? String(+x.toPrecision(4)) : x.toExponential(3);
  }
  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    if (!r.coefficients || !r.coefficients.length || !r.coefficients.every(function(c){return [c.estimate,c.ci_lo,c.ci_hi].every(Number.isFinite);}) || (r.fit.leverage_one || []).length) return {blocked:'No reliable finite coefficient intervals are available.'};
    var f=m.format || format, s=r.model, o=r.inputs;
    return {k:s.m_clusters, measure:'GEN', coveredByExtra:['model (','how heterogeneity'],
      extraMethods:['Robust variance estimation used the '+(o.working_model==='HIER'?'hierarchical-effects (HIER)':'correlated-effects (CORR)')+' working model with CR2 standard errors and coefficient-specific Satterthwaite t intervals.'+(o.working_model==='CORR'?' The working correlation was '+o.rho+'.':''),
        o.centred?'Predictors were centred at their means.':'Predictors were used as entered.'].concat(r.warnings || []),
      resultsText:s.k_effects+' effects in '+s.m_clusters+' clusters. '+r.coefficients.map(function(c){return c.term+': '+f(c.estimate,3,c.se)+' (95% CI '+f(c.ci_lo,3,c.se)+' to '+f(c.ci_hi,3,c.se)+').';}).join(' ')};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document && global.AlmMethodsPanelState) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"rve-meta", slug:"rve-meta", inputs:"#src, #f-model, #f-rho, #f-names, #f-centre",
    read:function(){return global.__almLastRVE && global.__almLastRVE();}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
