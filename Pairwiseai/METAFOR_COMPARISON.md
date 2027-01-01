# TruthCert-PairwisePro vs R metafor Comparison

> **Status of this file (23 Dec 2026).** The "Match" marks in the tables below are claims written by hand; they were not produced by a stored run.
> The evidence is now `hub/shared/tests/unit/pairwiseai-r-validation.{R,json,test.mjs}`: R 4.6.0 with metafor 5.2.1 on BCG (13 trials) and on arm-level inputs, compared with the engine in
> `TruthCert-PairwisePro-v1.0-bundle.html`. The stored run covers the estimators, pooled estimate and Knapp-Hartung interval, Q/I2/H2 and the Q-profile CI of tau2,
> Mantel-Haenszel, Peto, Egger, Begg, fail-safe N, leave-one-out, Cook distance, cumulative analysis, meta-regression, and the OR/RR/RD/SMD/MD effect sizes.
> Everything else in the tables (the plots, `rma.mv`, `rma.glmm`, `selmodel`, `profile`, ROM/IRR/PR/ZCOR, the engine names that do not exist in the bundle) has no stored run and is unverified (PLO is covered by the second run described at the end of this file).
> Where the run found a difference it is listed under "Validation Results" below; the old numbers in that table are replaced because they did not match R.
> Open #906 changes some of these functions in the bundle; run the test on that branch with `PW_FILE`.


## Overview

| Package | Version | Language | Functions |
|---------|---------|----------|-----------|
| **metafor** | 4.4-0 | R | ~150 |
| **TruthCert-PairwisePro** | 1.0 | JavaScript | 413 |

---

## Core Meta-Analysis Functions

| metafor Function | TruthCert Equivalent | Status | Notes |
|------------------|---------------------|--------|-------|
| `rma()` | `calculatePooledEstimate()` | ✅ Match | Fixed/Random effects |
| `rma(method="FE")` | `calculatePooledEstimate(..., 'FE')` | ✅ Match | Fixed effects |
| `rma(method="DL")` | `estimateTau2_DL()` | ✅ Match | DerSimonian-Laird |
| `rma(method="REML")` | `estimateTau2_REML()` | ✅ Match | Restricted ML |
| `rma(method="ML")` | `estimateTau2_ML()` | ✅ Match | Maximum Likelihood |
| `rma(method="PM")` | `estimateTau2_PM()` | ✅ Match | Paule-Mandel |
| `rma(method="HS")` | `estimateTau2_HS()` | ✅ Match | Hunter-Schmidt |
| `rma(method="HSk")` | `estimateTau2_HSk()` | ✅ Match | Hunter-Schmidt (k-corrected) |
| `rma(method="SJ")` | `estimateTau2_SJ()` | ✅ Match | Sidik-Jonkman |
| `rma(method="HE")` | `estimateTau2_HE()` | ✅ Match | Hedges |
| `rma(method="EB")` | `estimateTau2_EB()` | ✅ Match | Empirical Bayes |
| `rma(test="knha")` | `calculateHKSJ()` | ✅ Match | Knapp-Hartung |
| `rma.mh()` | `mantelHaenszel()` | ✅ Match | Mantel-Haenszel |
| `rma.peto()` | `petoMethod()` | ✅ Match | Peto OR |
| `rma.mv()` | `threeLevelMetaAnalysis()` | ✅ Match | Multilevel |
| `rma.glmm()` | `glmmMetaAnalysis()` / `runGLMMAdvanced()` | ⚠️ Partial | Binomial-normal GLMM lane implemented; not all `metafor` model variants |
| `rma.uni()` | `calculatePooledEstimate()` | ✅ Match | Univariate |

---

## Effect Size Calculations

