# Plan, written before the simulation was run (dta-copas-t)

Method: Hu, Zhou, Zhou, Hattori 2026, Stat Med, doi:10.1002/sim.70465. Page: `dta-glmm`.

## 1. Worked example
CD64 data (paper, Table 2; 27 studies). Compare with the numbers printed in the text: p = 1 summary point
(0.819, 0.895) and SAUC 0.925; p = 0.2 summary points for the three selection statistics; p = 0.2 SAUC 0.827
(binomial) and 0.771 (normal model). Every match and miss is listed. The paper replaces P(select | n1, n0) by a
normal approximation and the page sums it, so small differences at p < 1 are expected.

## 2. Independent R check
Base R, written separately: brute-force double sum over all tables with a dense grid for the random effects,
`optim` for the maximum. Tolerance: log-likelihood 1e-3 at fixed parameters, estimates 2e-3 on the logit scale.
Normal model: `dnorm`-type likelihood in R with `optim`, and `mixmeta` at p = 1.

## 3. Simulation (node, `sim.js`, seed 20261226, 150 meta-analyses per scenario)
Design of the paper's Section 5: 25 studies before selection, n1 ~ U(10, 30), n0 ~ U(200, 300), beta = 0.15,
gamma1 = 1.5, gamma0 set so that the mean of P(select | n1, n0) is 0.7.

| | sens, spec | sigma_theta, sigma_alpha | true selection | analysis assumes |
|---|---|---|---|---|
| A | 0.9, 0.5 | 0.6, 1.2 | lnDOR, p = 0.7 | lnDOR, p = 0.7 |
| B | 0.8, 0.8 | 0.6, 1.2 | lnDOR, p = 0.7 | lnDOR, p = 0.7 |
| C | 0.9, 0.5 | 0.6, 1.2 | sensitivity only, p = 0.7 | lnDOR, p = 0.7 (wrong statistic) |
| D | 0.9, 0.5 | 0.6, 1.2 | none | lnDOR, p = 0.7 (no adjustment needed) |

Methods: GLMM without adjustment (Laplace, the page's default); the normal model with the same selection
function (the paper's reference 12); the proposal as the page runs it.
Outcomes: bias and root mean squared error of SAUC (main), sensitivity and specificity; failures.
**Rule:** one method is called better than another in a scenario only if the mean paired difference in squared
error of SAUC is more than 2 Monte Carlo standard errors from 0. C and D are there to show harm, and are
reported whatever they show. Replicates where a method fails are counted and left out for all methods.
