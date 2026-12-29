/* Page-owned reporting adapter. Reads completed results; never fits data. */
(function (global) {
  'use strict';
  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    if (!m.fe) return {blocked:'No completed result is available.'};
    if (![m.fe.mean].concat(m.fe.ci||[NaN]).every(Number.isFinite)) return {blocked:'No finite completed unadjusted estimate and interval are available.'};
    var f=function(x){return x.toFixed(m.decimals);}, methods=['A common-effect inverse-variance model supplied the unadjusted estimate, with a normal Wald interval.'];
    var results=['Unadjusted estimate '+f(m.fe.mean)+' (95% CI '+f(m.fe.ci[0])+' to '+f(m.fe.ci[1])+').'];
    [['PET',m.pet,r.pet_ci],['PEESE',m.peese,r.peese_ci]].forEach(function(t){
      if (t[1] && t[1].identified && [t[1].b0,t[2][0],t[2][1]].every(Number.isFinite)) {
        methods.push(t[0]+' regressed effects on '+(t[0]==='PET'?'standard errors':'sampling variances')+' using inverse-variance weights; intercept intervals use t(k-2).');
        results.push(t[0]+' intercept '+f(t[1].b0)+' (95% CI '+f(t[2][0])+' to '+f(t[2][1])+').');
      }
    });
    if (r.conditional) {methods.push('The conditional choice used the one-sided PET intercept test at alpha '+r.alpha+'.');results.push('Conditional choice: '+r.conditional+'.');}
    if (r.tf && !r.tf.refused && r.tf.adjusted) {
      methods.push('Trim-and-fill used the '+r.tfEst+' missing-study estimator and common-effect pooling as a sensitivity analysis.');
      results.push('Trim-and-fill adjusted estimate '+f(r.tf.adjusted.mean)+' (95% CI '+f(r.tf.adjusted.ci[0])+' to '+f(r.tf.adjusted.ci[1])+'); '+r.tf.k0+(r.tf.k0===1?' study':' studies')+' imputed.');
    }
    return {k:m.k,measure:'GEN',coveredByExtra:['model (','how heterogeneity'].concat(methods.length>1?['how reporting bias']:[]),extraMethods:methods,resultsText:results.join(' ')};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"pet-peese", slug:"pet-peese", inputs:"#src, #alpha, #tf-est",
    read:function(){return global._almLastRest && global._almLastRest();}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
