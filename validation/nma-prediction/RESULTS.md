# Prediction intervals for networks when heterogeneity is uncertain

Page: `nma`, panel "Prediction interval that allows for uncertain heterogeneity". Settings and verdict rule were fixed in `PROTOCOL.md` before the simulation.

**Verdict: better than netmeta; better than PINMA's Kenward-Roger interval by a small margin.** Over 18 simulated settings with 6 to 20 trials, the lowest coverage was 93.7% on the page, 88.2% for `netmeta()` (default), 88.4% for netmeta with REML and 91.8% for the Kenward-Roger interval of the CRAN package PINMA. The page was closer to 95% than each of them in 15 of 18 settings. It is not a guarantee of 95%: it was below 95% in 8 settings, below 94% in 1.

## Simulation

`simulate.cjs`, 2,000 networks per setting (seeds 1 and 2), 4 treatments, normal effects. `node summarise.cjs` prints this table and applies the rule. Each cell: coverage % for the true effect of a new trial / mean width, averaged over the 6 comparisons.

| Trials | Arms | tau2 | netmeta DL (default) | netmeta REML | Kenward-Roger (PINMA) | tau2 averaged (page) |
|---|---|---|---|---|---|---|
| 6 | 2-arm | 0.02 | 98.7 / 2.63 | 98.7 / 2.64 | 99.0 / 3.28 | 98.4 / 3.15 |
| 6 | 2-arm | 0.05 | 96.8 / 2.91 | 96.7 / 2.92 | 98.4 / 3.59 | 97.4 / 3.42 |
| 6 | 2-arm | 0.20 | 93.5 / 4.05 | 93.2 / 4.06 | 96.3 / 5.04 | 95.5 / 4.56 |
| 6 | one third 3-arm | 0.02 | 96.0 / 1.61 | 95.8 / 1.60 | 98.9 / 2.24 | 97.7 / 2.08 |
| 6 | one third 3-arm | 0.05 | 92.7 / 1.84 | 92.2 / 1.84 | 97.8 / 2.51 | 96.4 / 2.32 |
| 6 | one third 3-arm | 0.20 | 90.3 / 2.84 | 89.8 / 2.84 | 95.4 / 3.50 | 94.7 / 3.27 |
| 10 | 2-arm | 0.02 | 94.4 / 1.34 | 94.1 / 1.34 | 98.3 / 1.81 | 97.4 / 1.76 |
| 10 | 2-arm | 0.05 | 90.8 / 1.58 | 90.5 / 1.58 | 96.5 / 2.04 | 95.4 / 1.97 |
| 10 | 2-arm | 0.20 | 90.6 / 2.57 | 90.4 / 2.59 | 94.8 / 2.94 | 94.6 / 2.92 |
| 10 | one third 3-arm | 0.02 | 91.3 / 1.00 | 91.0 / 0.99 | 97.1 / 1.27 | 96.3 / 1.34 |
| 10 | one third 3-arm | 0.05 | 89.1 / 1.23 | 88.7 / 1.23 | 94.8 / 1.47 | 94.7 / 1.56 |
| 10 | one third 3-arm | 0.20 | 91.4 / 2.22 | 91.2 / 2.23 | 93.7 / 2.36 | 94.4 / 2.45 |
| 20 | 2-arm | 0.02 | 89.6 / 0.82 | 89.7 / 0.82 | 94.9 / 0.96 | 95.7 / 1.10 |
| 20 | 2-arm | 0.05 | 88.2 / 1.10 | 88.4 / 1.10 | 92.4 / 1.21 | 93.7 / 1.34 |
| 20 | 2-arm | 0.20 | 92.2 / 2.08 | 92.3 / 2.08 | 93.2 / 2.13 | 94.4 / 2.23 |
| 20 | one third 3-arm | 0.02 | 88.4 / 0.73 | 88.6 / 0.72 | 92.5 / 0.80 | 95.0 / 0.96 |
| 20 | one third 3-arm | 0.05 | 89.4 / 1.03 | 89.5 / 1.03 | 91.8 / 1.08 | 94.2 / 1.21 |
| 20 | one third 3-arm | 0.20 | 93.1 / 1.97 | 93.3 / 1.98 | 93.8 / 2.00 | 94.8 / 2.09 |

