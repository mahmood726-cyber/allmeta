# Bayesian three-level meta-analysis (`bayesian-multilevel-ma`)

Bayesian random-effects meta-analysis for **dependent effect sizes**: several effects per study (outcomes, samples,
time points) nested in clusters. Page: `bayesian-multilevel-ma/index.html`. Engine: `shared/bayesian-multilevel-ma.js`.
Part of bundle B6 (Bayesian tools); its frequentist panel reproduces the B2 `multilevel-ma` REML fit (`metafor::rma.mv`).

## Model

    y_ij ~ N(theta_ij, v_ij)            v_ij known sampling variance
    theta_ij = mu + u_i + w_ij          u_i ~ N(0, sigma_b^2)  (between clusters, level 3)
                                        w_ij ~ N(0, sigma_w^2) (within clusters, level 2)

This is the three-level model of Konstantopoulos (2011, *Res Synth Methods* 2:61-76), the model of
`metafor::rma.mv(yi, vi, random = ~ 1 | cluster/es_id)` and of brms `yi | se(sqrt(vi)) ~ 1 + (1 | cluster/es_id)`.

Priors: mu ~ Normal(m0, s0^2) or flat; each SD half-normal, half-Cauchy or half-Student-t, or an inverse-gamma prior on
the variance. Default: mu ~ N(0, 10^2) and half-normal(0.5) on each SD, the weakly informative heterogeneity prior that
Röver et al. (2021, *Res Synth Methods* 12:448-474) suggest for log-ratio scales. The scale is in effect-size units:
change it for other metrics.

## Computation (no Monte Carlo)

1. Given (sigma_b, sigma_w) the model is Gaussian in mu, so mu is integrated in closed form; each cluster's covariance
   block is inverted by Sherman-Morrison (O(k) per likelihood evaluation).
2. The joint posterior of the two SDs is integrated by adaptive 2-D Gauss-Kronrod (G7/K15) cubature on the unit square
   after the map s = c u / (1 - u), which covers [0, infinity) without truncation. Log-scale scaling avoids overflow.
3. Posterior quantiles of mu and predictive quantiles are roots of exact normal-mixture CDFs over the cubature nodes;
   SD quantiles use the exact marginal CDF (whole cells plus re-integrated partial cells).

Reported: posterior mean/SD/median/95% CrI for mu, sigma_b, sigma_w (and the variances), Pr(mu > 0), the I^2 split
(Cheung 2014 typical sampling variance) and ICC, 95% posterior predictive intervals for a new effect in a new cluster and
in an existing cluster, and a REML panel (mu, SE, both variances, logLik, a t(k-1) prediction interval and metafor's
default normal-quantile interval). The page exports an R script (metafor + brms, or MCMCglmm for inverse-gamma priors).

Refusals (no number is shown): fewer than 3 effects; a single cluster (sigma_b not identified, its posterior would be
its prior); every cluster with one effect (only sigma_b^2 + sigma_w^2 is identified); invalid input or priors.
Warnings: fewer than 5 clusters, or fewer than 3 clusters with 2+ effects (an SD is then prior-driven).

## Validation

Pre-registered in `VALIDATION_PROTOCOL.md` (amendments A1-A3 in the same file). Checked against R on the stated cases only (metafor, MCMCglmm and an independent exact reference; no general claim of being better than R). Results and the comparison tests are in
the PR description and `tests/fixtures/scorecard.json` (written by `tests/parity.test.cjs`).

- Frequentist parity: metafor 5.2.1 `rma.mv(method = "REML")` and `predict()`.
- Exact reference: independent R code (full-matrix multivariate normal likelihood, generic Gaussian conditioning,
  fixed tensor Gauss-Legendre panels, 32 x 16 nodes per dimension, with the 24 x 12 rule as the error estimate;
  amendment A3 replaced `cubature::hcubature`), `tests/exact-oracle.R`.
- Monte Carlo reference: MCMCglmm 2.36 with inverse-gamma priors, `tests/mcmcglmm-oracle.R`. brms could not be used:
  it cannot compile Stan models on the available machines (no C++ toolchain), see amendment A1.

Regenerate the fixtures:

    Rscript --vanilla tests/corpus.R tests/fixtures/corpus.json
    Rscript --vanilla tests/exact-oracle.R tests/fixtures/corpus.json tests/fixtures/exact-oracle.json      # ~26 min (fixture run)
    Rscript --vanilla tests/mcmcglmm-oracle.R tests/fixtures/corpus.json tests/fixtures/mcmcglmm-oracle.json  # ~1 h
    Rscript --vanilla tests/t-pi-oracle.R tests/fixtures/corpus.json tests/fixtures/t-pi-oracle.json
    node --test bayesian-multilevel-ma/tests/

`tests/brms-oracle.R` is the brms reference script that could not be run (kept so it can be run where Stan compiles).

## What it does not do

- No moderators (meta-regression), no more than three levels, no correlated sampling errors within a cluster
  (the v_ij are treated as independent, as in the default `rma.mv` call above; use a working covariance matrix in R if
  sampling errors are correlated).
- No robust-variance (CHE/RVE) correction.
- Medians and intervals of the ratios I^2 and ICC are read off the weighted cubature nodes (usually within 0.002; up to about 0.01 off in small data sets);
  their posterior means are exact.
- The between-cluster SD is weakly identified with few clusters; the posterior then depends on the prior and the page
  says so. The default prior scale assumes a log-ratio or SMD-like scale.
- Runtime: about 0.5-6 s per fit in node for k <= 100 (more for very large k), all in the browser thread.

## References

Konstantopoulos S (2011). Fixed effects and variance components estimation in three-level meta-analysis.
Res Synth Methods 2:61-76. doi:10.1002/jrsm.35

Cheung MWL (2014). Modeling dependent effect sizes with three-level meta-analyses: a structural equation modeling
approach. Psychol Methods 19:211-229.

Röver C, Bender R, Dias S, Schmid CH, Schmidli H, Sturtz S, Weber S, Friede T (2021). On weakly informative prior
distributions for the heterogeneity parameter in Bayesian random-effects meta-analysis. Res Synth Methods 12:448-474.
doi:10.1002/jrsm.1475

Gelman A (2006). Prior distributions for variance parameters in hierarchical models. Bayesian Anal 1:515-534.
