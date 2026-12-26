# Translating an effect on one endpoint into an effect on another: usable with honest intervals, not with the paper's

**What was added.** A panel on the multivariate-ma page: "if a treatment changes outcome 1 by x, outcome 2 is expected to change by y (confidence
interval), and a new study's true effect would lie in (prediction interval)". It uses the page's existing bivariate REML fit.

**Source.** Rabbee 2026, BMC Med Res Methodol, doi:10.1186/s12874-026-02852-x ("SLIM", "Expected Translational Association"). The slope is
eta = tau12/tau11 and the prediction is mu2 + eta (x - mu1). Both are the textbook conditional mean of a bivariate normal and were already used for this purpose
by van Houwelingen, Arends and Stijnen 2002. The authors fit the model with `metafor::rma.mv`, so R users can already get the point estimate.
**The intervals on the page are derived here, not taken from the paper.**

## What we found in the paper
1. **Its interval is not a confidence interval.** It is mean +- 1.96 sqrt(tau22 - tau12^2/tau11), called "a plug-in confidence interval for the conditional mean".
   It has no term for the uncertainty of the slope or the means. It is a plug-in prediction interval, and too short as one.
2. **eta was never tested.** "Unbiased" and "nominal coverage" rest on a simulation that reports the two pooled means only, not eta or the prediction.
3. **It is a straight-line model.** "Without assuming linear relationships" does not hold: under the bivariate normal model the conditional mean is a line.
4. **Its "Daniels-Hughes" comparator** regresses effect 2 on the observed effect 1. The model of Daniels and Hughes 1997 does include the error of effect 1.
5. **"rho = 0 for conservative estimates" is unsafe.** See the wrong-correlation rows below.
6. eta is defined twice: as the slope, and as the predicted value m(p). The page uses the slope.

## Reproduction
- The AAA example cannot be refitted. Its data were read by eye from figures of Thompson et al. and are not in the paper; the one supplement listed in the article (which we did not open) is described as the simulation table.
- What can be checked is consistent: all 15 printed percentage changes follow from one slope of 0.66 log rupture risk per mm/yr (0.655 to 0.67) and the pooled values of Table 1.
  The table prints no intervals, although the text says the predictions come with them.
- Published data used instead: `dat.berkey1998` (metadat) and `hyp` (mixmeta).

## Check in R (`reference.R`, metafor 4.8-0, mixmeta 1.2.2)
Ten data sets: the two published ones and eight simulated. Slope, prediction, standard errors and all limits agree within 2e-5 (relative to max(1, value)); profile
limits within 2e-4. One flat-likelihood set (sim4, tau11 almost zero, eta about 32) agrees within 5e-4. The R side uses explicit matrices for the information
and `optim` for the profile likelihood. With no sampling error the page's intervals equal ordinary least-squares intervals.

## Simulation (`PREREG.md`; confirmation run, new seed, 1,000 data sets per cell)
Predictions at x = 1 SD above the mean of effect 1. R is the share of the variance of observed effect 1 that is true variation. "Regression" is a random-effects
meta-regression of the observed effects. Monte Carlo SE of a coverage is at most 1.6 points, about 0.7 near 95%.

