# Jackson-Riley intervals for few studies: not better than mixmeta, worse than metafor's t (negative result)

**Question.** With 3 to 15 studies, which 95% intervals for the two pooled means of a bivariate meta-analysis cover 95%?

**Compared.** The refined method of Jackson and Riley 2014 (doi:10.1002/sim.5957; covariance times H^2, t with 2k - 2 df) at the page's REML fit, against
`mixmeta` 1.2.2 (normal quantiles) and `metafor` 5.2-1 `rma.mv(struct = "UN")` with its default z, `test = "t"`, and `test = "t", dfs = "contain"`. Both versions were
current on CRAN on 2026-12-23; R 4.6.0. Data, metric and verdict rule were fixed first (`PROTOCOL.md`): 8 cells of 500 data sets, all run.

## Coverage of 95% intervals, % (MCSE), and median width

| Method | All 4,000 | 3 studies | 5 studies | 8 studies | 15 studies | Median width |
|---|---|---|---|---|---|---|
| Jackson-Riley (primary) | 90.5 (0.37) | 90.6, 88.4 | 89.1, 87.6 | 91.9, 89.8 | 94.2, 92.0 | 0.599 |
| mixmeta | 90.2 (0.37) | 91.6, 86.8 | 91.4, 86.0 | 92.2, 88.7 | 94.1, 90.7 | 0.579 |
| metafor, default z | 90.3 (0.36) | 91.6, 86.9 | 91.4, 86.7 | 92.2, 88.9 | 94.1, 90.8 | 0.580 |
| metafor, `test = "t"` | 94.0 (0.29) | 97.4, 94.0 | 95.0, 91.6 | 93.9, 92.0 | 95.4, 92.4 | 0.670 |
| Unscaled, k - 1 df (secondary) | 96.1 (0.23) | 99.6, 98.2 | 97.8, 94.7 | 95.6, 93.3 | 96.3, 93.3 | 0.784 |

Pairs are between-study variance 0.024, then 0.168. The MCSE in a cell is 0.2 to 1.2. `dfs = "contain"` gave the same 2k - 2 df as `test = "t"`, so the same intervals.

Paired differences, Jackson-Riley minus: mixmeta +0.3 (0.20); metafor z +0.1 (0.20); metafor t -3.5 (0.23).

**Verdict: not better.** The method is within 2 MCSE of mixmeta and metafor's default, and clearly worse than metafor's `test = "t"`. It was not added to the page.

**Why.** H^2 was below 1 in 76% of data sets, so the scaling usually narrowed the intervals and cancelled the gain from the t distribution. The paper allows H^2 below 1.

**What is useful.** Normal-quantile intervals, which the page also shows, covered about 90%. Using t with 2k - 2 df and no scaling, as metafor's `test = "t"` does, raised that to 94.0%.
The k - 1 df version overcovers with 3 studies and is no closer to 95% overall than metafor's t.

## Limits

- Both outcomes complete in every study, true correlations 0.7, normal errors, known within-study covariances.
- REML was used. The paper's examples use method-of-moments estimates of the between-study matrix, which were not tested here.
- `rma.mv` failed in 2 of 4,000 data sets; these are left out for metafor only.
- mixmeta fits that did not report convergence would have been left out; there were none.

## Reproduce

`node simulate.cjs data d.csv 500`; `Rscript packages.R d.csv p.csv`; `node simulate.cjs table d.csv p.csv`.

## Wording for the paper

In 4,000 simulated bivariate meta-analyses of 3 to 15 studies, Jackson-Riley intervals covered the pooled means in 90.5% (MCSE 0.4), no better than the normal
intervals of mixmeta 1.2.2 (90.2%) and below metafor 5.2-1 with `test = "t"` (94.0%, 0.3). The scaling factor was below one in 76% of data sets. For few studies we
recommend unscaled t intervals with 2k - 2 degrees of freedom, and did not adopt the refined method.
