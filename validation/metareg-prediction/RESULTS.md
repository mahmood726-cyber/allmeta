# Prediction interval for a new study at a moderator value: results

Rules and data were fixed in `PROTOCOL.md` (commit 82af152a) before the main run. metafor 5.2-1, bayesmeta 3.5, R 4.6.0.

**The rule is met.** Over 24 cells (5 to 20 studies, τ² 0.02 to 0.4, 2000 data sets each) the 95% interval on the page
covered the true effect of a new study 94.1% to 98.0% of the time. `metafor::predict` covered 81.8% to 93.7% with
`test = "knha"`, 81.9% to 95.7% with `predtype = "riley"`, and 79.3% to 92.1% with its default.

| | page | knha | riley | default | page before |
|---|---|---|---|---|---|
| lowest coverage, % | 94.1 | 81.8 | 81.9 | 79.3 | 83.3 |
| mean shortfall below 95%, points (s.e.) | 0.26 (0.04) | 5.94 (0.09) | 4.54 (0.08) | 8.89 (0.09) | 3.86 (0.07) |
| mean width | 2.67 | 2.25 | 2.58 | 1.77 | 2.35 |
| interval score, page / other (geometric mean) | | 0.968 | 0.938 | 1.009 | 1.007 |

The gain is in coverage. The interval is wider, and the score, which charges for width, is about level: 3% and 6% better than
knha and riley, 1% worse than metafor's default and than the interval the page had. With τ² = 0 the page's interval is too
wide (98.8% to 99.8%) where metafor's are close to 95%. With skewed effects it fell to 93.1%, metafor's to between 81.8% and 92.7%.

## A Bayesian interval in R already allows for uncertain τ²

Added after the main run, because the protocol had missed it: `bayesmeta::bmr` with a flat prior on τ. `bayes.cjs` repeats its
calculation (`bayes.R`: gap 0.1% of the width). 600 other data sets per cell, averages over the six primary cells:

| k | coverage page | coverage bmr | width page | width bmr | score page / bmr |
|---|---|---|---|---|---|
| 5 | 96.4 | 99.8 | 4.00 | 6.52 | 0.67 |
| 8 | 95.2 | 98.0 | 2.63 | 2.98 | 0.97 |
| 12 | 94.9 | 96.8 | 2.14 | 2.24 | 1.03 |
| 20 | 94.5 | 95.7 | 1.82 | 1.84 | 1.04 |

With 5 studies bmr is much wider than needed. With 12 or more it is as good as the page or slightly better by the score. So the
claim is against `metafor`, not against every R package.

