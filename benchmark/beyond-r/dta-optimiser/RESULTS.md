# DTA optimiser benchmark: mada::reitsma vs the page's bivariate engine

206 datasets (6 mada example sets + 200 seeded simulated, k=4-10, sparse cells, extreme sensitivity/FPR, tau 0.05-1.8, rho -0.95..0.95). REML, mada defaults (continuity 0.5 on all cells when any is zero).
Oracle: base-R REML profile likelihood, 34 starts each Nelder-Mead then BFGS (reltol 1e-14/1e-15). A fit is "worse" when the oracle's log-likelihood exceeds it by more than 0.0001.

| quantity | count |
|---|---|
| N | 206 |
| real | 6 |
| sim | 200 |
| tolLogLik | 0.0001 |
| rError | 0 |
| pageError | 0 |
| rWorseOptimum | 10 |
| pageWorseOptimum | 10 |
| rWorseReal | 0 of 6 |
| rWorseSim | 10 of 200 |
| rNotConverged | 0 |
| pageNotConverged | 0 |
| rWarnedBeyondFewStudies | 0 |
| maxGapR | 0.028143858099999974 |
| maxGapPage | 0.028143858099999974 |
| pageEqualsR | 206 |
| maxAbsDiffLogitSens | 0.04203160663545402 |
| maxAbsDiffLogitFpr | 0.006874851657497683 |
| stuckAtZeroPsi | 5 |
| tolZeroVariance | 0.000001 |
| tolSingularRho | 0.001 |
| zeroVarianceOptimum | 26 |
| singularOptimum | 153 |

zeroVarianceOptimum: the oracle's optimum has a between-study variance below 0.000001. singularOptimum: that, or a between-study correlation within 0.001 of +1 or -1 (the covariance matrix is singular). Both use the oracle's Psi as stored, to 6 decimals.

## Datasets where R or the page is worse than the oracle (10)

| id | k | R gap | page gap | R converged | R niter | max diff logit Se | max diff logit FPR |
|---|---|---|---|---|---|---|---|
| sim1068 | 7 | 2.81e-2 | 2.81e-2 | true | 5 | 1.0e-2 | 7.0e-4 |
| sim1035 | 8 | 1.36e-2 | 1.36e-2 | true | 1 | 2.4e-2 | 5.9e-3 |
| sim1196 | 7 | 1.29e-2 | 1.29e-2 | true | 1 | 4.2e-2 | 2.1e-3 |
| sim1042 | 6 | 1.05e-2 | 1.05e-2 | true | 5 | 3.8e-3 | 1.3e-4 |
| sim1030 | 8 | 9.15e-3 | 9.15e-3 | true | 6 | 5.2e-3 | 5.3e-4 |
| sim1004 | 5 | 8.00e-3 | 8.00e-3 | true | 7 | 1.4e-2 | 3.7e-5 |
| sim1184 | 7 | 7.55e-3 | 7.55e-3 | true | 1 | 2.6e-3 | 6.3e-3 |
| sim1091 | 7 | 3.07e-3 | 3.07e-3 | true | 1 | 4.2e-3 | 1.1e-3 |
| sim1078 | 10 | 6.68e-4 | 6.68e-4 | true | 1 | 1.3e-3 | 6.9e-3 |
| sim1007 | 10 | 3.00e-4 | 3.00e-4 | true | 5 | 2.8e-3 | 9.4e-4 |
