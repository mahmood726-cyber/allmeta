# Robust Bayesian meta-analysis (`robma/`)

Two ensembles, both computed in the browser without MCMC.

1. **Default: 4-model effect x heterogeneity core** (`shared/robma.js`, unchanged by the publication-bias work).
   Priors mu ~ N(0, 1), tau ~ Half-Normal(0, 1); marginal likelihoods by closed form in mu and adaptive Simpson in
   tau; checked against R `integrate()` (`hub/shared/tests/robma-parity.spec.mjs`).
2. **Optional: RoBMA-PSMA 36-model publication-bias ensemble** (`shared/robma-psma.js`, page wiring
   `robma/psma-ui.js`), selected with the "Ensemble" control.

## RoBMA-PSMA: method

Models: every combination of effect (absent / present), heterogeneity (absent / present) and publication bias
(absent / six weight functions / PET / PEESE) = 2 x 2 x 9 = 36 models, with the published default priors on the
Cohen's d scale (RoBMA-PSMA; RoBMA 3.x defaults as restated in the RoBMA tutorial vignette):

| Component | Prior |
|---|---|
| effect | mu = 0, or mu ~ Normal(0, 1) |
| heterogeneity | tau = 0, or tau ~ InvGamma(shape 1, scale 0.15) |
| weight functions | two-sided (.05), two-sided (.05, .10), one-sided (.05), one-sided (.025, .05), one-sided (.05, .5), one-sided (.025, .05, .5); weights ~ cumulative unit Dirichlet (weight 1 in the most significant interval, non-increasing) |
| PET | y_i ~ N(mu + b se_i, se_i^2 + tau^2), b ~ Cauchy+(0, 1) |
| PEESE | y_i ~ N(mu + g se_i^2, se_i^2 + tau^2), g ~ Cauchy+(0, 5) |
| model probabilities | 1/2 effect, 1/2 heterogeneity, 1/2 bias; bias split 1/4 over the weight functions (1/24 each), 1/4 over PET/PEESE (1/8 each) |

Weight-function likelihood: the random-effects step-function selection model (Vevea & Hedges 1995), selection on
the p-value of y_i / se_i.

Output: inclusion Bayes factors for effect, heterogeneity and publication bias; posterior probability of each of
the 36 models and its log marginal likelihood with an error estimate; model-averaged effect (posterior mean and SD,
all models) and the effect conditional on its presence. Effects must be on the Cohen's d scale; a log odds ratio
option converts by sqrt(3)/pi and converts the estimates back.

**Marginal likelihoods are deterministic.** Each prior is mapped to a standard normal (theta = F^-1(Phi(z))), mu is
integrated in closed form where the model is conditionally normal in mu, and the remaining integral is computed by
nested trapezoid rules (outer coordinate tau if present, otherwise the first bias coordinate; inner remainders of up
to two dimensions are nested trapezoids, larger ones adaptive Gauss-Hermite quadrature). The error estimate of each
model is the difference between successive trapezoid rules plus the coarse-vs-fine quadrature difference at the
centre; a model whose estimate exceeds 0.05 on the log scale is refused and the ensemble is not reported.

A frequentist check table gives the ML fit of each step function (metafor `selmodel(type = "stepfun")`
convention) and **refuses** a fit when an interval has no observed p-value (no finite MLE exists there).

Citations:
- Bartoš F, Maier M, Quintana DS, Wagenmakers E-J (2022). Adjusting for publication bias in JASP and R: selection
  models, PET-PEESE, and robust Bayesian meta-analysis. *Advances in Methods and Practices in Psychological
  Science* 5(3). doi:10.1177/25152459221109259
- Maier M, Bartoš F, Wagenmakers E-J (2023). Robust Bayesian meta-analysis: addressing publication bias with
  model-averaging. *Psychological Methods* 28(1):107-122. doi:10.1037/met0000405
- Vevea JL, Hedges LV (1995). A general linear model for estimating effect size in the presence of publication
  bias. *Psychometrika* 60:419-435.

## What it does not do

- It is **not the RoBMA R package**. The validation below is against an independent R cubature reference of the same
  models and priors; there is only one comparison with the package (next section).
- RoBMA's own default transformation of effect sizes through Fisher's z (with rescaled priors) is not reproduced;
  the model is fitted on the d scale as the priors are stated.
- No credible intervals (posterior mean and SD only), no moderators, no custom priors in the page, no
  multilevel/clustered data.
- Speed: about 10-20 s for k = 8 on a desktop; k = 81 takes a few minutes. The page computes one model at a time
  and stays responsive.

## One comparison with the RoBMA package

RoBMA 5.0.0 (JAGS) was run on the page's example (8 studies, `measure = "SMD"`) with its default bias models and the
page's R script, whose heterogeneity prior is half-normal(0, 1), not the InvGamma(1, 0.15) of this panel. So the panel
itself was not compared. The same 36 models and priors, with that one prior changed, were integrated by plain simulation
from the priors (300,000 draws per model), written separately from `shared/robma-psma.js`:

| | RoBMA 5.0.0 (its Monte Carlo error) | simulation |
|---|---|---|
| inclusion BF, effect | 0.528 (2.4%) | 0.528 |
| inclusion BF, heterogeneity | 1.166 (3.4%) | 1.184 |
| inclusion BF, publication bias | 5.324 (2.9%) | 5.478 |
| model-averaged effect, mean (SD) | 0.072 (0.191) | 0.072 (0.188) |

This supports the set of bias models, their priors and their prior weights. With the panel's own heterogeneity prior the
same simulation agreed with `shared/robma-psma.js` on the log marginal likelihood of all 36 models for another set of 8
studies (largest difference 2.4 simulation standard errors).

## Validation

Pre-registered in `VALIDATION_PROTOCOL.md` (amendments A1-A3 made before the corpus run).

- `tests/oracle-psma.R` writes `tests/fixtures/oracle-psma.json` (R 4.6.0, cubature 2.1.4.1, metafor 5.2.1,
  metadat 1.6.0; versions recorded in the JSON). To regenerate:
  `Rscript --vanilla oracle-psma.R part.json corpus <comma-separated dataset names>` for each part, then
  `node robma/tests/merge-oracle-psma.cjs part1.json part2.json ...`. The development fixture
  `tests/fixtures/oracle-psma-dev.json` (page example + one synthetic case, used for tuning only) comes from
  `Rscript --vanilla oracle-psma.R dev.json dev`.
- `node robma/tests/psma-report.cjs` prints the full comparison with denominators.
- Tests: `node --test "robma/tests/*.test.cjs"` (the corpus tests take several minutes);
  browser: `tests/playwright/robma-pb.config.mjs` (Chromium, Firefox, WebKit).
