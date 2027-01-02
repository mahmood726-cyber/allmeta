# Refined TSA

Trial sequential analysis (TSA) in the browser, following the R package **RTSA 0.2.2**, as an extension of the
allmeta TSA pages. Engine: `shared/refined-tsa.js`. Page: `refined-tsa/index.html`.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection; it can be a section of bundle B7
(P46, trial sequential analysis). Hub listing is pending (integration PR).

## Why a new page instead of changing `tsa/` or `sequential-ma/`
`tsa/`, `sequential-ma/` and `powerma/` were validated for P46 against RTSA 0.2.2 and ldbounds (2,299 of 2,329
checks). Their engines and pages are left byte-for-byte unchanged here, so that validation still describes them.
The new engine is a separate file, and the new page is a separate folder.

## What it does
- **Meta-analysis as RTSA computes it**: Mantel-Haenszel fixed effect (RR, OR, RD), DerSimonian-Laird tau^2,
  random effects with the DL or DL + Hartung-Knapp-Sidik-Jonkman variance, I^2 and diversity D^2. A zero-event arm
  gets +0.5 per cell (only then); trials with no events in either arm are removed and named, and so are
  trials where everyone in both arms had the event (RR, OR). The allmeta profile keeps a double-zero trial for the RD
  and an all-event trial for the RR, each with the +0.5 correction, as `meta::metabin` does.
