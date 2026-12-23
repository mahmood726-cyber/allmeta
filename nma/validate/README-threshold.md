# Threshold analysis: check against R

Panel `#alm-nmathresh` on the nma page. Engine `../threshold.js` (`AlmNmaThresh`), panel `../threshold-panel.js`.

## What is computed

For each study result (one comparison with the baseline arm per further arm of a study): how far the result can fall or
rise, all other results fixed, before the recommended treatment changes, and which treatment then takes its place.
Method of Phillippo et al. (J R Stat Soc A 2018; Ann Intern Med 2019). `nmaThresh()` is adapted from
`nmathresh::nma_thresh()` (nmathresh 0.1.6, GPL-3): fixed and random-effects form, `opt.max`, `trt.rank`, `trt.sub`,
`mcid` with `mcid.type = "decision"` and `"change"`.

The threshold panel reads effects as treatment 1 minus treatment 2 and requires a heading line
`study,treat1,treat2,TE,seTE` (`studlab` is also accepted). This is the convention printed beside its input box.
For a positive MCID with the decision rule, the panel requires an explicit control / reference selection.
Changing that selection clears the results; removing the selected treatment clears the selection.
The R export retains the requested treatment subset and reference ordering. It reproduces fitted effects,
but calls the unmodified R package for thresholds: MCID decision analyses and repaired rank boundaries
can differ from the page. Positive MCID decision exports include an explicit comment and runtime warning.

The network estimates come from generalised least squares on the study contrasts, with the covariance between the
comparisons of a multi-arm study (variance of the shared arm, recovered from the standard errors of its comparisons).
With τ² above 0, τ² is added to every variance and τ²/2 to the covariances inside a multi-arm study; τ² is treated as known.

## The check

`threshold-reference.R` (R 4.5.1; nmathresh 0.1.6 from its source, netmeta), `threshold-reference-build.mjs`,
`threshold-reference.json`.

The following table records the original comparison, before the PR #1144 blocker repairs. MCID decision
thresholds are now checked by an independent sweep of the complete decision rule between all possible
reference and pairwise crossings, rather than against the saved R output (see below). Positive change-margin
thresholds are checked by an independent margin-event and rank sweep. MCID = 0 retains the R parity checks,
subject to the rounding and tie exceptions below.

| Current validation scope | Evidence and limitation |
|---|---|
| Fitted network effects and SEs | Compared with saved netmeta output for common and random effects at the supplied tau2. |
| MCID = 0 thresholds | Saved nmathresh comparisons, subject to zero-influence and rank/tie exceptions below. |
| Positive MCID decision thresholds | Independent complete-decision sweep; numerical parity with saved nmathresh output is not claimed. |
| Positive change-margin thresholds | Independent margin-event and rank sweep; numerical parity with saved nmathresh output is not claimed. |
| Generated R | Package comparison that reproduces fitted effects; it does not reproduce the page's corrected MCID decision thresholds, and repaired rank boundaries can differ. |

Historical comparison (not a validation table for the repaired thresholds):

| Part | Calls | Largest relative difference in the original comparison |
|---|---|---|
| The package's own example (thrombolytics, study level, 15 data points), 22 settings | 22 | 2e-14, same treatments named |
| Random-effects form (δ and μ design matrices) and infinite variances, synthetic inputs (seed 20261216) | 278 | 2e-13, same treatments named |
| Network estimates against netmeta, common effect and random effects at netmeta's τ², 9 networks | 9 | 2e-12 (effects), 7e-15 (SEs) |
| Thresholds of 8 networks (7 from netmeta, 3 to 73 comparisons), 22 settings each, τ² = 0 and netmeta's τ² | 256 calls, 15,880 thresholds | 3e-13 on 15,636; the other 244: see point 1 |

A further test moves each two-arm study's result to just inside and just beyond its threshold and refits the network: the
recommendation stands inside and changes to the named treatment beyond (over 100 thresholds).

