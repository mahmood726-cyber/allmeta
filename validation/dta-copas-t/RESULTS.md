# Publication-bias sensitivity analysis for the bivariate binomial model (dta-copas-t)

**Method.** Hu, Zhou, Zhou, Hattori, *Stat Med* 2026, doi:10.1002/sim.70465. Exact binomial likelihood within studies, plus
a Copas selection function on the t-statistic of logit sensitivity, logit specificity or their sum. The user fixes the
share p of all studies that was published; the page shows summary sensitivity, specificity and the area under the summary ROC
curve (SAUC) as p falls from 1. Page: `dta-glmm`; engine `dta-glmm/copas-t.js`. Plan: `PREREG.md`.

**Short verdict.** It works as described and removes most of the bias when p and the statistic are right. It is **not** more
accurate overall: the estimate becomes more variable, and on squared error it never beat the unadjusted GLMM or the normal
model by the rule set beforehand. It is a what-if tool, not a better estimator.

## 1. Paper's example (CD64, Table 2, 27 studies)

| Quantity | Paper | Page (Laplace, default) | Page (9 x 9 points) | |
|---|---|---|---|---|
| p = 1: sensitivity, specificity | 0.819, 0.895 | 0.819, 0.895 | 0.819, 0.895 | match |
| p = 1: SAUC (95% CI) | 0.925 (0.880, 0.954) | 0.925 (0.887, 0.951) | 0.925 (0.887, 0.951) | estimate matches, interval does not |
| Odds ratio, p = 0.2: SAUC | 0.827 | 0.829 | 0.824 | close |
| same, normal model | 0.771 | 0.772 | | match |
| Odds ratio, p = 0.2: summary point | (0.755, 0.869) | (0.698, 0.822) | (0.694, 0.818) | **not reproduced** |
| Sensitivity, p = 0.2: summary point | (0.529, 0.884) | (0.548, 0.883) | (0.536, 0.882) | close |
| Specificity, p = 0.2: summary point | (0.818, 0.891) | (0.819, 0.895) | (0.819, 0.895) | close, see below |

- The paper replaces P(select | n1, n0) by a normal approximation of t (Web Appendix C, which we could not get); the page sums it.
  That can explain small differences. It hardly explains the summary point (0.755, 0.869): the page passes near it at p = 0.4,
  (0.752, 0.857), where SAUC is 0.877, not 0.827. We could not settle this without the authors' code.
- The paper's interval at p = 1 is the one it also quotes from the original meta-analysis (Li et al.).
- **Selection on specificity, p = 0.2.** The highest likelihood is at slope 0: no link between results and publication, so the
  adjusted result equals the unadjusted one, after moving away from it at p = 0.8 to 0.4. Other peaks are 0.25 log-likelihood units
  lower. The paper says SAUC at p = 0.2 is much lower under all three statistics; we do not find that here. The page says when this happens.

## 2. Checks against R (`reference.R`, `reference.json`; base R in webR)

