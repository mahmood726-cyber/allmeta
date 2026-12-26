# Protocol, fixed before the full run (2026-12-23)

Method: cluster wild bootstrap (Joshi, Pustejovsky & Beretvas 2022, doi:10.1002/jrsm.1554) on the RVE page, with all sign
patterns enumerated for up to 14 clusters.

Data (`generate.cjs`, seed 20261223): m = 10 or 20 studies; 1 + Poisson(4) effects per study, at most 10; study size
n = min(20 + 2 Poisson(15), 200), v = 4/n; within-study error correlation from Beta(25, 25) (mean 0.5); study effect SD
0.1 or 0.3; three predictors: a study-level binary (half the studies), an effect-level binary (probability 0.3) and a
study-level standard normal; intercept 0.3. Null: all slopes 0. Alternative: study-level binary slope 0.5.
Eight cells, 500 data sets each. Data sets whose design is singular are redrawn at generation.

1. Joint test of the three slopes at 5%: page (CR0 F, exact for m = 10, 1,999 seeded draws for m = 20) against
   `clubSandwich::Wald_test(robu(small = TRUE), vcov = "CR2", test = "HTZ")`, the standard small-sample test.
   Primary: power in the four alternative cells; admissible only if the page's size stays within 5% + 2 MCSE + 1 point
   over the null cells. "Beats" needs a paired power difference above 2 MCSE overall.
2. 95% interval of the study-level binary slope: coverage of the test-inversion interval (the true value is not rejected) against
   the CR2/Satterthwaite interval of robumeta. Verdict "better" only if closer to 95% by more than 2 MCSE.
3. Against `wildmeta::Wald_test_cwb(R = 999)`, the CRAN implementation: first five m = 10 alternative data sets with SD 0.3,
   four seeds each. Spread of its p-value over seeds and distance from the exact p; the page's p has neither.
   Each bootstrap F of wildmeta must be one of the page's enumerated F values (check of the engine).

MCSE of a rate = sqrt(r(1 - r)/n); paired differences use the SD of the per-data-set difference.
