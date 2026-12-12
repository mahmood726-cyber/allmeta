# P24 median-to-mean workflow parity batch

Scope: app-local interface, validation and reproducibility improvements. No estimator added, no formula changed, no install, external network, commit or push. Reviewer owns verification and commit. Work began 2026-11-28 and continued past midnight. metaBLUE 1.0.0 was not installed or executed for this task; no package parity claim is newly established.

## A. Limitation inventory and disposition

Inspected all `median-to-mean/index.html`, `median-to-mean/*.md` and README files. Before edits the only Markdown file was README.md. Searched limitation/not offered/not supported/only/cannot and reviewed surrounding prose and validation branches. Locations below refer to the pre-change page.

| Location / statement | Disposition | Reason or improvement |
|---|---|---|
| index:69,80,207: IQR-only summary / IQR only | REMAINS | Describes C3's available summary fields, not a missing file-input capability. |
| index:69,121 and README: Wan/Luo/Shi, C1/C2/C3 scope | REMAINS | New estimators require independent validation unavailable here. |
| index:121 and README: Shi C1 refinement; C3 uses/repeats Wan SD | REMAINS | Changing this would change statistics. C2 still has no separate Shi row. |
| index:108: SD bars, not confidence intervals | REMAINS | Correct accessible description; no CI estimator added. |
| index:121: modern default unless MA software specifies otherwise | REMAINS | Existing method-selection guidance retained. |
| index:233: n must be a whole number at least 2; no estimate | REMAINS | Necessary domain refusal. |
| index:241-243: cannot analyse huge n / no estimate, double precision | REMAINS | Existing precision safeguard retained. |
| index:249: very small n, unreliable below ~15, recommendation n=25 | REMAINS | Existing warning and numeric wording retained verbatim, not independently source-verified in this offline batch. |
| index:251-258: ordered-quantile warning but calculation continued | REMOVED | Missing, non-finite and unordered required fields now refuse calculation and clear results/plot; errors identify fields and set aria-invalid. |
| Missing required quantile checks (audit 30) | REMOVED | Blank/non-numeric/infinite required fields are refused; strict numeric parsing prevents accepting numeric prefixes. |
| Missing tied-quantile warning (audit 31) | REMOVED | Plain-language rounding/concentration warning; no numerical alteration. |
| Manual-only input / explicit scenario selection (audit 32) | REMOVED in CSV workflow | Paste/upload one summary, detect C1/C2/C3 from available quantiles or accept explicit scenario. Manual selector remains. |
| Missing complete exports | REMOVED | Dedicated CSV/JSON include all rows, analysed inputs, settings, workflow/build versions, warnings and SHA-256. Existing generic shared export is untouched. |
| Missing R export | Already available; enhanced | Retained package/base-R script; added independent required-quantile refusal check. |
| Accessibility gaps in new workflow | REMOVED for added controls | Associated labels, live status messages, visible focus, field error associations and aria-invalid. Full WCAG audit not claimed. |

New explicit boundaries: one study per import, header plus one row, numeric cells (quoted cells allowed), 100 KB file limit, no multiline/general-purpose text CSV, decimal commas refused rather than inferred. SHA-256 export requires Web Crypto; failure is visible. CSV export embeds the compact payload used by the checksum. Checksums are not signatures or validation. Invalid CSV retains the prior analysis and states this; invalid manual analysis clears estimates. Summary quantiles cannot identify an arbitrary distribution. These REMAIN intentional boundaries. No new pooling, distribution fitting, SE or CI is introduced. Extreme finite magnitudes may still overflow the existing formulas; numerical-range expansion is not claimed.

## Audit features requiring new statistics: REMAIN, not implemented

| Audit rows | Feature | Why retained |
|---|---|---|
| 7 | BLUE mean/SD S1/S2/S3 | New estimator; package unavailable. |
| 8,9,10 | BLUE tertiles/quintiles/deciles | Depends on BLUE and new statistical inputs. |
| 11,12 | BLUE variances, expected order statistics/covariance | Requires absent BLUE computation, not merely an export change. |
| 21,22 | Box-Cox estimates/location/scale/lambda | New fitting/integration computation. |
| 23,24 | Box-Cox MC/integration and preserve-tail | New statistical behavior and validation. |
| 36,37 | Shi log-normal mean and SD | New estimators; source/oracle not validated here. |
| 38 | Naive SD/sqrt(n) SE | Adds a computed statistic, explicitly outside scope. |

## B. User-facing advantages and R comparison

