# Interval for the share of true effects beyond a threshold: results

Rules and data were fixed in `PROTOCOL.md` before the main run. MetaUtility 2.1.2, metafor 5.2-1, R 4.6.0.

**The rule is not met, so this is not claimed as better than R.** Condition 1 asked for a lowest coverage of at least 93% in
the 18 primary cells; it was 92.9% (k = 10, τ² = 0.2, c = 0). The other two conditions were met.

| 18 primary cells, normal effects, 1000 data sets each | page | MetaUtility (BCa) | parametric | flat-prior Bayes |
|---|---|---|---|---|
| lowest coverage, % | 92.9 | 74.0 | 40.0 | 93.8 |
| mean shortfall below 95%, points (s.e.) | 0.33 (0.12) | 5.20 (0.21) | 4.31 (1.27) | 0.14 (0.07) |
| mean width, where page and MetaUtility both exist | 0.47 | 0.65 | | |
| no interval, % of data sets | 0 | 7.9 | 46.5 | 0 |

For information only: 10,000 other data sets in the missed cell gave 95.2% (s.e. 0.2). That does not change the verdict.

**With non-normal effects the page's interval can fail badly.** With skewed effects coverage fell to 41.6%, with two groups to
7.4%, and it gets worse with more studies because the normal model is wrong. MetaUtility, which does not assume normal effects,
stayed between 62.5% and 99.6% on the same data. The page therefore shows a warning beside every result and its R script runs
MetaUtility. A flat-prior Bayesian interval (from `bayesmeta`) is as good as the page with normal effects and fails in the same way.

## Methods and sources
- Share beyond a threshold and MetaUtility: Mathur & VanderWeele 2019 (doi:10.1002/sim.8057), 2020 (doi:10.1097/EDE.0000000000001180).
- `meta::cidprop` gives the share without an interval: Siemens et al. 2025 (doi:10.1186/s12874-025-02733-9).
- The page: `shared/proportion-beyond.js`, checked against `reference.R` on 5 data sets.

