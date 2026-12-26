# CD-Edgington confidence interval for few studies (beyond-R candidate B1.2)

Method: Kronthaler & Held, "Edgington's Method for Random-Effects Meta-Analysis Part I: Estimation", arXiv:2510.12301 (Oct 2025; preprint, read in full on arXiv, not peer reviewed as far as I could see). Implemented independently from the paper's description in `shared/cd-edgington.js` (Monte Carlo algorithm; no R code read or ported). Their R code is a GitHub package, `edgemeta` (not on CRAN as far as I checked); metafor and meta do not have it.

## Check against the paper
Serenoa repens example (paper Table 1, nine mean differences), 100,000 draws: estimate -0.833 (paper -0.83), 95% CI -1.760 to -0.024 (paper MC -1.77 to -0.01, GAQ -1.76 to -0.02), confidence that mu < 0 = 0.978 (paper 0.98), tau² median 0.78 (paper 0.77). The paper's supplement gives the tau² median CI as 0.12-3.39 while its main text gives the Q-profile CI 0.11-3.96; ours is 0.12-3.93, closer to the latter. Unit test: `hub/shared/tests/unit/cd-edgington.test.mjs`.

## Coverage benchmark
`node benchmark/beyond-r/few-study-ci/run-ci-edgington.cjs 600 1000` (about 15 min). Data-generating mechanism as in the paper's Sect. 3.1.2 (normal true effects, no large studies, n = 50, true mean -0.3). 600 simulations per scenario, 1000 Monte Carlo draws per interval, so the Monte Carlo SE of a coverage near 95% is about 0.009. The paper used 4000 simulations and 100,000 draws; this is a smaller replication. REML+HKSJ is `AlmMaCore.pool` with knha (no floor); R was not run for this table.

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

(Earlier PR #1207 benchmark; results in `results-ci-edgington.json`. Superseded by the head-to-head below.)


---

# Few-study head-to-head: CI and prediction interval (Lane I, B1/B2/P05)

Files: `head2head.cjs` (CI + PI, seeded; run as `node head2head.cjs --nsim 4000 --ncd 1000 --b 1000 [--k 3,4] --out part-X.json`), `pi-extra.cjs` (t(k-1) on the REML Wald SE: meta default and heterogeneity-page PI), `summarise.cjs` (merges `part-*.json` + `pi-extra.json` into `results.json` / `results.md`, which holds the full tables), `r-compare.cjs` (real WebR, writes `r-comparison.json`).

Design: k = 3,4,5,7,10; I2 = 0, .3, .6, .9, .97 with tau2 = I2/(1-I2) x typical v; equal (n = 50/arm) and unequal (n log-uniform 20-400) within-study variances; mu = -0.3; normal true effects; seeds derived from (design, k, I2, replicate). 4000 datasets per cell for the cheap methods (MCSE about 0.0034 at 0.95), 1000 for CD-Edgington (B = 1000 draws, MCSE about 0.0069).

## Result: confidence interval for the pooled effect
**Nothing beat REML+HKSJ (no variance floor) at any k.** It was within 0.015 of 0.95 in 44 of 50 cells, minimum coverage 0.929; PM+HKSJ and DL+HKSJ are practically identical.
- REML/DL Wald undercover: minimum 0.799 (k=3, I2=.97); within 0.015 of nominal in only 11/50 cells (e.g. k=3, I2=.6, equal: 0.879).
- HKSJ with the variance floor max(1, q) (what the heterogeneity page uses) overcovers at low I2 (0.99-1.00 at k<=5, I2<=.3) and is 12-27% wider there.
- CD-Edgington is 8-15% narrower than HKSJ at k=3-5 with moderate/high I2, but covers only 0.92-0.94 at high I2 and overcovers at I2=0 (0.96-0.99); within 0.015 in 25/50, minimum 0.922. Narrower because it undercovers a little, not a free win.

## Result: prediction interval
Coverage of a new study effect theta_new ~ N(mu, tau2). Cells within 0.02 of nominal (of 50) and minimum coverage:
| method | within 0.02 | min coverage |
|---|---|---|
| Edgington PCD-full (arXiv:2510.13216, Sect. 2.5, implemented here) | 36 | 0.926 |
| t(k-1) on HKSJ SE (`AlmMaCore.predictionInterval`) | 22 | 0.842 |
| HTS t(k-2) (Higgins-Thompson-Spiegelhalter) | 20 | 0.863 |
| t(k-1) on REML Wald SE (meta default, heterogeneity page) | 18 | 0.858 |
| z (metafor `predict()` default) | 8 | 0.771 |

At k>=5 and I2 0.3-0.6 the t(k-1) PIs cover 0.84-0.94 (mostly 0.86-0.89); PCD-full 0.926-0.950, 10-26% wider. HTS at k=3 is 4-5x wider than the others. PCD-full overcovers at I2=0 (0.98-0.996).

## R comparison (real WebR in the browser: metafor 4.8.0, meta 8.3.0)
720 simulated datasets (12 cells x 60), the same seeds. Maximum absolute difference page vs R over interval ends: rma default CI 1.0e-9; rma knha CI 1.2e-9; rma DL 1.3e-9; `predict()` default PI vs z PI 3.9e-9; `predict(knha)` PI vs page t(k-1) HKSJ PI 4.1e-9; meta default CI 1.0e-9; meta default PI 4.6e-9; meta HK CI 1.2e-9; meta HK PI vs t(k-1) on the REML Wald SE 4.6e-9. So the page matches R to about 1e-9 (REML threshold 1e-10). Note: meta's Hartung-Knapp PI uses the unadjusted model SE, not the HKSJ SE, so it differs from the page's t(k-1) HKSJ PI by up to 0.51; that is a definition difference, not a bug.
The R default calls under-cover on these 60-dataset cells (noisy, see `rCoverageOnTheseDatasets` in `r-comparison.json`): `rma()` default CI 0.78-0.92 versus `knha` 0.90-0.98; at k=3, I2=.6 equal design `rma()` default CI 0.78, `predict()` default PI 0.58. The 4000-dataset simulation above is the reliable figure.

## Not done / limits
- Moment-based estimators (arXiv 2407.04446, Huber M-estimation, `metaMest`): not implemented; the method needs distributions of the moment estimators through generalized quadratic forms and is not specified well enough here to implement without guessing.
- PCD-full has no R reference (no released R implementation known); it is validated only by simulation. Edgington results are Monte Carlo (B = 1000 in the benchmark, 5000 on the page), about 1% noise.
- Normal true effects only; known-variance approximation (chi-square within-study variance); n-per-arm design; equal and unequal designs only; k <= 10; no skewed effects, no binary-outcome models. 1000 datasets only for CD-Edgington.
- The PCD-full PI is wider (10-26%) at k>=5; the gain is coverage, not width.
