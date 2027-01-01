# Priors of the page's 36-model RoBMA-PSMA ensemble (shared/robma-psma.js, DEFAULT_PRIORS), in RoBMA 5.0.0 syntax.
# mu ~ N(0,1); tau ~ InvGamma(1, 0.15); weights ~ cumulative Dirichlet(1,...), reference = most significant interval (omega_1 = 1);
# PET ~ Cauchy+(0,1); PEESE ~ Cauchy+(0,5); prior probabilities: effect 1/2, heterogeneity 1/2, bias none 1/2 (six weight functions 1/24 each, PET 1/8, PEESE 1/8).
page_priors <- function() {
  wf <- function(side, steps) prior_weightfunction(side = side, steps = steps, weights = wf_cumulative(), prior_weights = 1/24)
  list(
    prior_effect = prior("normal", list(0, 1)), prior_effect_null = prior("spike", list(0)),
    prior_heterogeneity = prior("invgamma", list(1, 0.15)), prior_heterogeneity_null = prior("spike", list(0)),
    prior_bias = list(wf("two-sided", 0.05), wf("two-sided", c(0.05, 0.10)), wf("one-sided", 0.05), wf("one-sided", c(0.025, 0.05)),
                      wf("one-sided", c(0.05, 0.5)), wf("one-sided", c(0.025, 0.05, 0.5)),
                      prior_PET("cauchy", list(0, 1), truncation = list(0, Inf), prior_weights = 1/8),
                      prior_PEESE("cauchy", list(0, 5), truncation = list(0, Inf), prior_weights = 1/8)),
    prior_bias_null = prior_none(prior_weights = 1/2))
}
