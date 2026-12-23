# Meta-regression page: likelihood ratio instead of Wald for the log tau^2 slope

**Result.** The page now tests "does tau^2 change with x?" by a likelihood ratio (chi-square, 1 df). On the page's own model it found a real slope in
39.5% of data sets, against 23.0% for the Wald test the page showed before, with 5.3% false alarms at a nominal 5%. The Wald p-value stays on the page,
labelled as secondary. The rule for the switch was fixed before the run (`PROTOCOL.md`) and was met.

**This is a repair, not a gain over R.** metafor's `anova()` gives the same test. metafor's *default* p-value for this slope is a Wald test.

## The page's own model: rejections at 5%, % (Monte Carlo SE)

ML, the moderator in both the location and the scale model, 12,000 simulated meta-analyses.

| Cell | Data sets | Likelihood ratio | Wald z | Difference (paired) |
|---|---|---|---|---|
| No slope (false alarms), 10 studies | 2,000 | 5.3 (0.50) | 0.3 (0.11) | 5.1 (0.49) |
| No slope, 20 studies | 2,000 | 5.8 (0.52) | 0.5 (0.16) | 5.3 (0.51) |
| No slope, 40 studies | 2,000 | 4.8 (0.48) | 1.9 (0.31) | 2.9 (0.38) |
| **No slope, all** | 6,000 | **5.3 (0.29)** | **0.9 (0.12)** | 4.5 (0.27) |
| Slope 1 (power), 10 studies | 2,000 | 18.2 (0.86) | 1.9 (0.31) | 16.3 (0.83) |
| Slope 1, 20 studies | 2,000 | 34.9 (1.07) | 15.2 (0.80) | 19.7 (0.89) |
| Slope 1, 40 studies | 2,000 | 65.3 (1.06) | 51.9 (1.12) | 13.5 (0.77) |
| **Slope 1, all** | 6,000 | **39.5 (0.63)** | **23.0 (0.54)** | 16.4 (0.48) |

Rule: at most 7.5% false alarms on average and 10% in each null cell (seen: 5.3% and 5.8%), and power higher by more than 2 SE (seen: 16.4 points, SE 0.48).
In 10 data sets, all with 10 studies, the larger model did not reach a better fit than the smaller one; the page then says "not available", counted here as no rejection.

## The same comparison inside metafor

From `validation/location-scale-bootstrap` (pull request 1496), metafor 5.2-1, **no moderator in the location model** and **REML** for the Wald test:

| | `anova()` of two ML fits | Default Wald z |
|---|---|---|
| Power, slope 1 (1,500 data sets) | 42.5 (1.28) | 23.9 (1.10) |
| False alarms, slope 0 (3,000 data sets) | 5.7 (0.42) | 1.0 (0.18) |

These are the figures that prompted the change. They come from a different model from the page's, which is why the first table was run.

## Agreement with R

- The page's statistic equals metafor's `anova()` on all 49 data sets of `reference.json`; the largest difference is 7.8e-6.
- The R script the page exports now contains both fits and `anova()`. Run in R 4.6.0 on three data sets it printed 4.1913, 1.0579 and 5.2852; the page shows 4.19, 1.06 and 5.29.
- At the edge of the parameter space (data set "simulated 21") the page has no Wald standard error and shows "--"; metafor prints p = 0.978.

## Limits

- One moderator, standard normal; normal effects; one mean level of heterogeneity; one size of slope.
- With 10 studies, power is 18%: a large p-value there says little.
- False alarms were at most 5.8% (0.52) here. Fewer than 10 studies were not simulated.
- The estimate of the slope and its SE are unchanged.

## Wording for the paper

> Whether heterogeneity changes with the moderator is tested by a likelihood ratio on maximum likelihood fits, identical to metafor's `anova()`. In 12,000
> simulated meta-analyses of 10 to 40 studies it rejected in 5.3% when there was no change, and detected a change in 39.5%, against 0.9% and 23.0% for the Wald test.

## Reproduce

`for a in 0 1; do for s in 1 2; do node simulate.cjs 1000 $s $a; done; done; node simulate.cjs table`; `Rscript reference.R` rebuilds `reference.json`.
