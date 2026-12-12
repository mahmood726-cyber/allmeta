# Rare-events GLMM

Binomial-normal GLMM (no continuity correction).

The collapsed optional tools panel runs an independent analysis on the existing
integer events/totals input format. It offers a study subset (comma-separated
one-based row numbers), log-OR standard error, a two-sided normal coefficient
test, selectable confidence levels, optional Student-t inference with k-1 degrees
of freedom and unchanged SE, and an intercept-only prediction interval with t(k-1)
(variance = tau² + SE², as the Cochrane Handbook; metafor's default predict() uses the normal
quantile, which makes the interval equal the CI whenever tau² = 0). The optional study table
uses +0.5 in all four cells only when a cell is zero; it does not change the GLMM
likelihood. Rows dropped by the likelihood remain labelled in this table.

Click **Run optional analysis** after changing its inputs. Results above the panel
are unaffected. UM.RS remains R-only. Events/non-events mapping is not exposed:
R accepts fractional and missing counts that the existing integer-only engine
cannot reproduce. The input format does not support commas inside study labels.

Offline feature tests: `node --test rare-events-glmm/tests/*.test.cjs`. Oracle
fixtures live in `tests/fixtures/parity-oracle.json`; regenerate with
`Rscript --vanilla rare-events-glmm/tests/parity-oracle.R <output.json>` using
metafor 5.2-1 and meta 8.5-0. The synthetic examples are software fixtures, not
clinical evidence. These tests cover the added formulas and selected fits, not
universal engine parity or browser/pixel certification.

The separate **Optional study corrections** panel offers a correction amount and
metafor's `only0`, `all`, `if0all`, and `none` policies. It shows the amount applied
to each row, retains excluded rows with reasons, and marks undefined effects or
variances as NA. Fractional counts and NA/blank counts are supported here. This
study-output calculator does not change the GLMM fit or batch-1 tools. Enter a
matching fitted pooled log OR to add intercept-only response residuals; the panel
does not estimate that coefficient. These are not standardized residuals.

Batch-2 reference data are in `tests/fixtures/parity-b2-oracle.json`; regenerate
with `Rscript --vanilla tests/parity-b2-oracle.R <output.json>` from this app's
directory, using metafor 5.2-1 and meta 8.5-0. Correction and residual comparisons
use `abs(app-R)/max(1,abs(R)) <= 1e-6`. The oracle includes negative corrections,
undefined variances, and refused configurations. No forest, funnel, L'Abbe,
radial, or convergence display is added by this batch; UM.RS remains R-only.

Batch 3 adds a separate collapsed **Optional forest, funnel, L’Abbe and radial
plots** panel. It draws equal-size symbols (no GLMM weights), study and pooled
normal confidence limits on a log-OR forest axis (OR values in tooltips), funnel
SE/variance axes with pseudo confidence contours, L’Abbe logit-risk axes with
arm-specific zero-cell corrections, and centered/uncentered radial coordinates
scaled by `sqrt(vi + tau²)`. The radial view has no effect-size arc. An exact-value
table and explicit omission reasons accompany each SVG. These are selected plot
options, not the entire R plotting interface.

Use **Use batch-1 fit and studies** after a successful optional fit, or enter
matching R coefficients manually. Fractional/missing count plotting is supported;
this does not expand the existing integer-only fit engine. Editing batch-1 inputs
invalidates its transferable fit. Batch-2 residuals also offer **Use matching
batch-1 fit for residuals**, requiring identical selected rows and labels; the
typed coefficient option remains. Original results and plots are unchanged.

`tests/parity-b3-oracle.R` generates `tests/fixtures/parity-b3-oracle.json` using
metafor 5.2.1 and meta 8.5.0. Tests compare actual R plot coordinates and captured
forest confidence segments at `abs(app-R)/max(1,abs(R)) <= 1e-6`, with R
coefficients supplied to isolate plotting from fitting. Fixtures are synthetic
software examples. No new claim of numerical GLMM estimator parity is made.
Convergence diagnostics and leave-one-out remain unavailable in the batch-3 panel;
UM.RS remains R-only. Browser/pixel review is separate from offline DOM tests.

## Optional batch-4 tools

`parity-b4.js` adds a collapsed rank-correlation panel and a separate diagnostic
display at the end of the page. Rank correlation uses the Begg-Mazumdar
standardized fixed-effect residuals and corrected study variances, with exact
Kendall inference by default when there are no ties, including above 50 studies.
Ties use the tie-adjusted normal approximation; users may also explicitly select
normal approximation. Undefined results are reported as null, including the
two-study normal approximation returned by R. Fractional and missing counts are
supported; excluded studies retain their row numbers, labels, and reasons.

Run a batch-1 optional analysis, then click **Show latest batch-1 diagnostics**
to display engine iterations, boundary status, and SE method. Editing or rerunning
batch-1 invalidates the displayed diagnostics. Counts describe this page's solver;
they are not R iteration counts. Engine success is never presented as a certified
gradient check, and unavailable metadata is not inferred.

The reproducible oracle is `tests/parity-b4-oracle.R`, with committed fixtures in
`tests/fixtures/parity-b4-oracle.json` (metafor 5.2.1, meta 8.5.0). Synthetic test
inputs are software fixtures, not research findings. Tests use
`abs(app-R)/max(1,abs(R)) <= 1e-6` for rank tests and `<= 1e-4` for the diagnostic
reference fit. This adds no claim of general numerical solver parity.
Leave-one-out and cumulative GLMM sensitivity are not offered: the existing
engine does not cover R's accepted fractional-count and one-study inputs.
UM.RS remains R-only. Default results and earlier plots are unchanged.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/rare-events-glmm/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Binomial-normal GLMM (no continuity correction).

## Method papers

- Stijnen T, Hamza TH, Ozdemir P. Random effects meta-analysis of event outcome in the framework of the generalized linear mixed model with applications in sparse data. Stat Med. 2010;29(29):3046-3067. doi:10.1002/sim.4040

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the allmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
