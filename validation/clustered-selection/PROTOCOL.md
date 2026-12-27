# Protocol, fixed before any result (2026-12-23)

Question: when studies contribute several effects, do intervals from selection models cover 95%?

Method: one-step selection model by penalised marginal likelihood with a cluster-robust or two-stage bootstrap interval
(Pustejovsky and colleagues 2026, doi:10.1017/rsm.2026.10117).

Data (`simulate.cjs data`, seed 20261226): m = 30 or 60 reported studies; 1 + Poisson(3) effects per study before selection;
v = 4/n with n = 40 to 200 (uniform); within-study error correlation 0.8; between-study SD 0.15 or 0.35, within-study SD 0.1; mean 0.2.
Effects with one-sided p > 0.025 are kept with probability 1 or 0.2; studies left with no effect are replaced, up to m reported studies.
Eight cells, 300 data sets each. Data sets with all effects on one side of p = 0.025 are redrawn.

Intervals for the mean:

- page: bootstrap (399 draws here, 999 in the page) and robust;
- metafor 5.2-1 `selmodel(rma(yi, vi, method = "ML"), type = "stepfun", steps = 0.025)` and weightr 2.0.2
  `weightfunct(steps = c(0.025, 1))`: both treat all effects as independent;
- metaselection 0.3.0 (CRAN, by the method's authors): robust interval on every data set, bootstrap (399) on the first 2 data sets per
  cell, to check that the page computes the same method.

Primary metric: coverage of the true mean 0.2. The page's bootstrap interval "beats" metafor or weightr if its coverage is closer to 95%
by more than 2 MCSE of the paired difference over all cells. Against metaselection the claim can only be parity.
Median width and failures are always reported.