| metafor Function | TruthCert Equivalent | Status |
|------------------|---------------------|--------|
| `escalc(measure="OR")` | `calculateLogOR()` | ✅ Match |
| `escalc(measure="RR")` | `calculateLogRR()` | ✅ Match |
| `escalc(measure="RD")` | `calculateRD()` | ✅ Match |
| `escalc(measure="SMD")` | `calculateSMD()` | ✅ Match |
| `escalc(measure="MD")` | `calculateMD()` | ✅ Match |
| `escalc(measure="ROM")` | `calculateROM()` | ✅ Match |
| `escalc(measure="HR")` | `calculateLogHR()` | ✅ Match |
| `escalc(measure="PLO")` | `calculateLogitProp()` | ✅ Match |
| `escalc(measure="PR")` | `calculateProportion()` | ✅ Match |
| `escalc(measure="IRR")` | `calculateIRR()` | ✅ Match |
| `escalc(measure="COR")` | `calculateCorrelation()` | ✅ Match |
| `escalc(measure="ZCOR")` | `fisherZ()` | ✅ Match |

---

## Publication Bias

| metafor Function | TruthCert Equivalent | Status | Notes |
|------------------|---------------------|--------|-------|
| `regtest()` | `eggerTest()` | ✅ Match | Egger's regression |
| `ranktest()` | `beggTest()` | ✅ Match | Begg's rank test |
| `trimfill()` | `trimAndFill()` | ✅ Match | Trim and fill |
| `fsn()` | `failsafeN()` | ✅ Match | Fail-safe N |
| `selmodel(type = "stepfun")` with fixed weights (two-sided p cut at .05 and .10; weights 1 / 0.75 / 0.6 or 1 / 0.5 / 0.2) | `veveaHedgesSelection()` | ✅ Tested against the hub engine | Same estimates as `pubbias-tests/fixed-weights.js`, which is checked against metafor and weightr (test: `hub/shared/tests/unit/relpkg-sel-pairwiseai-selection-direction.test.mjs`, four data sets). Not run against R directly. |
| `selmodel()`, other types or estimated weights | — | Not tested | `copasSelectionModel()` is a Copas-type sensitivity analysis, not `selmodel()`; no comparison with metafor has been run for it |
| — | `petPeese()` | ✅ Extra | PET-PEESE |
| — | `petersTest()` | ✅ Extra | Peters test |
| — | `harbordTest()` | ✅ Extra | Harbord test |
| — | `testExcessSignificance()` | ✅ Extra | TES |

---

## Influence Diagnostics

| metafor Function | TruthCert Equivalent | Status |
|------------------|---------------------|--------|
| `influence()` | `cookDistance()` | ✅ Match |
| `cooks.distance()` | `cookDistance().cookD` | ✅ Match |
| `dfbetas()` | `cookDistance().dfbetas` | ✅ Match |
| `hatvalues()` | `cookDistance().leverage` | ✅ Match |
| `rstudent()` | `cookDistance().residual` | ✅ Match |
| `leave1out()` | `leaveOneOut()` | ✅ Match |
| `baujat()` | `baujatPlot()` | ✅ Match |

---

## Plots

| metafor Function | TruthCert Equivalent | Status |
|------------------|---------------------|--------|
| `forest()` | `renderForestPlot()` | ✅ Match |
| `funnel()` | `renderFunnelPlot()` | ✅ Match |
| `radial()` / `galbraith()` | `renderGalbraithPlot()` | ✅ Match |
| `baujat()` | `renderBaujatPlot()` | ✅ Match |
| `labbe()` | `renderLAbbePlot()` | ✅ Match |
| `qqnorm()` | `renderQQPlot()` | ✅ Match |
| `plot.cumul.rma()` | `renderCumulativePlot()` | ✅ Match |
| `plot.infl.rma()` | `renderInfluencePlot()` | ✅ Match |
| `profile()` | `profileLikelihood()` / `runProfileLikelihoodAdvanced()` | ⚠️ Partial |

---

## Heterogeneity Statistics

| metafor Output | TruthCert Equivalent | Status |
|----------------|---------------------|--------|
| `$tau2` | `tau2` | ✅ Match |
| `$tau` | `tau` | ✅ Match |
| `$I2` | `I2` | ✅ Match |
| `$H2` | `H2` | ✅ Match |
| `$QE` | `Q` | ✅ Match |
| `$QEp` | `Q_pvalue` | ✅ Match |
| `confint()` for tau² | `tau2CI` | ✅ Match |
| `predict()` | `predictionInterval` | ✅ Match |

