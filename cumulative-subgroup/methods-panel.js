/* Page-owned methods spec: echoes the completed fit; does not refit data. */
(function (global) {
  'use strict';
  function build(r) {
    if (!r) return {blocked:'Run a valid analysis first.'};

    var sub = r.view === 'subgroup', mu = sub ? r.overall_mu : r.mu_final, lo = sub ? r.overall_lo : r.lo_final, hi = sub ? r.overall_hi : r.hi_final;
    if (![mu,lo,hi].every(Number.isFinite)) return {blocked:'No finite pooled result is available.'};
    return {k:r.k, measure:'GEN', model:'random', estimator:'PM', ci:'wald',
      assumption:'This text describes the main '+(sub?'overall subgroup':'final cumulative')+' pooled result on the entered effect scale; separate extended panels are not included.',
      coveredByExtra:['how heterogeneity'],
      extraMethods:(r.input_warnings || []).concat(['Between-study variance was reported as tau-squared.', sub ? 'The reported estimate pools all studies across groups; each subgroup also uses its own Paule-Mandel tau-squared. Subgroup differences were assessed by a between-group Q statistic, centred on the inverse-variance-weighted mean of subgroup estimates, with groups minus one degrees of freedom.' : 'Cumulative pooling added studies '+(r.series.every(function(s){return s.year != null;})?'in ascending year order.':'in input row order because at least one year was missing.')]),
      resultsText:'Across '+r.k+' studies, the '+(sub?'overall':'final cumulative')+' pooled effect was '+mu.toFixed(3)+' (95% CI '+lo.toFixed(3)+' to '+hi.toFixed(3)+'); tau-squared '+(sub?r.overall_tau2:r.tau2_final).toFixed(4)+'.'+(sub && r.df_bw > 0 ? ' Between-group Q = '+r.Q_bw.toFixed(2)+' on '+r.df_bw+' df.' : '')};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:'Cumulative and subgroup meta-analysis', slug:'cumulative-subgroup', inputs:'#f-data, #f-view', read:function(){return global._almLastCumSub && global._almLastCumSub();}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
