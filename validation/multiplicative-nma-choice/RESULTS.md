# Choosing between the additive and the multiplicative network model

Page: `multiplicative-nma`. Paper: Xu, multiplicative heterogeneity in network meta-analysis, Biom J 2026, doi:10.1002/bimj.70202 (arXiv:2601.11735; read in full).

**Verdict: better than netmeta's default interval, not better than its t-distribution interval.** In 12 scenarios with pure heterogeneity, choosing the model by AIC brings coverage closer to 95% than `netmeta()` with its defaults (DerSimonian-Laird, normal quantile) in 12 of 12. Lowest coverage: 92.4% against 87.0%. The intervals are up to 57% wider with 6 trials and about as wide with 20.

## What was wrong on the page

AIC compares models at their maximum likelihood. The page took the multiplicative model at its maximum but the additive one at the Paule-Mandel tau2, below its maximum. That favoured the multiplicative model. With 6 trials and additive heterogeneity (tau2 = 0.20) it chose the wrong model in 52% of networks; at the maximum of both it is 21%. The tau2 shown on the page is still Paule-Mandel.

The change has a price: when heterogeneity really is multiplicative, the page now recognises it less often (6 trials, phi = 3: 63% before, 24% after).

## Simulation

10,000 networks per scenario (two seeds of 5,000), 4 treatments, two-arm trials, normal effects, sampling variances 0.25 times a chi-square(1) kept between 0.009 and 0.6. Coverage is averaged over the 6 contrasts; its Monte Carlo SE is at most 0.31 points per seed. When AIC prefers the multiplicative model by 2 or more its t interval is used, otherwise netmeta's REML t-distribution interval. The page itself shows the multiplicative interval and the verdict, so the additive interval has to be taken from `netmeta`.

Each cell: coverage % / mean width / RMSE.

| Trials | Heterogeneity | netmeta default (DL, z) | netmeta REML, t-dist | Kenward-Roger (as in CRAN NMA) | multiplicative always | AIC choice, now | AIC choice, before | multiplicative chosen, before → now |
|---|---|---|---|---|---|---|---|---|
| 6 | none | 96.2 / 1.28 / 0.327 | 99.9 / 2.09 / 0.328 | 99.4 / 2.13 / 0.328 | 94.8 / 1.67 / 0.321 | 94.8 / 1.72 / 0.327 | 94.8 / 1.69 / 0.323 | 69% → 50% |
| 6 | additive 0.05 | 91.0 / 1.44 / 0.391 | 98.5 / 2.34 / 0.391 | 98.7 / 2.36 / 0.391 | 93.1 / 2.04 / 0.391 | 93.4 / 2.10 / 0.391 | 93.4 / 2.04 / 0.390 | 59% → 34% |
| 6 | additive 0.20 | 87.0 / 1.84 / 0.521 | 96.2 / 3.01 / 0.522 | 97.1 / 2.98 / 0.522 | 91.2 / 2.82 / 0.539 | 92.8 / 2.83 / 0.524 | 92.1 / 2.71 / 0.531 | 52% → 21% |
| 6 | multiplicative 1.5 | 93.3 / 1.45 / 0.409 | 99.4 / 2.38 / 0.410 | 98.7 / 2.38 / 0.410 | 95.1 / 2.04 / 0.398 | 95.1 / 2.13 / 0.408 | 95.2 / 2.06 / 0.401 | 64% → 35% |
| 6 | multiplicative 3 | 88.9 / 1.93 / 0.583 | 97.8 / 3.28 / 0.587 | 97.0 / 3.23 / 0.587 | 95.1 / 2.89 / 0.548 | 95.1 / 3.02 / 0.571 | 95.2 / 2.86 / 0.556 | 63% → 24% |
| 6 | additive 0.05 + small-study | 87.8 / 1.47 / 0.443 | 97.8 / 2.39 / 0.443 | 98.0 / 2.40 / 0.443 | 91.4 / 2.09 / 0.436 | 91.9 / 2.15 / 0.442 | 91.8 / 2.08 / 0.438 | 59% → 33% |
| 10 | none | 96.3 / 0.81 / 0.206 | 98.7 / 0.96 / 0.206 | 99.2 / 1.21 / 0.206 | 95.2 / 0.84 / 0.201 | 95.5 / 0.87 / 0.205 | 95.6 / 0.87 / 0.203 | 49% → 33% |
| 10 | additive 0.05 | 91.2 / 0.96 / 0.260 | 95.3 / 1.15 / 0.261 | 98.3 / 1.36 / 0.261 | 91.2 / 1.04 / 0.265 | 93.2 / 1.11 / 0.261 | 93.1 / 1.09 / 0.261 | 36% → 16% |
| 10 | additive 0.20 | 89.4 / 1.33 / 0.371 | 93.6 / 1.60 / 0.371 | 96.5 / 1.73 / 0.371 | 87.5 / 1.48 / 0.408 | 92.4 / 1.55 / 0.376 | 91.4 / 1.52 / 0.380 | 31% → 12% |
| 10 | multiplicative 1.5 | 94.0 / 0.93 / 0.258 | 97.1 / 1.12 / 0.259 | 98.4 / 1.34 / 0.259 | 95.1 / 1.01 / 0.245 | 95.3 / 1.06 / 0.255 | 95.6 / 1.05 / 0.250 | 48% → 20% |
| 10 | multiplicative 3 | 91.2 / 1.30 / 0.387 | 95.3 / 1.69 / 0.395 | 96.8 / 1.81 / 0.395 | 95.0 / 1.43 / 0.345 | 94.9 / 1.50 / 0.366 | 95.1 / 1.47 / 0.358 | 62% → 33% |
| 10 | additive 0.05 + small-study | 85.3 / 0.97 / 0.321 | 91.2 / 1.17 / 0.321 | 95.7 / 1.38 / 0.321 | 87.1 / 1.06 / 0.315 | 89.1 / 1.13 / 0.320 | 89.1 / 1.11 / 0.318 | 36% → 15% |
| 20 | none | 96.2 / 0.47 / 0.114 | 97.2 / 0.49 / 0.114 | 98.9 / 0.61 / 0.114 | 95.0 / 0.45 / 0.112 | 95.5 / 0.47 / 0.114 | 95.6 / 0.47 / 0.113 | 37% → 23% |
| 20 | additive 0.05 | 91.9 / 0.60 / 0.163 | 93.7 / 0.65 / 0.163 | 96.4 / 0.71 / 0.163 | 89.1 / 0.58 / 0.172 | 93.2 / 0.64 / 0.163 | 92.9 / 0.63 / 0.164 | 23% → 9% |
| 20 | additive 0.20 | 92.2 / 0.89 / 0.237 | 94.1 / 0.96 / 0.237 | 95.0 / 0.99 / 0.237 | 84.5 / 0.85 / 0.286 | 92.7 / 0.94 / 0.242 | 92.2 / 0.93 / 0.244 | 19% → 12% |
| 20 | multiplicative 1.5 | 94.6 / 0.57 / 0.147 | 95.3 / 0.59 / 0.147 | 97.5 / 0.67 / 0.147 | 95.0 / 0.55 / 0.137 | 95.0 / 0.57 / 0.143 | 95.4 / 0.57 / 0.142 | 49% → 19% |
| 20 | multiplicative 3 | 92.6 / 0.82 / 0.231 | 95.1 / 0.97 / 0.240 | 96.0 / 0.99 / 0.240 | 95.0 / 0.78 / 0.194 | 94.8 / 0.81 / 0.206 | 94.9 / 0.80 / 0.203 | 77% → 65% |
| 20 | additive 0.05 + small-study | 80.1 / 0.62 / 0.232 | 83.1 / 0.67 / 0.233 | 87.4 / 0.73 / 0.233 | 80.0 / 0.59 / 0.222 | 82.7 / 0.65 / 0.231 | 82.7 / 0.65 / 0.230 | 24% → 9% |

