# Validation protocol: recurrent-events-ma (pre-registered)

Written and committed before any app-vs-R comparison run. The commit that adds this file is the
pre-registration. Later changes go in "Amendments" at the end (A1, A2, ...), with the reason and the checks they
affect; the original text is never edited.

## 1. What the app computes

Aggregate data per study: events, person-time and (optionally) patients in each arm, an optional negative-binomial
dispersion `phi` (per-patient variance = mu + phi * mu^2, i.e. phi = 1/theta of `MASS::glm.nb` and of
`glmmTMB` `nbinom2`), or a reported rate ratio with 95% CI from a negative-binomial (or other
overdispersion-corrected) model.

1. Per-study log incidence rate ratio (IRR), treatment vs control: `y = log(eT/tT) - log(eC/tC)`.
   0.5 is added to both counts of a study only when one arm has zero events (metafor `escalc` default
   `add = 1/2, to = "only0"`). Studies with zero events in both arms are dropped and named (`drop00 = TRUE`).
2. Two variances for `y`:
   - Poisson: `v_P = 1/eT + 1/eC` (Cochrane Handbook v6.5 section 6.7.1; metafor `escalc(measure = "IRR")`).
   - Negative-binomial (overdispersion-corrected): `v_NB = 1/eT + phi/nT + 1/eC + phi/nC` (delta method for the
     log of a sum of n independent NB counts with common follow-up; Keene et al. 2007; Zhu & Lakkis 2014,
     Stat Med 33:376-387, whose per-group variance (1/mu_g + k_g)/n_g equals 1/E_g + k_g/n_g; with unequal follow-up
     the exact delta-method term is phi * sum(t_i^2)/T^2 >= phi/n, so phi/n is a lower bound), or the
     variance implied by a reported NB CI, `((log hi - log lo) / (2 * 1.959964))^2`, which takes precedence.
     Studies with neither phi nor a reported CI are flagged "Poisson variance only" in the NB analysis.
3. Two-stage random-effects pooling of `y` with each variance: REML tau^2 (Fisher scoring as in metafor), Wald
   CI (z), and a prediction interval `mu +/- qt(.975, k-1) * sqrt(tau^2 + se^2)`, undefined for k < 2.
4. One-stage Poisson-normal GLMM, conditional on the study total (rma.glmm `measure = "IRR"`, `model = "CM.EL"`;
   Stijnen, Hamza & Ozdemir 2010; Bagos & Nikolopoulos 2009): `eT | eT + eC ~ Binomial(eT + eC, p_i)`,
   `logit p_i = theta_i + log(tT/tC)`, `theta_i ~ N(mu, tau^2)`, maximum likelihood with the integral over
   theta_i computed by adaptive Gauss-Hermite quadrature at high order (target: the exact integral). Wald CI and
   the same t(k-1) prediction interval.
5. Refusals (no number shown, reason stated): person-time <= 0; negative or non-integer counts; phi < 0; phi
   without patient numbers; reported CI not satisfying lo < rr < hi with all > 0; fewer than 2 studies left for
   pooling; one-stage MLE infinite (every remaining study has zero events in the same arm: separation).

## 2. Reference software (versions recorded in the oracle JSON)

- R 4.6.0 on desktop-iljmsi3: metafor 5.2.1 (`escalc`, `rma`, `predict`, `rma.glmm`), metadat 1.6.0,
  survival 3.8.6, MASS 7.3.65, frailtypack 3.8.2 (dataset only), glmmTMB 1.1.15.2.