Reference tests: `hub/shared/tests/unit/nma-threshold-r.test.mjs`; blocker regressions:
`hub/shared/tests/unit/nma-threshold-review-1144.test.mjs` and
`hub/shared/tests/unit/nma-threshold-blockers-1144.test.mjs`; documented review examples:
`hub/shared/tests/unit/nma-threshold-claims-1144.test.mjs`; browser checks:
`hub/shared/tests/nma-threshold.spec.mjs`.

## Where the page and R differ

1. **Results that cannot change the recommendation.** When a study result has no influence on a contrast, the influence is 0
   in exact arithmetic but rounding noise (1e-17) in floating point. `nma_thresh()` divides by it and reports a threshold of
   about 1e15, with a treatment named as the new choice: 244 of the 15,880 thresholds, in four of the seven netmeta
   networks (Senn2013, Dong2013, Woods2010, Stowe2010). The page sets such influences to 0 and reports "any amount"
   with no new choice.
2. **Two contrasts reaching their threshold at the same point.** `nma_thresh()` stops with
   `invalid subscript type 'list'` (6 of 22 settings on the constructed set "tied").
   The page determines the requested rank just beyond each crossing and names only that treatment, not all crossing treatments.
   A simultaneous crossing that leaves the requested rank unchanged is skipped. Persistent ties use treatment-code order.
   For three separate constructed studies B-A=2, C-A=1, C-B=-1, each SE=1, largest effect,
   rank 1 and MCID=0, the first study's lower shift is -3, naming A only.
3. **Two treatments estimated exactly equal, and a result that cannot separate them.** R stops with
   `missing value where TRUE/FALSE needed` (0/0). The page reports no threshold for that result and says so.
4. **An exact tie that a result can separate (MCID = 0).** The page reports a zero threshold on each side
   where an arbitrarily small shift changes the selected treatment. The opposite side can remain unlimited.
   Treatment direction, requested rank and subset determine which side changes.
5. **No treatment currently meets the MCID decision rule.** Saved R output reports unlimited thresholds.
   The page instead finds the first eligible treatment to reach the MCID against the reference. The tests
   check the recommendation just inside and beyond finite boundaries. For two equally weighted B-versus-A
   inputs of 0.1, MCID 0.2 and largest effect, the upper shift is 0.2 and the entering treatment is B.

6. **Both MCID decision boundaries and reference eligibility.** The page intersects each treatment's
   reference-eligibility and within-MCID-of-best intervals. It includes both pairwise crossings and recomputes
   the complete next recommendation. For the constructed review inputs B=0.6, C=0.5 versus A, MCID=0.2,
   increasing C has a threshold of 0.3 (then only C). For B=0.5, C=0.1, decreasing B has a threshold of
   -0.3 (then no eligible treatment); C does not enter because it fails the reference criterion.
7. **Exact MCID boundaries.** At B=0.25 versus A and MCID=0.25, the lower threshold is zero and the
   result is flagged sensitive. Boundary direction is determined without a numerical epsilon.
8. **Exact ties with a positive change margin.** At B=A and MCID=0.2, largest-effect selection starts
   with A; B must rise by 0.2 before taking over under the change rule. The margin is preserved at ties.
9. **Positive change margins at other ranks.** Margin crossings that leave the requested rank unchanged
   are skipped; replacement labels name the actual next ranked treatment. For the constructed triangle
   B-A=2, C-A=1, C-B=-1 with unit SEs, rank 2 and MCID=0.2, reducing the B-A study leaves C second:
   its lower threshold is unlimited, rather than -3.6 with A and B named as replacements.
10. **Point-only MCID eligibility.** A treatment eligible only at a single nonzero shift does not join
    the recommendation beyond that shift, so that point is not reported as a change threshold.

For a concrete saved-R difference, Senn2013 with reference `acar`, largest effect, rank 1, tau2=0,
MCID=0.5 and the decision rule gives the following DeFronzo1995 result:

