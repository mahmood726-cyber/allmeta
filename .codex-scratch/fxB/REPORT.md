# H004 — legacy Pairwise HS / SJ / EB estimators

Fixed in this checkout only. No network access, commit, push, or deployment.
Branch: `claude/project-thread-p2bqz2-hunt-fix-B`.

## Reproduction and cause

Read H004 and its named R/browser scripts, inputs and JSON evidence under the read-only hunt1 directory. Reproduced in Chromium before editing application code using exactly `y=[-2,3]`, `v=[0.01,2]`, `estimateTau2(y,v,method)`, then `calculatePooledEstimate(y,v,tau2)`.

Both legacy pages returned the reported faulty values. The landing page points to the E156 copy. These are embedded engines, not users of a shared tau estimator. The maintained hub bundle already agrees with the reference for this input.

- HS subtracted `k-1`; its defining estimator subtracts `k` from fixed-effect Q before division by total inverse-variance weight.
- SJ started from the Hedges variance and used an unrelated second-step correction. It now starts from the population variance of the effects and returns `tau0 * Q(tau0)/(k-1)`.
- EB iterated unweighted squared residuals minus sampling variances, solving the wrong equation. It now brackets and bisects `Q(tau2)=k-1`. Positive sampling variances make the unweighted sample variance a valid upper bound. Nonfinite bracketing/evaluation or exhausted iterations throws explicitly; no other estimator or number is substituted.

The only application edits are these three function bodies in both files. No routing, markup, CSS, other estimator, probability function, or pooling function was changed.

## Files changed

- `Pairwiseai/pairwise-pro-v2_2_evalue (5).html`
- `Pairwiseai/e156-submission/assets/pairwise-pro-v2_2_evalue (5).html`
- `hub/shared/tests/unit/h004-pairwise-estimators.test.mjs` (new)
- `hub/shared/tests/unit/h004-pairwise-estimators-reference.R` (new)
- `hub/shared/tests/unit/h004-pairwise-estimators-reference.json` (new)
- `hub/shared/tests/h004-pairwise-estimators.spec.mjs` (new)

Evidence and this report are untracked under `.codex-scratch/fxB`; nothing was staged.

## Independent reference and numbers

Ran `C:/Program Files/R/R-4.6.0/bin/Rscript.exe hub/shared/tests/unit/h004-pairwise-estimators-reference.R` before the failing tests and before the fix. The stored JSON is from R 4.6.0, independent defining formulas, exact two-study EB, and `uniroot` for the additional three-study EB fixture. Normal-reference pooling uses R's `qnorm`/`pnorm`. No application output supplies expected values. Locale startup warnings did not prevent oracle generation.

These are numeric diagnostic fixtures, not clinical study records. No IDs, dates, patient counts, or clinical findings were invented.

The following values apply identically to **both changed pages** (the root page and E156 copy).

| Method | tau² before | tau² after | Independent reference |
|---|---:|---:|---:|
| HS | 0.113809064132076 | 0.103858815375857 | 0.103858815375857 |
| SJ | 0 | 10.7684355616816 | 10.7684355616816 |
| EB | 5.39601779003354 | 11.4950001239777 | 11.495 |

| Method / pooled quantity | Before | After | Independent reference |
|---|---:|---:|---:|
| HS theta | -1.72334630612749 | -1.743297312072 | -1.743297312072 |
| HS se | 0.341992130240841 | 0.32865368183789 | 0.32865368183789 |
| HS ci_lower | -2.39363856968285 | -2.38744669694172 | -2.38744669186075 |
| HS ci_upper | -1.05305404257213 | -1.09914792720228 | -1.09914793228325 |
| HS p_value | 4.68395993991066e-07 | 1.13305881344061e-07 | 1.1306922821939e-07 |
| SJ theta | -1.97512437810945 | 0.288719275103018 | 0.288719275103018 |
| SJ se | 0.0997509336107633 | 2.41757583471259 | 2.41757583471259 |
| SJ ci_lower | -2.17063261695294 | -4.44964232820362 | -4.44964229082803 |
| SJ ci_upper | -1.77961613926597 | 5.02708087840965 | 5.02708084103406 |
| SJ p_value | 0 | 0.904938477228959 | 0.904938563797388 |
| EB theta | 0.111389925540737 | 0.301000001973724 | 0.301 |
| EB se | 1.76725082832047 | 2.49206722669787 | 2.49206721418183 |
| EB ci_lower | -3.35235807693756 | -4.58336204793394 | -4.58336198684946 |
| EB ci_upper | 3.57513792801903 | 5.18536205188138 | 5.18536198684946 |
| EB p_value | 0.949742428217079 | 0.903862625766124 | 0.903862710328091 |