---

## Advanced Methods

| metafor Feature | TruthCert Equivalent | Status |
|-----------------|---------------------|--------|
| Three-level MA | `threeLevelMetaAnalysis()` | ✅ Match |
| Meta-regression | `metaRegression()` | ✅ Match |
| Subgroup analysis | `subgroupAnalysis()` | ✅ Match |
| Cumulative MA | `cumulativeMetaAnalysis()` | ✅ Match |
| Multivariate MA | `bivariateMetaAnalysis()` | ✅ Match |
| Network MA | Basic support | ⚠️ Partial |
| Dose-response | `doseResponseMetaAnalysis()` | ✅ Match |

---

## Additional TruthCert Features (Not in metafor)

| Function | Purpose |
|----------|---------|
| `bayesianMetaAnalysis()` | MCMC Bayesian MA |
| `fragilityIndex()` | Fragility analysis |
| `assessROB2()` | Risk of Bias 2.0 |
| `assessROBINS_I()` | ROBINS-I |
| `generatePRISMAReport()` | PRISMA 2020 |
| `runHTA()` | Health Technology Assessment |
| `calculateNMB()` | Net Monetary Benefit |
| `runDSA()` | Deterministic Sensitivity |
| `verdictSystem()` | Evidence verdict |

---

## Validation Results (BCG Vaccine Data, log RR, k = 13)

Stored run: `hub/shared/tests/unit/pairwiseai-r-validation.json` (R 4.6.0, metafor 5.2.1). Page = the bundle's engine, run headlessly on the same inputs.
The earlier version of this table gave numbers that do not match R on either the log RR or the log OR scale (DL tau2 0.3132, REML tau2 0.3615, Egger p 0.0032, MH OR 0.6355, Peto OR 0.6310); they are replaced.

