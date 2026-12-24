# NMA threshold analysis on the HTA page: check against R

The "Threshold analysis" panel of the HTA page offered, under the name "NMA threshold analysis", the distance of each
treatment estimate to the best one divided by its standard error. That calculation stays as its own option, named
"NMA ranking: distance to the best treatment (simplified)". The option "NMA threshold analysis (Phillippo et al.): study level"
now runs the published method (Phillippo et al. 2018, J R Stat Soc A 181:843-867; 2019, Ann Intern Med 170:538-546):
for each study comparison, how far its estimate can move in either direction before the recommended treatment changes,
and which treatment would then be recommended.

## Same core as the nma page

PR #1144 adds the method to the nma page as `nma/threshold.js` (global `AlmNmaThresh`: port of `nmathresh::nma_thresh`,
network fit by generalised least squares with multi-arm covariance). `HTA/src/engine/nmaThreshold.js` is a byte-identical
copy of that file, including the PR #1144 boundary repairs, so that the HTA page keeps its own
precache list. `hta-nma-threshold-r.test.mjs` fails if the two files differ once both are on main. If #1144 changes before
it lands, copy the file again.

`ThresholdAnalysis.phillippoThreshold(rows, {higherIsBetter, tau2, reference, rank, mcid})` in
`HTA/src/engine/frontierMeta.js` wraps it; the old `nmaThreshold` is unchanged.

## Reference

`nma-threshold-reference.R` runs nmathresh 0.1.6 `nma_thresh` (R 4.5.1, netmeta 3.4 for the network estimates and tau2)
on 8 networks (seven netmeta data sets, several with multi-arm studies, and one constructed two-treatment set), both directions, every position of the
ranking, with and without a smallest difference that matters, common effect and netmeta's tau2: 118 runs, no R errors.
The data points and their covariance are built in R independently of the page.

    Rscript nma-threshold-reference.R > thr.out          # NMATHRESH_SRC=<source folder> to source instead of install
    node nma-threshold-reference-build.mjs thr.out
    THR_REPORT=1 node --test hub/shared/tests/unit/hta-nma-threshold-r.test.mjs

## Original comparison before the boundary repairs (relative)

| Quantity | Values compared | Largest difference |
|---|---:|---:|
| `nma_thresh` thresholds (lower and upper), with the new recommended treatment equal in every case | 5,210 | 2.8e-13 |
| netmeta treatment effects | 72 | 7.7e-13 |
| netmeta standard errors | 72 | 6.4e-15 |
| recommended treatment | 118 runs | identical |

## Fault found in nmathresh

Where a study cannot move a contrast at all (influence exactly 0), `nma_thresh` divides rounding noise and reports a
threshold of about 1e15 with a named new treatment. The page reports "no limit" and no new
treatment for those zero-influence cases. Exact ties and MCID decision sets now follow the boundary corrections
documented in `nma/validate/README-threshold.md`: a movable exact tie has a directional zero threshold, and an
empty decision set can have finite entry thresholds. Decision thresholds include both MCID crossings, enforce
reference eligibility, and retain zero boundaries; exact ties also retain positive change margins. All MCID
decision runs are checked against the corrected core, whose independent decision-rule sweep replaces R parity
for these cases. The shared core also checks actual ranks at positive change-margin crossings; its independent margin/rank sweep is documented in `nma/validate/README-threshold.md`. Zero-MCID settings retain their R parity checks with the documented boundary exceptions. Generated R is a package comparison, with an explicit MCID decision limitation and runtime warning; it does not reproduce corrected thresholds. No fresh nmathresh execution is claimed for these repairs.

## Limits

Study-level thresholds with a normal likelihood, as `nma_thresh` with `nmatype = "fixed"` and tau2 added to the
likelihood covariance. Contrast-level thresholds from a Bayesian posterior (`recon_vcov`) are not covered.
The panel needs study comparisons (study, treat1, treat2, TE, seTE); treatment-level estimates are refused with the reason.
