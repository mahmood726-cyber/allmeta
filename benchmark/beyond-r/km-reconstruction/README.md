# How accurate is Kaplan-Meier reconstruction, and can the page do better?

Seeded simulation (`run.mjs`, 200 replicates x 320 settings; `summarise.mjs` -> `SUMMARY.md`, `summary.json`, `shared/km-error-bands.js`).
Two-arm trials with known individual data (Weibull shape 1 or 1.5; control median 30 months, true HR 0.7; follow-up 36 months;
n = 150 or 500 per arm; censoring: administrative only, uniform dropout, early dropout, late dropout). The "published" input is the KM curve
read every month with digitisation noise (SD 0, 0.005, 0.01, 0.02 on the survival scale) and either a number-at-risk table every 6 months or
only the starting N, with or without the reported total events. The engine is `shared/km-guyot-v1.js`, which equals R IPDfromKM 0.1.10
`preprocess()` + `getIPD()` row by row on the repository's fixtures (`km-reconstructor/tests/guyot_parity.test.cjs`). Truth is the observed
KM median, RMST to 24 months, event count and Cox HR of the simulated individual data (same Efron Cox engine as the page).

## Results (pooled over all settings; see SUMMARY.md for noise, censoring pattern, size)
| input | events MAE | median MAE (months) | log HR typical error | log HR 95th percentile |
|---|---|---|---|---|
| at-risk table every 6 months | 4.8 | 0.74 | 0.020 (2%) | 0.053 |
| starting N only, no total | 29.7 | 0.69 | 0.026 | 0.067 |
| starting N + reported total, plain IPDfromKM | 29.8 (underestimates) | 0.77 | 0.035 | 0.084 |
| starting N + reported total, **calibrated** (this PR) | **0.27** | 0.73 | 0.022 | 0.059 |
No reconstruction failed in 64,000 trial pairs.

## What this says
- The hazard ratio is the robust output (typically within 2-3%); medians are limited by how finely the curve is read (about 0.7 months here), not by the algorithm.
- The at-risk table matters mostly for the event count. With only N, IPDfromKM spreads N minus the reported events as censored patients evenly over the curve; patients still followed at the end are not spread, so the event count is wrong by about 30 events on average **even when the total is supplied** (it underestimates, because it assumes too much early censoring).
- **Calibration** (`shared/km-total-events-calibrate.js`, MIT, calls the GPL port's public API): find by bisection the censored number that makes the reconstructed events equal the reported total. Event error falls from about 30 to 0.27. HR error improves modestly (0.035 -> 0.022 against plain with the total; 0.026 -> 0.022 against ignoring the total), medians and RMST do not change. Not a large gain beyond the event count.
- The calibrated result is exactly `getIPD(prep, armID = 1, tot.events = N - censored)`, so R reproduces it; the page's R script uses that value.

## Newer methods (read, not implemented)
- RESOLVE-IPD (arXiv 2511.01785): needs vectorised figures and explicit censor marks (removes the uniform-censoring assumption), plus subgroup-label inference (MAPLE). Requires input the page does not take; not implemented.
- KM-GPT (arXiv 2509.18141): GPT-5 image pipeline; not reproducible offline here and not an algorithm change to the reconstruction; not implemented. No claim is made about either method's accuracy.

## Limits
- Simulation only: no real digitised curves with public IPD were used, so digitisation error is modelled as independent noise, not real axis/marker errors.
- IPDfromKM was not run in the environment that made this benchmark (no R; the package is not in the WebR repository). Parity with R rests on the repository's existing R fixtures. `check-in-r.R` + `r-cases/` let anyone confirm in R that IPDfromKM gives the same event counts on 8 of these cases (plain and calibrated): expected last line `MATCH 16/16`. **Not run.**
- Reconstruction with an at-risk table was not calibrated (event error there is about 5 events on average).
