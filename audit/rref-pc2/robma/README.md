# robma page vs the RoBMA package (native R on pc2)

Run 24 Dec 2026 on pc2 (Windows 11, R 4.6.0 ucrt, JAGS 5.0.3, rjags 5.6, **RoBMA 5.0.0** CRAN binary, BayesTools 0.5.0, jsonlite 2.0.0).
Nothing on the page or in the R call was tuned after seeing a result.

## What was compared
The page (`shared/robma.js`, `analysis()`) computes four models by numerical integration: effect absent/present x heterogeneity absent/present,
`mu ~ N(0, muSD^2)`, `tau ~ half-N(0, tauSD^2)`, no publication-bias models. RoBMA 5.0.0's `BMA()` fits the same four models as one JAGS
spike-and-slab model with the same priors (`prior("normal", list(0, muSD))`, `prior("normal", list(0, tauSD), truncation = list(0, Inf))`, point nulls at 0),
equal prior weights 1/4, `measure = "GEN"`, 4 chains x 20,000 draws after 2,000 burn-in. **RoBMA 5.0.0 `BMA()` gives no per-model marginal likelihoods**
(the older bridge-sampling design is gone), so the compared quantities are P(effect), P(heterogeneity), the four joint model probabilities and the model-averaged mean `mu`;
with equal prior weights the inclusion Bayes factors are the same information on the odds scale. This is the effect x heterogeneity core only: the full
`RoBMA()` PSMA ensemble (selection/PET-PEESE bias models) has no counterpart on the page and was not run.

Cases: the 48 cases of `hub/shared/tests/unit/robma-r-validation.json` (16 datasets x 3 prior scales; the third scale's unequal page prior was replaced by equal weights in the page call, so the
comparison is like for like) plus the 11 inputs of `robma/tests/A11.test.cjs` = 59 cases. The page numbers are produced by `compare.cjs` calling the engine from node.
The page's own committed R oracles (base R `integrate`, bayesmeta) are unchanged; this folder adds the package comparison.

## Result (`compare_summary.txt`, `compare_results.json`)
* 59 RoBMA fits were run (`robma_ref.json`). **54 cases compared, 5 not**: four A11 inputs have `sei` < 1e-6 and RoBMA refuses them outright
  ("outside the supported range [1e-06, 1e+09]"), and `A11_null_tight` fails RoBMA's convergence screen (muMA Rhat/ESS).
  So **the A11 tiny-SE regime has no RoBMA reference**; its reference stays the page's base-R oracle.
* 54 cases x 7 quantities = **378 comparisons: 377 within 4 Monte-Carlo SE** (floor 5e-4 on probabilities, 1e-4 relative on mu, because RoBMA reports MCSE = 0 for indicators that never leave one state).
  Largest absolute differences: probabilities 1.0e-2 (P(H1FE), P(heterogeneity)), model-averaged mu 5.7e-3.
* The first run showed 8 comparisons with |z| between 4.5 and 6.1 and one outside 4 MCSE (val29 P(H0FE): page 0.28124, RoBMA 0.27796). The joint-model MCSE in the first run is only a
  between-chain SD over 4 chains, so it was checked: `rerun_summary.txt` re-fits three of those cases three more times at 100,000 x 4 draws with other seeds. The page minus the mean of the
  re-runs is <= 6e-4 for every model probability (val29 H0FE: re-runs 0.28088, 0.28036, 0.28153 vs page 0.28124). The first-run excess was Monte-Carlo noise, not disagreement.
* Strict reading: RoBMA's agreement is at the 1e-2 level for probabilities, as expected for MCMC; it does **not** verify the page to the 1e-8 level of its base-R oracle.

## Files
`robma_ref.R` (RoBMA runs; env `RREF_SAMPLE`, `RREF_ONLY`, `RREF_SEED0`, `RREF_OUT`), `robma_ref.json` (every RoBMA result with MCSE, ESS, R-hat, joint probabilities), `robma_ref.log`,
`compare.cjs` / `compare_results.json` / `compare_summary.txt`, `rerun_seed{5000,6000,7000}.{json,log}`, `rerun_summary.cjs` / `rerun_summary.txt`.
Reproduce from the repo root: `Rscript audit/rref-pc2/robma/robma_ref.R` then `node audit/rref-pc2/robma/compare.cjs` (about 40 minutes on an idle 4-core machine).