| k | rho | R | | eta true | eta median | regression slope, median | RMSE of m: joint / regression | median error of m: joint / regression | CI cover: here | paper | regression | PI cover: here | paper |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 5 | 0 | 0.4 |  | 0.00 | 0.07 | 0.25 | 5.88 / 1.12 | 0.91 / 0.65 | 100.0 | 22.7 | 99.1 | 98.5 | 20.4 |
| 5 | 0 | 0.8 |  | 0.00 | -0.03 | 0.09 | 8.47 / 0.88 | 0.61 / 0.48 | 98.8 | 59.7 | 97.0 | 94.9 | 49.9 |
| 5 | 0.6 | 0.4 |  | 0.60 | 0.61 | 0.55 | 6.04 / 0.92 | 0.83 / 0.53 | 100.0 | 20.1 | 99.9 | 99.2 | 17.8 |
| 5 | 0.6 | 0.8 |  | 0.60 | 0.62 | 0.59 | 13.03 / 0.78 | 0.48 / 0.40 | 99.2 | 53.2 | 97.2 | 93.9 | 44.6 |
| 5 | 0.95 | 0.4 |  | 0.95 | 0.82 | 0.69 | 5.71 / 0.93 | 0.71 / 0.57 | 99.9 | 12.9 | 99.7 | 99.9 | 12.7 |
| 5 | 0.95 | 0.8 |  | 0.95 | 0.94 | 0.86 | 4.32 / 0.49 | 0.28 / 0.26 | 99.9 | 30.3 | 99.6 | 99.0 | 27.8 |
| 10 | 0 | 0.4 |  | 0.00 | 0.01 | 0.29 | 6.56 / 0.69 | 0.70 / 0.49 | 98.1 | 40.6 | 94.2 | 92.7 | 36.3 |
| 10 | 0 | 0.8 |  | 0.00 | -0.04 | 0.07 | 2.24 / 0.55 | 0.40 / 0.36 | 96.9 | 88.2 | 95.3 | 92.7 | 75.7 |
| 10 | 0.6 | 0.4 |  | 0.60 | 0.59 | 0.52 | 3.06 / 0.58 | 0.62 / 0.38 | 99.1 | 38.2 | 95.9 | 93.5 | 33.3 |
| 10 | 0.6 | 0.8 |  | 0.60 | 0.60 | 0.57 | 2.20 / 0.43 | 0.31 / 0.27 | 94.7 | 88.8 | 93.9 | 90.8 | 73.7 |
| 10 | 0.95 | 0.4 |  | 0.95 | 0.89 | 0.68 | 3.64 / 0.53 | 0.43 / 0.35 | 99.3 | 21.3 | 97.1 | 98.4 | 20.6 |
| 10 | 0.95 | 0.8 |  | 0.95 | 0.95 | 0.86 | 0.42 / 0.30 | 0.20 / 0.19 | 97.8 | 49.5 | 95.8 | 92.2 | 44.0 |
| 20 | 0 | 0.4 |  | 0.00 | -0.05 | 0.28 | 3.36 / 0.50 | 0.53 / 0.35 | 96.7 | 67.1 | 89.2 | 91.8 | 57.4 |
| 20 | 0 | 0.8 |  | 0.00 | -0.00 | 0.10 | 0.64 / 0.36 | 0.26 / 0.23 | 95.1 | 99.2 | 93.9 | 93.4 | 88.1 |
| 20 | 0.6 | 0.4 |  | 0.60 | 0.63 | 0.53 | 4.79 / 0.38 | 0.44 / 0.24 | 98.4 | 58.2 | 95.1 | 90.4 | 50.3 |
| 20 | 0.6 | 0.8 |  | 0.60 | 0.60 | 0.58 | 0.35 / 0.30 | 0.21 / 0.19 | 94.3 | 99.1 | 93.4 | 93.3 | 87.8 |
| 20 | 0.95 | 0.4 |  | 0.95 | 0.90 | 0.65 | 1.67 / 0.43 | 0.33 / 0.32 | 98.3 | 31.5 | 89.4 | 96.3 | 29.8 |
| 20 | 0.95 | 0.8 |  | 0.95 | 0.95 | 0.85 | 0.22 / 0.21 | 0.14 / 0.15 | 96.1 | 71.4 | 91.3 | 87.9 | 62.5 |
| 40 | 0 | 0.4 |  | 0.00 | -0.02 | 0.28 | 1.61 / 0.40 | 0.35 / 0.30 | 96.9 | 86.1 | 84.5 | 92.6 | 76.0 |
| 40 | 0 | 0.8 |  | 0.00 | -0.00 | 0.10 | 0.29 / 0.27 | 0.19 / 0.18 | 94.2 | 100.0 | 91.8 | 94.2 | 92.0 |
| 40 | 0.6 | 0.4 |  | 0.60 | 0.58 | 0.51 | 1.03 / 0.26 | 0.26 / 0.18 | 97.9 | 86.8 | 94.8 | 90.7 | 75.2 |
| 40 | 0.6 | 0.8 |  | 0.60 | 0.60 | 0.58 | 0.22 / 0.20 | 0.14 / 0.13 | 95.0 | 100.0 | 94.8 | 94.2 | 92.0 |
| 40 | 0.95 | 0.4 |  | 0.95 | 0.91 | 0.64 | 0.79 / 0.38 | 0.23 / 0.31 | 96.9 | 47.6 | 73.6 | 93.8 | 45.0 |
| 40 | 0.95 | 0.8 |  | 0.95 | 0.96 | 0.86 | 0.14 / 0.15 | 0.10 / 0.10 | 96.2 | 87.5 | 89.2 | 87.5 | 76.5 |
| 7 | 0.6 | 0.4 |  | 0.60 | 0.54 | 0.49 | 5.33 / 0.65 | 0.63 / 0.41 | 99.8 | 24.4 | 99.2 | 96.5 | 22.1 |
| 7 | 0.6 | 0.8 |  | 0.60 | 0.62 | 0.57 | 2.88 / 0.57 | 0.38 / 0.33 | 96.7 | 73.3 | 96.0 | 92.2 | 61.5 |
| 10 | 0.6 | 0.05 | tau11 0.05 | 2.68 | 1.19 | 0.60 | 4.40 / 0.65 | 0.73 / 0.51 | 97.9 | 25.7 | 85.7 | 95.3 | 22.5 |
| 20 | 0.6 | 0.05 | tau11 0.05 | 2.68 | 1.40 | 0.57 | 4.27 / 0.56 | 0.65 / 0.48 | 95.0 | 34.4 | 67.1 | 94.2 | 30.2 |
| 10 | 0.6 | 0.4 | rw 0.7 taken as 0 | 0.60 | 0.99 | 0.64 | 2.52 / 0.49 | 0.47 / 0.32 | 99.9 | 4.5 | 98.9 | 95.1 | 3.8 |
| 10 | 0.6 | 0.4 | rw 0 taken as 0.7 | 0.60 | -0.28 | 0.24 | 8.64 / 0.72 | 0.97 / 0.47 | 98.0 | 43.2 | 92.4 | 95.3 | 39.9 |
| 40 | 0.6 | 0.4 | rw 0.7 taken as 0 | 0.60 | 1.00 | 0.63 | 0.54 / 0.23 | 0.41 / 0.15 | 99.2 | 1.5 | 95.3 | 70.9 | 1.1 |
| 40 | 0.6 | 0.4 | rw 0 taken as 0.7 | 0.60 | -0.35 | 0.24 | 1.40 / 0.47 | 0.99 / 0.39 | 75.1 | 68.1 | 75.4 | 87.1 | 62.7 |
| 20 | 0.6 | 0.8 | curved | - | 0.60 | 0.57 | 0.44 / 0.37 | 0.28 / 0.25 | 90.0 | 98.3 | 90.1 | 95.2 | 90.6 |
| 40 | 0.6 | 0.8 | curved | - | 0.59 | 0.56 | 0.30 / 0.26 | 0.19 / 0.17 | 90.1 | 99.9 | 89.5 | 97.4 | 96.0 |

