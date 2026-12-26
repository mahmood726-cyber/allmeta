# R-package validation of the robma and bma-tau-priors pages (lane app-h1)

| page | R reference | script | stored output | node test |
|---|---|---|---|---|
| robma | RoBMA 5.0.0, `BMA()` (effect and heterogeneity components only; no bias models) | `robma-pkg-r-validation.R` | `robma-pkg-r-validation.json` | `robma-pkg-r-validation.test.mjs` |
| bma-tau-priors | bayesmeta 3.5 (marginal likelihood, posterior mean/SD of mu, 6 tau priors) | `bma-tau-priors-bayesmeta-r-validation.R` | `bma-tau-priors-bayesmeta-r-validation.json` | `bma-tau-priors-bayesmeta-r-validation.test.mjs` |

Run the tests: `node --test hub/shared/tests/unit/robma-pkg-r-validation.test.mjs hub/shared/tests/unit/bma-tau-priors-bayesmeta-r-validation.test.mjs`.
Regenerating the JSON needs R, RoBMA (with JAGS) and bayesmeta; each RoBMA configuration takes about 20 minutes on a loaded machine.
The scripts' header comments give the usage (`run`, `extract`, `merge`).

Notes on what is and is not compared:
- RoBMA is Monte Carlo. Bayes factors are compared within RoBMA's reported bridge-sampling error (3 sigma on the log scale), E[mu] within its MCMC error (3 sigma). Where all 20000 draws fall in one model class RoBMA reports a saturated BF of 19999; the page's BF is then only checked to be consistent with "at least about that".
- Five RoBMA configurations only (4 data sets at N(0,1)/half-N(1); one at N(0,0.5)/half-N(0.5)), seed 1. Not a sweep.
- bayesmeta refused 2 of 30 prior fits (k = 2 conflicting data, inverse-gamma and uniform: "integral probably divergent"); these are recorded in the JSON and not compared.
- bayesmeta's posterior SD of mu differs from the independent quadrature in `bma-r-validation.json` (and from the page, which equals that quadrature to 1e-10) by 0.1-0.6% for light-tailed priors, up to 2.7% for half-Cauchy and 34% (relative to bayesmeta) for inverse-gamma on the k = 3 outlier data set. Marginal likelihoods and posterior means agree to 4e-12 and 3e-5 of scale. The SD tolerances in the test are set to document this, not to hide it.
