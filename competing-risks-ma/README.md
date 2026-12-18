# Competing-risks meta-analysis (`competing-risks-ma`)

Two-stage synthesis of an outcome that competing events (for example death) can prevent. Bundle B5 (time-to-event
and IPD synthesis); it can serve as a section of that bundle.

## Method

Stage 1, inside each study, from individual records (`study, time, event, arm`; event 0 = censored, 1 = event of
interest, 2 or any other positive code = competing event; arm 1 is compared with arm 0; time > 0):

| Estimand | Estimator | R reference |
|---|---|---|
| CIF difference at horizon t | Aalen-Johansen cumulative incidence per arm with the variance used by `cmprsk::cuminc`; F1 - F0, variance v1 + v0 | `cuminc` + `timepoints` |
| CIF ratio at t (log scale) | log(F1 / F0), delta-method variance v1/F1^2 + v0/F0^2 | as above |
| Cause-specific HR (log scale) | Cox model for the event of interest, competing events censored, Efron ties, model-based SE | `survival::coxph` |
| Subdistribution HR (log scale) | Fine & Gray (1999): censoring-KM weights G(t-)/G(T_j-) for earlier competing-event subjects, Breslow ties, sandwich SE including the censoring (psi) term | `cmprsk::crr` (one censoring group) |

For contrast only, each arm also shows 1 - Kaplan-Meier for the event of interest with competing events treated as
censoring, which overestimates the cumulative incidence whenever competing events occur.

Stage 2 pools one estimand: REML random effects (default) or inverse-variance fixed effect, HKSJ interval
(as `metafor::rma(test = "knha")`, with a note when it is narrower than the Wald interval) and a prediction interval
mu +/- qt(0.975, k - 1) sqrt(tau2 + se^2), undefined for k < 2. Ratio estimands are pooled on the log scale.

Aggregate input is accepted too: per-study estimate + SE on a stated scale, or per-arm CIF at t + SE.

Refusals (by study name, with the reason): horizon beyond the shorter arm's last follow-up (CIF estimands); zero
variance (no events of interest by t in either arm, RD); a zero CIF in one arm (log ratio; no continuity correction);
no events of interest, or all of them in one arm (csHR and sHR: the estimate is infinite).

References: Fine JP, Gray RJ (1999) JASA 94:496-509. Gray RJ, R package `cmprsk` (estimator definitions read from the
CRAN sources; no code copied). Burke DL, Ensor J, Riley RD (2017) Stat Med 36:855-875 (two-stage IPD meta-analysis).
Cochrane Handbook v6.5 (prediction interval). Bonofiglio et al. (2016, Res Synth Methods 7:282-293) propose CIF
ratios from aggregated data under constant cause-specific hazards; the full text is closed access and could not be
read, so that parametric method is **not** implemented.

## Validation (pre-registered: `VALIDATION_PROTOCOL.md`, commit a5cec438; amendments A1-A3)

Reference: R 4.6.0, cmprsk 2.2.12, survival 3.8.6, metafor 5.0.1. Corpus: `survival::mgus2` (5 diagnosis-period
"studies", arm = sex), `survival::pbc` randomised patients by stage (death, and transplant as a sparse event), and
seeded synthetic sets (no competing events, all events competing, heavy ties, a separated study, 30 random
meta-analyses with k = 2-8). 37 sets, 152 studies with events of interest in both arms.

`node --test "competing-risks-ma/tests/*.test.cjs"`: **5,413 / 5,517 checks pass**; the other **104 are all classed
"R default convergence"** (protocol A1/A3): `crr` (gtol 1e-6) and `rma` (threshold 1e-5) stop before the root, and
the exact references for the same quantities (crr's score at the app estimate; tight refits) pass. By kind:

| Kind | Pass / checks |
|---|---|
| per-arm CIF, cuminc variance, 1 - KM (abs 1e-10) | 1000 / 1000 |
| per-study csHR coef/SE (1e-6), sHR SE (1e-5) | 598 / 598 |
| per-study sHR root: crr score at app estimate < 1e-8, crr SE at it (1e-8) | 304 / 304 |
| per-study sHR vs crr gtol 1e-12 | 298 / 298 |
| pooled vs metafor defaults (FE, REML, HKSJ, t-PI, study sets) | 1779 / 1779 |
| pooled vs tight metafor | 1043 / 1043 |
| pooled sHR vs metafor on (app b, crr SE at app b) | 360 / 360 |
| refusals (beyond follow-up, no events, separation, k = 1 PI) | 21 / 21 |
| R limitation: no cause-1 events, cuminc gives NA, app gives CIF 0 | 10 / 10 |
| R default convergence (classified, not counted as pass) | 0 / 104 |

Planted defects (`planted-defects.test.cjs`): **7 / 7 detected** (PI with qnorm, CIF variance without tie
correction, Fine-Gray risk set without competing subjects, CIF as 1 - KM, Breslow for Efron, sHR SE without the psi
term, separation check removed).

## Where it is better than the R pipeline (each with a test)

| Claim | Test |
|---|---|
| A study with every event of interest in one arm: `crr` returns log sHR -11.36 (SE 0.27, `converged = FALSE`); pooled as-is it moves the pooled log sHR from 0.35 to -2.58 with tau2 34. The app refuses the study by name. | `tests/beats-r-separation.test.cjs` |
| Prediction interval with t(k-1); `predict()` on a default `rma()` fit is z-based and equals the CI in all 76 of 186 corpus fits with tau2 = 0. | `tests/beats-r-prediction-interval.test.cjs` |
| A zero CIF in one arm on the log-ratio scale: R gives -Inf / NaN and `rma()` drops the study with a generic warning; the app names the study and the reason. | `tests/beats-r-zero-cif.test.cjs` |
| 1 - KM reported beside the CIF (higher in 314 of 340 arm-horizons, equal without competing events); `cuminc` reports only the CIF. | `tests/beats-r-one-minus-km.test.cjs` |
| Precision only: the app's log sHR solves crr's estimating equation (score < 1e-13); crr's own estimate is up to 1.9e-5 (default) / 1.1e-7 (gtol 1e-12) from that root. Practically negligible. | `tests/beats-r-crr-root.test.cjs` |

## What it does not do (R does some of these)

One binary covariate (arm) only; no adjustment covariates, time-varying effects, censoring groups (`crr`'s
`cengroup`), Gray's test, left truncation, or one-stage / multi-state models. No parametric aggregate-data method
(Bonofiglio et al.). The CIF variance is cuminc's estimator; survival's `survfit` multi-state variance (infinitesimal
jackknife) differs and is not offered. The RD/RR at a single horizon depends on that horizon; choose it before
looking at results. The parity corpus uses re-grouped single cohorts (mgus2, pbc) as "studies", not a real
multi-trial meta-analysis.

## Regenerating the oracle

```
cd competing-risks-ma/tests
Rscript oracle.R fixtures/oracle.json          # needs cmprsk, survival, metafor, jsonlite
node export-app-shr.cjs                       # app estimates for the root check (A3)
Rscript oracle-root.R                          # writes fixtures/oracle-root.json
```

`example-data.js` (the page's built-in examples) holds the mgus2, pbc and separated-study sets copied from
`fixtures/oracle.json`.

Browser tests: `tests/playwright/competing-risks-ma.spec.mjs` with `competing-risks-ma.config.mjs` (chromium,
firefox, webkit). On 4 Dec 2026, on the shared pc2 machine, each engine passed 3 / 3. Chromium and Firefox each
needed one rerun: on the first run, test 1 timed out (Chromium while launching the browser, Firefox on a click).

Hub listing is pending (integration PR).