## Reading the verdict when phi is below 1

phi may fall below 1 and tau2 may not fall below 0. When the trials agree more closely than their standard errors predict, only the multiplicative model can follow, so AIC can favour it although there is no heterogeneity: without heterogeneity the rule still chose it in 50%, 33% and 23% of networks with 6, 10 and 20 trials. The page now says so in its verdict. The verdict is therefore not evidence that the multiplicative model is the better one in general.

## What it does not beat

- **netmeta with `method.random.ci = "t-dist"` (REML):** its coverage is higher in all 12 scenarios, lowest 93.6%. The AIC choice is 2 to 16% narrower and has a lower RMSE in 7 of 12, all of them with a multiplicative or weak heterogeneity.
- **Kenward-Roger**, the default of the CRAN package NMA: at least 95.0% in all 12 scenarios, up to 98.7%. The AIC choice is 5 to 21% narrower.
- **Always using the multiplicative model:** fine when heterogeneity is multiplicative (95%), but 84.5% with 20 trials and additive tau2 = 0.20.
- **Small-study effects:** no method reaches 95% with 20 trials (80 to 87%).

## Checks

- `run.cjs` first compares its estimators with the page's engine on 600 networks: same choice in 600, intervals equal within 1.3e-13.
- `reference.R`: the netmeta intervals used here equal `netmeta()` 3.6-1 on 8 networks (192 intervals, largest difference 7e-7).
- AIC of both models against `metafor::rma(method = "ML")` and `lm()` on an example where the old verdict was "multiplicative" (delta AIC 4.13) and the correct one is "comparable" (0.20).
- Kenward-Roger was compared with the NMA package on 5 networks: half-widths within 1.1e-4.

## Limits

Four treatments, two-arm trials, normal effects and known sampling variances only. This is a comparison of existing methods and a corrected choice rule, not a new estimator.

## Wording for the paper

"Choosing between additive and multiplicative heterogeneity by AIC, with both models at their maximum likelihood, gave coverage between 92.4% and 95.3% across 12 simulated settings with 6 to 20 trials, against 87.0% to 94.6% for the default interval of netmeta. The t-distribution interval of netmeta covered more in every setting and is the safer choice when the type of heterogeneity is unknown."