- **Required information size (RIS)**: the fixed-effect RIS from the pooled-variance formula
  `2 (z_{1-a/s} + z_{1-b})^2 2 p(1-p) / (pC - pI)^2`, and the heterogeneity-adjusted RIS three ways:
  `RIS / (1 - D^2)`, `RIS / (1 - I^2)`, and the tau^2 adjustment (RTSA's `minTrial()`): the smallest number of further
  trials and the participants per trial that bring the random-effects information to the requirement, given tau^2 and
  the current random-effects variance. RTSA's default is the tau^2 adjustment.
- **Boundaries** by exact recursive numerical integration: alpha-spending efficacy boundaries (O'Brien-Fleming,
  Pocock), beta-spending futility boundaries, **non-binding** (efficacy boundaries ignore futility) or **binding**
  (efficacy boundaries account for the futility stopping region), and the **sequential-design inflation factor R**
  (the RIS is multiplied by R so the sequential design keeps its power).
- **Spending convention**, labelled on the page: "total" (allmeta default, Lan-DeMets: the spending function gives the
  total alpha over both sides) or "per side" (RTSA, ldbounds, gsDesign: the spending function at alpha/2 on each side).
- **TSA-adjusted confidence interval** at each look: estimate +/- efficacy boundary x SE (RTSA's definition).
- **Prediction interval** at each look with k >= 2: `mu +/- t_{k-1} sqrt(tau^2 + SE^2)` (RTSA reports none).
- **Living update**: lock the design (RIS and R) at the current analysis, then add trials one at a time; each trial is a
  new look (also when it adds 1% of the RIS or less, which RTSA's retrospective analysis merges into the next look)
  and earlier looks keep their boundaries. (RTSA's retrospective analysis re-estimates the RIS from all data
  every time, which moves every earlier look.)

Two profiles: **RTSA 0.2.2** (DL + HKSJ, D^2 as RTSA computes it, minimum trial count = ceiling of the root) for parity,
and **allmeta** (REML tau^2, D^2 from the random-effects variance, minimum trial count = smallest integer above the
root, tau^2 = 0 refused with a reason). The page defaults to allmeta and the "total" convention.

## Validation
Protocol: `VALIDATION_PROTOCOL.md` (pre-registered in commit 7e5425c3, amendments A1-A3 before any comparison).
Reference: RTSA 0.2.2, metafor 5.2.1, mvtnorm, R 4.6.0 (desktop-iljmsi3), and an independent exact reference written in
R (`tests/oracle.R`). Results: `tests/fixtures/comparison-summary.json`: 14,551 of 16,110 page checks pass; the 1,559 failures are 1,505 R limitations and 54 specification ambiguities, none classed as app defect (plus 91 of 91 reference self-checks). Amendments A4-A6 were made after results were seen and are labelled post hoc.

Regenerate the reference: `Rscript --vanilla refined-tsa/tests/oracle.R refined-tsa/tests/fixtures/oracle.json`
(needs RTSA, metafor, metadat, mvtnorm, jsonlite; about 20 minutes). Re-run the comparison:
`node refined-tsa/tests/run-comparison.cjs --write`. Tests: `node --test "refined-tsa/tests/*.test.cjs"` (the planted-defect test takes about an hour on a slow machine).

## Where it is better than R (each with a test)
| Claim | Test |
|---|---|
| Boundaries are exact where RTSA's are not: at looks that spend <= 1e-8 of alpha RTSA reports 20 or stops its search at 1e-9; the page matches an independent exact reference (R recursive integration, checked against mvtnorm) to 1e-6. | `tests/beats-r-tiny-spend.test.cjs` |
| RTSA overflows 32-bit integer arithmetic in its Mantel-Haenszel variance when counts are stored as integers (as metadat ships dat.bcg): fixed-effect z-values silently become NA, and with `fixed = TRUE` it stops. The page gives RTSA's own double-precision answer. | `tests/beats-r-integer-overflow.test.cjs` |
| When the tau^2 trial-count root is an integer (including tau^2 = 0), RTSA's first column (the one `RTSA()` uses as the RIS) is Inf/NaN; the page uses the smallest integer above the root (finite, meets the requirement) and refuses tau^2 = 0 with a reason. | `tests/beats-r-tau2-root.test.cjs` |
| RTSA asks for an `order` column but `data[sort(data$order), ]` leaves the rows in data order, so the requested order has no effect; the page (allmeta conventions) applies it. | `tests/beats-r-order.test.cjs` |
| A prediction interval with t(k-1) at every look, equal to metafor's to 1e-8; RTSA reports none. | `tests/beats-r-pi.test.cjs` |

Where it is NOT better: two-sided binding futility differs from RTSA by up to a few 1e-3 in z (a different but
documented solution of the binding equations, not shown to be more correct against RTSA's own definition); RTSA's
stage-wise inference after stopping is not implemented; the page is slower (binding designs take seconds).
In its RTSA profile the page reproduces two RTSA behaviours it does not endorse, for parity: the ignored `order`
column and the fixed-effect TSA-adjusted CI that uses the inverse-variance SE around the Mantel-Haenszel estimate.

## What it does not do
- No stage-wise (median-unbiased) estimate, p-value or confidence interval after a boundary is crossed (RTSA's
  `inference(inf_type = "sw")`).
- No continuous (MD) outcomes on the page (the RIS function accepts MD; the analysis pipeline is binary only).
- No HSDC or rho spending in the page (the engine has them; RTSA's `boundaries()` does not pass their parameters).
- Two-sided binding futility is solved on the full two-sided continuation region; RTSA uses the upper region only and
  stops its iteration early, so the two differ (a pre-registered specification ambiguity, not an error of either).
- The plot is a simple SVG; no download of figures.
- Not checked by a clinician; the worked example is a methods example, not advice.

## Citation
Wetterslev J, Thorlund K, Brok J, Gluud C. Trial sequential analysis may establish when firm evidence is reached in
cumulative meta-analysis. J Clin Epidemiol 2008;61:64-75. doi:10.1016/j.jclinepi.2007.03.013.
Wetterslev J, Thorlund K, Brok J, Gluud C. Estimating required information size by quantifying diversity in
random-effects model meta-analyses. BMC Med Res Methodol 2009;9:86. doi:10.1186/1471-2288-9-86.
RTSA: Soerensen AL, Olsen MH, Lange T, Gluud C. RTSA: Methods for Sequential Meta-Analysis, R package 0.2.2 (2023),
https://github.com/AnneLyng/RTSA. Group-sequential methods: Jennison C, Turnbull BW. Group Sequential Methods with
Applications to Clinical Trials. Chapman & Hall/CRC, 2000. Lan KKG, DeMets DL. Biometrika 1983;70:659-663.

No standalone RTSA methods paper was found (the package's DESCRIPTION cites Wetterslev 2008 and Jennison & Turnbull
1999); the formulas here were taken from the RTSA 0.2.2 R source.
