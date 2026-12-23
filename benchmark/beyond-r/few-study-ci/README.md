# CD-Edgington confidence interval for few studies (beyond-R candidate B1.2)

Method: Kronthaler & Held, "Edgington's Method for Random-Effects Meta-Analysis Part I: Estimation", arXiv:2510.12301 (Oct 2025; preprint, read in full on arXiv, not peer reviewed as far as I could see). Implemented independently from the paper's description in `shared/cd-edgington.js` (Monte Carlo algorithm; no R code read or ported). Their R code is a GitHub package, `edgemeta` (not on CRAN as far as I checked); metafor and meta do not have it.

## Check against the paper
Serenoa repens example (paper Table 1, nine mean differences), 100,000 draws: estimate -0.833 (paper -0.83), 95% CI -1.760 to -0.024 (paper MC -1.77 to -0.01, GAQ -1.76 to -0.02), confidence that mu < 0 = 0.978 (paper 0.98), tau² median 0.78 (paper 0.77). The paper's supplement gives the tau² median CI as 0.12-3.39 while its main text gives the Q-profile CI 0.11-3.96; ours is 0.12-3.93, closer to the latter. Unit test: `hub/shared/tests/unit/cd-edgington.test.mjs`.

## Coverage benchmark
`node benchmark/beyond-r/few-study-ci/run.cjs 600 1000` (about 15 min). Data-generating mechanism as in the paper's Sect. 3.1.2 (normal true effects, no large studies, n = 50, true mean -0.3). 600 simulations per scenario, 1000 Monte Carlo draws per interval, so the Monte Carlo SE of a coverage near 95% is about 0.009. The paper used 4000 simulations and 100,000 draws; this is a smaller replication. REML+HKSJ is `AlmMaCore.pool` with knha (no floor); R was not run for this table.

| k | I² | REML Wald cov / width | REML+HKSJ cov / width | CD-Edgington cov / width | width vs HKSJ |
|---|---|---|---|---|---|
| 3 | 0% | 0.957 / 0.51 | 0.947 / 0.87 | 0.980 / 0.78 | -10% |
| 3 | 30% | 0.940 / 0.58 | 0.952 / 1.09 | 0.972 / 0.95 | -13% |
| 3 | 60% | 0.893 / 0.69 | 0.947 / 1.40 | 0.960 / 1.21 | -14% |
| 3 | 90% | 0.820 / 1.26 | 0.945 / 2.72 | 0.930 / 2.29 | -16% |
| 5 | 0% | 0.955 / 0.38 | 0.937 / 0.46 | 0.962 / 0.45 | -3% |
| 5 | 30% | 0.925 / 0.42 | 0.940 / 0.54 | 0.948 / 0.51 | -5% |
| 5 | 60% | 0.925 / 0.55 | 0.952 / 0.75 | 0.942 / 0.69 | -8% |
| 5 | 90% | 0.900 / 1.03 | 0.957 / 1.45 | 0.945 / 1.32 | -9% |
| 10 | 0% | 0.963 / 0.27 | 0.940 / 0.28 | 0.960 / 0.28 | +3% |
| 10 | 30% | 0.925 / 0.30 | 0.942 / 0.33 | 0.950 / 0.32 | -1% |
| 10 | 60% | 0.925 / 0.38 | 0.952 / 0.44 | 0.947 / 0.43 | -3% |
| 10 | 90% | 0.917 / 0.77 | 0.950 / 0.88 | 0.942 / 0.86 | -3% |

Reading: REML Wald undercovers badly with few studies and high heterogeneity (0.82 at k=3, I²=90%). CD-Edgington is 1-16% narrower than HKSJ in 11 of 12 scenarios with coverage within about 0.01-0.02 of nominal; at k=3, I²=90% it covers 0.93 against HKSJ's 0.945, so it is not uniformly better; at k=10 and I²=0% it is 3% wider. At k=3 with I²=0% it overcovers (0.98 vs HKSJ 0.95), as the paper also reports for no heterogeneity. Not shown: skew-normal effects, large studies, k=20/50 (paper covers them), prediction intervals (separate paper, arXiv:2510.13216).

Not done: a page. This PR is the engine, tests and benchmark.
