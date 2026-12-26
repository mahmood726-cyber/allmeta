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
copy of that file (head d745f16), so that this change does not depend on #1144 being merged and the HTA page keeps its own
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

## Largest differences (relative)

| Quantity | Values compared | Largest difference |
|---|---:|---:|
| `nma_thresh` thresholds (lower and upper), with the new recommended treatment equal in every case | 5,210 | 2.8e-13 |
| netmeta treatment effects | 72 | 7.7e-13 |
| netmeta standard errors | 72 | 6.4e-15 |
| recommended treatment | 118 runs | identical |

## Fault found in nmathresh

Where a study cannot move a contrast at all (influence exactly 0), `nma_thresh` divides rounding noise and reports a
threshold of about 1e15 with a named new treatment: 2,018 values in these runs. The page reports "no limit" and no new
treatment. (Two more faults, a stop on shared thresholds and a 0/0 stop on exact ties, are documented with #1144.)

## Limits

Study-level thresholds with a normal likelihood, as `nma_thresh` with `nmatype = "fixed"` and tau2 added to the
likelihood covariance. Contrast-level thresholds from a Bayesian posterior (`recon_vcov`) are not covered.
The panel needs study comparisons (study, treat1, treat2, TE, seTE); treatment-level estimates are refused with the reason.

## Smallest difference that matters: where the page no longer follows nmathresh (24 Dec 2026)

With `mcid > 0` and `mcid.type = "decision"`, the recommended set is every treatment that beats the control by at
least the mcid and is within the mcid of the best. nmathresh 0.1.6 `nma_thresh` solves one crossing per pair of
treatments, so on this rule it

- misses the limit where the better of two recommended treatments pulls ahead of the other by the mcid
  (effects 2.0 and 2.1, mcid 0.5: the second leaves the set when its result falls by 0.6; `nma_thresh` reports -1.6),
- reports a limit where two effects come to differ by the mcid although the one behind is still below the mcid
  against the control, so nothing changes there, and
- reports no limit at all when nothing is recommended, although a small move can create a recommendation.

The page first copied this (the engine is a port). It now reports the exact limits: each treatment effect moves in a
straight line as one study result moves, so the set can only change where an effect crosses the mcid or where two
effects come to differ by exactly the mcid; the set is evaluated just beyond each such point in turn
(`mcidExact` in `src/engine/nmaThreshold.js`). The port's values are kept (`thresholdsNmathresh`, `nmathresh` on
each row) and are still compared with R: the 5,210 values above include the 48 runs with an mcid. The page shows the
nmathresh value beside every limit that differs and says how many rows differ.

Check (`hub/shared/tests/unit/hta-nma-threshold-mcid-exact.test.mjs`): on the 48 reference runs with an mcid, the
1,806 finite exact limits of two-arm studies were each confirmed by moving the study result to just inside the limit
(set unchanged) and just beyond it (set becomes the one named). 1,177 nmathresh limits differ from the exact ones;
each was confirmed wrong the same way (801 too far out or missing, 376 too near). Without an mcid, and with
`mcid.type = "change"`, nothing changed.
