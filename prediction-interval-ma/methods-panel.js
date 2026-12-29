/* Reporting only: uses completed page results and their captured settings. */
(function (global) {
  'use strict';
  var K = global.AlmPageKit || (typeof require !== 'undefined' ? require('./page-kit.js') : null);
  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    var o=r.opts, s=r.results[o.method];
    if (!s || ![s.muhat,s.lci,s.uci,s.tau2h].every(Number.isFinite)) return {blocked:'The selected method has no finite completed confidence interval.'};
    var name={boot:'Nagashima bootstrap',HTS:'Higgins-Thompson-Spiegelhalter (HTS)',HK:'modified Hartung-Knapp',SJ:'bias-corrected Sidik-Jonkman',KR:'Kenward-Roger',APX:'approximate-variance',PL:'profile likelihood',BC:'Bartlett-corrected profile likelihood'}[o.method];
    var f=function(x){return K.fmt(o.exp?Math.exp(x):x,4);}, pct=Math.round(o.level*100), profile=o.method==='PL'||o.method==='BC';
    var methods=['This text describes the selected '+name+' row of the random-effects analysis.'];
    if (o.method==='boot') methods.push('The displayed point estimate and tau-squared use DerSimonian-Laird. Bootstrap intervals used '+o.B+' draws, '+(o.seed==null?'an unspecified random seed':'seed '+o.seed)+', and '+(o.sampling==='table'?'the table of 400 quantiles':'exact inversion for every draw')+'.');
    else methods.push('Between-study variance was estimated by '+(o.method==='HTS'?'DerSimonian-Laird':profile?'maximum likelihood':'restricted maximum likelihood (REML)')+'.');
    if (!profile && o.method!=='boot') methods.push('The confidence interval uses a t distribution with '+K.fmt(s.nuc,4)+' degrees of freedom.');
    if (o.method==='HK') methods.push('The Hartung-Knapp variance multiplier was floored at one.');
    if (s.lci===s.uci) methods.push('The computed confidence interval has zero width; this does not establish that the effect is known exactly.');
    if (o.method==='boot' && s.notes) {
      if (s.notes.nNA) methods.push(s.notes.nNA+' variance draws could not be generated and were left out.');
      if (s.notes.nInf) methods.push(s.notes.nInf+' variance draws exceeded the search limit and were treated as infinite.');
    }
    if (o.exp) methods.push('Effects and interval endpoints are shown exponentiated.');
    if (o.tight) methods.push('Iterative estimates used the tightened convergence tolerance.');
    var pi=!profile && [s.lpi,s.upi].every(Number.isFinite);
    if (pi && o.method!=='boot') methods.push('The prediction interval uses a t distribution with '+K.fmt(s.nup,4)+' degrees of freedom.');
    if ((r.convergenceDiffers||[]).includes(o.method)) methods.push('The page flags sensitivity of this row to the stopping tolerance.');
    return {k:s.K, measure:'GEN', coveredByExtra:['model (','how heterogeneity'],extraMethods:methods,
      resultsText:'Average effect '+f(s.muhat)+' ('+pct+'% CI '+f(s.lci)+' to '+f(s.uci)+'); tau-squared '+K.fmt(s.tau2h,4)+'.'+(pi?' '+pct+'% prediction interval '+f(s.lpi)+' to '+f(s.upi)+'.':'')};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document && global.AlmMethodsPanelState) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"prediction-interval-ma", slug:"prediction-interval-ma", inputs:"[aria-label=Inputs] input, [aria-label=Inputs] select, #f-data",
    read:function(){return global.__almPima;}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
