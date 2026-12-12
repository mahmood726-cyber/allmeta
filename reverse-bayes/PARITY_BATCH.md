# P26 reverse-bayes parity batch

Scope: interface improvements around the existing reverse-Bayes engine. No estimator, formula, engine result, default input or result formatting changed. No protected/shared file edited. No installation, commit, push, reset, checkout or clean performed. This is a review handoff, not a release certification. The package ReplicationSuccess 1.3.3 was not run.

## A. Limitation inventory and disposition

Inspected the complete original reverse-bayes/index.html, including method text, input constraints and runtime messages. There were no reverse-bayes/*.md or README* files at baseline. Literal “only”, “cannot”, “not offered”, “not supported” claims were absent; the substantive limitations below were expressed through controls, method qualifications and messages. R-check implementation was also read for context.

| Original statement / restriction (location) | Disposition | Reason / change |
| --- | --- | --- |
| “Given a pooled effect and its 95% interval”; estimate, 95% low/high controls; SE recovered from the 95% interval (header/inputs) | REMAINS | Fixed CI level and normal approximation; changing it would alter numerical scope. New guidance distinguishes alpha from CI level. |
| Ratio log transformation; difference/SMD on analysis scale (scale control) | REMAINS | Preserves existing model and transformations. |
| “Significance level alpha (two-sided)” and 0 < alpha < 0.5 (input/run) | REMAINS | Existing decision contract; no one-sided variants introduced. |
| “Check inputs: need estimate, lo < hi, and 0 < alpha < 0.5” (run) | REMOVED as generic diagnostic | Strict whole-string numeric validation now names Estimate, 95% low/high or Alpha. CSV errors name physical line and field. The underlying constraints remain. |
| “Ratio measures must be positive (log scale)” (run) | REMAINS | Required domain condition; validated earlier with the specific bad field. |
| “The estimate must lie inside its 95% interval” (run) | REMAINS | Protects the existing SE reconstruction; now a field-specific refusal precedes the defensive legacy check. |
| Critical prior “defined when” significance inequality holds; “Not significant”; em dash/n/a when absent (method/results) | REMAINS | Mathematical domain condition; no invented prior. New guidance explains absence and boundary sensitivity. |
| Normal approximation on the analysis scale; closed forms (method) | REMAINS | Statistical assumptions unchanged. No iterative-fit/convergence claim is appropriate. |
| “fully offline” (method) | REMOVED as blanket claim | Now explicitly separates local calculations from optional WebR runtime downloading. No WebR verification was invoked. |
| R cross-check “when it is installed”; “ReplicationSuccess is not available there” in WebR (Check in R) | REMAINS | Existing R export checks all displayed quantities with base-R closed forms and optionally calls ReplicationSuccess::pIntrinsic(type="Held"). Package execution and broader package coverage are not claimed. |
| Controls use inputs of the analysis shown (Check in R) | REMAINS | Exports intentionally describe the displayed snapshot; page now explains editing inputs requires Analyse to update it. |
| Manual entry only / absent CSV paste and upload (implicit) | REMOVED | One-record CSV/TSV/semicolon import, quoted fields, CRLF/BOM handling, strict schema, line-specific refusal, 64 KiB bound. Both paste and file paths call the unchanged analysis. |
| No decimal-comma explanation (implicit) | REMOVED | Explicit refusal and correction instructions; no ambiguous automatic conversion. Comma-delimited unquoted decimal commas trigger a line-level column-count message. |
| No complete machine-readable result export (implicit) | REMOVED | JSON receipt and flattened field/value CSV contain the same complete receipt: inputs, settings, every engine field, displayed text, build metadata and SHA-256. |
| R-script export missing (audit suggestion) | REMAINS available, not a missing feature | Already present at baseline. Preserved unchanged; base-R reproduction plus optional package intrinsic-credibility comparison. |
| Result changes not announced to assistive technology; narrow-screen grid minimum (implicit) | REMOVED for these gaps | Verdict and import/export status are live regions; labelled import controls, visible focus outline, flexible grid minimum. Full screen-reader certification not claimed. |

New boundaries are explicit: one result per import; no multiline CSV fields; exact five-column header with arbitrary column order; decimal points; finite numbers; maximum input size; SHA-256 needs browser crypto (HTTPS/localhost or supported local-file context). SHA-256 is content integrity, not authentication. Zero build SHA is explicitly labelled unstamped. JSON.stringify(payload), UTF-8, insertion order, no whitespace is the checksum specification. Nonfinite raw values, if any, are preserved as strings rather than silently replaced with null. CSV is a flattened export, not the five-column import format.

The new scope paragraph also states that study count/evidence quality cannot be inferred from a pooled interval; a small-k warning would require unavailable information. It explains boundary sensitivity, non-significant prior absence, and that the displayed sceptical p is single-finding Held intrinsic credibility, not pSceptical for an original/replication pair.

### Audit rows intentionally remaining (no new statistics)

| Row | Feature | Status / reason |
| --- | --- | --- |
| 7 | Other CI levels, ci2se/ci2z/ci2p(conf.level) | REMAINS: fixed 95% reconstruction. |
| 8 | One-sided p from CI | REMAINS: no alternative-tail calculation. |
| 9 | ci2estimate from CI midpoint | REMAINS: estimate required; no inferred estimate. |
| 10 | z2p alternatives / direct z input | REMAINS: no converter UI. |
| 11 | p2z alternatives / direct p input | REMAINS: no converter UI. |
| 12 | pIntrinsic Matthews | REMAINS: Held only. |
| 13 | pIntrinsic directional alternatives | REMAINS: two-sided only. |
| 14 | thresholdIntrinsic Matthews | REMAINS: Held only. |
| 15 | thresholdIntrinsic one-sided | REMAINS: two-sided only. |
| 16 | Vectorised many-result input | REMAINS: single-record import is not vectorisation. |
| 17 | pSceptical original + replication | REMAINS: no replication input/model. |
| 18 | zSceptical | REMAINS: no replication input/model. |
| 19 | levelSceptical | REMAINS: no success-level calculation. |
| 20 | pBox | REMAINS: no replication input/model. |
| 21 | zBox | REMAINS: no replication input/model. |
| 22 | Qtest | REMAINS: no original/replication test. |
| 23 | pEdgington | REMAINS: no combined-p calculation. |
| 24 | predictionInterval variants | REMAINS: no replication prediction. |
| 25 | pReplicate | REMAINS: no replication probability. |
| 26 | effectSizeSignificance | REMAINS: no replication planning. |
| 27 | effectSizeReplicationSuccess | REMAINS: no replication planning. |
| 28 | powerSignificance | REMAINS: no power model. |
| 29 | powerReplicationSuccess | REMAINS: no power model. |
| 32 | hMeanChiSq | REMAINS: no multi-study harmonic test. |
| 33 | hMeanChiSqMu | REMAINS: no multi-study harmonic test. |
| 34 | pvalueBound | REMAINS: no harmonic-test bounds. |

## B. User-facing advantages, with honest R comparison

1. Visible line/field diagnostics and stale-result clearing. Examples: semicolon CSV with est=1,6 produces “Line 2, est: decimal comma is not accepted”; est=0 on ratio scale names line 2 and est; manual 1.6oops names Estimate and requests a finite number. Same inputs in ReplicationSuccess 1.3.3: **TO_CHECK_IN_R**. No assertion that R accepts invalid inputs or lacks validation.
2. One-action JSON/CSV reproducible receipt carrying the complete analysed snapshot, settings, app/build version, package-reference version and independently testable SHA-256, alongside the existing R-script download. Equivalent package-only export/provenance workflow: **TO_CHECK_IN_R**. Reference version is not presented as an executed package version.
3. Plain-language explanations of fixed CI level vs alpha, boundary sensitivity and single-finding intrinsic credibility. Equivalent package messages on boundary/non-significant inputs: **TO_CHECK_IN_R**.

These are concrete browser workflow improvements, not a claim of statistical superiority or full package parity.

## Static versus dynamic disclosure

| Content | Kind | Evidence / derivation |
| --- | --- | --- |
| Default-display fixture | Static regression oracle | Captured from original page before implementation; contains original five input values, all five result cells, statement and verdict. Not a research dataset or R oracle. |
| Example CSV | Static illustrative input | Existing default example, clearly labelled Example. |
| CI level, Held/two-sided labels, schema, limits, interface version | Static contract | Describes unchanged method and new I/O interface. |
| Package name/version | Static comparison target | User-specified 1.3.3; verification explicitly TO_CHECK_IN_R. |
| Build metadata | Dynamic read of shared/build-info.js | Existing checkout version v1.8.0, zero SHA flagged unstamped; no invented deploy SHA. |
| Analysis/results/display | Dynamic | Existing engine output and current displayed snapshot; no hardcoded findings. |
| Checksum | Dynamic | Browser SHA-256 over exact documented payload serialization; independently checked with Node crypto. |
| R script | Dynamic, existing | Built from current analysis by unchanged rcheck.js; optional package check remains unexecuted. |

## C. Tests and verification

Tests were written before implementation. First baseline-generation command had a Windows quoting error and did not create its fixture; that exploratory run had 0 pass / 6 fail. After fixing command quoting and capturing the original page, the proper red run was:

`node --test --test-reporter=dot reverse-bayes/tests/parity.test.cjs`

Output: `.XXXXX` — 6 tests, **1 pass / 5 fail**. Default display passed; strict manual validation, CSV parser, CSV page import, receipt export, and accessible controls failed because features were absent.

First post-change folder run:

`node --test reverse-bayes/tests/*.test.cjs`

Output: **11 tests, 6 pass / 1 fail / 4 skip**. All six new behaviour/default tests passed. Chrome E2E failed before page assertions because its GPU process crashed. Four existing R-path tests skipped because playwright-core is unavailable (system Chrome and Rscript exist). No dependencies installed.

Further verification results are recorded below after the bounded browser retry. Browser tests use local file assets with external host resolution disabled; they do not invoke WebR or install packages. VM tests execute actual page scripts with a small DOM shim, so they are not represented as full browser tests.


### Final results and outstanding validation

- `node --test reverse-bayes/tests/browser.test.cjs` after the single launch-flag adjustment: **1 test, 0 pass / 1 fail**, Chrome `ETIMEDOUT`. Two browser launch attempts total; no further retry. No page assertion success claimed.
- `node --test tests/lim2_revbayes_guards.test.cjs`: **11 tests, 7 pass / 0 fail / 4 skip** (browser subset needs playwright-core).
- `python -m pytest tests/test_reverse_bayes.py -q -p no:cacheprovider`: **13 passed in 51.97s**.
- `git diff --check`: passed; Git printed its line-ending normalization notice.
- New feature suite remains **6 pass / 0 fail**, including exact pre-change default display regression. The full folder result remains **6 pass / 1 browser failure / 4 existing R-path skips**, not an all-green result.

The browser test is retained for reviewer execution; its launch flags suppress background networking and external DNS and it uses a temporary profile and local-file fixture. Browser rendering, actual downloaded-file behaviour, full keyboard/screen-reader QA, and package-based R parity are **not verified**. The outstanding UI gate is logged in reverse-bayes/STUCK_FAILURES.md. No Overmind PASS, TruthCert, release, or submission-ready status is asserted.

Second-pass scope review: existing paper identifiers, dates, formulas, precision, engine file and R generator were left unchanged. The new examples reuse the original default inputs; all computed outputs still come from the existing engine. Package comparisons remain TO_CHECK_IN_R. The initial session-start command read the global index/workbook before the app inspection; no global files were modified. All edits are confined to this worktree.
