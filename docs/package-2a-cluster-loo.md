# Cluster-out refits on multilevel-ma and rve-meta

The cluster-out control removes every row of one study, refits the same model on the remaining rows, and repeats for each study. The table includes the original fit, coefficient estimates, standard errors, 95% confidence intervals and variance components. CSV export retains full numerical precision and includes named refusals rather than silently omitting unsuccessful deletions. Editing inputs or fitting again cancels pending deletions and clears the table and downloads.

- **multilevel-ma:** the main nested REML model, with independent sampling errors, a study random intercept and a within-study effect variance. Intervals use the same normal quantile as the headline fit. The deletion forest and the existing plot-download helper are available. The separate MoM, likelihood and correlated-effects panels are not rerun by this control.
- **rve-meta:** the selected CORR or HIER working model, refitted with the original numeric predictor design and CR2 inference. CORR keeps the selected rho; HIER re-estimates both tau² and omega². Satterthwaite degrees of freedom and t intervals are recalculated. Full-data predictor centring stays fixed across deletions, so the intercept continues to describe the same predictor values. This page has no existing plot-download helper; the new output is a table and CSV.

Refits are refused with the study name when the remaining model cannot be estimated: fewer than two studies or no replicated study for the two-component REML model; insufficient clusters for the RVE coefficient count; a singular predictor design; CR2 leverage-one or non-finite inference; or a fitting error. Successful deletions remain available when another deletion fails. A zero estimated variance at an identifiable boundary is allowed. RVE intervals with df below four are displayed with a caution, not described as reliable small-sample inference.

## Numerical reference and scope

The committed [teaching input](../hub/shared/tests/fixtures/cluster-loo-input.json) has 19 effects in eight clusters of unequal sizes. These are artificial test observations, not research results or identifiers. The [R generator](../hub/shared/tests/r/cluster-loo.R) reads this fixture and fits the complete data and every deletion; it executes no downloaded review code and installs nothing. [Stored references](../hub/shared/tests/fixtures/cluster-loo-reference.json) record the R/package versions.

Reference run: **R 4.6.0**, **metafor 5.2.1**, **robumeta 2.1**. clubSandwich 0.7.0 was installed, but the RVE oracle used **robumeta::robu(small=TRUE)** directly, not the metafor/clubSandwich fallback.

| Checks | Reference | Coverage |
|---|---|---|
| Nested REML | `metafor::rma.mv(yi, vi, random=~1\|cluster/esid, method="REML")` | Every cluster omitted; estimate, SE, both CI endpoints and both variance components |
| CORR | `robumeta::robu(modelweights="CORR", small=TRUE)` | rho 0.2 and 0.8; intercept-only and one moderator; uncentred and fixed-centred moderator |
| HIER | `robumeta::robu(modelweights="HIER", small=TRUE)` | Intercept-only and one moderator; uncentred and fixed-centred moderator |
| RVE inference | robumeta's CR2 SE and Satterthwaite df/CI | Every coefficient, tau², and HIER omega² on every omission |

There are **80 omission fits across ten configurations**. The acceptance threshold is **absolute error ≤ 1e-4** for every checked quantity, including iterative REML estimates. The largest observed error was **6.444e-8**, in the REML between-study variance. These checks establish agreement on this fixture and these settings; they do not reproduce every published review, validate every uploaded dataset, or establish optimizer accuracy for arbitrary data.

Reproduce from the repository root with installed dependencies:

```text
Rscript --vanilla hub/shared/tests/r/cluster-loo.R
node --test hub/shared/tests/unit/cluster-loo.test.mjs
```

The browser contract is [cluster-loo.spec.mjs](../hub/shared/tests/cluster-loo.spec.mjs), in the repository's existing Playwright suite. It exercises 1280 and 390 px layouts, unchanged full-data results, table and CSV values, fixed-centred HIER inference, SVG download, named and partial refusals, HTML escaping, and cancellation on input/option edits. Existing numerical engines are unchanged.

## Review gap accounting

The old brief's counts predate crossed-ma's cluster-out implementation. The r13 gap table and batch1–6 GAPS/TABLE records were inspected before implementation; original run reports and input tables were read as untrusted data, never executed. No original review dataset is added to this repository.

| Review ID | What the saved rerun records establish | What this package changes or leaves open |
|---|---|---|
| 21780507 | Batch4 marks the cluster-out gap resolved through crossed-ma | Adds direct main-REML cluster-out controls on multilevel-ma; other gaps remain |
| 24446087 | Batch5 marks cluster-out resolved through crossed-ma; the original main route used the separate CHE/CR2 panel | Adds native headline-REML controls, not CHE-specific deletion inference; no claim to reproduce the review's robust intervals |
| 24462987 | Batch6 reports study deletion working through crossed-ma | Avoids moving to that page for the supported main-REML fit; other model and figure gaps remain |
| 24657882 | Batch1 marks cluster-out resolved; repeated outcomes still require separate fits | Adds native main-REML deletion controls; does not add batch analysis of all outcomes |
| 18792179 | Batch2 calls the gap changed: independent-error crossed-ma deletions work, but the target V model remains unsupported | Supplied sampling covariance plus multiple random terms remains outside this package; the target review is not unblocked |

**No additional whole review is claimed newly unblocked.** This closes the missing native controls on these two pages. The earlier reruns already closed the simpler crossed-ma routes. RVE's CORR/HIER deletion paths are checked on the committed teaching fixture, not claimed as new published-review replications.

## Hardcode disclosure

| Item | Static or dynamic | Role |
|---|---|---|
| Teaching input | Static, explicitly artificial | Test fixture only; never used for uploaded-data results |
| R reference JSON | Generated from fixture | Offline test oracle; not loaded by either production page |
| Cluster membership, estimates, intervals and variance components | Dynamic | Computed from the completed fit's input and each refit |
| Model labels and 95% interval convention | Static | Match existing page estimators |
| Review IDs and statuses above | Static, source-backed | Saved gap-record accounting, not newly reproduced review findings |

## Verification record

Checked in Windows Chromium at 1280 and 390 px; screenshots inspected. Browser and API requests were intercepted to serve this checkout offline; external requests were blocked. No Linux layout result is claimed.

- Original unit baseline: 289/290 passed. The remaining provenance check was sensitive to LF versus CRLF; its assertion now accepts only equivalent line endings without changing the stored hash or any numerical reference.
- Original browser baseline: 139/140 passed. The remaining test passed its 375 px assertion but had a Linux expected-failure marker; the marker now applies only outside Windows.
- Failing-first: 13 new numerical tests failed with the missing deletion API; six browser tests failed with missing controls.
- Final unit selection: 303/303 passed, including the 13 new tests. The whole unit directory was not run.
- Final new browser contract: 8/8 passed.
- Existing browser regressions: the full post-change run passed 139 cases and exposed one autosave regression. After fixing plot-control initialization and excluding diagnostic controls from autosave, all 43 affected sanity/usability/extras cases passed on rerun. The other 97 cases had passed the full run.
- Existing Python RVE tests: tests/test_rve.py and tests/test_rve_extras.py, 19/19 passed.
- Regenerating the R oracle produced identical bytes. New JavaScript syntax and git diff --check passed; changed content is UTF-8 without BOM.
- Test runs were background and bounded below 50 minutes; the longest completed browser run took about 11.2 minutes.

No existing numerical engine or numerical reference was changed. Worktree-only delivery: no commit, push, PR or deployment.