## All cells
| effects | k | τ² | c | true share % | page: coverage (width) | MetaUtility: coverage (width) | none % | parametric: coverage (width) | none % | flat prior: coverage (width) |
|---|---|---|---|---|---|---|---|---|---|---|
| normal | 10 | 0.01 | 0 | 99.9 | 96.6 (0.41) | 74.0 (0.71) | 35 | 97.1 (0.63) | 90 | 97.4 (0.44) |
| normal | 10 | 0.01 | 0.2 | 84.1 | 96.3 (0.80) | 87.8 (0.89) | 11 | 93.0 (0.81) | 61 | 96.1 (0.75) |
| normal | 10 | 0.05 | 0 | 91.0 | 95.3 (0.49) | 78.8 (0.81) | 19 | 96.0 (0.61) | 70 | 97.9 (0.50) |
| normal | 10 | 0.05 | 0.2 | 67.3 | 95.3 (0.73) | 94.5 (0.91) | 8 | 98.1 (0.73) | 38 | 97.9 (0.70) |
| normal | 10 | 0.2 | 0 | 74.9 | 92.9 (0.51) | 92.7 (0.83) | 7 | 95.7 (0.56) | 33 | 94.3 (0.51) |
| normal | 10 | 0.2 | 0.2 | 58.9 | 95.9 (0.60) | 96.7 (0.85) | 3 | 97.6 (0.62) | 12 | 96.4 (0.59) |
| normal | 20 | 0.01 | 0 | 99.9 | 94.9 (0.27) | 76.3 (0.46) | 23 | 84.6 (0.50) | 96 | 98.3 (0.26) |
| normal | 20 | 0.01 | 0.2 | 84.1 | 96.1 (0.69) | 93.8 (0.90) | 4 | 92.4 (0.69) | 58 | 97.8 (0.64) |
| normal | 20 | 0.05 | 0 | 91.0 | 94.8 (0.35) | 88.4 (0.57) | 8 | 95.3 (0.46) | 75 | 95.8 (0.34) |
| normal | 20 | 0.05 | 0.2 | 67.3 | 95.4 (0.58) | 96.7 (0.84) | 2 | 97.6 (0.57) | 22 | 95.6 (0.56) |
| normal | 20 | 0.2 | 0 | 74.9 | 94.8 (0.39) | 97.4 (0.56) | 0 | 97.6 (0.41) | 20 | 95.7 (0.39) |
| normal | 20 | 0.2 | 0.2 | 58.9 | 94.3 (0.44) | 96.6 (0.63) | 0 | 94.6 (0.45) | 4 | 94.3 (0.43) |
| normal | 40 | 0.01 | 0 | 99.9 | 94.4 (0.17) | 76.6 (0.25) | 18 | 40.0 (0.37) | 100 | 97.7 (0.14) |
| normal | 40 | 0.01 | 0.2 | 84.1 | 95.7 (0.52) | 95.9 (0.77) | 1 | 92.5 (0.56) | 55 | 97.7 (0.50) |
| normal | 40 | 0.05 | 0 | 91.0 | 94.4 (0.26) | 93.6 (0.34) | 2 | 92.4 (0.33) | 83 | 95.6 (0.24) |
| normal | 40 | 0.05 | 0.2 | 67.3 | 95.5 (0.45) | 97.9 (0.63) | 0 | 97.0 (0.43) | 11 | 95.0 (0.43) |
| normal | 40 | 0.2 | 0 | 74.9 | 96.0 (0.28) | 97.3 (0.35) | 0 | 99.0 (0.29) | 9 | 96.5 (0.28) |
| normal | 40 | 0.2 | 0.2 | 58.9 | 93.6 (0.31) | 96.1 (0.39) | 0 | 93.1 (0.32) | 1 | 93.8 (0.31) |
| skewed | 10 | 0.05 | 0 | 100.0 | 80.0 (0.48) | 80.5 (0.78) | 22 | 89.0 (0.59) | 78 | 72.6 (0.49) |
| skewed | 10 | 0.05 | 0.2 | 57.5 | 95.2 (0.77) | 96.2 (0.92) | 9 | 99.4 (0.74) | 37 | 97.4 (0.73) |
| skewed | 10 | 0.2 | 0 | 72.0 | 97.0 (0.57) | 94.9 (0.88) | 6 | 100.0 (0.59) | 29 | 98.4 (0.56) |
| skewed | 10 | 0.2 | 0.2 | 46.0 | 93.4 (0.64) | 98.3 (0.86) | 5 | 92.8 (0.64) | 17 | 94.8 (0.62) |
| skewed | 20 | 0.05 | 0 | 100.0 | 62.8 (0.34) | 79.9 (0.57) | 11 | 75.3 (0.44) | 83 | 56.2 (0.34) |
| skewed | 20 | 0.05 | 0.2 | 57.5 | 94.0 (0.66) | 97.5 (0.90) | 4 | 97.8 (0.60) | 28 | 94.6 (0.63) |
| skewed | 20 | 0.2 | 0 | 72.0 | 98.2 (0.41) | 97.2 (0.65) | 0 | 100.0 (0.43) | 18 | 98.2 (0.41) |
| skewed | 20 | 0.2 | 0.2 | 46.0 | 86.8 (0.47) | 98.6 (0.71) | 2 | 83.8 (0.47) | 4 | 87.4 (0.47) |
| skewed | 40 | 0.05 | 0 | 100.0 | 41.6 (0.26) | 73.8 (0.33) | 4 | 23.1 (0.32) | 84 | 35.2 (0.25) |
| skewed | 40 | 0.05 | 0.2 | 57.5 | 88.8 (0.48) | 98.0 (0.72) | 0 | 95.0 (0.44) | 12 | 89.6 (0.46) |
| skewed | 40 | 0.2 | 0 | 72.0 | 98.2 (0.29) | 98.2 (0.37) | 0 | 99.4 (0.30) | 6 | 98.2 (0.29) |
| skewed | 40 | 0.2 | 0.2 | 46.0 | 64.2 (0.32) | 93.2 (0.44) | 0 | 63.2 (0.33) | 0 | 64.6 (0.32) |
| groups | 10 | 0.05 | 0 | 100.0 | 74.8 (0.49) | 80.0 (0.81) | 17 | 87.7 (0.61) | 68 | 61.0 (0.50) |
| groups | 10 | 0.05 | 0.2 | 50.0 | 89.2 (0.72) | 96.7 (0.91) | 8 | 99.1 (0.73) | 35 | 91.8 (0.69) |
| groups | 10 | 0.2 | 0 | 50.0 | 73.6 (0.53) | 99.6 (0.83) | 3 | 83.2 (0.58) | 22 | 77.0 (0.53) |
| groups | 10 | 0.2 | 0.2 | 50.0 | 90.8 (0.57) | 98.0 (0.79) | 2 | 96.6 (0.61) | 11 | 91.0 (0.56) |
| groups | 20 | 0.05 | 0 | 100.0 | 58.0 (0.36) | 74.2 (0.60) | 7 | 76.9 (0.45) | 71 | 42.2 (0.36) |
| groups | 20 | 0.05 | 0.2 | 50.0 | 81.8 (0.60) | 98.6 (0.86) | 1 | 90.5 (0.59) | 16 | 81.8 (0.56) |
| groups | 20 | 0.2 | 0 | 50.0 | 41.8 (0.39) | 95.8 (0.59) | 0 | 45.1 (0.41) | 14 | 44.8 (0.39) |
| groups | 20 | 0.2 | 0.2 | 50.0 | 90.6 (0.43) | 97.8 (0.58) | 0 | 89.2 (0.44) | 2 | 92.4 (0.42) |
| groups | 40 | 0.05 | 0 | 100.0 | 30.8 (0.27) | 62.5 (0.34) | 1 | 23.5 (0.34) | 83 | 20.4 (0.26) |
| groups | 40 | 0.05 | 0.2 | 50.0 | 65.4 (0.44) | 93.0 (0.60) | 0 | 67.2 (0.42) | 6 | 64.4 (0.42) |
| groups | 40 | 0.2 | 0 | 50.0 | 7.4 (0.28) | 72.4 (0.36) | 0 | 7.0 (0.29) | 6 | 7.2 (0.28) |
| groups | 40 | 0.2 | 0.2 | 50.0 | 79.8 (0.31) | 97.4 (0.38) | 0 | 78.8 (0.31) | 0 | 81.0 (0.31) |
| normal | 5 | 0 | 0 | 100.0 | 97.4 (0.59) | 71.0 (0.72) | 40 | 96.5 (0.82) | 89 | 92.4 (0.65) |
| normal | 5 | 0 | 0.2 | 100.0 | 95.6 (0.89) | 82.0 (0.84) | 27 | 79.4 (0.92) | 74 | 60.4 (0.86) |
| normal | 5 | 0.01 | 0 | 99.9 | 95.6 (0.64) | 71.1 (0.73) | 40 | 98.6 (0.80) | 85 | 94.6 (0.67) |
| normal | 5 | 0.01 | 0.2 | 84.1 | 98.0 (0.89) | 84.2 (0.88) | 25 | 97.7 (0.89) | 65 | 96.4 (0.84) |
| normal | 5 | 0.05 | 0 | 91.0 | 96.2 (0.66) | 73.1 (0.79) | 30 | 97.9 (0.78) | 71 | 97.2 (0.68) |
| normal | 5 | 0.05 | 0.2 | 67.3 | 96.4 (0.83) | 89.5 (0.89) | 22 | 99.6 (0.85) | 50 | 97.8 (0.80) |
| normal | 5 | 0.2 | 0 | 74.9 | 93.8 (0.66) | 87.2 (0.88) | 22 | 98.1 (0.75) | 47 | 97.2 (0.68) |
| normal | 5 | 0.2 | 0.2 | 58.9 | 92.4 (0.72) | 93.0 (0.86) | 17 | 98.8 (0.77) | 35 | 98.0 (0.72) |
| normal | 10 | 0 | 0 | 100.0 | 98.8 (0.38) | 70.8 (0.67) | 40 | 100.0 (0.72) | 95 | 98.6 (0.41) |
| normal | 10 | 0 | 0.2 | 100.0 | 95.6 (0.81) | 82.1 (0.84) | 12 | 76.9 (0.82) | 76 | 75.8 (0.75) |
| normal | 20 | 0 | 0 | 100.0 | 98.4 (0.23) | 59.8 (0.38) | 35 | 83.3 (0.49) | 99 | 98.8 (0.22) |
| normal | 20 | 0 | 0.2 | 100.0 | 97.2 (0.68) | 89.7 (0.89) | 7 | 77.2 (0.74) | 77 | 86.4 (0.64) |
| normal | 40 | 0 | 0 | 100.0 | 99.0 (0.13) | 60.2 (0.20) | 27 | - | 100 | 99.0 (0.10) |
| normal | 40 | 0 | 0.2 | 100.0 | 96.4 (0.49) | 82.4 (0.70) | 2 | 76.5 (0.63) | 84 | 93.2 (0.47) |

Primary: normal effects with k = 10, 20, 40 and τ² = 0.01, 0.05, 0.2. Coverage is among data sets with an interval.

## Wording for the paper
> The page reports the share of true effects beyond a chosen threshold with a 95% interval. With normal true effects and 10 to 40
> studies its coverage was 92.9% or higher in simulations. It is unreliable when true effects are skewed or fall into groups, and the
> page says so; a bootstrap interval (MetaUtility) is safer there.