Full weights, weight percentages, z values and estimator metadata are in [before.json](before.json) and [after.json](after.json). The stored oracle also includes the expected weights. The existing normal-CDF approximation and fixed z critical value explain the small remaining p/CI differences; they were not modified. All tested numeric fields meet absolute tolerances **1e-6 for HS/SJ**, **1e-4 for EB**.

The visible estimator rows change from `0.1138 / 0.0000 / 5.3960` to `0.1039 / 10.7684 / 11.4950` (HS/SJ/EB). For this input the full DL, REML, PM, ML and HE result objects are exactly unchanged, and the maintained hub bundle's complete result objects are exactly unchanged. This was compared programmatically, not assumed.

## Tests and verification

1. Browser reproduction before editing: `node .codex-scratch/fxB/reproduce.cjs before.json`; each response body checked against this checkout. External requests blocked, service workers blocked, loopback server on its own ephemeral port, `ALM_BASE_URL` set.
2. Failing test first: `node --test hub/shared/tests/unit/h004-pairwise-estimators.test.mjs` — **16 failed, 10 passed** before implementation. All six exact-input estimator assertions failed (three methods, two pages). Other failures cover a three-study input, SJ below the zero boundary, and explicit EB refusal on an exhausted iteration budget. See [unit-before.txt](unit-before.txt). An initial test-loader error for an absent `erf` function was corrected before recording these genuine numeric failures.
3. Same unit command after fix — **26 passed**. Four independent numeric fixtures, both pages, all three methods, pooled statistics and weights; plus EB nonconvergence refusal. See [unit-after.txt](unit-after.txt).
4. `node .codex-scratch/fxB/run-browser.cjs h004.config.mjs` — **4 passed**, Chromium, both changed pages at **1280 and 390 px**, checking actual page functions, visible estimator-table values, and no uncaught page errors. Response bodies verified against local source. See [h004.config.mjs.log](h004.config.mjs.log).
5. `node .codex-scratch/fxB/run-browser.cjs legacy.config.mjs` — **2 passed**. Ran the affected root-page cases from existing `tests/playwright/pairwise-qt.spec.mjs` and `tests/playwright/pi-fixes.spec.mjs`, including built-in demo Load/Run, displayed prediction interval, R t-quantiles and no page errors. Temporary copies change only the imported Playwright fixture to block external requests; test assertions and inputs are unchanged. The E156 route has no matching pre-existing browser case; it is covered by the new spec. See [legacy.config.mjs.log](legacy.config.mjs.log).
6. Broader neighboring suite: `node --test hub/shared/tests/unit/b12-pairwiseai-review.test.mjs` — **48 passed, 1 failed**. Unchanged B23 R-export test calls missing `pwExportCode` on unchanged `Pairwiseai/app.js` (`TypeError: c.pwExportCode is not a function`). This test does not load either changed legacy page. Not fixed; see [neighbour-unit-after.txt](neighbour-unit-after.txt) and [STUCK_FAILURES.md](STUCK_FAILURES.md). This is not a claim that the repository-wide suite is green.
7. `git diff --check` passes. Final scope review verifies no differences outside the three function bodies after Git CRLF/LF normalization, and no UTF-8 BOM. Expected vs actual numbers, input fields and tolerance claims were rechecked against the stored R reference.

All subprocess TEMP/TMP values were set to this checkout's `.codex-scratch/fxB/tmp` on S:. The temporary junction `hub/shared/tests/node_modules` pointed to `F:/allmeta/hub/shared/tests/node_modules` during browser runs; removal is verified in `cleanup.txt`.

Harness issues, not hidden application fixes: the default config launched from a nested working directory hit cache EPERM; a root-launched scratch config worked. Playwright's Python-server teardown hung on Windows, so the final successful runner owns a local Node HTTP server and closes it after the CLI exits. An initial table-only fixture omitted `yi`, `sei`, `names` and `pooled`, triggering the pre-existing recursive `log.error` through the funnel renderer; reproduced on the HEAD baseline in `panel-baseline.json`. The fixture was completed and all final browser cases passed. No logging/rendering application code was changed.

## Other consumers and copies

Only the two changed pages' numbers change. Their main analysis, estimator comparison, and any HS/SJ/EB-dependent sensitivity/leave-one-out/subgroup/bootstrap paths use these embedded functions; only the exact pooling and estimator table paths above were numerically verified. No standalone shared engine or other page was edited.