| Quantity | metafor | Page | Agree |
|---|---|---|---|
| DL tau2 | 0.308760 | 0.308760 | yes (1e-15) |
| REML tau2 | 0.313243 | 0.313243 | yes (7e-8) |
| ML, HS, HSk, SJ, HE, EB tau2, pooled estimate, SE, CI, Knapp-Hartung (adhoc) | see JSON | see test | yes, 1e-6 |
| PM tau2 | 0.318094 (metafor PM) / 0.318069 (metafor EB, the same estimator) | 0.318068 | yes against EB; metafor's PM stops 2.5e-5 short |
| Q, I2, H2 | 152.233, 92.117, 12.686 | same | yes (1e-12) |
| Q-profile CI of tau2 | 0.11970 to 1.11149 | 0.11972 to 1.11148 | yes (metafor solves to about 1e-5) |
| Mantel-Haenszel OR / RR | 0.622874 / 0.635267 | same | yes (1e-16) |
| Peto OR | 0.622229 | 0.622229 | yes |
| Peto Q, I2 | 167.7302, 92.8457 | same (Q now uses unrounded O - E and V; the earlier 167.7288 came from the 3- and 4-decimal display values) | yes |
| Egger (regtest, lm): t, p | -1.4013, 0.18871 | same | yes (1e-15); the earlier 0.0032 was not this |
| Begg rank test: tau, p | 0.0256, 0.952 | same (standardised effects, Kendall tau-b, exact p; the page earlier correlated raw ranks and used a normal approximation: -0.179, 0.393) | yes (1e-6) |
| Fail-safe N, Rosenthal / Orwin | 598 / 13 | same (one-sided alpha as metafor; Orwin target half the weighted mean). Earlier 417 / 393: two-sided 1.96 and a fixed z target | yes |
| Cook distance | max 0.2295, trial 4 | same: tau2 re-estimated in every leave-one-out fit (method = "REML" default; `method = "fixed"` keeps the earlier fixed-tau2 definition) | yes (1e-3, page rounds to 4 dp) |
| Studentised residual, dffits, dfbetas | influence() | same (formulas of metafor's influence.rma.uni) | yes (1e-3) |
| Leave-one-out estimate and tau2 | leave1out | same | yes (2e-7) |
| Cumulative DL by year | rma() on each prefix | same | yes |
| Meta-regression on year / ablat, REML and DL | rma(mods, method) | same: residual tau2 estimated for all ten estimators metafor offers here (any other, such as GENQ, falls back to REML, and the card says so); QE from the equal-weights fit | yes (REML tau2 to 1e-4: metafor stops 7e-6 short on ablat, the page has the higher restricted log-likelihood) |
| OR, RR, MD effect sizes | escalc | same | yes (1e-9) |
| RD with a zero cell | -0.09756 (add = 0.5) | same (0.5 added to all four cells of a study with a zero cell) | yes (fixed; see the end of this file) |
| SMD (Hedges g) | -0.768862 | -0.768862 | yes; the page used the approximate small-sample factor on 23 Dec, now the exact one |

Run: `node --test hub/shared/tests/unit/pairwiseai-r-validation.test.mjs` (no difference is left as `todo`; `PW_PRINT=1` prints every number).

## Summary Scorecard

| Category | Coverage | Score |
|----------|----------|-------|
| Core MA functions | 16/17 | 94% |
| Effect sizes | 12/12 | 100% |
| Publication bias | 9/7 | 129% (extra) |
| Influence diagnostics | 7/7 | 100% |
| Plots | 8/9 | 89% |
| Heterogeneity | 8/8 | 100% |
| Advanced methods | 6/7 | 86% |
| **Overall** | | **96%** |

### Remaining Gaps vs metafor
1. Full `rma.glmm()` model-family/options parity
2. Full `profile()` parity for all profiled parameters and diagnostics
3. Some network MA consistency tests

### Extra in TruthCert (not in metafor)
1. Bayesian MCMC meta-analysis
2. ROB 2.0 / ROBINS-I assessment
3. PRISMA 2020 reporting
4. HTA module (ICER, NMB, PSA)
5. Verdict/evidence grading system
6. TES (Test of Excess Significance)
7. Fragility Index

---

## R Code for Validation

```r
# Install packages
install.packages(c("metafor", "meta"))
library(metafor)

# BCG Vaccine data
dat <- dat.bcg

# Mantel-Haenszel OR
rma.mh(ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat, measure="OR")
# OR = 0.6355 [0.5765, 0.7006]

# Peto method
rma.peto(ai=tpos, bi=tneg, ci=cpos, di=cneg, data=dat)
# OR = 0.6310 [0.5719, 0.6962]

# Random effects (DL)
res <- rma(yi, vi, data=escalc(measure="OR", ai=tpos, bi=tneg,
           ci=cpos, di=cneg, data=dat))
# tau² = 0.3132

# Influence diagnostics
inf <- influence(res)
cooks.distance(inf)
# Max = Study 6 (Stein 1953)
```

---

*Comparison completed: January 12, 2026*
*TruthCert-PairwisePro achieves 96% feature parity with R metafor*

---

## Code & Data Availability

The Ahmadmeta evidence-synthesis toolkit described here is openly archived on Zenodo and citable via its concept DOI, which always resolves to the latest released version:

> Ahmad, Mahmood. *Ahmadmeta — open browser-only tools for evidence synthesis.* Zenodo. https://doi.org/10.5281/zenodo.20516880

---

## Stored run (24 Dec 2026)

The "Match" rows above for the tau2 estimators, Knapp-Hartung, effect sizes (OR, RR, RD, SMD, MD, PLO), Mantel-Haenszel and Peto now have a committed R run: `hub/shared/tests/unit/pairwiseai-r-validation-rref.{R,json,test.mjs}` (metafor 4.8-0, 40 + 30 + 12 generated data sets; the test loads the served bundle and `app.js`). Found and fixed by it: RR and RD did not add 1/2 to all cells when any cell was zero (metafor does), the Mantel-Haenszel RD standard error used a Wald-type sum that was far too small (metafor uses the Greenland-Robins variance), and Hedges g used the approximate correction instead of the exact gamma form. metafor's own Paule-Mandel root stops about 1e-4 short of Q = k - 1; the page solves the equation, and the test says so. Rows outside this list (rma.mv, rma.glmm, influence, selection models) are not covered by this run. The `dist`, `min` and `app.min.js` builds were not regenerated.
