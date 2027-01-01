# Fault fix report

All five requested faults were reproduced and fixed within this checkout. No network, commits, pushes, checkouts, or access to outside project folders was used. No report filename was supplied; this report uses `FAULT_FIX_REPORT.md`.

All new regressions are in `hub/shared/tests/unit/r5g-evidence-inputs.test.mjs` and run the shipped page JavaScript with the existing DOM stub or the shared engine/exporter. The label regression reads the shipped HTML.

| Fault | Source files | Regression test names | Before / after |
|---|---|---|---|
| 1. Event arm selection, stray fractions, missing counts | `extract/index.html` | `extract: explicit comparison wins over repeated narrative count and stray fractions`; `extract: deduplication stays within a clause and retains equal explicit arms`; `extract: unsupported counts and uncertain arms have visible notes` | All three failed before; pass after. Reported example now exports 12/100 versus 20/100. Explicit comparisons take priority even after a different earlier count. Adjacent narrative repeats are removed only within a clause; equal explicit arms and repeats across clauses remain. Site and participant-share fractions are excluded. Unsupported count notation gets a visible event-warning note. |
| 2. Repeated registry labels | `registry-pubbias/index.html`, `shared/registry-pubbias-v1.js` | `registry: published duplicate labels are refused in page and shared engine`; `registry: cross-list collision warns but calculation remains available` | Both failed before; pass after. Published duplicates are refused by parser and engine. A ghost/published collision appears in result warnings and the page, without suppressing the calculation. |
| 3. Mixed percentage units | `transitivity/index.html` | `transitivity: refuse mixed-unit column while screening other columns` | Failed before; passes after. Mixed column is not screened; unaffected columns still compute. Message includes "mark every value with % or none". Consistently marked percentages and consistently unmarked proportions still work. |
| 4. Correlation default label | `multi-outcome-ma/index.html` | `multi-outcome: correlation label agrees with tested 0.5 default` | Failed before; passes after. Label now says default 0.5, matching the existing input and `multi-outcome-ma-rho-audit5.test.mjs` default assertion. |
| 5. Adjusted benefit-risk weights | `shared/benefit-risk-v1.js` | `benefit-risk: repaired weights and reasons survive JSON export` | Failed before; passes after. Result includes `weightsAdjusted` and `weightsAdjustmentReason`; existing `benefit-risk/export.js` serializes them without an exporter change. Negative and zero-total weights retain the existing computation. Valid weights report false and an empty reason. |

Validation:

- Initial new suite: 8 failures, reproducing the faults before source edits.
- Final new suite: 9 passed, 0 failed. The ninth regression preserves the shared registry engine's existing support for unlabeled numeric rows; it first reproduced an overbroad duplicate check during development.
- Command: `node --test hub/shared/tests/unit/r5g-evidence-inputs.test.mjs`.
- Related suite: 36 files, 128 tests: 126 passed, 1 failed, 1 skipped. Raw output is in `r5g-test-results.txt`. Selection: all `extract/tests/*.test.mjs`, all `benefit-risk/tests/*.test.cjs`, and unit patterns `*transitivity*.test.mjs`, `*benefit-risk*.test.mjs`, `registry-pubbias*.test.mjs`, plus `multi-outcome-ma-rho-audit5.test.mjs` and the new regression file. Archived numerical references were read locally.
- The sole broader failure is `benefit-risk/tests/L25.test.cjs`, "method description states fixed weights, independent measurements and shared ties": the unchanged page lacks the exact text `fixed-weight MCDA`. Re-running that test with its source reads supplied by `git show HEAD:<path>` reproduced the same failure. It is recorded in `STUCK_FAILURES.md`; no unrelated wording edit was made.
- The broad-run console wrapper hit Windows cp1252 encoding while printing Unicode output after saving the UTF-8 log. The Node test run had completed; its counts were read from that saved log.
- Final source review found no changes to study identifiers, dates, statistical formulas, or reference data. No matching built/minified/standalone source copies were present alongside the edited files.

Conservative choices and limits:

- When no explicit count comparison identifies the arms, extraction warns and retains its existing first-pass computation for review. It does not infer new arm identities or add a parser for `15 (30%) of 50`.
- Ghost/published collisions warn and retain computation; the warning states that the label is counted in both sets.
- The personalised-treatment page was not present in the sparse checkout, and the available shared engine/tests did not contain the requested duplicate-label wording. Plain wording is used: `Duplicate label "...". Use a unique label for each study.` Exact wording parity is unverified.
- No requested fault was skipped. Real-browser rendering, downloads, and cross-page bus delivery were not tested; page-script/DOM-stub contracts and JSON serialization were tested.
- Optional native-R threshold oracle was skipped (RSCRIPT unset for this offline run); archived reference checks passed. No release, deployment, or Overmind certification was attempted.

| Static vs dynamic disclosure | Implementation |
|---|---|
| Static | Existing 0.5 correlation default, literal validation messages, percentage-unit guard [0,1], regression inputs used only in tests. |
| Dynamic | Counts and explicit comparisons come from entered text; duplicate/collision checks from supplied labels; mixed units from column cells; weight flags and reasons from supplied weights. No research results are hardcoded. |
