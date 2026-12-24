# Mathur-VanderWeele sensitivity analysis on the HTA page: check against R

The "Publication bias sensitivity" panel of the HTA page offers the sensitivity analysis for publication bias of
Mathur and VanderWeele (2020, J R Stat Soc C 69:1091-1119). Until this change the option returned the unadjusted
estimate under a "simplified" label. It now runs the published method:

- corrected estimate, standard error, interval and p-value at a chosen selection ratio (`PublicationBias::pubbias_meta`),
  for the fixed-effects model and the robust random-effects model (`robumeta::robu` with user weights, small-sample correction);
- the worst case (nonaffirmative studies only);
- the S-value for the estimate and for the interval limit (`PublicationBias::pubbias_svalue`);
- E-values of the uncorrected and the corrected estimate (`EValue::evalues.RR`), reading the pooled estimate as a log risk ratio.

Code: `shared/pubbias-sensitivity.js` (global `AlmPubBiasSens`), called from
`HTA/src/engine/frontierMeta.js` (`AdvancedPublicationBias.mathurVanderWeele`) and shown by `HTA/src/ui/advancedUI.js`.

## Reference

`mathur-vanderweele-reference.R` runs PublicationBias 2.4.0, metabias 0.1.1, robumeta 2.1, metafor 4.8-0 and EValue 4.1.4
(R 4.5.1) on 15 data sets (7 from metadat, 8 constructed, among them one in very small and one in very large units; three with clusters) over selection ratios
1 to 200, both models, both favoured directions, small-sample correction on and off, three selection cut-offs and three
interval levels: 3,360 `pubbias_meta` calls, 432 `pubbias_svalue` calls and 120 `evalues.RR` calls.
`mathur-vanderweele-reference-build.mjs` writes `hub/shared/tests/unit/hta-mathur-vanderweele-r.json`.

    Rscript mathur-vanderweele-reference.R > mv.out      # MV_SRC=<folder of package sources> to source instead of install
    node mathur-vanderweele-reference-build.mjs mv.out
    MV_REPORT=1 node --test hub/shared/tests/unit/hta-mathur-vanderweele-r.test.mjs

## Largest differences (relative)

| Quantity | Values compared | Largest difference |
|---|---:|---:|
| `pubbias_meta` fixed, large-sample (estimate, SE, limits, p) | 3,115 | 3.1e-15 |
| `pubbias_meta` fixed, small-sample | 3,115 | 6.3e-14 |
| `pubbias_meta` robust, large-sample | 3,115 | 7.7e-15 |
| `pubbias_meta` robust, small-sample | 2,940 | 9.1e-13 |
| robust degrees of freedom (Satterthwaite) | 588 | 2.6e-15 |
| worst case, fixed | 890 | 2.6e-15 |
| worst case, robust | 680 | 7.7e-15 |
| `pubbias_svalue` fixed (closed form) | 112 | 7.6e-14 |
| robust S-value, page against the exact root (`uniroot` on `pubbias_meta`, tol 1e-13) | 51 | 1.3e-14 |
| robust S-value, R's `optimize()` against the same exact root | 51 | 2.0e-5 |
| `evalues.RR` point | 120 | 6.9e-16 |
| `evalues.RR` interval limit | 120 | 5.7e-16 |

The robust rows pass metafor's tau2 to the page (`tau2Naive`), so that the comparison is of the method and not of the
REML stopping rule. With its own tau2, iterated to convergence, the page differs from the package by up to 1.0e-4 on the
estimate, because `rma.uni` stops at its default threshold of 1e-5 (tau2 right to 4 or 5 digits).
868 of the 3,360 `pubbias_meta` calls stop in R with "zero affirmative studies"; the page refuses the same cases with the reason.

## Faults found in the R packages

1. **Worst-case interval ignores `ci_level`** (robust model): `pubbias_meta` calls `robu_ci(meta_worst)` without the level,
   so the worst-case interval is always 95%. The page uses the level asked for.
2. **Robust `pubbias_svalue` ignores `alpha_select`**: the inner fits use 0.05. At a cut-off of 0.10 or 0.01 the S-value
   is off by up to 37%, or reported as "> 200" where the value is about 20.
3. **`pubbias_svalue` stops "zero affirmative studies"** at `alpha_select = 0.1` on data that do have affirmative studies
   at that cut-off (its first fit uses 0.05).
4. **robumeta's eigenvalue cut-off is absolute (1e-10)**: effects in small units (standard errors near 1e-7) give a
   standard error of 0 and an NA interval in `pubbias_meta`, and "missing value where TRUE/FALSE needed" in
   `pubbias_svalue`. The page's cut-off is relative to the largest eigenvalue, so results do not depend on the unit.
5. **Robust S-values are right to 4 or 5 digits only**: `optimize()` at its default tolerance (largest error 2.0e-5).
   The page finds the root to 1e-13.
6. **Favoured direction opposite to the estimate**: R returns 1.0000661052921107 (the first step of `optimize()`) as the
   S-value of both the estimate and the interval. The page reports "not possible" or "already", whichever holds.
7. **Fixed-model `pubbias_svalue` reports the critical value as `values$k`** (the number of studies).
8. **Robust small-sample degrees of freedom leave out the working variances** (robumeta 2.1, `robu.R` 529-536, user
   weights with `small = TRUE`: the line that used them is commented out). `pubbias_meta` calls `robu()` that way, so
   its degrees of freedom, interval and p-value inherit this. On the 13 usable data sets here (65 fits) the reported
   df are 0.41 to 1.40 times the df that the working variances give, which `clubSandwich::coef_test(vcov = "CR2")`
   reports for the same fit (agreement 1.3e-15). Over the 588 pinned robust small-sample fits the interval is 0.92 to
   1.41 times as wide, the verdict about 0 changes in 25, and the S-value of the interval limit changes in 5 of 14
   data sets. The estimate and its standard error are not affected. Reference: `hub/shared/tests/unit/rbug-robu-hta-userweights-df.R`.

Also noted: R's "Not possible" rule looks at the worst-case interval, which is not the limit of the corrected intervals
as the selection ratio grows (the corrected interval's width does not tend to the worst-case width); the page decides
from the corrected results themselves. metafor's absolute REML threshold means tau2 is not iterated at all for effects
in very small units.

## Deliberate differences from the package

- tau2 is iterated to convergence (see above).
- Relative eigenvalue cut-off (fault 4); `robu(..., {eigTol: "R"})` reproduces the package.
- S-value statuses are explicit: `ok`, `not-possible`, `already` (holds without any selection), `above-max`.
- The worst-case interval follows the chosen level (fault 1) and the S-value follows the chosen cut-off (faults 2, 3).
- Degrees of freedom (fault 8): the package value is still what the page reports, so that the numbers equal
  `pubbias_meta`. The df with the working variances, and the interval and p-value they give, are shown in a note
  whenever the two differ in the first decimal. `satterthwaite: "working"` (engine option) makes them the reported ones.
  Which of the two should be the default is an open decision.

## Limits

The pooled estimate is read as a log risk ratio for the E-values, as before on this page. `confounded_meta` is not part of
this panel (it is on the evalue page). Selection is one- or two-tailed as in the package; other selection models are not covered.
