/* Page-owned reporting adapter. Reads completed results; never fits data. */
(function (global) {
  'use strict';
  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    var b=r.bivar;
    if (!b || b.converged===false || (r.design && !r.metareg)) return {blocked:'A completed, converged bivariate fit is needed before reporting.'};
    if (![b.sens,b.spec].concat(b.sensCI||[NaN],b.specCI||[NaN]).every(Number.isFinite)) return {blocked:'No finite completed diagnostic estimates and intervals are available.'};
    var names={reml:'restricted maximum likelihood (REML)',ml:'maximum likelihood (ML)',mm:'method of moments',vc:'variance components'};
    var methods=[b.method==='fixed'?'Sensitivity and false-positive rate were fitted jointly on the logit scale with a common-effect bivariate model.':'Sensitivity and false-positive rate were fitted jointly on the logit scale with the bivariate random-effects Reitsma model using '+names[b.method]+'.',
      'Normal Wald limits were back-transformed to sensitivity and specificity.',r.correction];
    if (b.startNote) methods.push('Starting values: the fit shown is the '+b.startNote+'.');
    if (r.parsed.notes && r.parsed.notes.length) methods.push('Input notes: '+r.parsed.notes.join(' '));
    if (r.metareg) methods.push('This text reports the unadjusted joint fit; the separate covariate model is not summarised here.');
    if (r.moses) methods.push('A Moses-Littenberg SROC regression was also fitted.');
    if (r.deeks && Number.isFinite(r.deeks.p)) methods.push('Small-study effects were assessed with Deeks regression test.');
    var f=function(x){return x.toFixed(3);};
    return {k:r.studies.length,measure:'GEN',coveredByExtra:['model (','how heterogeneity'].concat(r.deeks&&Number.isFinite(r.deeks.p)?['how reporting bias']:[]),extraMethods:methods,
      resultsText:'Across '+r.studies.length+' studies, summary sensitivity was '+f(b.sens)+' (95% CI '+f(b.sensCI[0])+' to '+f(b.sensCI[1])+') and specificity was '+f(b.spec)+' (95% CI '+f(b.specCI[0])+' to '+f(b.specCI[1])+').'+(r.deeks&&Number.isFinite(r.deeks.p)?' Deeks p '+(r.deeks.p<0.001?'< 0.001':'= '+f(r.deeks.p))+'.':'')};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    // After the "alm-plus" section, not after <main>: the dta-sroc-pixels job freezes screenshots of that section,
    // and a panel above it moves them by a fraction of a pixel.
    page:"dta-sroc", slug:"dta-sroc", after:"#alm-plus", inputs:"[id^=\"f-\"]",
    read:function(){return global.__almMethodsDtaSroc;}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
