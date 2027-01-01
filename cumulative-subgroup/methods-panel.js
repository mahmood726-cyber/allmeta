/* Page-owned methods spec: echoes the completed fit; does not refit data. */
(function (global) {
  'use strict';
  function build(r) {
    if (!r) return {blocked:'Run a valid analysis first.'};

    // Same rule as the page's fmt(): no minus sign on a value that rounds to zero; a nonzero effect that rounds to zero keeps two significant digits.
    function fx(x) { var t = x.toFixed(3); if (/^-?0(\.0*)?$/.test(t)) return Math.abs(x) >= 1e-9 ? x.toPrecision(2) : t.replace('-', ''); return t; }
    var sub = r.view === 'subgroup', mu = sub ? r.overall_mu : r.mu_final, lo = sub ? r.overall_lo : r.lo_final, hi = sub ? r.overall_hi : r.hi_final;
    if (![mu,lo,hi].every(Number.isFinite)) return {blocked:'No finite pooled result is available.'};
    return {k:r.k, measure:'GEN', model:'random', estimator:'PM', ci:'wald',
      assumption:'This text describes the main '+(sub?'overall subgroup':'final cumulative')+' pooled result on the entered effect scale; separate extended panels are not included.',
      coveredByExtra:['how heterogeneity'],
      extraMethods:(r.input_warnings || []).concat(['Between-study variance was reported as tau-squared.', sub ? 'The reported estimate pools all studies across groups; each subgroup also uses its own Paule-Mandel tau-squared. Subgroup differences were assessed by a between-group Q statistic, centred on the inverse-variance-weighted mean of subgroup estimates, with groups minus one degrees of freedom.' : 'Cumulative pooling added studies '+(r.series.every(function(s){return s.year != null;})?'in ascending year order.':'in input row order because at least one year was missing.')]),
      resultsText:'Across '+r.k+' studies, the '+(sub?'overall':'final cumulative')+' pooled effect was '+fx(mu)+' (95% CI '+fx(lo)+' to '+fx(hi)+'); tau-squared '+(sub?r.overall_tau2:r.tau2_final).toFixed(4)+'.'+(sub && r.df_bw > 0 ? ' Between-group Q = '+r.Q_bw.toFixed(2)+' on '+r.df_bw+' df.' : '')};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:'Cumulative and subgroup meta-analysis', slug:'cumulative-subgroup', inputs:'#f-data, #f-view', read:function(){return global._almLastCumSub && global._almLastCumSub();}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