**Against the plan's rules (24 main cells):**
- **The paper's interval fails.** Its coverage as a confidence interval was 12.9% to 100%, outside 93 to 97% in 24 of 24 cells. As a prediction interval it held 12.7% to 92.1%, too low in 24 of 24.
- **Our confidence interval holds, sometimes too well.** 94.2% to 100%; never below 93%, above 97% in 13 cells. The profile-likelihood interval was just as good (none below 93%),
  so by the plan's tie rule the page uses the shorter one (first run: median width 2.4 against 4.4).
- **Our prediction interval is not nominal everywhere.** 87.5% to 99.9%, below 93% in 10 of 24 cells. Worst with true correlation 0.95, precise studies and 20 to 40 studies.
- **The joint model has larger error than simple regression in 23 of 24 cells** (RMSE); clearly so (z > 2) in 10, clearly better in 1 (40 precise studies, correlation 0.95).
  With few studies some slopes are huge, so RMSE and mean bias are driven by a few data sets. By median absolute error the joint model was better in 3 of 24.
- **What the joint model does buy is lower bias and valid intervals.** With 20 or more studies the median slope was within 0.05 of the truth. The regression slope was off by up to 0.31,
  and its interval covered below 93% in 7 cells (down to 73.6%).
- **"Unbiased" is only partly supported.** Mean error passed the 3-SE rule in 22 of 24 cells, but with small k the Monte Carlo SE is so large that passing means little.
  With tau11 = 0.05 the median slope was 1.2 to 1.4 against a true 2.68.
