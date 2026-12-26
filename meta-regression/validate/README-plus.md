# Multiple-moderator validation

This extension is confined to `#alm-plus`. It fits ML meta-regression with two
or three numeric moderator columns, optionally adding the product of the first
two. The additive comparison adds the remaining moderators to a model with the
first moderator; the interaction comparison adds that product to the additive
model. Both fits use exactly the entered rows. Invalid or missing entries refuse
the entire analysis. An intercept is always included. Indicator columns can
represent categorical variables; automatic factor coding is not implemented.

Meta-regression has no in-app original Validate panel or `validate/MANIFEST.json`;
the paper's original validation is the public archive
`mahmood726-cyber/metaregression-reproducible` (v1.0.0, app commit `e47acf1`).
Its browser runner (`bench/run_app.cjs`, same extraction code, Edge) was replayed
over all 1,742 archive configurations on three trees: the archived `e47acf1`
bytes, `main` at `da66b89`, and this branch. Scored with the archive's own strict
comparator (`analysis/checks.py`), each gives **129,867/129,903** primary checks
(the same 36 documented differences, none unexpected) and 82,680/91,515
experimental location-scale checks, and every one of the 1,742 extracted records
(estimates, cards, SVG coordinates, permutation and LS results) is identical
across the three trees. The `shared/ma-core.js` REML change on `main` therefore
does not alter this app's outputs on that corpus (the app uses only
`predictionInterval` from that file). Six of the seven original inline scripts
are unchanged. The seventh, which installs the original autosave, now passes the
same default selector list restricted to elements outside `#alm-plus`, so the
original autosave stores exactly the keys and positional `idx:N` indices it
stored on `main` (checked in `meta-regression-usability.spec.mjs` against the
key set captured on `main`, with a planted negative). Two computation/serialised
DOM scenarios match exactly before and after loading the extension. The existing
external Validate (R) button remains.

## Reference calculation

`reference.R` independently uses `metafor::rma(..., method="ML", test="z")`,
`anova.rma`, `logLik`, `AIC`, `BIC`, `predict.rma`, and `weights.rma`. AIC and
BIC are the ML fit statistics, counting the heterogeneity parameter. LRT degrees
of freedom are the difference in coefficient counts. The prediction grid has
41 points spanning the first moderator, with the other moderators held at their
arithmetic means. Confidence intervals describe the fitted mean, not prediction
intervals for new studies. Bubble area is proportional to ML weight; observed
effects are unadjusted. This implements the quantities used in a regression
plot; it does not reproduce `regplot`'s graphical size defaults.

