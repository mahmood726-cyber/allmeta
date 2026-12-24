# Interval for R² in a meta-regression: results

The first rule was fixed in `PROTOCOL.md` (commit 0202e2f2) before the main run. The comparison with orchaRd's method was added after
that run, with its own rule committed (db433cdc) before it was computed. metafor 5.2-1, boot 1.3-32, R 4.6.0.

**Against the bootstrap that metafor's site recommends, the rule is met.** 24 cells (10, 20 and 40 studies, true R² 0 to 90%, 600 data
sets each):

| | page | percentile bootstrap | BCa bootstrap |
|---|---|---|---|
| lowest coverage of the 95% interval, % | 93.7 | 89.8 | 95.7 |
| mean shortfall below 95%, points | 0.20 | 0.56 | 0 |
| mean width (R² from 0 to 1) | 0.71 | 0.82 | |
| data sets without an interval, % | 0 | 0 | 29 |
| mean width where BCa exists | 0.76 | | 0.90 |

The bootstrap with 1000 resamples was used; the site uses 10 000. The page's interval needs no random numbers.

## A second interval in R: orchaRd's method

The protocol had missed `orchaRd::r2_ml(model, boot = n)`. For a model fitted with `rma.mv` it simulates from the fitted model and refits.
Its calculation was repeated on the same data sets with 500 simulations (`check-parametric.R`: within 1.4e-05 of the same
calculation in metafor; the package itself was not run). The 18 cells with a true R² above 0:

| | page | orchaRd's method |
|---|---|---|
| lowest coverage, % | 93.7 | 91.0 |
| mean shortfall below 95%, points | 0.27 | 1.07 |
| mean width | 0.75 | 0.72 |

The rule for this competitor is met too, by a small margin: the page's coverage never fell below 93.7%, and its interval is 4% wider on average.
**orchaRd's method is better when the moderator explains nearly everything:** at a true R² of 90% it covered 96% to 100% with a narrower
interval in all six cells.
When the moderator explains nothing its interval never contains the true value, 0, because its estimate is always above 0.

## Limits
- One numeric moderator, at least 4 studies, within-study variances taken as known, normal effects.
- With 10 studies every interval is wide, often most of 0 to 100%.
- With skewed effects or a two-group moderator (20 studies) the page's coverage fell to 91.0% in two of the eight cells. With skewed effects
  the percentile bootstrap held up better in those cells (96% to 97%).
- With 40 studies, total variance 0.2 and a true R² of 90% the percentile interval is narrower than the page's, but covers only 89.8%.
- The interval describes the share among studies with this spread of the moderator.

## What is new here
metafor prints R² without an interval; its site describes the bootstrap
(metafor-project.org, "Confidence Intervals for R² in Meta-Regression Models"). López-López et al. 2014 (doi:10.1111/bmsp.12002)
compare estimators of R² and give no interval. Jackson et al. 2014 (doi:10.1186/1471-2288-14-103) give exact intervals for the
residual τ², not for R². Both were read in full. This interval combines the same Q statistic for τ² with the distribution of the slope. We found no earlier
description of it for R², which is not proof that there is none. It has not been peer reviewed.

