# Kenward-Roger intervals for networks with few trials

Page: `nma`, panel "Few trials: Kenward-Roger intervals".

**Verdict: better than netmeta; equal to the CRAN package NMA.** In 12 simulated settings with heterogeneity, 6 to 20 trials, coverage was at least 95% in all 12. `netmeta()` stayed below 95% in all 12 with its default interval (lowest 87.2%) and in 9 of 12 with REML and `method.random.ci = "t-dist"` (lowest 93.6%). netmeta has no Kenward-Roger interval. The package NMA has one, so this must not be described as beyond R as a whole.

## Simulation

`simulate.cjs`, page engine and panel code, 4,000 networks per setting (seeds 1 and 2), 4 treatments, normal effects. Monte Carlo SE of a coverage at most 0.5 points per seed. No network was refused. Each cell: coverage % / mean width of the 95% interval, averaged over the 6 comparisons.

| Trials | Arms | tau2 | netmeta default (DL, normal) | netmeta REML, t-dist | Kenward-Roger |
|---|---|---|---|---|---|
| 6 | 2-arm | 0 | 96.1 / 1.34 | 99.9 / 2.18 | 99.2 / 2.17 |
| 6 | 2-arm | 0.05 | 91.3 / 1.48 | 98.7 / 2.41 | 98.7 / 2.40 |
| 6 | 2-arm | 0.2 | 87.2 / 1.92 | 96.4 / 3.13 | 97.1 / 3.05 |
| 6 | one third 3-arm | 0 | 96.4 / 0.95 | 99.3 / 1.24 | 99.4 / 1.50 |
| 6 | one third 3-arm | 0.05 | 91.2 / 1.10 | 96.6 / 1.45 | 98.6 / 1.68 |
| 6 | one third 3-arm | 0.2 | 88.1 / 1.51 | 94.5 / 1.98 | 97.1 / 2.16 |
| 10 | 2-arm | 0 | 96.4 / 0.85 | 98.7 / 1.02 | 99.2 / 1.26 |
| 10 | 2-arm | 0.05 | 90.9 / 1.00 | 94.7 / 1.20 | 97.9 / 1.41 |
| 10 | 2-arm | 0.2 | 89.5 / 1.39 | 93.7 / 1.68 | 96.5 / 1.81 |
| 10 | one third 3-arm | 0 | 96.1 / 0.60 | 97.8 / 0.66 | 99.1 / 0.85 |
| 10 | one third 3-arm | 0.05 | 91.5 / 0.74 | 94.3 / 0.83 | 97.5 / 0.96 |
| 10 | one third 3-arm | 0.2 | 91.5 / 1.08 | 93.8 / 1.21 | 95.6 / 1.27 |
| 20 | 2-arm | 0 | 95.9 / 0.49 | 97.2 / 0.52 | 98.8 / 0.63 |
| 20 | 2-arm | 0.05 | 91.7 / 0.63 | 93.6 / 0.68 | 96.2 / 0.75 |
| 20 | 2-arm | 0.2 | 92.1 / 0.93 | 94.1 / 1.00 | 95.1 / 1.03 |
| 20 | one third 3-arm | 0 | 96.2 / 0.38 | 96.9 / 0.40 | 98.5 / 0.47 |
| 20 | one third 3-arm | 0.05 | 92.5 / 0.51 | 93.7 / 0.54 | 95.7 / 0.57 |
| 20 | one third 3-arm | 0.2 | 93.2 / 0.76 | 94.6 / 0.80 | 95.1 / 0.82 |

## Price

- 7 to 62% wider than netmeta's default interval in the settings with heterogeneity.
- Too cautious: 98 to 99% without heterogeneity. On average the t-dist interval is slightly nearer to 95% (1.2 points away against 1.8); Kenward-Roger errs only on the safe side.
- With 6 two-arm trials the degrees of freedom are often at their floor of 3, a convention taken from the NMA package.

## Checks

- `reference.R`: against NMA 3.1-1 (method "NH") on Senn2013 (26 trials, 10 treatments) and 4 simulated networks, 4 of the 5 with multi-arm trials. Largest difference in an estimate or limit 5.8e-4 on an interval 5.5 wide, because the package stops its REML iteration earlier.
- The R script the page offers was run on Senn2013, smokingcessation, Franchini2012 and 3 simulated networks: MATCH on all 6, relative difference at most 2e-8.

## Limits

Normal effects, known sampling variances, 4 treatments, true model fitted. Small-study effects are not corrected. The simulation of the NMA package itself was not repeated; the page's numbers stand for it because they agree.

## Wording for the paper

"For networks with few trials the page offers Kenward-Roger intervals from contrast-level data, including multi-arm trials. In simulations with 6 to 20 trials and heterogeneity they covered at least 95% in all 12 settings, against 87.2% to 93.2% for the default interval of netmeta, at the price of intervals 7% to 62% wider. The results agree with the R package NMA, which offers the same correction."
