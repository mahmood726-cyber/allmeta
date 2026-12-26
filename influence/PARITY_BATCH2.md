# P11 influence: parity batch 2

> **Landing note (lane p30take, 30 Nov 2026).** Moved from the repo-root `PARITY_BATCH.md`, which collided with another batch's notes. The 'remain for the reviewer' / TO_CHECK_IN_R lines below are superseded: lane p11v ran metafor 5.2.1 (`ref_b2.R`) and the page matched every value in Chrome, Firefox and WebKit (real corpus 9594/9594 per field, synthetic 294/294, worst relative difference 1.3e-12), with all 7 planted defects caught. Evidence: lane p11v score files (out/score_*.txt), kept with the lane records outside the repo.


Scope: audit rows **52, 53, 55, 56, 58, 59**. This batch adds an independent residual/matrix panel for the existing intercept-only REML, inverse-variance-weighted, z-test model. It does not change the fit, any previous displayed number, batch-1 exports, or shared files. No external network access, installs, git commits, or release actions were used.

## Formulas and R mapping

Write `v_i = SE_i^2`, `t = tau2`, `a_i = v_i+t`, `w_i = 1/a_i`, `S = sum(w_i)`, `mu = sum(w_i*y_i)/S`, `h_i = w_i/S`. Here `X` is a column of ones. Deleted-model quantities carry `(-i)`. Computation reads the completed full and deletion fits already produced by the app; it does not estimate tau-squared again.

