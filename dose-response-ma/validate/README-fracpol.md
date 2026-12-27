# Fractional polynomial panel: what it does and how it was checked against R

Panel "Fractional polynomials" on `dose-response-ma/index.html` (`fracpol.js`, `fracpol-panel.js`; estimation in
`shared/dose-response.js`, `fitDR` with `model: "fp"`).

## What the panel does

- Dose terms are x<sup>p</sup> with x = (dose + shift) / scale, power 0 meaning log x and a repeated power giving
  x<sup>p</sup> and x<sup>p</sup> log x, measured from each study's reference dose. This is `dosresmeta::fracpol`.
  Left blank, shift and scale are derived exactly as `fracpol(scaling = TRUE)` derives them from all doses
  (checked on 400 random dose vectors and every data set below).
- It fits all first-degree (8) and second-degree (36) curves for the powers −2, −1, −0.5, 0, 0.5, 1, 2, 3 (the set can
  be edited) by the one-stage approach with the within-study covariance chosen on the page
  (Greenland–Longnecker, Hamling or independent), ranks them by AIC, and reports the chosen curve (REML, ML or
  fixed effect) with coefficients, predicted relative risks, a plot with confidence band, R code and CSV.
- Ranking uses the one-stage likelihood of the reported log relative risks, by maximum likelihood (default) or
  fixed effect. With fixed-effect ranking the deviance differences of Royston and Altman's closed test are referred
  to chi-squared with 3, 2 and 1 degrees of freedom; with random effects no p-value is shown.
- Every random-effects fit is carried to a maximum of its log-likelihood: after dosresmeta's own start values the
  search continues on orthonormal dose terms with the exact gradient (BFGS, then Newton steps on the gradient
  equations) from six starting points, and the highest maximum is kept. This is the **quick fit**, the default.
