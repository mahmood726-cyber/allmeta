/* Reporting only: uses completed page results and their captured settings. */
(function (global) {
  'use strict';
  var K = global.AlmPageKit || (typeof require !== 'undefined' ? require('./page-kit.js') : null);
  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    var s=r.fit;
    if (!s || !s.converged || s.unidentified || !s.beta.concat(s.lower,s.upper).every(Number.isFinite)) return {blocked:'Reporting requires a converged fit with identified variance components and finite intervals.'};
    var pct=Math.round(s.level*100), methods=['A Gaussian multilevel model with '+s.terms.length+' variance components was fitted by '+(s.method==='ML'?'maximum likelihood (ML)':'restricted maximum likelihood (REML)')+'.',
      'Coefficient confidence intervals use '+(s.test==='t'?'a t distribution with '+s.ddf+' degrees of freedom':'a normal approximation')+'.'];
    if(s.terms.some(function(t){return t.knownCorrelation;})) methods.push('The supplied known correlation matrix was used for the corresponding grouping.');
    return {k:s.k, countText:s.k+' effect sizes', measure:'GEN', coveredByExtra:['model (','how heterogeneity'],extraMethods:methods,
      resultsText:s.beta.map(function(b,i){return (s.names[i]==='intercept'?(s.p===1?'Pooled effect':'Intercept'):s.names[i])+': '+K.fmt(b,4)+' ('+pct+'% CI '+K.fmt(s.lower[i],4)+' to '+K.fmt(s.upper[i],4)+').';}).join(' ')};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document && global.AlmMethodsPanelState) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"crossed-ma", slug:"crossed-ma", inputs:"#f-data, #f-terms, #f-mods, #f-known, #f-method, #f-test, #f-level, #f-profile",
    read:function(){return global.__almCrossedMa;}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
