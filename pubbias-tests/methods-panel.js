/* Page-owned reporting adapter. Reads completed results; never fits data. */
(function (global) {
  'use strict';
  function build(r, m) {
    if (!r) return {blocked:'Run a valid analysis first.'};
    m = m || {};
    var available=[['Egger',r.egger_t,r.egger_p,'OLS regression of standardised effects on precision, with a t test on k-2 degrees of freedom'],
      ['Begg-Mazumdar',r.begg_tau,r.begg_p,'rank correlation'],
      ['Peters',r.peters_t,r.peters_p,'binary-outcome regression with a t test on k-2 degrees of freedom'],
      ['Harbord',r.harbord_t,r.harbord_p,'binary-outcome score regression with a t test on k-2 degrees of freedom'],
      ['Thompson-Sharp',r.thompson_z,r.thompson_p,'REML meta-regression on standard error with a normal z test']]
      .filter(function(t){return Number.isFinite(t[1])&&Number.isFinite(t[2]);});
    if (!available.length) return {blocked:'No bias test has an available statistic and p-value.'};
    var fp=function(p){return p<0.001?'< 0.001':p.toFixed(3);};
    var mag=(r.studies||[]).reduce(function(m,s){return Math.max(m,Math.abs(s.te),Math.abs(s.se));},0)||1;
    // a statistic that rounds to zero: residue prints unsigned, a real value with 2 significant figures
    var fs=function(x){var s=x.toFixed(3);return +s!==0?s:(x===0||Math.abs(x)<1e-12*mag?(0).toFixed(3):x.toPrecision(2));};
    return {k:r.k,measure:'GEN',coveredByExtra:['model (','how reporting bias'],
      excluded:(r.excluded_studies||[]).map(function(e){return 'line '+e.line+': '+e.reason;}),
      extraMethods:available.map(function(t){return t[0]+' used '+t[3]+'.';}).concat(r.k<10?['These small-study-effect tests have low power with fewer than 10 studies.']:[]).concat(r.format==='binary'?['Generic Egger inference is unreliable for binary log-odds ratios.']:[]),
      resultsText:'Across '+r.k+' studies: '+available.map(function(t){return t[0]+' statistic '+fs(t[1])+', p '+(t[2]<0.001?'':'= ')+fp(t[2]);}).join('; ')+'.'};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:"pubbias-tests", slug:"pubbias-tests", inputs:"#src, #format",
    read:function(){return global._almLastPubbias && global._almLastPubbias();}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