- **Correction, 24 December 2026 (PR #1793).** The six starting points all have uncorrelated random effects. On
  some data the highest maximum has a between-study correlation near +1 or -1 and none of the six reaches it, so
  the quick fit, and the "exact maximum found in R" of this reference (same six starts), can be a local maximum.
  Where this file says "exact maximum" or "exact optimum" below, read "the maximum found from those six starts".
  Known cases: `alcohol_esoph` FP(2, 3) two-stage REML -130.44418 against -114.87455; FP(2, 2) one-stage REML
  -103.70401 against -88.90629; FP(3, 3) one-stage ML -158.57041 against -146.21871; `coffee_stroke` FP(0, 2)
  one-stage ML 9.98673 against 10.43771; `sim_os` FP(-1, 0) one-stage REML -22.43332 against -22.15364. In a scan
  of 1,368 one-stage two-power fits (19 data sets, ML and REML), 21 quick fits were more than 1e-4 below a
  multistart search (8 ML, 13 REML). In the ML ranking these were curves ranked 23rd or lower, and the curve with
  the lowest AIC was the same with either fit in all 19 data sets. The reference file and its tests are unchanged.
  What the page does about it:
  - the quick fit stays the default and is labelled "quick fit (six starts)", never "exact";
  - the reported curve is checked from up to eleven starts (`polish: "check"`: the six, plus correlation +-0.9 at
    scale 100 on the orthonormal terms and at scale 1e4 on the raw dose terms, plus the two-stage between-study
    matrix). In the scan this found 20 of the 21 higher maxima; the five extra starts were chosen on those same
    data, so the rate on other data is not known. When the check finds a higher maximum the page shows a note with
    the log-likelihood gap and a button; the numbers are not replaced unless the reader presses it;
  - "Polish every fit (multistart)" (`polish: "multistart"`, up to 29 starts) is opt-in and several times slower.
    It is a wider search, not a proof: in a scan of 2,664 fits it was still below an independent multi-start in
    4 fits (largest gap 0.025).

## The R reference

`fracpol-reference.R` (dosresmeta 2.2.0, mixmeta 1.2.2, R 4.5.1; run in parts, joined by `fracpol-merge.mjs` into
`fracpol-reference.json`). 19 data sets: 16 shipped with dosresmeta (every multi-study binary data set with
case and total counts) and three seeded simulated ones (positive lowest dose, doses below 0.1, doses in the
thousands). For each data set and each of the 44 power sets:

- `dosresmeta()` one-stage ML, REML, fixed and two-stage REML, method of moments, fixed (Greenland–Longnecker,
  default shift and scale); one-stage ML with Hamling covariance and with shift = 1, scale = 1;
- for ML and REML, the exact maximum found in R independently of both dosresmeta and the page (own
  log-likelihood, own matrix-form gradient, BFGS and Newton from the same six starting points);
- `predict()` at five doses.

In total 6,556 dosresmeta calls and 2,471 exact maximisations (one further exact fit stopped on a singular study design and is recorded as such).

## Results

PR #1188 validation correction (Node 24.15.0): the existing
`hub/shared/tests/unit/dose-response-fracpol-r.test.mjs` suite reports
**102 passed, 1 failed (103 tests)**, not 103/103 passing. The failure is
`alcohol_esoph: same path as dosresmeta`, with
`-1,3/1stage/reml: coef 1.56e-4 SE`. This predates the PR's wording change;
the estimator and the existing comparison tolerances are unchanged.
The log-likelihood filter (within 1e-6 of the exact optimum) admits this
early-stopped fit even though its coefficients fail the 1e-5 SE comparison.

Replace the PR description's validation and accuracy claims with:

> Reference suite: 102 passed, 1 failed (103 tests); the pre-existing
> `alcohol_esoph` same-path REML failure remains unresolved.
> For `alcohol_esoph`, powers `[-1,3]`, one-stage REML with default polishing,
> the observed maximum coefficient difference is 3.18012e-6 SE against the
> committed exact R reference, using its standard errors. The
> focused ML/REML tests assert < 1e-5 SE, not 5e-7 SE.

The table below is the historical reference-generation summary, not a current
all-green validation result. Its one-stage same-path coefficient bound does
not hold in the reproduced case above; neither does its polished one-stage
coefficient bound. The focused wording suite now exercises
`AlmFracPol.fit` with `polish` omitted and with `polish: false`, for both ML and
REML; it compares the default to the independently computed R optimum and the
opt-out to the unpolished engine path. Disabling default polishing or ignoring
the opt-out makes those tests fail.

| Comparison | Fits | Largest difference |
|---|---|---|
| Closed-form fits (fixed effect, moments) against dosresmeta: coefficients | 2,434 | 1.5 × 10⁻⁵ SE (two-stage, repeated power; one-stage 10⁻¹²) |
| Predictions against `predict()` (closed-form fits) | | 4.4 × 10⁻⁹ SE |
| One-stage ML/REML on dosresmeta's own path, where dosresmeta reached the maximum: coefficients | 863 | 5.6 × 10⁻⁷ SE |
| Two-stage REML on dosresmeta's own path, where dosresmeta reached the maximum: coefficients | 694 | 8.5 × 10⁻⁵ SE |
| Carried to the maximum, against the exact optimum in R, one-stage: log-likelihood | 1,662 | 6.8 × 10⁻⁷ (two fits 1.1 × 10⁻⁵, see below) |
| The same fits: coefficients; standard errors | 1,662 | 1.6 × 10⁻⁶ SE; 4.9 × 10⁻⁶ relative |
| Carried to the maximum, against the exact optimum in R, two-stage: coefficients; standard errors | 798 | 7.5 × 10⁻⁶ SE; 2.8 × 10⁻⁶ relative |
| Fits whose likelihood is numerically unstable (below): coefficients; standard errors | 11 | 4.1 × 10⁻⁴ SE; 1.1 × 10⁻² relative |

On its own path the engine follows dosresmeta's optimiser step for step; where dosresmeta did not reach the maximum
(868 fits) that path is chaotic and differences of up to 0.1 SE between two correct implementations of the same
optimiser are rounding, so only the fits that dosresmeta finished are compared on that path.

Carried to the maximum, the page's fit is never below dosresmeta's log-likelihood and never below R's exact optimum
beyond rounding. Three kinds of rounding are on record:

- Two-stage log-likelihoods of repeated powers differ by up to 7.6 × 10⁻⁵ at the same estimates, because the
  covariance matrices of the study coefficients are close to singular (3 fits above 10⁻⁶).
- Two one-stage fits (`alcohol_esoph`, powers −2 and −2, ML and REML) have the same between-study matrix as R to 13
  digits (correlation 1) and a log-likelihood value 8 × 10⁻⁶ and 1.1 × 10⁻⁵ apart.
- **Unstable likelihoods.** In 11 of the 2,471 exact fits (10 in `milk_mort`, default shift 1 and scale 100 with
  negative powers; 1 in `milk_ov` at 1.0 × 10⁻⁶) R's own independent fit ends with a slope that is not zero: the
  dose terms span so many orders of magnitude that the log-likelihood cannot be evaluated reliably. There the
  coefficients agree as in the last row, and the log-likelihood value differs by up to 0.155 (`milk_mort`, FP1 power
  −2, where dosresmeta itself stops with an error). The page marks such curves with † and says that their deviance
  is approximate (4 of the 44 curves of `milk_mort`, none in the other 18 data sets).

The power set with the lowest AIC is the one given by R's exact one-stage ML fits in all 19 data sets, and each
curve's AIC agrees within 2 × 10⁻⁶ apart from the cases just listed. In `sim_os` (a study with a single
non-reference dose) the two-stage approach cannot fit second-degree curves in either program; the one-stage panel
fits all 44.