## Coverage % (mean width), primary cells
| data | k | total variance | true R² | page | percentile | BCa | BCa: none % | orchaRd's method |
|---|---|---|---|---|---|---|---|---|
| normal | 10 | 0.05 | 0 | 97.8 (0.89) | 100.0 (0.91) | 100.0 (1.00) | 68 | 0.0 (0.98) |
| normal | 10 | 0.05 | 0.3 | 98.2 (0.92) | 95.5 (0.94) | 100.0 (1.00) | 57 | 95.7 (0.96) |
| normal | 10 | 0.05 | 0.6 | 96.5 (0.93) | 94.7 (0.95) | 100.0 (1.00) | 41 | 99.2 (0.91) |
| normal | 10 | 0.05 | 0.9 | 94.3 (0.91) | 93.5 (0.94) | 100.0 (1.00) | 29 | 100.0 (0.85) |
| normal | 10 | 0.2 | 0 | 97.5 (0.70) | 99.8 (0.96) | 100.0 (0.99) | 67 | 0.0 (0.94) |
| normal | 10 | 0.2 | 0.3 | 97.7 (0.82) | 98.7 (0.98) | 100.0 (0.99) | 35 | 91.3 (0.91) |
| normal | 10 | 0.2 | 0.6 | 97.3 (0.87) | 98.0 (0.97) | 100.0 (1.00) | 14 | 94.0 (0.81) |
| normal | 10 | 0.2 | 0.9 | 94.2 (0.77) | 98.7 (0.96) | 99.6 (1.00) | 5 | 99.8 (0.60) |
| normal | 20 | 0.05 | 0 | 96.5 (0.76) | 100.0 (0.91) | 100.0 (0.98) | 65 | 0.0 (0.95) |
| normal | 20 | 0.05 | 0.3 | 96.5 (0.87) | 96.7 (0.94) | 100.0 (0.99) | 37 | 94.2 (0.92) |
| normal | 20 | 0.05 | 0.6 | 95.7 (0.90) | 96.5 (0.97) | 100.0 (1.00) | 19 | 97.2 (0.86) |
| normal | 20 | 0.05 | 0.9 | 95.7 (0.81) | 98.0 (0.96) | 99.8 (1.00) | 11 | 99.8 (0.71) |
| normal | 20 | 0.2 | 0 | 97.2 (0.46) | 99.2 (0.72) | 99.1 (0.83) | 64 | 0.0 (0.65) |
| normal | 20 | 0.2 | 0.3 | 96.8 (0.68) | 97.5 (0.87) | 99.6 (0.87) | 15 | 93.3 (0.78) |
| normal | 20 | 0.2 | 0.6 | 94.7 (0.74) | 96.7 (0.88) | 99.7 (0.94) | 2 | 91.0 (0.71) |
| normal | 20 | 0.2 | 0.9 | 94.7 (0.55) | 92.2 (0.63) | 98.8 (0.93) | 1 | 99.3 (0.40) |
| normal | 40 | 0.05 | 0 | 97.5 (0.53) | 100.0 (0.72) | 100.0 (0.84) | 68 | 0.0 (0.74) |
| normal | 40 | 0.05 | 0.3 | 95.7 (0.77) | 97.3 (0.88) | 99.8 (0.91) | 18 | 94.3 (0.84) |
| normal | 40 | 0.05 | 0.6 | 94.7 (0.80) | 97.0 (0.90) | 99.7 (0.96) | 2 | 93.2 (0.74) |
| normal | 40 | 0.05 | 0.9 | 94.2 (0.66) | 95.8 (0.81) | 98.1 (0.96) | 3 | 99.8 (0.55) |
| normal | 40 | 0.2 | 0 | 97.0 (0.25) | 99.2 (0.33) | 99.0 (0.47) | 68 | 0.0 (0.31) |
| normal | 40 | 0.2 | 0.3 | 93.7 (0.53) | 92.8 (0.64) | 95.7 (0.64) | 4 | 92.5 (0.57) |
| normal | 40 | 0.2 | 0.6 | 95.2 (0.58) | 93.7 (0.66) | 97.7 (0.71) | 0 | 91.8 (0.55) |
| normal | 40 | 0.2 | 0.9 | 94.8 (0.40) | 89.8 (0.33) | 97.3 (0.56) | 0 | 96.2 (0.28) |

## Secondary cells (300 data sets each)
| data | k | total variance | true R² | page | percentile | BCa | BCa: none % | orchaRd's method |
|---|---|---|---|---|---|---|---|---|
| groups | 20 | 0.2 | 0 | 99.0 (0.44) | 99.7 (0.75) | 100.0 (0.79) | 66 | 0.0 (0.64) |
| groups | 20 | 0.2 | 0.3 | 96.3 (0.68) | 93.7 (0.87) | 99.2 (0.85) | 15 | 92.0 (0.77) |
| groups | 20 | 0.2 | 0.6 | 91.0 (0.72) | 90.3 (0.80) | 99.3 (0.92) | 3 | 89.0 (0.71) |
| groups | 20 | 0.2 | 0.9 | 94.0 (0.56) | 90.3 (0.50) | 96.7 (0.90) | 0 | 99.3 (0.39) |
| skewed | 20 | 0.2 | 0 | 97.7 (0.50) | 99.3 (0.75) | 99.1 (0.84) | 65 | 0.0 (0.69) |
| skewed | 20 | 0.2 | 0.3 | 91.0 (0.70) | 97.0 (0.90) | 100.0 (0.92) | 14 | 88.0 (0.77) |
| skewed | 20 | 0.2 | 0.6 | 92.0 (0.72) | 96.0 (0.87) | 99.3 (0.95) | 1 | 84.0 (0.65) |
| skewed | 20 | 0.2 | 0.9 | 94.7 (0.55) | 92.3 (0.64) | 98.3 (0.96) | 0 | 99.7 (0.39) |

BCa coverage is among the data sets where `boot.ci` returns an interval. Monte Carlo standard error of a coverage near 95%: 0.9
points in the primary cells, 1.3 in the secondary ones.

## Wording for the paper
> The page gives a 95% interval for the share of heterogeneity explained by a moderator (R²), without resampling. In simulations with 10
> to 40 studies its coverage was at least 93.7%, against 89.8% for the percentile bootstrap recommended for metafor, and it was
> 13% narrower on average. The BCa bootstrap gave no interval in 29% of data sets. With 10 studies all intervals are
> wide, and coverage fell to 91% in some settings with skewed effects or a two-group moderator. The bootstrap method of the orchaRd package came closer
> (lowest coverage 91.0% when R² was above 0) and was better when R² was 90%.

## Run it again
```
Rscript reference.R            # reference.json
Rscript check.R                # bootstrap.cjs against metafor + boot
Rscript check-parametric.R     # parametric.cjs against metafor
node simulate.cjs run a.csv 3101 1000 normal:10:0.05:0:600,...          # seeds 3101 to 3106
node parametric.cjs run b.csv 3101 1000 normal:10:0.05:0:600,... 500    # same seeds and cells
node simulate.cjs table a.csv ... ; node parametric.cjs table a.csv,... b.csv,...
```