- **Wrong within-study correlation is serious and more studies do not help.** With 40 studies and a true slope of 0.60: median 1.00 when a true 0.7 was taken as 0, and -0.35 when a true 0 was
  taken as 0.7. Taking it as 0 is therefore not conservative.
- **A bent relation breaks it.** Coverage 90% at 1 SD, and 47% (20 studies) or 19% (40 studies) at 2 SD.
- Up to 116 of 1,000 data sets per cell (5 studies, noisy) were refused because tau11 was estimated as practically zero; they are left out of the table.

## Limits
- An association across studies. It does not show that changing endpoint 1 causes the change in endpoint 2, and it is not surrogate validation.
- x is a true effect. For an effect observed in one new study with its own error the prediction would be different and wider.
- Refused below 4 studies, or when the between-study variance of effect 1 is below 0.01% of the sampling variance.
- Complete pairs only. The paper's use of studies with one endpoint is not available on this page.
- Normal errors and normal true effects, equal between-study SDs, and known sampling variances were simulated.
- Difference from the surrogate-validation page: that page gives the slope and R2 without an interval for the slope or a prediction at a chosen x. Open draft #1440 adds
  cut-offs ("how large must the surrogate effect be?") from a meta-regression. This panel answers the forward question for any x from the joint model.

## Changes to the plan
- The first run was stopped after a few minutes, before its results were looked at, to replace an ad hoc "very wide means unbounded" rule in the profile interval by an exact one.
- After the first full run the refusal limit for tau11 was raised from 1e-8 to 1e-4 of the sampling variance, because a unit test gave a slope of 11,700 just above the old limit.
  The confirmation run uses the new limit. A confirmation run started before that descriptive addition was stopped unread and restarted with the same seed. The addition is the median absolute error; it is descriptive and was not in the plan.

## Reproduce
`node make-datasets.cjs > datasets.json`; run `reference.R`; `node simulate.cjs 0 1000 results-sim.json`; `node simulate.cjs 1000000 1000 results-confirm.json`; `node table.cjs results-confirm.json`.
(`results-sim.json` was made with the old refusal limit.)

## Wording for the paper
"The page translates an effect on one outcome into the expected effect on a second, using the bivariate random-effects model (Rabbee 2026; van Houwelingen et al. 2002). We replaced the published
plug-in interval, which ignores estimation error and covered 13% to 100% in our simulations, by delta-method t intervals. These covered 94% to 100% for the expected effect when the within-study
correlations were correct and the relation was linear. The 95% prediction intervals covered 88% to 100%. The point estimate is less biased than ordinary meta-regression but had larger mean squared
error in 23 of 24 settings. Point estimates agree with metafor and mixmeta."

Do not claim that the method is new, or that it beats meta-regression or R.