| Source | Lower shift | Next recommendation |
|---|---|---|
| Page | -2.387872689 | plac, sulf |
| Saved R fixture | -3.455296728 | metf, plac |

The page values are recomputed locally; the package values come from `threshold-reference.json`.
Both the threshold and the replacement set differ; this is not rounding error or numerical parity for MCID decisions.

These boundary repairs are checked with analytic inputs and the checked-in reference data; they are not a
claim of fresh nmathresh validation. The generated R code is labelled as a package comparison, with the
MCID decision limitation stated explicitly; it is not a reproduction of the page's corrected thresholds.

## PR description correction

The original PR description incorrectly states that the numerical engine is untouched.
Replace that claim with the following wording; this repository correction does not edit the GitHub PR description.

> This PR changes the numerical engine in both NMA and HTA: it repairs threshold calculations, interval selection, ties, rank crossings and MCID eligibility, including roundoff at MCID boundaries, zero-slope reference eligibility, coincident MCID entry and exit, and positive change margins at rounded treatment ties. For the constructed input B-A=0, SE=0.2, MCID=0.2, largest effect and the change rule, the base engine's infinite upper threshold becomes 0.2, then B. Study confidence intervals use each study's own standard error and exclude tau2. The parser refuses extra empty TSV columns and rejects double-quoted fields before calculation. Positive MCID thresholds do not have numerical parity with the saved nmathresh fixtures. No fresh nmathresh execution is claimed.

> GLS treatment effects now undergo three study-residual refinement passes before threshold analysis; the MCID tolerance is unchanged. This corrects the six-treatment review network's lower shift of -1.671875 to name B and C. Scope is narrowed: positive-MCID decision analyses whose fitted effects do not stabilize in those passes are refused with a clear message and no decision thresholds.

This PR changes the numerical engine in both `nma/threshold.js` and `HTA/src/engine/nmaThreshold.js`:
threshold calculations and interval selection repair ties, rank crossings and MCID eligibility;
study confidence intervals use each study's own standard error and exclude tau2.
For the constructed input B-A=0, SE=0.2, MCID=0.2 with the change rule and largest-effect selection,
the base engine's infinite upper threshold becomes 0.2, then B.
The base result was reproduced from `HTA/src/engine/nmaThreshold.js` at local PR base
`275da0a30b9f04ba31ee7cdc9cb539e0f36e3636`; the regression test recomputes the PR result in both engines.

| Engine for that constructed input (rank 1, tau2=0) | Upper shift | Next recommendation |
|---|---|---|
| Base | +Infinity | none |
| This PR | 0.2 | B |

Initial and boundary rank comparisons share a roundoff tolerance; boundary comparisons also use the same
zero-snapped contrast influences as threshold calculations. Persistent ties retain treatment-code order.
For the constructed studies B-A=1 (SE=0.1), C-B=0 (SE=0.2), D-B=-0.5 (SE=0.2), largest effect, rank 1,
tau2=0 and MCID=0, B is selected, the B-A lower shift is -1, then A, and the upper shift is unlimited.
The study is not flagged sensitive: its threshold is outside its study 95% interval.

MCID eligibility uses the same scale-relative roundoff tolerance initially and in the shift constraints.
Boundary comparisons carry that tolerance through division by the constraint slope, so cancellation
in a shallow constraint does not leave an exiting treatment in the next recommendation.
For the constructed studies B-A=0.2 (SE=0.5), C-B=0.5 (SE=0.2), reference A, largest effect,
tau2=0 and decision-rule MCID=0.2, the C-B lower shift is -0.3, then B and C; it is sensitive.
B remains eligible against A when its fitted effect rounds to just below 0.2.

