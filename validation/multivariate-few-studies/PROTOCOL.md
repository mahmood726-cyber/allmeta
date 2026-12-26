# Protocol, fixed before any result (2026-12-23)

Question: with few studies, do intervals for the pooled means of a bivariate meta-analysis cover 95%?

Data (`simulate.cjs data`, seed 20261225): k = 3, 5, 8 or 15 studies, two outcomes, true means 0; within-study variances
0.25 chi-square(1) kept in (0.009, 0.6), within-study correlation 0.7; between-study variance 0.024 or 0.168 for both
outcomes, between-study correlation 0.7. Eight cells, 500 data sets each.

Methods, all with REML and complete data:

- page *refined*: Jackson & Riley 2014 (covariance times H2, t with 2k - 2 df);
- page *study*: covariance unchanged, t with k - 1 df;
- mixmeta 1.2.2 `summary()` (normal quantiles);
- metafor 5.2-1 `rma.mv(struct = "UN")`: default (normal), `test = "t"`, and `test = "t", dfs = "contain"` (each with the
  df metafor reports).

Primary metric: coverage of the 95% intervals, averaged over the two means (MCSE from the data-set averages).
Verdict per comparator: "beats" if the refined method is closer to 95% than the comparator over all cells, by more than
2 MCSE of the paired difference. Every cell and the median widths are reported. Data sets where a program fails or does not
converge are dropped for that program and counted.
