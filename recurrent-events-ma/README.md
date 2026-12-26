# Recurrent-events meta-analysis

Pools rate ratios for events that can happen more than once to the same patient (hospital readmissions, COPD
exacerbations, infections, relapses) from aggregate data: per study and arm, the total number of events, the total
person-time and, optionally, the number of patients plus a negative-binomial dispersion or a reported
negative-binomial rate ratio with its 95% CI. Engine: `shared/recurrent-events-ma.js`; page: `index.html`.
Bundle B5 (time-to-event and IPD synthesis); it can be a section of that bundle.

## Methods

| Analysis | What it is | Reference |
|---|---|---|
| Two-stage, Poisson variance | log IRR per study, variance 1/eT + 1/eC; REML tau^2 (metafor's Fisher scoring), Wald CI | Cochrane Handbook v6.5, 6.7.1; metafor `escalc("IRR")` + `rma()` |
| Two-stage, overdispersion-corrected | variance 1/eT + phi/nT + 1/eC + phi/nC, or the variance implied by a reported NB CI | Keene et al. 2007, Pharm Stat 6:89-97; Zhu & Lakkis 2014, Stat Med 33:376-387 |
| One-stage Poisson-normal GLMM | eT given eT + eC is Binomial with logit p = theta_i + log(tT/tC), theta_i ~ N(mu, tau^2); ML with 40-point adaptive Gauss-Hermite quadrature (a 400-panel trapezoid rule over the adaptive mode when tau > 0.7); refused when every study has one event and the same follow-up ratio (not identifiable) | Stijnen, Hamza & Ozdemir 2010, Stat Med 29:3046-3067; Bagos & Nikolopoulos 2009, Int J Biostat 5:21; metafor `rma.glmm(measure="IRR", model="CM.EL")` |

Every analysis reports a 95% prediction interval mu +/- qt(.975, k-1) * sqrt(tau^2 + se^2) (undefined for k < 2).
0.5 is added to both counts of a study only when one arm has zero events; a study with zero events in both arms is
removed and named.

**Why the Poisson SE is too small for recurrent events.** The Poisson variance assumes every event is independent.
Recurrent events cluster in patients: a few frail patients contribute many of them, so an arm's total count varies
like mu + phi * mu^2 per patient instead of mu. The variance of the log rate in an arm with E events and n patients is
then about 1/E + phi/n, and when phi > 0 the information is limited by the number of patients rather than the
number of events. On the three open patient-level data sets used here the Poisson SE was below the patient-level
negative-binomial SE in every stratum, by up to 47%; the corrected SE was within 5.2% (see Validation).
With unequal follow-up the exact term is phi * sum(t_i^2) / T^2 >= phi / n, so the corrected SE is still a lower
bound.

## Input

`label, events_T, time_T, n_T, events_C, time_C, n_C [, phi [, rr, lower, upper]]`, one study per line; NA or blank
where optional. phi is 1/theta of `MASS::glm.nb` or glmmTMB `nbinom2`. When rr/lower/upper are given they replace
the counts in the overdispersion-corrected analysis. Refused with a reason: person-time <= 0, negative or
non-integer counts, phi < 0, phi without patient numbers, incomplete or inverted CIs, fewer than 2 studies for
pooling, and (one-stage only) separation, when every study has zero events in the same arm.

## Validation (pre-registered: `VALIDATION_PROTOCOL.md`, commit ae94ccde; amendment A1)

R 4.6.0, metafor 5.2.1, metadat 1.6.0, survival 3.8.6, MASS 7.3.65, frailtypack 3.8.2, lme4 2.0.6.
Corpus: `metadat::dat.nielweise2008`, `metadat::dat.hart1999` (GPL >= 2); `survival::cgd` by hospital and
`survival::bladder1` (LGPL >= 2); `frailtypack::readmission` by Dukes stage (GPL >= 2); synthetic S1-S8.

| Check | Pass / checks |
|---|---|
| P1 per-study log IRR and Poisson variance vs `escalc` (1e-8) | 117/117 |
| P2 REML pooling, Poisson variance vs `rma` (1e-6) | 56/56 |
| P3 REML pooling, NB variance vs `rma` (1e-6) | 46/46 |
| P4 t(k-1) prediction interval vs R (1e-6) | 40/40 |
| P5 one-stage vs exact reference (R `integrate()` + profile) | 30/30 |
| P6 one-stage vs `rma.glmm` CM.EL (0.01 / 0.01 / 0.02) | 27/27 |
| P7 aggregate vs patient-level SEs | 25/25 |
| P8 one-stage refusal on separation | 1/1 |
| Total | 342/342 |

First run before amendment A1: 338/342 (two P7 checks failed because R's `glm` stopped iterating at its default
tolerance; two were a harness indexing defect). Refusal tests: `tests/refusals.test.cjs` (11 tests).
Planted defects (`tests/planted-defects.test.cjs`): 7/7 detected.

## Where it is better than R (each with a test)

| Claim | Test |
|---|---|
| `predict(rma(...))` gives a z-based "prediction interval" that equals the CI when tau^2 = 0; the app uses t(k-1) (6.48x wider at k = 2) | `tests/beats-r-prediction-interval.test.cjs` |
| Exactly homogeneous rate ratios: `rma.glmm` CM.EL and UM.FS stop with "Cannot fit ML model"; the app returns the closed-form MLE (log 0.5, tau^2 = 0), matching the exact reference | `tests/beats-r-homogeneous.test.cjs` |
| Zero events in every treatment arm: `rma.glmm` UM.FS returns beta = -40.4 (SE 3.9e7) for an MLE of -infinity; the app refuses and says why | `tests/beats-r-separation.test.cjs` |
| `escalc("IRR")` has only the Poisson variance; from aggregate data plus phi the app reproduces the patient-level NB SE (11/11 strata inside the pre-registered band, max error 5.2%; Poisson 7/11, max error 47%) | `tests/beats-r-overdispersion.test.cjs` |

## Where it is not better, and what it does not do

- R can do the overdispersion correction too if you compute the variances yourself and pass them to `rma()`;
  the advantage is that the page does it and says why.
- On ordinary data the one-stage fit agrees with `rma.glmm` (P6); it is not more accurate there in any way that
  matters.
- No negative-binomial GLMM on aggregate counts (with one total per arm, patient-level overdispersion is not
  identifiable without phi or a reported CI), no UM.FS/UM.RS one-stage models, no Knapp-Hartung CI, no
  meta-regression, no IPD input (use patient-level software, e.g. glmmTMB `nbinom2`).
- The one-stage model is a Poisson model: its SE ignores within-patient clustering, like the Poisson two-stage
  analysis.
- phi/n assumes equal follow-up within an arm; with unequal follow-up it understates the variance.

## Regenerate the oracle

`Rscript --vanilla recurrent-events-ma/tests/oracle.R recurrent-events-ma/tests/fixtures/oracle.json`
(needs metafor, metadat, survival, MASS, frailtypack, jsonlite). Tests: `node --test "recurrent-events-ma/tests/*.test.cjs"`;
browser: `tests/playwright/recurrent-events-ma.config.mjs` (port 8104).