The MCID residual tolerance remains 64 times machine epsilon times the constraint scale, shared by
initial eligibility, shift constraints and their propagated boundary errors. It is an arithmetic
tolerance, not a bound on accumulated error from fitting the normal equations.
In the seven-comparison constructed regression in
`hub/shared/tests/unit/nma-threshold-mcid-eligibility-1237.test.mjs`, reference D, largest effect,
rank 1, tau2=0 and decision-rule MCID=0.25 give A=1/4 exactly, while the unrefined fit returned
0.24999999999999645. For a shift x of s0, exact rational weighted least squares gives
B=160189/181684+(20061/45421)x and A has slope zero. Thus A joins B at
x=-69347/80244 (-0.864201685), replacing the erroneous -1.430237775 followed by no treatment.
The tests also check refits around this boundary, both effect directions, rescaled inputs,
and genuine reference-MCID gaps of 1e-10 that must remain distinct.

The six-treatment constructed regression in
`hub/shared/tests/unit/nma-threshold-boundary-fit-1237.test.mjs` exposes the same fitting error:
B=1/4 exactly, but the unrefined fit returned 0.2499999999999929. For a shift x of s3,
exact rational WLS gives C=221/228+(16/57)x. The lower boundary is x=-107/64 (-1.671875),
with B and C recommended beyond it; D leaves at the same boundary.
The fit now applies three corrections H(y-Xd), evaluating residuals directly from study contrasts.
This addresses cancellation in the fitted effects rather than enlarging the MCID eligibility tolerance.
Positive-MCID decision analysis fails closed if any final correction is nonfinite or exceeds
64 times machine epsilon times the absolute updated treatment effect. This is a bounded stability
check, not a general error certificate for ill-conditioned networks. The regression tests cover
both directions, rescaling, refits across the boundary, and refusal when s4's SE is reduced to 1e-8.

Fitted network effects and standard errors are checked against saved netmeta output.
Positive MCID thresholds and replacement treatments do not have numerical parity with the saved nmathresh fixtures.
Generated R reproduces fitted effects, but does not reproduce the corrected MCID decision thresholds;
repaired rank boundaries can also differ. No fresh nmathresh execution is claimed for these repairs.
The Senn2013 / DeFronzo1995 comparison above documents both the threshold and replacement-set discrepancy.

## Not covered

- `recon_vcov()` (rebuilding a likelihood covariance from a Bayesian posterior, needs non-negative least squares) and the
  contrast-level analysis built on it.
- `thresh_2d()` (two results moving together). `thresh_forest()` is replaced by the page's own plot.
- τ² is entered, not estimated, by this panel; the nma page's main analysis estimates it.
- Bayesian posteriors as input (the engine's `nmaThresh()` accepts them; the panel fits the network itself).

## Licence note

`nmaThresh()` follows the logic of nmathresh, which is GPL-3; this repository is MIT. Same open question as for the other
ports from GPL packages.

## Input contract (one format)

The text box (nma page and HTA page, one shared parser) takes a heading line `study` (or `studlab`), `treat1`, `treat2`,
`TE`, `seTE` in any order, then one row per study comparison. TE is always treat1 minus treat2 (netmeta `pairwise()`
convention). Separator: comma, semicolon or tab. Double-quoted fields are not supported: a field starting
with a double quote causes the entire import to be refused with its line number, before calculation.
Use unquoted fields without embedded separators or line breaks; internal quotes in unquoted names
remain literal characters. Only case, spaces, dots and underscores are ignored in headings;
other punctuation (for example `TE%` or `-TE`) is refused. Blank lines are ignored; `#` has no comment meaning,
so a study named `#2` is retained and a malformed `#`-prefixed row is explicitly rejected.
There is no header guessing, no alias list, no headless input and no
direction option: a missing, unknown, repeated or extra column is refused with a message and nothing is calculated.
A row with the wrong field count, an unreadable number, se <= 0 or equal treatments is named and the panel then refuses to
calculate. This replaces the earlier alias/direction rules that needed a Codex round each.