## What was found in dosresmeta 2.2.0

These are recorded with numbers because they change answers; none of them is in the page.

1. **One-stage fits often stop before the maximum.** `dosresmeta(proc = "1stage")` runs Nelder–Mead for at most 100
   function evaluations. Against the exact optimum its log-likelihood is lower by more than 10⁻⁶ in 351 of
   813 ML fits and 412 of 813 REML fits, by more than 0.1 in 68 and 73,
   at most 48.9 and 41.4 log-likelihood units; coefficients are up to 157 standard errors
   from the maximum-likelihood estimate. The second-degree power set with the lowest AIC
   differs from the exact one in 1 of 19 data sets (ML); the overall choice in none.
2. **Two-stage REML can end at a lower local maximum**: 105 of 799 fits are more than 10⁻⁶ below the
   exact optimum (largest gap 40.6). The likelihood has several local maxima for some power sets (for
   example `alcohol_cvd`, powers 1 and 3: 6.013 against 6.340).
3. **Numerical stops.** In 46 one-stage ML/REML fits dosresmeta stops with a Cholesky error
   ("the leading minor ... is not positive") on badly scaled dose terms (power −2 with the default scaling); the
   model can be fitted, R's own exact fit exists for them, and the page reaches it (largest log-likelihood
   difference 1.1 × 10⁻⁵ for the 43 with a stable likelihood).
4. **`predict()` with `newdata` uses a different curve unless shift and scale are given.** `fracpol()` recomputes
   its default shift and scale from the doses in `newdata`, so the fitted coefficients are applied to differently
   scaled terms. In 14 of 19 data sets the predicted log relative risks at the same five doses differ from the
   correct ones, by up to 0.734. The R code offered by the panel always passes shift and scale.
5. **`predict(xref = )` stops with "subscript out of bounds"** for fractional polynomial terms in all 19 data sets
   (it looks for the reference dose in the transformed column); `xref_pos` works.
6. **Ranking by REML is not meaningful.** The help page of `fpgrid` ranks power sets with the default
   `method = "reml"`. A restricted likelihood depends on the scale of the dose terms: dividing the dose by 10 in a
   straight-line model leaves the ML log-likelihood unchanged and changes the REML log-likelihood by log 10 = 2.3026
   (`remlScale` in the reference, all data sets). Ranked by the exact REML likelihood, the chosen powers differ from
   the ML choice in 15 of 19 data sets. The two-stage likelihood has the same problem. The page therefore
   ranks by the one-stage ML or fixed-effect likelihood only.

## Not covered

- Fractional polynomials of degree 3 or higher, and powers estimated as continuous parameters.
- Meta-regression on a study covariate for fractional polynomial terms; the two-stage approach in the panel (the
  engine supports it and it is in the reference, but two-stage likelihoods cannot rank powers).
- Continuous outcomes (`covar.smd`); the page handles relative risks.
- The closed-test p-values assume the fixed-effect model; under random effects only deviance and AIC are shown.
- AIC counts coefficients and variance parameters, as `AIC()` of a dosresmeta object does, not the searched powers.

## Reproduce

```
cd dose-response-ma/validate
Rscript fracpol-reference.R                 # or FP_SET=1 ... FP_SET=20 in parallel (set 2, coffee_mort_add, has one usable study and is skipped)
FP_EXTRA=1 Rscript fracpol-reference.R
node fracpol-merge.mjs fracpol-parts fracpol-reference.json
node --test ../../hub/shared/tests/unit/dose-response-fracpol-r.test.mjs
node --test ../../hub/shared/tests/unit/dose-response-fracpol-r-wording.test.mjs ../../hub/shared/tests/unit/dose-response-fracpol-r-claims.test.mjs
```

References: Royston P, Altman DG. Appl Stat 1994;43:429–67. Bagnardi V, Zambon A, Quatto P, Corrao G. Am J Epidemiol
2004;159:1077–86. Crippa A, Orsini N. J Stat Softw 2016;72(Code Snippet 1).