| Added advantage | App behavior on the same input | metaBLUE_1.0.0 comparison |
|---|---|---|
| CSV input with actionable diagnostics | `n,q1,m,q3` plus `50,3.5,wrong,6.1` reports CSV line 2, m; duplicate/unknown headers name line 1 and field. Decimal commas receive a clear refusal. | TO_CHECK_IN_R: package entry-point parsing/messages not executed; no assertion that all package checks are absent. |
| Complete reproducibility bundle | Exports every method row plus exact analysed inputs, settings, app/build metadata and SHA-256 of UTF-8 compact JSON payload. Unsubmitted edits cannot alter exported inputs. | TO_CHECK_IN_R: equivalent bundled export and checksum behavior not verified. |
| Required/order checks and tied-quantile explanation | Clears invalid estimates and flags relevant fields; explains ties without modifying values. | Supplied audit reports bc.mean.sd stopped for unordered/missing quantiles (rows 29/30); not rerun here and not generalized to Luo.mean/Wan.std. Tie warning is source-only per audit, TO_CHECK_IN_R. |
| R handoff | Existing script calls Luo.mean/Wan.std when installed and published formulas in base R; missing package is NOT CHECKED. | Package calls retained, not newly validated. Full package feature superiority is not claimed. |

## Static versus dynamic disclosure

| Item | Static or dynamic | Provenance |
|---|---|---|
| Formula implementations, default example | Existing static code/input | Preserved; pre-edit default DOM/results fixture captured from actual page script. |
| Workflow version, CSV schema, method labels | Static metadata | App-local code, not research findings. |
| Means, SDs, analysed inputs and export settings | Dynamic | Existing calculators and last-analysis snapshots. |
| Checksum | Dynamic | Browser SHA-256 of serialized payload; Node independently recomputes in tests. |
| Default snapshot fixture | Static regression evidence | Captured before implementation, not fabricated study data. |
| metaBLUE version | Static reference target | 1.0.0 target, explicitly TO_CHECK_IN_R; not asserted installed runtime version. |

## C. Tests-first evidence

Node v24.15.0; Python 3.13.13. Initial worktree status was clean. No AGENTS.md was found by the local file search; supplied instructions applied. Existing folder tests are Python; the new Node suite follows neighboring app node:test/assert/vm .cjs conventions.

- Before production edits: `node --test median-to-mean/tests/workflow.test.cjs`: **9 tests, 1 pass, 8 fail**. Exact default snapshot passed; eight requested feature checks failed. Confirmed twice because of slow tool delivery.
- Expanded pre-change suite: same command: **16 tests, 1 pass, 15 fail** (added scenario recovery, upload/button wiring, refused exports, header cases).
- An overlong Windows command failed with SyntaxError before writing production files. A separate runner spawn timed out. Changes were reapplied in bounded commands.
- Interim existing-suite run overlapped incomplete script writing: `python -m pytest -q -p no:cacheprovider median-to-mean/tests`: **9 passed, 9 errors**, all R browser fixture timeouts awaiting table rows. This is not a green verification; complete-code results follow below.

### Final verification (2026-11-29)

| Command / check | Output |
|---|---|
| `node --test median-to-mean/tests/workflow.test.cjs` | **16 tests, 16 pass, 0 fail, 0 skipped**; final duration 1189.5142 ms. |
| `python -m pytest -q -p no:cacheprovider --basetemp=median-to-mean/tests/.runtime-p24 median-to-mean/tests` | **21 passed in 396.55s**, exit 0; includes all 18 pre-existing tests, 2 added R-refusal cases and 1 new real-browser workflow contract. |
| `node --check median-to-mean/workflow.js` and `node --check median-to-mean/r-check.js` | Both exit 0. |
| Exact pre-change fixture comparison | PASS: default analysed inputs, every raw estimate, every formatted table row and SVG coordinate/text unchanged. |
| Source-block comparison against `git show HEAD:median-to-mean/index.html` | PASS: qnorm/Wan/Luo/Shi functions, fmt/render/drawPlot blocks unchanged. |
| UTF-8 BOM check | PASS for changed production HTML/JS. |
| `git diff --check` | PASS, exit 0. Git emitted line-ending normalization notices, no whitespace errors. |
| Final `git status --short` scope | Changes confined to median-to-mean and root PARITY_BATCH.md; protected/shared files unchanged. |

Additional verification history: the first complete-code Python run returned **10 passed, 9 errors**, with navigation failures in the existing R fixture on port 18600; the new local workflow E2E passed. A focused two-case R run returned **2 setup errors, 9 deselected** because pytest's default temporary directory was outside the writable worktree. The existing R fixture now uses the required localhost port 8000 and blocks external requests. The final command explicitly puts pytest temporary data inside the app tests directory, ignored by its local .gitignore. These infrastructure failures were resolved before the final green run. A separate browser diagnostic reached the page but its console printer failed on the title's arrow under Windows cp1252; this did not affect the automated browser contract.

The E2E contract covers empty-field refusal, aria-invalid, cleared results, recovery to the unchanged default table, CSV paste/scenario inference, real JSON/CSV downloads and file upload, with no page JavaScript errors. R tests execute the exported base-R script, including both missing and unordered quantile refusals, changed user inputs, huge-n refusals, and planted-result mismatch. They do not establish metaBLUE package parity. The package remains unavailable as specified; comparison claims stay TO_CHECK_IN_R.

No outstanding verification blocker in the scoped tests. No release/Overmind/TruthCert or package validation is claimed. No index/workbook/submission status is changed. No commit/push was performed.