| Against | Gain in lowest coverage (Monte Carlo SE) | Closer to 95% | Page width / its width | Verdict by the rule |
|---|---|---|---|---|
| netmeta DL (default) | 5.5 points (0.40) | 15 of 18 | 1.06 to 1.34 | better |
| netmeta REML | 5.4 points (0.40) | 15 of 18 | 1.06 to 1.36 | better |
| Kenward-Roger (PINMA) | 1.9 points (0.33) | 15 of 18 | 0.90 to 1.20 | better |

Against Kenward-Roger the gain depends on the size of the network. With 6 trials it covers 95.4% or more and the page is narrower; with 20 trials it falls to 91.8% and the page is wider. The page is narrower in 9 of 18 settings.

## PINMA's parametric bootstrap

`bootstrap.cjs`, two-arm networks, 300 per setting, 400 resamples. Coverage % (Monte Carlo SE) / mean width. The page was closer to 95% in all 6 settings.

| Trials | tau2 | Bootstrap | Page |
|---|---|---|---|
| 6 | 0.05 | 85.9 (1.0) / 2.57 | 97.2 (0.5) / 3.37 |
| 6 | 0.20 | 82.3 (1.4) / 3.90 | 94.6 (0.7) / 4.18 |
| 10 | 0.05 | 85.9 (1.1) / 1.80 | 95.7 (0.5) / 1.92 |
| 10 | 0.20 | 91.8 (1.0) / 3.21 | 94.2 (0.6) / 2.86 |
| 20 | 0.05 | 88.8 (1.1) / 1.36 | 93.7 (0.6) / 1.29 |
| 20 | 0.20 | 96.3 (0.4) / 2.37 | 95.0 (0.4) / 2.22 |

This is a re-implementation, because `PINMA::PBS` took 25 minutes for one network of 6 trials on this busy PC. The one comparison made with the package itself (1,500 resamples) can only show large differences: five of its six limits lay within 1 SD of the re-implementation's mean over 30 seeds, the sixth 2.05 SD away. The between-seed SD of a limit was 0.33 to 0.52 on an interval about 11 wide; the page's interval uses no random numbers.

## Checks

- `reference.R`, on Senn2013 (26 trials, 10 treatments) and 4 simulated networks: the page's "one tau2" column equals netmeta 3.9-0; the averaged interval equals a brute-force simulation from the same distribution within 0.3% of the width; the Kenward-Roger column of the simulation equals PINMA 1.1-2 within 0.02% of the width. See `reference.json`.
- The R script the page offers was run on 5 networks: MATCH on all 5, relative difference at most 6e-9.

## What is new and what is not

Averaging a prediction interval over the distribution of tau2 is due to Noma and Schwarzer (arXiv:2608.26527), for one comparison and with random draws. Here it is applied to networks, with multi-arm trials, and without random numbers. No published network version was found on 23 December 2026; that is a search result, not proof.

## Limits

Normal effects, known sampling variances, 4 treatments, consistent networks. Needs 2 or more degrees of freedom. When tau2 is small and there are 6 to 10 trials the interval is too cautious (up to 98.4%). Two things were corrected after a first, partial run, before any result was used: the Kenward-Roger column now uses PINMA's quantile (degrees of freedom minus 1), and PINMA was given missing entries as `NA`. The page's own method was not changed. `simulate.cjs` and `make-networks.cjs` take the Kenward-Roger column from `nma/small-sample-panel.js` (pull request 1492); until that is merged, set `KR_PANEL` to a copy of the file.

## Wording for the paper

"For networks the page offers a prediction interval that averages over the uncertainty in the heterogeneity variance, extending the method of Noma and Schwarzer to networks with multi-arm trials. In simulated networks of 6 to 20 trials its lowest coverage was 93.7%, against 88.2% for the default interval of netmeta and 91.8% for the Kenward-Roger interval of PINMA, at the price of intervals 6% to 34% wider than those of netmeta."