Desktop versions: metafor 5.2-1 (printed by `packageVersion` as 5.2.1), metadat
1.6.0, jsonlite 2.0.0; R 4.6.0. No packages were installed for this task.
The generator enforces these package versions and logs `.libPaths()` and versions.
The reference uses **non-default** metafor control settings,
`control=list(threshold=1e-12*max(1,var(yi)), stepadj=0.5, maxiter=10000)`.
Default `rma(method="ML")` stops earlier and can differ from these (and from the
page) in the third decimal place; in the independent review, default-control
fits had log likelihoods up to 6e-4 lower, that is, they were less converged.
metafor's boundary likelihood check and raw model-matrix eigenvalue threshold
`evtol=1e-7` are kept. The engine evaluates that eigenvalue gate accurately
(Jacobi on X'X); metafor uses LAPACK `eigen(crossprod(X))`, which can return a
negative rounding-noise eigenvalue for designs mixing very different moderator
scales (see "Documented divergences"). A preliminary standardised-design rank
check refuses redundant columns. This is the app's own stricter rule:
default metafor would instead drop the redundant column with a warning. The JavaScript implementation uses reorthogonalised
weighted QR, with internal centring/scaling, and separate normal/chi-square tail
calculations. No fitted results or dataset identifiers enter the estimator.

Closed quantities (grid and moderator means) compare within
`1e-9 * max(1, abs(reference))`. Iterative fit outputs, including quantities
depending on estimated tau-squared, use the corresponding bound with `1e-6`.
Every p-value uses absolute `1e-9`. Counts, vector lengths, model terms, status
and refusal reasons compare exactly. Output fields and array shapes are also
checked. Displayed values use 12 significant digits; JSON exports preserve the
computed doubles and include all prediction-grid and weight values.

## Corpus and counts

`plus/candidates.json` accounts for all 114 metadat entries, with 126 outcome
candidate records. Explicit precomputed effect/variance pairs and supported
raw-data contrast mappings are in `generate-plus.R`. No variable meaning is
inferred from numeric values. Each candidate lists available and selected numeric
moderators, row exclusions and sampling. Datasets without an unambiguous supported
contrast or two varying numeric moderators are excluded with a reason; nested,
network, diagnostic and specialised structures are not converted automatically.
The first three eligible moderators are chosen using the documented priority
list, then column-name ordering. This is a numerical test corpus, not a set of
recommended substantive analyses; some datasets contain dependent effects.

Each configuration retains the first 80 complete finite rows in source order.
Rows omitted by that bound are listed separately from incomplete/invalid rows.
There are 194 configurations from 43 metadat datasets, 5,972 configuration-row uses and
1,601 distinct dataset/row pairs. Coverage is 54 two-moderator additive, 54
two-moderator interaction, 43 three-moderator additive and 43 three-moderator
interaction configurations. `dat.bcg` and `dat.colditz1994` contain the same
trials, so their two-moderator additive and interaction configurations are exact
repeats (corpus entries 35/65 and 36/66, 1-based): the corpus has 42 distinct data
sources and 192 distinct configurations. The repeats are kept so that the pinned
bytes and counts stay unchanged. R produces 162 fitted results and 32 refusals.
Of these, 28 are metafor's own refusals: 24 fail its raw model-matrix gate and
four lack residual degrees of freedom. The other four are the redundant-column rule
described above, applied identically by `reference.R` and the engine. Refusals
match metafor on the pinned corpus; see "Documented divergences" for designs
outside it. For a rank refusal the page adds a hint to centre or rescale the
moderators; the 24 gate refusals are interactions of large-valued moderators
(for example year with sample size), which fit after centring.

The manifest pins **52,573 numerical/structural checks** plus **194 aggregate
render checks**, giving **52,767** expected panel checks. Numerical tests pass
52,573/52,573. The DOM harness passes 356 checks (194 displays and 162 JSON
exports), 104,952 numerical/structural negative probes, and 251 display negative
probes. All 162 fitted plots also pass independent SVG coordinate/weight checks
against R; four deliberate point, curve, band and radius corruptions fail those
checks. These are serialised SVG checks, not browser paint checks. The suite also
runs invalid-input and singular-design assertions. Desktop R
executes the generated live-panel script for four successful model shapes and
one refusal: 1,301/1,301 quantities match. This last result tests the R script
protocol, **not webR execution**.

In Edge 155 (Playwright 1.64, `--workers=1`) the panel's full replay passes
**52,767/52,767** checks, and all seven tests in
`hub/shared/tests/meta-regression-plus.spec.mjs` pass, including the 57 plot
corruptions, the SHA-256 tamper rejection and the live webR tier (local webR
0.5.5 bundle and pinned metafor, served same-origin with no external network).
`meta-regression-usability.spec.mjs` adds five tests (one-click example,
row/column-specific refusals including hexadecimal/binary/octal literals, keyboard
fitting, axe WCAG 2 A/AA scan, 375 px layout, and the original autosave key set),
each with a planted negative.

## Documented divergences

`plus/divergences.json` (SHA-256 pinned in the manifest as `documentedDivergences: 3`)
holds three synthetic designs from the independent review of PR #149 (`syn138`,
`syn196`, `syn281`). Each has one moderator near 1e-3 and another near 1e5.
metafor refuses all three with "Model matrix not of full rank. Cannot fit model."
(confirmed on metafor 5.2.1 by the reviewer and on 5.0.1 for this file), because
`eigen(crossprod(X))` returns -5.0e-7, -3.4e-6 and -7.4e-7. The accurate smallest
squared singular values of X are 6.1e-6, 3.2e-6 and 7.3e-6, above the threshold.
The engine fits them, and its results agree with the same `reference.R` calculation
with only the gate disabled (`control evtol=-Inf`) in 874/874 checks, using the
corpus tolerances. `numeric.test.mjs` asserts the divergence (engine fits, metafor
refuses) and the agreement, and shows that a changed coefficient fails. These
designs are not part of the 52,767 panel checks.

## The validation panel

“Validate the extras in R” uses the existing `shared/alm-validate.js` framework,
without changing that shared file. Its live tier supplies the current rows to
the metafor routines supported by the shared webR tier (metafor 4.8-0); package
versions and any differences are reported by the framework. Its replay tier fetches or accepts the pinned JSON
files, verifies SHA-256 against embedded pins, and then recomputes each fit and
render. Cached verified files can be replayed without a network connection;
file mode uses the framework's file picker. Hashes are on UTF-8 LF bytes.
The replay restores the user's inputs, result and control state in a `finally`
block. Original inputs, outputs, storage and URL state are not written, and
the extras' own inputs are excluded from the original app's autosave.

## Plot contract and scope

The panel checks coefficient and summary values, their row/column association,
labels, refusals, held moderator values, and the plotted bubbles, regression
line, confidence band, tick marks and titles. Numerical results are compared to
R independently of the render contract. The latter creates a clean reference
render with a captured renderer and stylesheets in a closed shadow tree, in the
same browser. It compares structure, effective screen bounds and every curve
vertex within 0.02 CSS pixels. Computed CSS properties compare against the clean
render, excluding custom properties and non-paint cursor/origin metadata.
Ancestor hiding, opacity and clipping are checked separately. This uses DOM and
style geometry; it is not screenshot-based occlusion detection.
Separately, study marks calibrate the data-to-coordinate mapping, and every
curve/band vertex is inverted back to its R-validated value. Bubble area ratios
are checked against R weights; this does not depend on the renderer's scale
function.

