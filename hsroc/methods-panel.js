/* Page-owned reporting adapter. Reads completed results; never fits data. */
(function (global) {
  'use strict';
  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    if (r.fit && r.fit.converged===false) return {blocked:'Resolve the bivariate convergence warning before reporting this fit.'};
    if (![r.sens,r.spec].concat(r.sensCI||[NaN],r.specCI||[NaN]).every(Number.isFinite)) return {blocked:'No finite completed diagnostic estimates and intervals are available.'};
    var pc=function(x){return (100*x).toFixed(1)+'%';};
    return {k:r.k,measure:'GEN',coveredByExtra:['model (','how heterogeneity'],
      extraMethods:[r.mlUsed?'Sensitivity and false-positive rate were fitted jointly on the logit scale with the bivariate random-effects Reitsma model by maximum likelihood.':'Separate univariate random-effects fits on logit sensitivity and logit false-positive rate used the DerSimonian-Laird estimator; the displayed correlation is empirical.',
        'Normal Wald limits on the logit scale were back-transformed to sensitivity and specificity.',r.correction],
      resultsText:'Across '+r.k+' studies, pooled sensitivity was '+pc(r.sens)+' (95% CI '+pc(r.sensCI[0])+' to '+pc(r.sensCI[1])+') and specificity was '+pc(r.spec)+' (95% CI '+pc(r.specCI[0])+' to '+pc(r.specCI[1])+').',
      excluded:r.warnings};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"hsroc", slug:"hsroc", inputs:"#f-data, #f-title",
    read:function(){return global.__almMethodsHsroc;}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
