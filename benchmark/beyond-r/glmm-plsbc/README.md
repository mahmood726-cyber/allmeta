# Few-study CI for pooled proportions: profile likelihood with simplified Bartlett correction (PLSBC)

**Verdict: clear gain over the Wald interval of the page's GLMM and over logit-normal HKSJ for sparse events; conservative (overcovers) at k <= 5 and wider than logit-normal HKSJ when events are common.**

Method: Hanada and Sugimoto, Biometrics 2026 (doi:10.1093/biomtc/ujag148; arXiv:2508.08758, read from the arXiv text). Statistic T(b0) = deviance of the model with the pooled logit fixed at b0 and tau^2 maximised, minus the ML deviance; corrected T / (1 + 2C), C = sum w^3 / (sum w * sum w^2), w = 1/(s_k^2 + tau~^2), s_k^2 = 1/(x+.5) + 1/(n-x+.5). Interval: corrected T <= qchisq(0.95, 1). `shared/glmm-plsbc.js` reuses the lme4-deviance likelihood of `proportion-ma/glmm-browser.js` (7-point adaptive quadrature, the `rma.glmm(PLO)` fit). The C formula is the same one pimeta's `cima(method = "BC")` uses for the normal-normal model (`shared/pima.js`), as the paper states. Binomial only; the paper also covers Poisson and gamma outcomes (not built). Implemented from the paper's text; no authors' code was read.

Page: `proportion-ma` panel "Binomial-normal GLMM in the browser" gets one row, "Few-study 95% CI: profile likelihood + simplified Bartlett correction", beside the Wald row (unchanged; its test now expects 12 rows).

## Simulation (`sim.cjs`, seeded; `results.md`, `results.json`)
x_i ~ Bin(n_i, expit(b + tau u_i)), n_i log-uniform 20-200, target b; p = 0.15 (tau 0.3, 0.7, 1.2) and p = 0.03 (tau 0.5, 1), k = 3, 5, 10, 400 data sets per cell (MC SE ~0.011). Comparators: GLMM Wald (what the page showed), plain profile likelihood, logit-normal REML+HKSJ with 0.5 added to zero cells.
- Wald GLMM undercovers: 0.78-0.93 (0.78 at k=3, tau >= 0.7). Plain PL: 0.86-0.95, still short at k <= 5.
- PLSBC: 0.93-0.995. It overcovers at k=3 (0.97-0.995 except tau 1.2) and k=5, tau 0.3 (0.978); 0.94-0.98 at k=10. Mean width is 1.3 times the Wald width at k=10, 1.6-1.7 at k=5 and 2.4-4 at k=3.
- Common events (p=0.15): logit-normal HKSJ is as good (0.93-0.96) and 9-23% narrower than PLSBC at k <= 5, so there is no gain over it there.
- Sparse events (p=0.03): logit-normal HKSJ falls to 0.87-0.89 at k=5 and 0.75-0.79 at k=10; PLSBC keeps 0.95-0.98 (0.953 at k=10, tau 1). This is the case where it is worth having.
- Failures: at p=0.03, k=3, 6-7 of 400 sets had no fit (all zero events); k=5, tau=1, 2 sets. They are excluded from every method's denominator.

## Not done / limits
- R: `r-interval-check.R` solves the two limits from `lme4::glmer` deviance profiles (nAGQ = 7) on one 5-study example; they equal the page's to 6 decimals (-3.365499, -0.448546). That is one example, not a coverage check. The page's ML fit is already pinned against `rma.glmm`/`metaprop` by existing tests. The paper's authors' code was not run.
- Very sparse data: the 7-point quadrature (the lme4 and `rma.glmm` setting) is rough at the large tau^2 the profile then reaches. With 0/100, 0/60 and 2/90 the page's upper limit is 62%, exact integration gives 77%; both say only that the data cannot tell. With ordinary data the two agreed to within 0.005 on the logit scale in two examples.
- Binomial single-group data only; one data-generating mechanism; k <= 10; 400 sets per cell.
- The wide k=3 intervals (width up to 11 on the logit scale) are the method's price, not a defect: the interval is almost uninformative with three studies.