| Audit row | Feature | R function / argument | Exact algorithm |
|---|---|---|---|
| 52 | Deleted residual and its SE | `rstudent(res)` fields `resid`, `se`, `z` | `d_i = y_i-mu_(-i)`; `s_i = sqrt(v_i+tau2_(-i)+SE(mu_(-i))^2)`; `z_i=d_i/s_i`. Invalid deletion fits give null values and a study-specific explanation. [Residual diagnostics documentation](https://wviechtb.github.io/metafor/reference/residuals.rma.html). |
| 53 | Internally standardized marginal residuals | `rstandard(res, type="marginal")` (default) | `e_i=y_i-mu`; `s_i=sqrt(a_i-1/S)=sqrt(a_i*(1-h_i))`; `z_i=e_i/s_i`. The latter form reduces cancellation. At zero denominator z is undefined, not zero. [Residual diagnostics documentation](https://wviechtb.github.io/metafor/reference/residuals.rma.html). |
| 55 | Raw residuals | `residuals(res, type="response")` | `e_i=y_i-mu`. [Residual diagnostics documentation](https://wviechtb.github.io/metafor/reference/residuals.rma.html). |
| 56 | Signed Pearson residuals | `residuals(res, type="pearson")` | `e_i/sqrt(v_i+tau2)`; no leverage correction. [Residual diagnostics documentation](https://wviechtb.github.io/metafor/reference/residuals.rma.html). |
| 58 | Full hat matrix | `hatvalues(res, type="matrix")` | `H=X(X'WX)^(-1)X'W`; hence `H_ij=w_j/S`. Generally nonsymmetric; rows sum to one, `H^2=H`, `trace(H)=1`. [Hat values documentation](https://wviechtb.github.io/metafor/reference/hatvalues.rma.html). |
| 59 | Full weight matrix | `weights(res, type="matrix")` | `W=diag(1/(v_i+tau2))`, with zero off-diagonals. These are raw precisions, unlike percentage weights returned by the default diagonal presentation. [Weights documentation](https://wviechtb.github.io/metafor/reference/weights.rma.html). |

Documentation URLs are citations for reviewer reference, not pages fetched in this offline session. metafor 5.2.1 execution and exact version-specific API behavior remain for the reviewer. The tests use hand arithmetic from the formulas, not invented R output. The existing corpus is not relabeled as a new oracle.

## Static versus dynamic disclosure

| Item | Static or dynamic | Rationale |
|---|---|---|
| Formulas, audit IDs, schema, field names | Static | Interface/mathematical definitions above. |
| REML / z / 95 / intercept-only metadata | Static | Describes the existing page contract; no new estimator or test selector. |
| Leverage warning threshold 0.99 | Static app warning policy | A numerical caution, not an R influential-case cutoff. Does not change flags or estimates. |
| Matrix viewport up to 10 rows by 10 columns | Static presentation choice | Starting row and column expose every entry; full matrices export without viewport truncation. |
| Seven significant digits in the new tables | Static presentation choice | Exact doubles retained in data attributes and JSON; old formatting untouched. |
| Residuals, matrices, warnings, labels, export inputs and version | Dynamic | Derived from the current completed input and fitted model. No research values are hardcoded. |
| Test fixture effects and fixed variances | Static, tests only | Hand-derived mathematical examples, not data presented as research results. |

## User-facing advantage over R

The panel explains **which study has leverage >= 0.99**, that internal standardization can be unstable, and suggests inspecting its SE and units. It displays undefined z values explicitly and preserves an explanatory warning in the reproducible JSON. It also refuses nonpositive/nonfinite SEs and variance/precision overflow or underflow with a study-specific message. `advantage: visible high-leverage warning...` is a regression test that failed before the module existed and passes only when the warning is present in rendered output. The threshold is advisory, not an outlier decision rule.

R behavior: `rstandard` returns residuals, SEs and z values; the exact warnings and handling of a floating-point unit-leverage case in metafor **5.2.1 are TO_CHECK_IN_R**. No unverified claim that R silently accepts that case is made. The app's additional interface combines the explanation, matrix inspection and full-precision export without requiring the user to write R glue code. The exported R script prints the six diagnostics for independent inspection; it does **not** add them to the old script's numerical comparison count.

## Limitations inventory

Reviewed `influence/index.html`, `influence/README.md`, and `influence/RETROFIT_AUDIT.md` for `not offered`, `not supported`, `limitation`, `not implemented`, `only`, `cannot`. Code comments and historical claims are distinguished from current restrictions.

| Existing statement / restriction | Verdict |
|---|---|
| README and footer: intercept-only REML random-effects model | Estimators: CLOSED beside the frozen REML output by the "Influence under any tau^2 estimator" panel (`influence/estimator-panel.js`): `influence()` and `leave1out()` for EE, DL, HE, HS, SJ, ML, REML, EB and PM, matched to metafor 4.8-0 over the pinned corpus (`hub/shared/tests/unit/b1-influence-estimators.test.mjs`). Moderators, other tests and custom weights REMAIN. |
| At least three studies; cannot re-pool when fewer than three remain | REMAINS. k=2 influence behavior and failure semantics need the R oracle and a separate analysis-contract change. |
| Input `effect, SE[, label]`, invalid lines refused; CSV `study, yi, vi` | REMAINS by design. Optional missing-row dropping, clusters and user weights are outside this residual batch. |
| LOO axis comment: log scale is not offered because effects are on analysis scale | REMAINS by design; transformed axes/back-transformation are separate audit features. |
| Fixed-effect radial plot; fixed +/-2 band | CLOSED beside the unchanged plots by the "Radial and Baujat plots for any model" panel (`influence/radial-re.js`): `radial()` and `baujat()` for FE or random effects (REML, DL, PM, ML, HE, SJ, EB, HS) at a chosen level, with metafor's band, arc axis and tick values, matched to metafor 4.8-0 over the pinned corpus (`hub/shared/tests/unit/b1-influence-radial.test.mjs`). The existing fixed-effect plot and its +/-2 band are unchanged. |
| Existing residual display supplies deleted z only (audit row 52) | REMOVED in this batch: the new panel displays deleted residual, SE and z, marginal standardized residual/SE/z, raw and Pearson residuals. |
| Existing hat/weight presentation supplies diagonal only (rows 58-59) | REMOVED in this batch: all entries are accessible through the matrix viewport and full JSON matrices. |
| Historical RETROFIT_AUDIT: textarea-only/no CSV; auto-only axes; no exports; no URL persistence; no reset/undo; no tooltips | REMAINS as a historical record, not a current limitation. Current index already loads and wires these shared modules. This batch does not rewrite old audit evidence. |
| Historical RETROFIT_AUDIT: chart downloads deferred/out of scope | REMAINS as a historical record; current page already loads plot-export and batch 1 wires plot downloads. No work repeated. |
| Comments saying modules write only into their panel, SVG-only renderer, and influential-studies-only filtering | REMAINS by design; these describe isolation/rendering/filter behavior, not missing analytical functionality. |
| R-script comparison covers model/LOO/influence values; Baujat/radial inspection only | REMAINS. New residual/matrix R calls also print for inspection only until reviewer oracle validation. The README's broad legacy claim that the script checks every displayed value is not expanded or relied on. |
| New viewport is limited to 10 x 10 at once | REMAINS by design for usable large matrices; it does not limit coverage. All positions can be selected and full matrices exported. |

Conditional BLUP residuals, Cholesky residuals, QQ plots, new estimators/tests, transformed outputs and the other unselected audit rows are not implemented. Batch-1 export schema stays unchanged; the new full residual/matrix schema is `influence-residuals-v1`.

## Test-first evidence and verification

Before implementation: `node --test influence/tests/parity-b2.test.cjs` exited **1**, with **0 pass / 1 fail** (module load failure, `Cannot find module '../parity-b2.js'`). This proves the new test file was run before the implementation existed; it does not claim that ten individual assertions ran in that red phase.

Final verification (2026-11-28; Node v24.15.0):

### Final unit run: PASS (one explicit oracle TODO)

Command: `node --test influence/tests/parity-b2.test.cjs influence/tests/batch1.unit.test.mjs`

```text
 tests 38
 suites 0
 pass 37
 fail 0
 cancelled 0
 skipped 0
 todo 1
 duration_ms 8351.9228
```

The 37 passes comprise all 24 existing batch-1 unit tests and 13 new tests. The TODO is explicitly named `TODO_R: reviewer checks all six diagnostics against metafor 5.2.1 on heterogeneous corpus, boundary tau2 and near-unit leverage`.

### All JavaScript test files: 38 PASS, two dependency failures, one TODO

All `.test.cjs`, `.test.mjs`, and `.spec.mjs` files in `influence/tests` were enumerated and passed to `node --test` (five files, including the pre-existing Playwright specs). Output excerpts:

```text
PASS offline real Chrome UI contract (installed Python Playwright) (74057.1041ms)
Error [ERR_MODULE_NOT_FOUND]: Cannot find package '@playwright/test'
  imported from influence/tests/batch1.spec.mjs
Error [ERR_MODULE_NOT_FOUND]: Cannot find package '@playwright/test'
  imported from influence/tests/sanity.spec.mjs
 tests 41
 suites 0
 pass 38
 fail 2
 cancelled 0
 skipped 0
 todo 1
 duration_ms 75834.3897
```

Exit status was **1**, not a full-suite PASS. Both failures occurred while loading the existing Playwright specs, before their assertions ran. Those specs need their Playwright runner and an environment with `@playwright/test`; nothing was installed. See `influence/STUCK_FAILURES.md`. The folder's existing Python suites were not executed by Node; the new Python browser helper was executed by the new `.cjs` browser test.

The real Chrome check used the already-installed Python Playwright and system Chrome, a temporary server bound to `127.0.0.1:8000`, and a route that aborts nonlocal page requests. It verified:

- One mount and one script tag; both details panels open and render.
- Existing result JSON and study-table HTML remain byte-identical while navigating the new matrices.
- Matrix navigation and visible rejection of an invalid starting row.
- Actual JSON and R downloads, including the six new R diagnostic calls.
- Immediate removal of stale results and disabled exports after editing the source.
- A visible near-unit-leverage warning on a zero-effect, highly unequal-precision example.
- User HTML remains text and creates no image element.

The browser and local HTTP server are closed in `finally` blocks. No global browser termination was used.

### Earlier verification outcomes (not hidden)

1. Required red run before implementation: 0 pass / 1 module-load failure (`parity-b2.js` did not exist).
2. First combined unit run while wiring was incomplete: 36 pass / 1 fail / 1 TODO. The failure correctly detected the missing R-builder hook; the two hooks are now present.
3. First browser-inclusive run: 37 pass / 1 fail / 1 TODO. The last browser assertion compared lowercase text against CSS-uppercase `innerText`. The existing `th { text-transform: uppercase }` rule was verified; the test now checks unstyled DOM `textContent`. The no-created-image-element assertion already passed.
4. `node --test influence/tests`: 0 pass / 1 load failure because this Node version treats that directory argument as a module path. Corrected by enumerating the files, with the outcome above.

### Final review and remaining work

`node --check influence/parity-b2.js`, `node --check influence/r-script.js`, and `git diff --check` produced no syntax/diff errors. The source diff in `index.html` is exactly one panel mount plus one script tag. The panel is nested within the existing presentation-controls panel so its controls are excluded from the existing autosave selectors; it does not change the input/analysis contract. The R-script diff is two guarded additions. No shared files were edited.

Second-pass review: audit identifiers, the metafor version, variance/SE distinctions, raw versus percentage weights, full versus deleted tau-squared, and undefined-value handling were checked. No new trial identifiers, study dates, or research-result claims were introduced. Source rows/labels remain dynamic. This is an implementation handoff, not an R-certified release or Overmind ship verdict.

Additional inventory clarification: the README's browser-only/no-server design REMAINS by design; the historical comment about the old saved-bus-only Verify-in-R behavior describes a previously fixed path and is not a new limitation. No omitted analytical feature outside the six selected rows is claimed complete.

Reviewer work: fill the TODO_R oracle checks, verify the exact version-specific near-unit-leverage behavior, and run the two pre-existing Playwright specs in the review environment. The exported script prints new diagnostics for inspection; automatic R numerical assertions for these new fields remain unimplemented.
