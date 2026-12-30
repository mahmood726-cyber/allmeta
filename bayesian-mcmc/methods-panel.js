/* Page-owned methods spec: echoes the completed fit; does not refit data. */
(function (global) {
  'use strict';
  function build(r, metadata) {
    metadata = metadata || {};
    if (!r) return {blocked:'Run a valid analysis first.'};

    if (!r.converged) return {blocked:'The sampler did not pass the page convergence checks. Increase iterations/chains and rerun before reporting credible intervals.'};
    return {k:r.k, measure:'GEN', coveredByExtra:['model (','how heterogeneity'],
      extraMethods:['We fitted a normal-normal Bayesian random-effects model by Gibbs sampling with a log-scale Metropolis-Hastings update for tau. The prior for mu was normal with mean zero and SD equal to 1000 times the maximum of 1, the absolute input effects and their standard errors. The tau prior was '+r.tau_prior+' with scale '+r.tau_prior_scale+'.',
        'We retained '+r.iter+' iterations per chain after '+r.burn+' burn-in iterations in each of '+r.chains+' chains (base seed '+r.seed+'). Intervals are equal-tailed 95% posterior credible intervals. Heterogeneity was summarised by posterior tau; split R-hat and effective sample size were checked.'].concat(metadata.input_notes || []),
      resultsText:'Across '+r.k+' studies, the posterior mean effect was '+r.mu_mean.toFixed(3)+' (95% credible interval '+r.mu_cri_lo.toFixed(3)+' to '+r.mu_cri_hi.toFixed(3)+'); posterior mean tau '+r.tau_mean.toFixed(3)+'.'};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = build;
  if (global.document) global.AlmPageMethods = global.AlmMethodsPanelState.create({
    page:'Bayesian MCMC meta-analysis', slug:'bayesian-mcmc', inputs:'#src, #iter, #burn, #tau-prior, #tau-prior-type, #chains', read:function(){return global.__almLastMCMC && global.__almLastMCMC();}, build:build
  });
})(typeof window !== 'undefined' ? window : globalThis);