Axis scales are inferred from the entered study marks supplied to R, using their
effective screen positions. Two distinct marks must span at least 0.02 CSS pixels.
Tick text uses six significant digits and allows half a final digit plus a
floating-point cancellation allowance. If marks do not determine a scale, the
axis label values are reported as **not checked**, rather than inferred from
renderer metadata. The browser suite includes clean light/dark and narrow/wide
views, and 57 plot corruptions covering every plotted role; all pass in Edge.

The panel does **not resist CSS deliberately injected into the page**. It does
not validate every prose statement, arbitrary page tampering, clinical
appropriateness, dependent-study modelling, or untested input configurations.
The reference renderer is captured at initialisation; it is not a security
boundary against changes made before that capture. In file mode, stylesheets
whose rules the browser disallows reading cannot be copied into the reference;
file-mode plot acceptance also needs browser verification.

## Reproduction

From the repository root in PowerShell:

```powershell
$env:R_LIBS_USER='<library containing metafor 5.2-1 and metadat 1.6-0>'
$env:R_LIBS='<library containing jsonlite>'
$env:R_ENVIRON_USER='NUL'
& <R 4.6.0>/bin/Rscript.exe meta-regression/validate/generate-plus.R
node meta-regression/validate/check-numeric.mjs
node meta-regression/validate/pin-plus.mjs
```

The DOM harness requires `linkedom`; set `LINKEDOM_MODULE` to its `esm/index.js`
if it is not installed in the normal module search path (for example
`npm install --no-save linkedom` in `hub/shared/tests`); it is not a runtime app
dependency.

```powershell
node --test-isolation=none --test meta-regression/validate/numeric.test.mjs
node meta-regression/validate/baseline-dom.mjs after-dom
node meta-regression/validate/check-live-script.mjs build
& <R 4.6.0>/bin/Rscript.exe meta-regression/validate/plus/live-protocol.R 2>&1 | Out-File -Encoding utf8 meta-regression/validate/plus/live-protocol.log
node meta-regression/validate/check-live-script.mjs
```

Keep `baseline-dom.json` unchanged: it was captured before the page edit.
`baseline.mjs` is an optional browser counterpart; the stronger before/after
evidence is the archive replay described above. `baseline-dom.mjs` loads the extras for the after comparison but
uses a minimal validation-widget mount in the DOM emulator.

From `hub/shared/tests`, with dependencies installed:

```powershell
$env:PW_CHANNEL='msedge'
npx playwright test meta-regression-plus.spec.mjs meta-regression-usability.spec.mjs --workers=1 --reporter=list
```

The repository Playwright configuration serves port 8088. Include `--grep-invert
@slow` to skip the live webR test, which boots the same-origin webR bundle in
`r-shiny/shinylive/webr/` (about two minutes). On a heavily loaded machine the
default 30 s per-test timeout can be exceeded by page loading alone; pass
`--timeout=120000` in that case.

## Location-scale: why the archive replay disagreed with metafor (26 Dec 2026)

Re-fitting the archive's 1,731 location-scale configurations (`data/corpus.json` of metaregression-reproducible) with
`shared/location-scale.js` and comparing log-likelihoods with the archive's fresh R fits (`outputs/validate_R_LS_table.csv`):

| | before | after multi-start search |
|---|---|---|
| page log-likelihood equals R's (1e-6) | 1,574 | 1,502 |
| page below R (page optimiser fault) | 28 (up to 11.8 log-likelihood units; all ended at a boundary where every tau-squared is 0) | 0 |
| page above R (metafor stopped short) | 40 | 140 (132 by more than 0.001, 75 by more than 0.1, largest 5.74) |
| R refused or failed to fit | 89 | 89 |

The page's fit now starts from a grid (intercept shifted 0, +-3, -10, -30; slope +-1, +-3, +-10, +-30 standardised units) and keeps the best of three simplex runs.
For the 140 cases above R, ten were re-run in webR with metafor 4.8.0: the independent R likelihood at the page's scale
coefficients equals the page's value to 1e-9, the gradient there is zero (|g| < 3e-8), and metafor's default fit (and, in most cases, BFGS and
Nelder-Mead) ends lower. Where tau-squared is 0 at every study, or at all but one, the data do not determine alpha (a very negative scale intercept
alone does not mean this: dat.demir2022/e1/alpha has intercept -53 and slope 57, with tau-squared up to 0.42), so alpha itself differs between programs while the log-likelihood and the location estimates agree: the strict 1e-6 comparison of alpha therefore fails.
Test: `hub/shared/tests/unit/location-scale-multistart.test.mjs`.