- Exact reference for the one-stage model: the marginal log-likelihood computed in R with `integrate()` over
  theta_i (independent of the app's quadrature), maximised over (mu, tau) by nested `optimize()` on a dense tau grid
  then refined. Called "exact reference" below.

## 3. Corpus (all openly licensed; each named)

Real data:
- C1 `metadat::dat.nielweise2008` (k = 9; catheter-related bloodstream infections per catheter-day; metadat, GPL >= 2).
- C2 `metadat::dat.hart1999` (k = 6; strokes per patient-year, warfarin vs placebo/control; metadat, GPL >= 2).
- C3 `survival::cgd` (chronic granulomatous disease; recurrent serious infections, gamma interferon vs placebo;
  IPD; survival, LGPL >= 2). Aggregated per enrolling hospital (`center`): events = recurrences, person-time =
  sum over patients of last `tstop`, n = patients. Hospitals are the "studies".
- C4 `survival::bladder1` (recurrent bladder tumours, thiotepa vs placebo; IPD; survival, LGPL >= 2). One study.
- C5 `frailtypack::readmission` (rehospitalisations after colorectal surgery, chemotherapy vs none; IPD;
  frailtypack, GPL >= 2). Strata of Dukes stage as "studies" (observational contrast; used only to check the
  aggregate variance against the IPD negative-binomial variance, not as an effect estimate).
For C3-C5 the dispersion phi given to the app is 1/theta from one IPD `MASS::glm.nb(count ~ treatment + stratum +
offset(log(time)))` fit (one common phi, as a trial report would give).

Synthetic edge cases (defined in `tests/oracle.R`):
- S1 zero events in one arm of one study (k = 5).
- S2 one study with zero events in both arms (dropped and named) (k = 4 -> 3).
- S3 extreme overdispersion (phi = 5, k = 5).
- S4 k = 2.
- S5 exactly homogeneous rate ratios (every study IRR = 0.5; k = 4).
- S6 separation: zero events in every treatment arm (k = 3).
- S7 reported NB rate ratios with CIs for some studies, phi for others, neither for one (k = 5).
- S8 invalid inputs: person-time 0, negative count, non-integer count, phi without n, inverted CI.

## 4. Checks and tolerances

- P1 per-study y and v_P vs `escalc(measure = "IRR", drop00 = TRUE)`: absolute 1e-8.
- P2 two-stage REML with v_P vs `rma(yi, vi, method = "REML")`: mu, se, tau^2, CI bounds absolute 1e-6.
- P3 two-stage REML with v_NB (v_NB computed in R from the same formula) vs `rma`: same as P2.
- P4 prediction interval vs the R value `mu +/- qt(.975, k-1) * sqrt(tau2 + se^2)` from the same `rma` fit: 1e-6.
- P5 one-stage CM.EL vs the exact reference: |d mu| <= 1e-3, |d tau^2| <= 1e-3 * max(1, tau^2), |d logLik| <= 1e-4.
- P6 one-stage CM.EL vs `rma.glmm(measure = "IRR", model = "CM.EL")` (lme4 7-point AGQ, an approximation):
  |d mu| <= 0.01, |d se| <= 0.01, |d tau^2| <= 0.02, where R returns a fit.
- P7 IPD checks (C3-C5, every stratum with events in both arms): app Poisson SE vs IPD Poisson `glm` SE (relative
  1e-6; ratio-of-totals is the Poisson MLE); app NB SE / IPD NB SE (MASS `negative.binomial(theta)`, theta fixed
  at the common value) in [0.80, 1.25]; and the app NB SE is closer to the IPD NB SE than the Poisson SE is in at
  least 80% of strata. Approximation checks, not parity: the IPD fit weights patients by follow-up.
- P8 refusals: each S6/S8 input and each malformed input is refused with a reason and no estimate.

Denominators are reported as n_pass / n_checks with every fit, check and refusal enumerated.

## 5. Failure classes

- App defect: the app disagrees with a correct reference beyond tolerance.
- R limitation: R errors, returns a non-finite or infinite-MLE number, or misses the exact reference by more than
  tolerance where the app matches it.
- Specification ambiguity: the two differ because they implement different but defensible conventions
  (documented, not counted as pass).

## 6. "Beats R" (claimed only if its test passes)

- BR1 `tests/beats-r-prediction-interval.test.cjs`: default `predict(rma(...))` gives a z-based PI (equal to the CI
  when tau^2 = 0); the app's PI uses t(k-1).
- BR2 `tests/beats-r-homogeneous.test.cjs`: on S5 `rma.glmm` (CM.EL and UM.FS) stops with "Cannot fit ML model";
  the app returns the fit that matches the exact reference.
- BR3 `tests/beats-r-separation.test.cjs`: on S6 `rma.glmm(model = "UM.FS")` returns a finite number for an MLE that
  is -infinity; the app refuses and says why.
- BR4 `tests/beats-r-overdispersion.test.cjs`: `escalc(measure = "IRR")` has only the Poisson variance; on C3-C5
  the app's NB variance from aggregate data plus phi reproduces the IPD NB SE (P7), the Poisson SE does not.

## 7. Planted defects (`tests/planted-defects.test.cjs`)

Applied to the engine source in memory; the comparison must fail for each:
- D1 prediction interval with z instead of t(k-1).
- D2 prediction interval with k-2 df.
- D3 NB variance drops the control-arm phi/nC term.
- D4 a single-zero study dropped instead of 0.5-corrected.
- D5 sign flip of y (control vs treatment).
- D6 DerSimonian-Laird tau^2 in place of REML.
- D7 one-stage offset sign flipped (log(tC/tT)).
Reported as detected / planted.

## Amendments

### A1 (4 Dec 2026, after the first comparison run)
First run: 338/342 checks passed. Two P7 failures: the app's Poisson SE differed from R's IPD Poisson `glm` SE by
5.4e-5 and 3.2e-6 (relative; tolerance 1e-6) for two cgd hospitals. Root cause is the reference, not the app: for a
two-group Poisson model with offsets the MLE SE is exactly sqrt(1/E_T + 1/E_C), and `glm` stops IRLS at its default
`epsilon = 1e-8` on the deviance. Change: the IPD reference fits (Poisson and negative-binomial per stratum) now use
`glm.control(epsilon = 1e-14, maxit = 200)`; the default-control SEs are kept in the fixture
(`*_default_control`). Affects P7 only. Classified as R limitation (iteration tolerance), not app defect.
The other two failures (C4 P1 yi/vi) were a harness defect: jsonlite writes a length-1 vector as a scalar and
`compare.cjs` indexed it as an array; fixed in the harness, no protocol change.
