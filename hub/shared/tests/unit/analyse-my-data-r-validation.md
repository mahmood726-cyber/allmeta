# Analyse my data: R validation (metafor 5.2.1, R 4.6.0)

Engine: `shared/analyse-my-data.js` (`toEffects`, `analyse`). Reference: `analyse-my-data-r-validation.R` -> `.json` (output log `.out.txt`). Test: `analyse-my-data-r-validation.test.mjs` (41 tests).
Settings both sides: REML, Hartung-Knapp (`test="knha"`) and Wald (`test="z"`), prediction interval t(k-1). Tolerance 1e-6 (I2 in percent 1e-4).

| Input type | Cases | R call | Result |
|---|---|---|---|
| binary | BCG (13) and a zero-cell set (5), OR/RR/RD | `escalc(add=1/2,to="only0",drop00=FALSE)` + `rma` | agree to 1e-6 |
| continuous | 5 trials, SMD and MD | `escalc` + `rma` | MD agrees to 1e-6. SMD differs by about 3e-6 (see below) |
| effect + SE | 6 studies | `rma(yi,vi)` | agree to 1e-6 |
| effect + CI | HR (log scale) and a linear effect | SE = CI width / (2*1.959964) | agree to 1e-6 |
| correlation | 5 studies | `escalc("ZCOR")` | agree to 1e-6 |

Finding: the page uses Hedges' J = 1 - 3/(4*df - 1); metafor uses the exact gamma-function factor. Differences: g up to 2.8e-6, pooled SMD 1.1e-6, I2 1.9e-4 points. The SMD case is checked at 1e-5 and a test shows the exact factor reproduces R to 1e-9. Not tuned.
Routed types (network, DTA, dose-response, proportion) have a routing test only.
