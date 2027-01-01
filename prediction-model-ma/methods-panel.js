/* Page-owned methods spec: echoes the completed fit; does not refit data. */
(function (global) {
  'use strict';
  function build(r, metadata) {
    metadata = metadata || {};
    if (!r) return {blocked:'Run a valid analysis first.'};

    var v=r.result, f=v.fit, o=r.opts, name=o.measure==='cstat'?'c-statistic':'O:E ratio';
    if (f.k < 2) return {blocked:'At least two usable validation studies are needed for synthesis text.'};
    return {k:f.k, measure:'GEN', model:f.method==='FE'?'common':'random', estimator:({EB:'empirical Bayes (EB)',HS:'Hunter-Schmidt (HS)'})[f.method] || f.method, ci:f.test==='knha'?'hksj':'wald', heterogeneity:f.method!=='FE', coveredByExtra:f.method==='FE'?['how heterogeneity']:[],
      excluded:metadata.methodsExcluded,
      extraMethods:['The '+name+' was pooled on the '+o.scale+' scale; the summary and interval were returned on the '+name+' scale.', 'Study estimates and standard errors used these recorded derivation routes: '+Array.from(new Set(v.used.map(function(i){var s=v.study[i];return s.source+(s.seSource?' / '+s.seSource:'');}))).join('; ')+'.'].concat(metadata.methodsZeroE || []).concat(f.method==='FE'?['Heterogeneity is reported as I-squared; a common-effect model assumes no between-study variance.']:[]),
      resultsText:'Across '+f.k+' validation studies, the pooled '+name+' was '+global.AlmPageKit.fmt(v.est,4)+' ('+Math.round(f.level*100)+'% CI '+global.AlmPageKit.fmt(v.ciLb,4)+' to '+global.AlmPageKit.fmt(v.ciUb,4)+').'};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:'Prediction-model meta-analysis', slug:'prediction-model-ma', inputs:'#f-data, #f-measure, #f-scale, #f-tau, #f-hk, #f-level, #f-approx', read:function(){return global.__almPredictionModel;}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
