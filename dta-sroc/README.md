# DTA-SROC Diagnostic Test Accuracy

Interactive diagnostic test accuracy app. Paste 2×2 study-level cell counts (TP, FP, FN, TN); the app computes pooled sensitivity and specificity, fits a Moses SROC curve, detects threshold effects via Spearman correlation, and applies continuity correction only when a zero cell is present.

Rows are parsed from the right so labels can contain commas. If the label ends in a numeric token, the app shows a warning identifying the columns it read and includes that warning in results JSON. This includes scientific notation (such as `85e0`) and trailing decimals (`85.`). Ambiguous rows remain accepted; correct unintended extra columns before interpreting results.

## Tests

```
cd dta-sroc
pytest tests/ -q
```

The R fixture test (`tests/test_against_mada.py`) compares stored Moses OLS coefficients with R `lm(D ~ S)` and separately checks stored bivariate values against mada `reitsma()`. It does not execute the JavaScript app. Note: mada parameterises on logit(FPR).

## Univariate pooling of DOR and likelihood ratios

The panel "Pooled diagnostic odds ratio and likelihood ratios" (`uni-panel.js`) is the analysis of `mada::madauni()`: DerSimonian-Laird or Mantel-Haenszel pooling of the diagnostic odds ratio, LR+ and LR-, with mada's continuity-correction rules. Its numbers are checked against metafor (`rma(method = "DL")` with `confint()`, and `rma.mh()`) on 348 cases; where mada 0.5.12 prints something else (Q and I² from random-effects weights, a τ² interval that adds the estimate twice, Mantel-Haenszel variances with slips) the panel shows the standard value and quotes mada's. Reference: `validate/madauni-reference.R` and `.json`; test: `hub/shared/tests/unit/dta-madauni-r.test.mjs`.

## Lehmann model, crosshair and forest plots

The panel "Lehmann model, crosshair and forest plots" (`phm-panel.js`) covers `mada::phm()` (the proportional hazards summary ROC model of Holling, Böhning and Böhning 2012, with or without between-study variance), its summary (θ, τ², AUC and partial AUC with intervals, goodness of fit), `plot.phm()`, `crosshair()`, `forest.madad()` (sensitivity and specificity, DOR, LR+, LR-) and the descriptive table of `madad()` with all nine interval methods of `binomCI` and the two tests of equality. It reads the studies of the page and never changes the page's bivariate results.

The reference is `validate/phm-reference.json`, written by `validate/phm-reference.R` (mada 0.5.12, R 4.5.1) and `validate/phm-reference-build.mjs`: 57 data sets (the six examples of mada with subsets, 30 simulated, 4 hand-made), every continuity-correction rule, both models. `hub/shared/tests/unit/dta-phm-r.test.mjs` compares the page with it and `hub/shared/tests/dta-sroc-lehmann.spec.mjs` checks what a user sees.

- `madad()`: 798 calls, 128,442 values, largest relative difference 1.6e-13.
- Homogeneity model: 149 fits, θ and its variance equal R (iteration run to 1e-14) to 4.7e-14.
- Heterogeneity model where R's iteration settles on τ² > 0: 95 fits, 5.5e-10.
- All 284 fits against a direct maximisation of the same log-likelihood in R (`nlminb`, several starts, τ² ≥ 0): log-likelihood within 5.2e-13, θ within 1.3e-8. The page is never below `mada::phm()`.

Where the page differs from mada 0.5.12 on purpose (each is asserted in the unit test):

- `phm()` solves its two estimating equations by a fixed-point iteration (100 steps, tolerance 1e-8). The equations are the score equations of the log-likelihood it reports. With heterogeneity the iteration never settles for 36 of the 171 reference fits, also not in 100,000 steps (R warns "Reached maximum number of iterations!" and returns the last step), and for 7 it settles on a negative τ². The page maximises the log-likelihood directly with τ² ≥ 0; in those 7 fits its log-likelihood is higher by up to 19.3 and θ differs by up to 296%. When τ² is 0 the panel says so and the result equals the homogeneity fit.
- A zero cell without continuity correction makes `phm()` stop with "missing value where TRUE/FALSE needed" (20 reference fits), or return a negative variance when only false negatives are zero. The page refuses and names the study and the reason.
- `summary.phm()` labels the goodness-of-fit test "df = 1" or "df = 2" (the number of parameters) while the p-value uses k − (number of parameters); the page prints the degrees of freedom used. With heterogeneity and two studies R prints p = 0 on 0 degrees of freedom; the page needs three studies for that model.
- The interval of the AUC can leave [0, 1] in R (44 reference summaries) because the θ interval is not cut at 0. The page cuts θ at 0.
- `plot.phm()` always draws a 95% band whatever level is asked for; the page draws the level chosen.
- R's two log-likelihoods (with and without heterogeneity) are on different scales, so AIC and BIC of the two models cannot be compared. The page also gives both on a common scale.

mada is licensed GPL-2; the panel is an independent implementation written from the published model and checked against the package's output.
