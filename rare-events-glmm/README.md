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
are unaffected. UM.RS is not offered in this panel (see the UM.RS panel below). Events/non-events mapping is not exposed:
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
radial, or convergence display is added by this batch; UM.RS is not part of this batch.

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
UM.RS is not part of this batch. Browser/pixel review is separate from offline DOM tests.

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
Cumulative GLMM sensitivity is not offered: the existing engine does not cover
R's accepted fractional-count and one-study inputs. Leave-one-out is in its own
panel for whole counts and at least 3 studies (next section).
UM.RS is not part of this batch. Default results and earlier plots are unchanged.

## Leave-one-out

`leave-one-out.js` adds a collapsed panel that refits UM.FS, CM.AL or CM.EL without each study and shows the odds ratio, interval, tau²,
change in log odds ratio, DFBETAS and Cook's distance, and names the studies whose removal changes whether the interval excludes 1.
metafor 5.2.1 has no `leave1out()` or `influence()` method for `rma.glmm`; the refits were checked against a loop over `rma.glmm` in R
(`validation/glmm-leave-one-out/RESULTS.md`). The panel offers an R script with that loop. Default results are unchanged.

## UM.RS in the browser

`umrs.js` adds a collapsed panel at the end of the page, **UM.RS: random study effects, fitted in
the browser**. It fits metafor's `rma.glmm(measure = "OR", model = "UM.RS")` with its defaults: two rows
per study, random study intercepts (sigma²) and an independent random treatment effect (tau²,
`(group || study)` with group = ±1/2), and lme4's Laplace approximation (metafor sets `nAGQ = 1` for
this model). It reports the log OR, SE, z, p, CI, tau², sigma², I², H², the Wald and likelihood-ratio
heterogeneity tests (k - 1 df), logLik, deviance, AIC, BIC and AICc, with the metafor call to check it in
R and a JSON download. The result clears when its inputs change. The main table above, its UM.RS R
script and every earlier panel are unchanged.

The SE follows lme4's `vcov()`: the finite-difference Hessian when lme4 computes one (fewer than 20
parameters, no sd parameter below 1e-4, positive definite), otherwise the RX approximation. When a
treatment arm has no events or only events, that study's own log OR is infinite in the saturated model:
the likelihood-ratio test uses the supremum of its likelihood and the Wald test its limit (that study's
term vanishes; glmer's Hessian is then singular and lme4 uses RX), which R approaches where glmer stops
the diverging coefficient. The panel says when this applies.

Reference: `hub/shared/tests/fixtures/rare-events-umrs-reference.json` (metafor 4.8-0, lme4 2.0-1,
R 4.5.1), built by `hub/shared/tests/_umrs_gen.mjs` from this page's fixtures and metadat 2×2 datasets;
test: `node --test hub/shared/tests/unit/b1-rare-events-umrs.test.mjs`. The page agrees with metafor run
with a tight glmer control (PIRLS `tolPwrss` 1e-12) to 2.5e-5 relative or better (QE.Wld: 1.5e-3 where
glmer could only run the saturated model's PIRLS to 1e-11, so its own Hessian is noisier). With lme4's default
PIRLS tolerance (1e-7) glmer's log-likelihood is not the converged Laplace value and its Hessian, so
metafor's default SE, can differ from the page by up to about 1e-2 (relative); the page's
log-likelihood is never below glmer's.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/rare-events-glmm/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Binomial-normal GLMM (no continuity correction).

## Method papers

- Stijnen T, Hamza TH, Ozdemir P. Random effects meta-analysis of event outcome in the framework of the generalized linear mixed model with applications in sparse data. Stat Med. 2010;29(29):3046-3067. doi:10.1002/sim.4040

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->

## Publication bias sensitivity analysis (Copas-Heckman)

`copas-heckman.js` (engine) and `copas-heckman-ui.js` (collapsed panel at the end of the page) show how the pooled odds ratio changes if
small studies were less likely to be published than large ones: Zhou et al., Stat Med 2026, doi 10.1002/sim.70595. The model is the page's
CM.EL (exact) or CM.AL (approximate) likelihood, given that each study was published; the chance of publication rises with the square root
of study size and the user chooses it for the smallest and the largest study. No +0.5 is used. The first table row is the page's own fit.
The profile-likelihood interval and the point where the conclusion changes are additions of this page, not part of the paper.
Comparison with the paper's tables and with a separate R likelihood, simulation and limits: `validation/copas-heckman-rare/RESULTS.md`.
Tests: `node --test hub/shared/tests/unit/copas-heckman-rare.test.mjs`, browser `hub/shared/tests/copas-heckman-rare.spec.mjs`.
