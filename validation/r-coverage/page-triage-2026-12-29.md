# What is validated against R: page-by-page audit, 29 Dec 2026
Main at e9fe806. Read-only; no numbers changed, nothing merged. Table: page_by_page.csv (145 pages and sub-pages; e156-submission copies, r-shiny stubs and fixtures left out).

Method: static triage from (a) the committed R-coverage ledger behind the public page, (b) parity/parity-ledger.js, (c) R-related tests found in each page's folder and hub/shared/tests, (d) which CI jobs run R. No R was run for this audit.

## Counts (145 pages)
- 1 live R re-run in CI on main: 1 (forest-plot; forest-integrity runs pinned R on push)
- 2 validated vs saved R references: 79 (2a, 49: parity-ledger row or recorded round-2 agreement; 2b, 30: R reference files exist but no agreement count is recorded)
- 3 weak (0 after hand check: design, extract, revman-importer are not R-method pages; webr-studio runs R itself)
- (was) 3 weak (4) (R-related test, no recorded agreement or reference count): design, extract, revman-importer, webr-studio
- 4 partly matching / candidate differences recorded (8): dose-response-ma, gosh, HTA, multi-outcome-ma, multilevel-ma, nma-inconsistency, prediction-interval-ma, rare-events-glmm
- 5 no R equivalent: 57. Workflow, instruments (RoB 2, ROBINS, QUADAS-2, AMSTAR-2), search, PRISMA, screening, text pages, plus hand-relabelled pages
- 6 not validated and with an R equivalent: 0 found by this method

## Key findings
1. Nothing is "re-run now" except forest-plot. r-coverage.yml is manual-only and has never run on GitHub; the public page's numbers come from a bundle generated at d091fe8, 105 commits behind main. The unwired-tests job skips every R test (no Rscript). sparse-round2 (29 Dec) re-ran R but on the engine, not per page.
2. The public page counts 64 pages as 'no R comparison found'. About 34 are genuinely no-R-equivalent pages, but its method note says repository R tests were not counted, so some pages with parity-ledger rows show weak status there. In the other direction, 'has R reference files' (33 pages) is not evidence of agreement.
3. Six apps are on the parity ledger's own uncovered list: everything-model, cross-network, cross-design, sequential-ma, bma-tau-priors, nma-dose-response-app (no packaged R oracle).
4. Partial pages carry exact limits in the CSV (e.g. gosh enumeration/clustering, nma-inconsistency node splitting, HTA decision/Markov/PSA not covered).
5. Wording rule: "checked on recorded inputs against saved R results" is supportable; "validated against R" for every page is not.

Next step if wanted: dispatch r-coverage.yml on current main (needs a token that may dispatch; this cloud token gets 403, pc2 gh can) to produce a true re-run.
