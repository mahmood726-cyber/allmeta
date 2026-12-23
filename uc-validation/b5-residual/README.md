# B5 residual: survival pages against real R (23 Dec 2026)

R 4.6.0; survival 3.8.6, survRM2 1.0.5, metafor 5.2.1, IPDfromKM 0.1.10, netmeta 3.6.1, mvmeta 1.0.3. Each page's own code is run headlessly in node
(`page_dom.cjs` is a small stand-in for the browser DOM; no statistics are computed in it), then R computes the same quantity from the same inputs.
Disagreements are reported, not tuned. `bash run_all.sh` repeats everything; numbers are in `out/b5_residual_claims.csv` and `.json` (301 rows: page value, R value, tolerance, agree).

| part | page | R package | claims | agree |
|---|---|---|---|---|
| IPD-Meta-Pro survival (RMST, Cox, log-rank, Gehan-Wilcoxon, landmark Cox, stratified RMST) | `IPD-Meta-Pro/ipd-meta-pro.html` | survRM2, survival, metafor; Gehan-Wilcoxon is an independent R implementation, not a package | 38 | 38 |
| rmst-ma, two reconstructed trials (REML, DL, PM, FE, prediction interval) | `rmst-ma` | metafor (prediction interval from metafor's mu, tau2, se and qt(.975, k-1)) | 31 | 29 (see below) |
| chain: IPD-Meta-Pro rows into rmst-ma | both | metafor on survRM2 rows | 2 | 2 |
| registry-survival | `registry-survival` | survival (survfit), survRM2 | 39 | 34 (see below) |
| nma-survival-nph (FE, DL, REML; a three-arm study) | `nma-survival-nph` | netmeta; metafor rma.mv for REML with a multi-arm study | 112 | 112 |
| surrogate-validation (regression summary, bivariate REML/ML) | `surrogate-validation` | metafor, stats lm, mvmeta; moment-corrected R2 is the page's printed formula re-coded (no package) | 79 | 79 |

Inputs. Two trials of reconstructed curves: `radiation` (IPDfromKM's Radiationdata, as stored in `km-reconstructor/tests/fixtures/b5-two-arm.json`) and `sim3` (a SIMULATED trial from the same fixture file), rebuilt by the page's Guyot engine; R's own IPDfromKM reconstruction of both gives identical RMST, Cox and log-rank values. registry-survival: its own Tier A example, the engine test trial, and the radiotherapy curve entered as registry-style anchors. nma-survival-nph: its own example and a synthetic four-treatment, three-interval network with one three-arm study (numbers written for this check). surrogate-validation: its own examples and two real datasets from mvmeta (berkey98, hyp).

## Disagreements and findings (reported, not tuned)
1. registry-survival, five rows: the median the page shows is interpolated inside the Kaplan-Meier step; `survival::survfit` reports the first time the curve is at or below one half. They differ by 0.06 to 0.80 time units in these runs. Not an error in either, but "median" means two things. Every other registry-survival number (N, events, RMST, RMST difference) equals R to 1e-9; the interpolated median equals an independent R interpolation exactly.
2. rmst-ma, Paule-Mandel prediction interval, two rows: page and metafor differ by 9e-6 because metafor's PM stops at its root-finding tolerance (tau2 5.6e-7 below the exact value); for k = 2 the exact value has a closed form and the page equals it to 1e-12 (claim "PM tau2 vs closed form for k = 2").
3. IPD-Meta-Pro, `buildValidatedSurvivalFeatureBundle`: the per-study RMST difference never reaches the bundle (`rmst_diff` absent) because the code reads `compareRMST().seDiff`, but the returned field is `.se`. The direct `compareRMST` and the user-facing `ipdStratifiedRMST` (RMST Analysis button) are correct and equal R. In the same function `schoenfeld_p` is never produced because `testPHAssumption` lives on `AdvancedSurvival`, not `SurvivalAnalysis`. `tests/test_b5_residual.py` carries a strict xfail for the first.

## Not validated here
Daniels-Hughes Bayesian panel of surrogate-validation (no R reference run); the simplified PH screen and the cure model of IPD-Meta-Pro (the PH screen is labelled by the page as not Schoenfeld; the cure model was not run against R); the pages' in-browser "Verify in R (WebR)" buttons (no internet); browser rendering (headless node only); the time unit of the radiotherapy curve (not stated in the repository). netmeta here is 3.6.1; the repository's stored oracle was made with 3.7.0.
