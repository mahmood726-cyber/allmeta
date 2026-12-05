# Ratio-measure display scale in `pairwise-pro-v2_2_evalue (5).html`

Branch `fix/v22-effect-scale` (from `fix/pairwise-pro-qt`, PR #812). Suspected by the qt lane: on demo 1 (OR, k = 2)
v2_2 seemed to show the prediction interval as -0.98 to 0.73 while `-optimized` showed 0.374 to 2.079.

## Finding: confirmed defect (display only; the engine is correct)

Run on the page (Chromium, demo 1 "SGLT2i - CV Death in HFpEF", REML, port 8116): v2_2, -optimized and -dist compute
the same log-scale results (theta = -0.125924, CI [-0.258227, 0.006379], PI [-0.983627, 0.731779]), but in v2_2 the
page's live `formatEffect(theta, 'OR')` returns `"-0.13"`; in -optimized and -dist it returns `"0.882"`.

**Root cause.** v2_2 declares `formatEffect` twice in the same top-level script:

- line 14473: the real formatter (`case 'OR': case 'RR': case 'HR': default: return Math.exp(value).toFixed(3)`,
  plus logit/arcsine back-transforms for proportions and a null/NaN guard) -- identical to the one in -optimized;
- line 19366: a helper added with the report writer (`if RD ... ; return value.toFixed(2)`), which has **no callers**
  (every one of the 23 `formatEffect(` calls is above it, and the report writer back-transforms with `Math.exp` itself).

Function declarations hoist and the later one replaces the earlier one for every caller, so all 23 calls ran the
helper. No other build has a second declaration (app.js, app.min.js, -bundle, -dist, -min, -optimized: 1 each).

**What was on the wrong scale in v2_2** (every quantity shown through `formatEffect`, for OR, RR and HR; also wrong
precision for RD/MD/SMD and no back-transform for PLO/PAS/PFT/PR proportions):

| Panel (render function) | Quantity |
|---|---|
| Analysis (`renderAnalysisPanel`) | standard, NOMA and conformal 95% PI; per-study estimate and 95% CI rows |
| Heterogeneity (`renderHeterogeneityPanel`) | PI table (standard, NOMA, conformal) |
| Bias (`renderBiasPanel`) | optimism apparent/corrected effect; leave-one-out range and table; subgroup estimates and CIs |
| Clinical (`renderClinicalPanel`) | pooled estimate, 95% CI, 95% PI stat cards |

**Not affected:** the summary stat cards at the top of the results (they format with `Math.exp` directly: v2_2 shows
"0.882 OR", "0.772 - 1.006"), the report text / downloads (`generateResultsSection` back-transforms itself). The R
code and JSON exports do not call `formatEffect`, so this defect does not reach them (their own scale handling was
not re-audited here). The underlying `AppState.results` is identical to
-optimized, so no statistic was computed wrong.

## Reference (R 4.6.0, metafor 5.2.1; `tests/v22_scale_oracle.R` -> `tests/v22_scale_r.json`)

Natural scale, PI = exp(mu +/- qt(.975, k-1) * sqrt(tau2 + se^2)):

| Dataset | Method | Estimate | 95% CI | 95% PI |
|---|---|---|---|---|
| demo 1 (OR, k = 2) | REML / DL / PM | 0.8817 | 0.7724 - 1.0064 | 0.3740 - 2.0788 |
| dat.bcg (RR, k = 13) | REML | 0.4894 | 0.3441 - 0.6962 | 0.1360 - 1.7617 |
| dat.bcg (RR, k = 13) | DL | 0.4896 | 0.3449 - 0.6950 | 0.1373 - 1.7466 |
| dat.bcg (RR, k = 13) | PM | 0.4892 | 0.3432 - 0.6974 | 0.1346 - 1.7781 |

-optimized and -dist display demo 1 as 0.882, 0.772 - 1.006, PI 0.374 - 2.079 (matches R). Pre-fix v2_2 displayed the
PI as -0.98 - 0.73 = log(0.374) - log(2.079).

Note: `predict(rma(..., test = "knha"), transf = exp)` gives a narrower demo-1 PI (0.8127 - 0.9566) because it also
replaces se with the Knapp-Hartung se; the pages use the z-fit se with the t(k-1) quantile (the formula above), so the
fixture records both and the tests compare with the formula.

## Tests

- `tests/test_effect_scale.py` + `tests/scale_harness.cjs`: each build's LIVE `formatEffect` (last declaration, as
  hoisted) on R's log values; 330 checks per build (6 fits x 2 measures (own + HR) x (estimate, CI, PI, per-study
  estimate and CI)), tolerance 1e-3 on the displayed string. Pre-fix: v2_2 330/330 wrong (first: demo 1 REML OR shown
  "-0.13", R 0.881682); the other six builds 330/330 correct. Also asserts a single declaration per build.
- Planted defects (in memory, harness `PLANT=`): S1 remove the back-transform, S2 re-append the shadowing helper
  (the original defect), S3 sign-flip the back-transform; each on -optimized and v2_2.
- `tests/playwright/pairwise-v22-scale.spec.mjs`: rendered Analysis/Heterogeneity/Clinical panels, demo 1 (OR) and
  dat.bcg (RR, through the page's own demo loader), REML, against R within 1e-3.

## Fix

Delete the uncalled shadowing helper at line 19366 of v2_2, so the single real `formatEffect` is live.
