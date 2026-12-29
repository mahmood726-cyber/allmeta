# How each page is checked against R: page-by-page triage, 29 December 2026

Main at e9fe806. Table: [page-triage-2026-12-29.csv](page-triage-2026-12-29.csv), 145 pages and sub-pages. Left out: e156-submission copies, r-shiny stubs, fixtures, and three pages added after the recorded runs or not tools themselves (assumption-sliders, review-checker, checked-against-r).

Method: static triage from (a) the committed R-coverage ledger behind the public page, (b) parity/parity-ledger.js, (c) R-related tests found in each page's folder and hub/shared/tests, (d) the CI jobs and browser tests that run R. No R was run to build the table, and a class describes which checks exist, not that every method on the page agrees with R.

## Counts (145 pages)
- 1, checked against saved R references, and R is also re-run in the CI browser tests: 14
- 2, checked against saved R references, R not re-run in CI: 77 (2a, 38: parity-ledger row or recorded round-2 agreement; 2b, 39: R reference files exist but agreement is not recorded)
- 4, candidate differences recorded, partly matching: 8 (dose-response-ma, gosh, HTA, multi-outcome-ma, multilevel-ma, nma-inconsistency, prediction-interval-ma, rare-events-glmm)
- 5, no single R method to compare: 46 (workflow, risk-of-bias and reporting instruments, search, screening, text). Eleven pages first put here had reference files listed; each was then looked at by hand. Three moved to 2b (Truthcert1, review-dashboard, rob-traffic-light); the notes column says why the other eight stay.

## Key findings
1. R is re-run in the CI browser tests for 19 pages: the site's own copy of R (webR, metafor 4.8-0) refits the page's analysis and the test fails if they differ. The table names each test in the column live_R_test. These tests use a few examples per page, not the extreme inputs of the coverage runs.
2. The coverage runs themselves are older: they come from commit d091fe8, 105 commits behind this main. Their workflow, r-coverage.yml, is started by hand. Its first runs on GitHub, on 29 December, stopped while installing R packages, so it has not yet completed there.
3. The public page counts 64 of its 172 entries as "no R comparison found". Its method note says that the repository's own R tests were not counted, so this is not a count of unchecked pages. In the other direction, "has R reference files" is not evidence of agreement.
4. Six apps are on the parity ledger's own uncovered list: everything-model, cross-network, cross-design, sequential-ma, bma-tau-priors, nma-dose-response-app.
5. Pages carry exact limits in the table (for example gosh enumeration and clustering, nma-inconsistency node splitting, HTA decision, Markov and PSA engines not covered).
6. Wording rule: "checked on recorded inputs against saved R results" is supportable; "validated against R" for every page is not.