Repository-wide `rg` searches for the three function names and exact body comparison are recorded in [copies-before.json](copies-before.json). Extracted actual functions were then evaluated on the exact H004 input, recorded in [copies-after.json](copies-after.json). The table below explicitly lists **all remaining mismatching copies, NOT FIXED**. Values are their unchanged tau² results, not proposed replacements.

| Not-fixed file | HS | SJ | EB |
|---|---:|---:|---:|
| `dosehtml/archive/pairwise-pro-v2_2_evalue (5).html` | 0.113809064132076 | 0 | 5.39601779003354 |
| `Pairwiseai/_archive/TruthCert-PairwisePro-v1.0-bundle.backup-pre-features.html` | 0.103858815375857 | 14.3687499999999 | 11.4950001239777 |
| `Pairwiseai/_archive/TruthCert-PairwisePro-v1.0-bundle.backup-20260118.html` | 0.103858815375857 | 14.3687499999999 | 11.4950001239777 |
| `Pairwiseai/_archive/TruthCert-PairwisePro-v1.0-bundle.backup-20260118-215949.html` | 0.103858815375857 | 14.3687499999999 | 11.4950001239777 |
| `Pairwiseai/_archive/app_test.js` | 0.113809064132076 | 0 | 5.39601779003354 |
| `Pairwiseai/_archive/app_fixed.js` | 0.113809064132076 | 0 | 5.39601779003354 |
| `Pairwiseai/_archive/app_beautified.js` | 0.113809064132076 | 0 | 5.39601779003354 |
| `Pairwiseai/_archive/app.js.backup-pre-release` | 0.103858815375857 | 14.3687499999999 | 11.4950001239777 |
| `Pairwiseai/_archive/app.js.backup-20260113-112358` | 0.103858815375857 | 14.3687499999999 | 11.4950001239777 |
| `Pairwiseai/TruthCert-PairwisePro-v1.0-optimized.html` | 0.113809064132076 | 0 | 5.39601779003354 |
| `Pairwiseai/e156-submission/assets/TruthCert-PairwisePro-v1.0-optimized.html` | 0.113809064132076 | 0 | 5.39601779003354 |
| `Pairwiseai/e156-submission/assets/TruthCert-PairwisePro-v1.0-bundle.backup-pre-features.html` | 0.103858815375857 | 14.3687499999999 | 11.4950001239777 |
| `Pairwiseai/e156-submission/assets/TruthCert-PairwisePro-v1.0-bundle.backup-20260118.html` | 0.103858815375857 | 14.3687499999999 | 11.4950001239777 |
| `Pairwiseai/e156-submission/assets/TruthCert-PairwisePro-v1.0-bundle.backup-20260118-215949.html` | 0.103858815375857 | 14.3687499999999 | 11.4950001239777 |
| `Pairwiseai/e156-submission/assets/Main screen.html` | 0.103858815375857 | 14.3687499999999 | 11.4950001239777 |

The root/E156 maintained bundle, min and dist builds, `Pairwiseai/app.js`, `Pairwiseai/app.min.js`, and `Truthcert1/app.min.js` agree on the exact H004 tau² input under extracted-function checks; not modified or broadly certified here. The maintained root bundle was also checked in Chromium before and after.

Deployment qualification: the existing Pages workflow excludes `e156-submission`/archive/backup directories and redirects the root old Pairwise variants (including optimized) in the staged site. These facts come from `.github/workflows/pages.yml` and `scripts/redirect_old_pairwise.sh`. They do not establish current live behavior; no network/deployment check was performed. Local source routes still run the copies listed above. No release status or portfolio files were updated.

## Static vs dynamic disclosure

| Item | Static or dynamic | Source / purpose |
|---|---|---|
| Four diagnostic inputs and test tolerances | Static | Supplied H004 input plus explicitly synthetic boundary/three-study regression fixtures |
| Stored expected numbers | Static generated artifact | Independently computed by the included R 4.6.0 script; never used by production code |
| Production tau² and pooling | Dynamic | Calculated from supplied effects and variances; no reference values hardcoded |
| Before/after and copy inventory | Dynamic evidence | This checkout's actual JS functions and browser pages |

## Not checked

No full repository suite, Firefox/WebKit run, live Pages/deployment verification, broad estimator-range audit, performance benchmark, invalid-input domain audit, or numeric verification of all downstream sensitivity/LOO/subgroup/bootstrap/export features. No claim of clinical validation or general equivalence to metafor outside the tested fixtures. Other hunt findings and the explicitly listed stale copies remain outside this two-page fix.