- Likelihood (13), g0 from (12) and all P(select | n1, n0) from (14), at five parameter sets on all 27 studies, against the plain
  double sum over every table: log-likelihood within 2e-4, probabilities within 2e-6 in four sets and 4e-4 in the fifth
  (slope 1.9, correlation 0.99, a small study; more points on the page's side bring it to the R value).
- Maximum of the exact likelihood (12 smallest studies; p = 1 and 0.5): `optim` in R and the page agree to 1e-6 in the
  log-likelihood and 2e-6 in SAUC.
- Normal model: `mixmeta` at p = 1 and `optim` at p < 1 agree with the page (tolerances in the unit test).
- p = 1 is the page's own fit, number for number.

**A numerical trap.** With 15-point Gauss-Hermite quadrature for the random effects (a common choice), P(select) is wrong by enough
to change results when selection depends on one measure and studies are large: at p = 0.2, selection on sensitivity, the log-likelihood was off by
0.2, and with 9 points selection on specificity gave a false peak with SAUC 0.80. The page uses 43 to 163 points a side.
(21 to 81 at first. That was too coarse where the between-study SD grows at low p: with selection on sensitivity at p = 0.2 in the AUDIT-C
example sensitivity came out as 0.233 instead of 0.223. The CD64 numbers above are the same with both; the simulation in section 3 was run with the first setting.)

## 3. Simulation (`sim.js`, `results.json`; 150 meta-analyses per scenario, 25 studies before selection)

SAUC x 100: bias (Monte Carlo SE) and root mean squared error (RMSE).

| Scenario | GLMM, no adjustment | Normal model, adjusted | Proposal |
|---|---|---|---|
| A: selection as assumed, sparse | +4.4 (0.2); 5.4 | +2.0 (0.2); 3.4 | +1.0 (0.4); 5.2 |
| B: selection as assumed, less sparse | +2.5 (0.2); 3.4 | -1.5 (0.2); 3.3 | +0.3 (0.3); 3.1 |
| C: selection on sensitivity only (wrong statistic) | +4.8 (0.2); 5.7 | +1.5 (0.3); 3.7 | +1.6 (0.5); 6.1 |
| D: no selection | +0.3 (0.3); 4.1 | -4.2 (0.4); 6.4 | -3.8 (0.6); 7.9 |

True SAUC: 83.2 (A, C, D) and 86.9 (B). Share of studies with a zero cell: 22%, 6%, 20%, 20%. No failures in 600 data sets.
The best fit had slope 0 (no adjustment) in 6, 8, 26, 36 of 150.

By the preset rule (paired difference in squared error beyond 2 Monte Carlo SEs):

- against the unadjusted GLMM: no difference shown in A, B and C; the proposal is **worse** in D;
- against the normal model: the proposal is **worse** in A, C and D; no difference shown in B.

Bias is where the method helps: from 4.4 to 1.0 in A and 2.5 to 0.3 in B. Specificity bias falls from 9.3 to 2.3 points in A (normal
model 7.0). In C the assumed statistic is wrong and specificity bias grows from -0.5 to -6.5 points. In D nothing was missing: the unadjusted result
is right (bias 0.3) and assuming p = 0.7 creates a bias of -3.8. The paper's Table 4 has the same pattern (first scenario, 25
studies: normal model 84.8 with SD 3.3, proposal 83.9 with SD 4.7, truth 83.2) but it is judged there by bias.
Not simulated: wrong p with real selection, other numbers of studies, coverage of the intervals.

## 4. What is unclear in the paper, and what we did

1. **Which weight belongs to which measure.** (6) and (15) give c0 to specificity and c1 to sensitivity. The sentence after (7) says
   (c0, c1) = (1, 0) is sensitivity. The CD64 results fit (6): with (0, 1) the sensitivity moves. We follow (6) and (15).
2. **Equation (7)** as printed uses n00/n01 and n11/n10, which by the paper's Table 1 are TN/FN and TP/FP (the predictive values), not
   TN/FP and TP/FN. For equal weights the statistic is the same; for one measure it is not. We use (15), which agrees with (6).
3. **Range of the slope** is not given. We use 0 to 2, the default in the same group's code for the normal model (dtametasa). A slope at the
   limit is reported on the page. This happens with the AUDIT-C example.
4. **Several peaks.** Not discussed in the paper. We start from several points and report other peaks within 2 log-likelihood units.

## Limits

- p cannot be estimated and there is no test. The selection model may be wrong; section 3 shows the harm when it is.
- Both groups are needed in every study, and at least 5 studies. With few studies the likelihood is often flat.
- At slope 0 or 2 the intervals hold the slope fixed and are too narrow. No intervals at a zero variance or a correlation of 1.
- The page's default (Laplace) is kept for the likelihood of the data, so that p = 1 is the fit shown above it; 5 x 5 points or more moves
  SAUC at p = 0.2 by up to about 0.005 in the CD64 data.
- A run takes a few seconds to about a minute, in a worker.
- R: the authors' group has code for the normal model (dtametasa). We did not find R code for the binomial version; the paper text we had
  gives no link, and its supplement was not available to us.

## Reproduce

`node sim.js 150 > results.json`; `reference.R` through webR or R (set `OUT`). Tests: `hub/shared/tests/unit/dta-copas-t.test.mjs`,
`hub/shared/tests/dta-copas-t.spec.mjs`. On main without the feature all five browser tests fail
(no `#cpt-stat`, `#cpt-ps`, `#cpt-run` or CD64 example) and the unit file cannot load `copas-t.js`.

## Wording for the paper

"The page adds the sensitivity analysis of Hu et al. (2026) for the bivariate binomial model. At a selection probability of 1 it equals the
unadjusted model, and its likelihood agrees with an independent R implementation. In our simulations it reduced the bias of the summary
ROC area when the assumed selection was right, but not the mean squared error, and it introduced bias when no studies were missing. It
should be read as a what-if analysis."