## What is new here
The idea is not new for a plain mean: Nagashima et al. 2019 (doi:10.1177/0962280218773520) and Noma & Schwarzer
(arXiv:2608.26527; a separate draft PR, #1434, adds that to another page). Both papers treat only the overall mean (read in full); this extends it to a moderator. The usual interval is
Higgins et al. 2009 (doi:10.1111/j.1467-985X.2008.00552.x) and Riley et al. 2011 (doi:10.1136/bmj.d549).

## Coverage % (mean width; interval score), primary cells
| effects | k | τ² | x₀ | page | metafor knha | metafor riley | metafor default | page before |
|---|---|---|---|---|---|---|---|---|
| normal | 5 | 0.02 | 0 | 97.6 (2.41; 2.51) | 88.9 (1.53; 2.08) | 93.8 (2.06; 2.37) | 87.4 (1.05; 1.58) | 97.2 (1.77; 1.86) |
| normal | 5 | 0.02 | 1.5 | 98.0 (3.33; 3.45) | 91.4 (2.44; 3.11) | 95.7 (3.30; 3.63) | 90.2 (1.73; 2.38) | 98.6 (2.90; 2.96) |
| normal | 5 | 0.1 | 0 | 95.3 (3.10; 3.48) | 85.7 (2.30; 3.62) | 90.7 (3.11; 3.95) | 79.6 (1.48; 3.30) | 91.3 (2.46; 3.15) |
| normal | 5 | 0.1 | 1.5 | 96.2 (4.28; 4.72) | 89.5 (3.53; 4.85) | 93.9 (4.77; 5.50) | 83.6 (2.30; 4.31) | 94.5 (3.81; 4.37) |
| normal | 5 | 0.4 | 0 | 94.9 (4.84; 5.64) | 87.8 (4.21; 6.37) | 91.6 (5.69; 7.13) | 79.3 (2.61; 6.27) | 89.7 (4.28; 5.99) |
| normal | 5 | 0.4 | 1.5 | 95.1 (6.47; 7.45) | 90.7 (5.91; 8.04) | 94.0 (7.99; 9.29) | 82.9 (3.69; 7.63) | 93.0 (6.07; 7.48) |
| normal | 8 | 0.02 | 0 | 96.8 (1.53; 1.64) | 85.8 (0.95; 1.51) | 87.0 (1.00; 1.51) | 84.7 (0.80; 1.39) | 90.6 (1.06; 1.39) |
| normal | 8 | 0.02 | 1.5 | 97.1 (2.00; 2.14) | 90.5 (1.44; 1.97) | 91.6 (1.52; 1.98) | 89.8 (1.23; 1.76) | 94.9 (1.63; 1.86) |
| normal | 8 | 0.1 | 0 | 94.5 (2.10; 2.49) | 84.3 (1.61; 2.92) | 85.2 (1.69; 2.91) | 80.3 (1.30; 2.94) | 86.4 (1.68; 2.75) |
| normal | 8 | 0.1 | 1.5 | 94.7 (2.59; 3.04) | 88.5 (2.15; 3.31) | 89.5 (2.25; 3.31) | 84.9 (1.75; 3.26) | 90.6 (2.24; 3.12) |
| normal | 8 | 0.4 | 0 | 94.7 (3.50; 4.17) | 90.8 (3.20; 4.56) | 91.6 (3.36; 4.60) | 86.1 (2.56; 4.64) | 91.4 (3.23; 4.48) |
| normal | 8 | 0.4 | 1.5 | 94.7 (4.10; 4.97) | 91.7 (3.82; 5.25) | 92.6 (4.01; 5.30) | 87.1 (3.07; 5.34) | 92.2 (3.85; 5.19) |
| normal | 12 | 0.02 | 0 | 95.7 (1.19; 1.34) | 83.6 (0.74; 1.34) | 84.0 (0.75; 1.33) | 82.5 (0.67; 1.29) | 86.7 (0.83; 1.29) |
| normal | 12 | 0.02 | 1.5 | 96.4 (1.41; 1.56) | 89.4 (1.03; 1.50) | 89.8 (1.04; 1.50) | 88.7 (0.94; 1.44) | 91.9 (1.12; 1.45) |
| normal | 12 | 0.1 | 0 | 94.5 (1.77; 2.14) | 87.0 (1.44; 2.44) | 87.3 (1.47; 2.44) | 84.3 (1.27; 2.47) | 87.8 (1.49; 2.40) |
| normal | 12 | 0.1 | 1.5 | 94.6 (2.04; 2.45) | 89.5 (1.73; 2.63) | 89.8 (1.76; 2.62) | 87.0 (1.53; 2.65) | 90.5 (1.79; 2.57) |
| normal | 12 | 0.4 | 0 | 94.3 (3.02; 3.72) | 91.8 (2.85; 3.93) | 92.1 (2.89; 3.93) | 89.0 (2.50; 3.99) | 92.2 (2.86; 3.87) |
| normal | 12 | 0.4 | 1.5 | 94.6 (3.44; 4.14) | 93.0 (3.28; 4.25) | 93.3 (3.33; 4.26) | 90.1 (2.89; 4.31) | 93.1 (3.29; 4.26) |
| normal | 20 | 0.02 | 0 | 94.5 (0.94; 1.11) | 81.8 (0.61; 1.27) | 81.9 (0.62; 1.27) | 80.9 (0.58; 1.26) | 83.3 (0.68; 1.27) |
| normal | 20 | 0.02 | 1.5 | 95.2 (1.08; 1.25) | 88.0 (0.80; 1.27) | 88.2 (0.81; 1.27) | 87.4 (0.76; 1.25) | 89.4 (0.86; 1.28) |
| normal | 20 | 0.1 | 0 | 94.1 (1.52; 1.90) | 89.6 (1.33; 2.07) | 89.7 (1.33; 2.07) | 87.8 (1.24; 2.10) | 89.4 (1.35; 2.09) |
| normal | 20 | 0.1 | 1.5 | 94.4 (1.66; 2.03) | 90.8 (1.49; 2.14) | 90.8 (1.50; 2.14) | 89.2 (1.39; 2.17) | 90.8 (1.51; 2.16) |
| normal | 20 | 0.4 | 0 | 94.8 (2.79; 3.36) | 93.7 (2.70; 3.41) | 93.8 (2.71; 3.41) | 92.1 (2.51; 3.43) | 93.9 (2.71; 3.40) |
| normal | 20 | 0.4 | 1.5 | 94.4 (2.98; 3.64) | 93.5 (2.89; 3.68) | 93.6 (2.90; 3.68) | 91.9 (2.69; 3.72) | 93.6 (2.90; 3.67) |

## Secondary cells (1000 data sets each)
| effects | k | τ² | x₀ | page | metafor knha | metafor riley | metafor default | page before |
|---|---|---|---|---|---|---|---|---|
| normal | 5 | 0 | 0 | 99.4 (2.30; 2.31) | 94.4 (1.35; 1.53) | 97.0 (1.83; 1.92) | 95.7 (0.95; 1.05) | 99.9 (1.64; 1.64) |
| normal | 5 | 0 | 1.5 | 98.8 (3.16; 3.22) | 94.5 (2.27; 2.68) | 97.3 (3.07; 3.28) | 96.0 (1.65; 1.84) | 99.9 (2.78; 2.79) |
| normal | 8 | 0 | 0 | 99.8 (1.34; 1.34) | 94.8 (0.73; 0.80) | 95.4 (0.77; 0.82) | 97.8 (0.64; 0.67) | 99.5 (0.87; 0.88) |
| normal | 8 | 0 | 1.5 | 99.1 (1.80; 1.84) | 94.6 (1.23; 1.45) | 95.2 (1.29; 1.47) | 96.5 (1.09; 1.21) | 99.2 (1.46; 1.48) |
| normal | 12 | 0 | 0 | 99.5 (1.01; 1.01) | 96.2 (0.50; 0.56) | 96.2 (0.51; 0.56) | 97.3 (0.47; 0.49) | 98.9 (0.63; 0.64) |
| normal | 12 | 0 | 1.5 | 98.9 (1.24; 1.28) | 96.5 (0.81; 0.95) | 96.8 (0.82; 0.95) | 97.4 (0.77; 0.85) | 98.8 (0.96; 1.00) |
| normal | 20 | 0 | 0 | 99.5 (0.73; 0.73) | 95.2 (0.37; 0.42) | 95.4 (0.37; 0.42) | 96.3 (0.36; 0.39) | 97.6 (0.47; 0.49) |
| normal | 20 | 0 | 1.5 | 99.2 (0.86; 0.88) | 95.4 (0.54; 0.63) | 95.5 (0.55; 0.63) | 96.8 (0.54; 0.59) | 97.5 (0.65; 0.69) |
| skewed | 8 | 0.1 | 0 | 93.6 (1.98; 2.68) | 84.7 (1.49; 3.02) | 85.6 (1.56; 3.00) | 81.8 (1.21; 2.99) | 87.2 (1.57; 2.86) |
| skewed | 8 | 0.4 | 0 | 93.1 (3.38; 5.02) | 88.0 (3.03; 5.56) | 88.8 (3.19; 5.57) | 84.3 (2.43; 5.61) | 89.1 (3.08; 5.41) |
| skewed | 20 | 0.1 | 0 | 94.0 (1.48; 2.20) | 88.6 (1.26; 2.43) | 88.7 (1.27; 2.43) | 87.4 (1.18; 2.46) | 89.5 (1.30; 2.38) |
| skewed | 20 | 0.4 | 0 | 93.8 (2.70; 4.18) | 92.6 (2.58; 4.29) | 92.7 (2.59; 4.29) | 91.8 (2.41; 4.31) | 93.1 (2.61; 4.25) |
| groups | 8 | 0.1 | 0 | 95.1 (2.13; 2.46) | 85.2 (1.65; 2.93) | 85.8 (1.73; 2.94) | 81.6 (1.34; 2.84) | 86.7 (1.72; 2.70) |
| groups | 8 | 0.4 | 0 | 97.2 (3.55; 3.93) | 93.7 (3.23; 4.43) | 94.0 (3.39; 4.53) | 90.3 (2.59; 4.16) | 94.9 (3.28; 4.10) |
| groups | 20 | 0.1 | 0 | 97.6 (1.51; 1.65) | 94.2 (1.35; 1.72) | 94.3 (1.35; 1.73) | 93.1 (1.26; 1.69) | 93.5 (1.35; 1.73) |
| groups | 20 | 0.4 | 0 | 99.2 (2.80; 2.85) | 99.1 (2.72; 2.81) | 99.1 (2.74; 2.82) | 98.6 (2.54; 2.65) | 99.0 (2.72; 2.80) |

## Limits
One numeric moderator, at least 4 studies, within-study variances taken as known, normal effects. A value outside the range of the
studies extends the line beyond the data; the page says so. The card "95% PI" (at the mean, tau² taken as known) is unchanged.

## Wording for the paper
> For a meta-regression with few studies, the page gives a prediction interval for a new study at a chosen moderator value that
> allows for the uncertainty in τ². In simulations with 5 to 20 heterogeneous studies its coverage was 94.1% to 98.0%, against
> 81.8% to 93.7% for metafor's interval with the Knapp-Hartung adjustment. The interval is wider, and too wide when there is no
> heterogeneity. A Bayesian interval (bayesmeta) also covers well, but is much wider with 5 studies.

## Run it again
```
Rscript check.R      # reference.json; requires simulate.cjs to equal metafor
Rscript bayes.R      # requires bayes.cjs to equal bayesmeta::bmr
node simulate.cjs run a.csv 4101 normal:5:0.02:0:2000,normal:5:0.02:1.5:2000,...   # seeds 4101 to 4104
node simulate.cjs table a.csv ...
node bayes.cjs run 5201 600 5,8 ; node bayes.cjs run 5202 600 12,20
```
