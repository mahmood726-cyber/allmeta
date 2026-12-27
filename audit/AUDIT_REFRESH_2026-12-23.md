# App-to-paper audit refresh: R-validation coverage, 23 Dec 2026 (corrected after execution)

Re-audit of the 33 pages the 15 Dec table counted as partial (30, including the 2 pages added after it) or none (3), against origin/main d9eead9c9. This file replaces the first version of the refresh, which was file-evidence only. The execution record is in `audit/h8-reexecution/` (commands, per-test pass counts, per-script comparison of a fresh R run against the stored JSON).

**Method and limits (read first).** For the 26 pages that moved to full, in a worktree off origin/main (R 4.6.0, metafor 5.2.1, Node 24):
1. `node --test` on every `unit/<page>-r-validation.test.mjs` plus the page-folder tests named in the table (km-reconstructor Guyot, sequential-ma, bayesian-mcmc, surrogate bivariate, meta-regression, evidenceos). These compare the page's own engine to the stored R output at each test's own tolerance.
2. Where the R script is runnable, the R script was run again and its output compared with the committed JSON, number by number (tolerance 1e-9 absolute and relative; strings such as the R version are reported, not failed). Where a script needs R package sources that are not in the repository (`/host/cran/...`), those sources were cloned from github.com/cran into a scratch folder and passed through the script's own environment variable. This tests that the stored reference is reproducible and unchanged; it does not re-test the page.
3. The other 109 rows of the 15 Dec table, and the 58 pages already counted as validated, were not re-audited or re-run in this lane.

Definitions: **full-pkg** = reference is a published R package. **full-indep** = reference is independent R written from the paper/model (no package exists), labelled as such. **partial** = a reference exists but covers only part of the page, or the page's main claim is unmatched. **none** = no committed R reference.

## Corrected counts

| | 15 Dec table (as in F2F7) | First refresh (files only) | After execution |
|---|---|---|---|
| validated (full) | 58 (49 + 9 new) | 84 (58 + 26) | **84 (58 + 26)**; the 26 were executed, the 58 were not |
| partial | 30 | 6 | **6** |
| none | 3 | 1 | **1** |
| no numerical output | 51 | 51 | 51 (not re-audited) |
| total pages | 142 | 142 | 142 |

What execution changed is the strength of the evidence, not the count. Of the 26 newly full pages:

- **26 of 26**: every node/python test that compares the page engine to the stored R output passed (see the pass counts below). One test inside registry-pubbias, which spawns R live, is skipped unless `RSCRIPT` is set; when set, it failed here with a 30-second spawn timeout on a loaded machine (an environment failure, not a disagreement; the 6 other tests in that file pass).
- **23 of 26** also had their R script re-run (fragility, bayesian-nma, living-meta and everything-model match after allowing for row or label order, as noted per page) and the output reproduces the committed JSON (the other 3 are listed under "Not re-run").
- **No page-versus-R disagreement above a stated tolerance was found.** Differences between a fresh R run and the stored JSON are listed per page below; they are row order, treatment-label order, optimiser noise below the tests' tolerances, and R-version strings.
- **Not re-run**: transported-nma (its header says about 2 hours of CPU; the node test passes), nmi (its R scripts need `NMI_FUNCTIONS_R` / `NMI_DIR` pointing at the authors' code and data; I did not look for or fetch them; the node tests pass), rare-events-glmm (rerun still running when written, see its row).
- **One page moved the other way relative to the 15 Dec wording** (unchanged from the first refresh): citation-dedup was "partial: compared with ASySD", but only ASySD's labelled data is used; the ASySD R package was never run, so it is counted none for R.

**Finding: the parity ledger was stale; fixed in this PR (H7).** `parity/parity-ledger.js` listed six pages as having "no packaged R oracle". Five of the six have a committed R reference under `hub/shared/tests/unit/` that `scripts/build-parity-ledger.mjs` did not read. The generator now reads `unit/<stem>-r-validation.{R,json,test.mjs}` (a stem counts only when test, stored R output and R script all exist), the five (everything-model, cross-network, cross-design, sequential-ma, bma-tau-priors) drop out of the uncovered list, and only **nma-dose-response-app** remains. The 91 unit stems with all three files are in `unitRows` of the regenerated ledger. F-7 can say "one page with no packaged reference" from the generator.

## Execution results for the 26 pages

"Node tests" = tests passed / tests run. "R rerun" = numbers compared, largest absolute difference from the committed JSON.

| Page | Node / python tests | R rerun vs committed JSON | Notes |
|---|---|---|---|
| rare-events-glmm | 11/11 | R rerun on the laptop: 200 fits, 0 differences | 50 data sets x metafor rma.glmm + lme4 |
| fragility | 5/5 | 228 of 228 analyses reproduce (est, p, FI, FQ, modification path, CI) | cases come back in a different order (R 4.6 locale), so match was done on id+measure; fragility 2.0 from CRAN |
| meta-regression | 1/1 live-R python test (page vs metafor run live, 51 s) | 435 numbers, 0 difference | `reference-metafor.R` refuses to overwrite its JSON; run in a scratch copy |
| rve-meta | 6/6 rve-hier + 16/16 p15-r5-diagnostics + 3/3 p15-r5-provenance | rve-hier: 9,870 numbers, 1.1e-14 | `p15-r5-verify-reference.R` not re-run |
| pet-peese | 7/7 | 6,422 numbers, 1e-15 | |
| transportability | 4/4 | 12,576 numbers, 2.7e-15 | |
| transported-nma | 5/5 | R rerun on the laptop: 46 cases, 9,994 numbers, 0 differences, largest 2.7e-13 | |
| km-reconstructor | 122/122 guyot_random_parity, 5/5 guyot_parity, 4/4 r_verify_guyot, 32/32 b5_two_arm | 21,153 numbers, 0 difference | IPDfromKM 0.1.10 source from cran/IPDfromKM through `IPDFROMKM_SRC` |
| surrogate-validation | 23/23 DH + 24/24 bivariate-exact | DH 916 numbers 3.8e-15; bivariate-exact 698 numbers 6.4e-16 | linkage of the bivariate file is confirmed: `unit/surrogate-bivariate-exact.test.mjs` loads `shared/surrogate-bivariate.js` and `surrogate-validation/view.js` and reads `validate/bivariate-exact.json` |
| bayesian-mcmc | 15/15 | 524 numbers, 0 difference (bayesmeta 3.5 source); `mcmc-oracle` fixture 23 numbers, 0 difference; priors fixture values equal to all printed digits | the 524-number run hit my 30-minute cap after writing its complete output; `mcmc-oracle.R` writes to a hard-coded `C:/Projects/allmeta/...` path, run with that path replaced |
| bma-tau-priors | 16/16 | 770 numbers, 0 difference | |
| sequential-ma | 5/5 | with RTSA 0.2.2 source and the repo's C++ shim: 3,925 numbers, 2.3e-16; fixture oracle: 101 numbers, 0 difference | without `RTSA_SRC` the script silently writes empty RTSA parts (B) and (C), so a plain `Rscript` rerun looks like a shape mismatch of 3 sections; `seqma-information-fraction-oracle.R` overwrites the tracked JSON in place when run |
| registry-pubbias | 6 passed, 1 skipped (live-R test needs `RSCRIPT`); with `RSCRIPT` set, 6 passed, 1 failed on a 30 s spawn timeout | 1,337 numbers, 0 difference (also re-run on the laptop: 1,337 numbers, 0 differences, live-R test passes) | the pc2 failure was the test's fixed 30 s timeout under machine load, not a numerical disagreement; it passes on the laptop |
| gosh-metareg | 20/20 | 9,068 numbers, 0 difference (41,813 subsets; 46 min) | |
| quantile-ma | 4/4 | 3,045 numbers, 0 difference; pool-medians reference (metamedian 1.2.2, Hmisc 5.3-2 sources): 10,853 numbers, 1.8e-15 | |
| benford-screen | 2/2 | 12,690 numbers, 0 difference | |
| bayesian-nma | 7/7 | by treatment name: 2,594 numbers, relative difference 3.6e-14 | read by position, 19 of 96 networks differ because R sorts treatment labels differently in R 4.6.0 (the stored file is in C-locale order: "Zeta" before "alpha"); the page test matches by label so it is unaffected |
| nmi | 7/7 + 5/5 authors-example | R rerun on the laptop with the authors' code: 20,977 numbers, 0 differences above 1e-9 | |
| cross-network | 5/5 + 5/5 bias-prior | 6,984 numbers 1.4e-17; bias-prior 2,125 numbers 0 | |
| living-rob-pool | 6/6 + 9/9 sensitivity | 1,124 numbers 0; sensitivity 655 numbers 0 | |
| everything-model | 4/4 + 6/6 outcomevar | main: 21,480 numbers, largest absolute difference 3.7e-4 (relative 7.4e-10: rma.mv optimiser); outcomevar: 44 values differ at 1e-9, largest relative 3e-8 in tau2 of a flat-likelihood case, and one data set (case 72) has its rows in a different order | the outcomevar test accepts the page only when its log-likelihood is at least R's, so optimiser noise in R is not a page failure |
| cross-design | 7/7 + 8/8 prior | 16,314 numbers 9.3e-10; prior 10,757 numbers 0 | |
| evidenceos | 83/83 (`evidenceos/tests/test_r_validation.py`, python engine) | 1,952 numbers, 0 difference | row opened (see below) |
| living-meta | 12/12 + 9/9 real-corpus | 35,308 numbers, 2.8e-14 | real-corpus: 2 of 46 data sets (spooner2002 and one other) come back with studies in a different order; pooled scalars agree to 1e-14, order-dependent columns do not, so those two were compared by multiset only |
| Truthcert1 | 65/65 + 7/7 panels | 34,043 numbers 1e-12; bootstrap 179 numbers 2.8e-17; panels (EValue 4.1.4 and bayesmeta 3.5 sources) 732 numbers 3.3e-16 | |
| vibration-of-effects | 1/1 | 30,190 numbers, 1.8e-15 | |

## The three rows the first refresh did not open

- **evidenceos: confirmed full-indep.** The stored output is `evidenceos/tests/r-validation.json`, the comparing test is `evidenceos/tests/test_r_validation.py` (python, not node; 83 passed). It runs the engine in `src/evidenceos_engine.py` on the 80 synthetic registers and on the shipped report, and checks every count in the summary block and the verdict. R rerun reproduces all 1,952 numbers. The page shows counts, not estimates, so "base-R recount" is the whole reference.
- **surrogate-validation: confirmed.** The bivariate file is exercised by `unit/surrogate-bivariate-exact.test.mjs` (24 passed), which loads the page's shared engine and compares REML and ML to the exact optimum in `validate/bivariate-exact.json` (R rerun 698 numbers, 6e-16). The Daniels-Hughes part is the independent R in `unit/surrogate-validation-dh-r-validation.*` (23 passed, R rerun 916 numbers).
- **robma: stays partial.** `robma/tests/A11-oracle.R` is independent R (`integrate()` at relative tolerance 1e-12 in log tau, closed-form completed-square for the mu integral), not the RoBMA package. `A11.test.cjs` compares the page to its JSON (27 passed) and `test_A11_browsers.py` does the same in a browser; a fresh R run reproduces all 150 numbers with no difference. `robma/tests/F15-oracle.R` is a standalone one-case self-check (it prints "PASS: completed-square formula retains the determinant" against an independent determinant); no stored output and no page test reads it. So the robma page has two independent-R oracles for the small-standard-error cases plus the bayesmeta check; the four-model RoBMA ensemble is still unmatched against the RoBMA package.

## Table: all 33 pages

Unit tests are `hub/shared/tests/unit/<name>-r-validation.{R,json,test.mjs}` unless a page path is given. "Now" is unchanged from the first refresh for every row (execution confirmed the 26 full rows; it did not change the six partial rows or the one none).

| Page | 15 Dec | Now | R reference (package) | Evidence (path) |
|---|---|---|---|---|
| rare-events-glmm | partial | full-pkg | metafor rma.glmm, lme4 | unit/rare-events-glmm-r-validation.*; rare-events-glmm/tests/fixtures/parity-oracle.json; 50 data sets, 200 fits |
| fragility | partial | full-pkg | fragility::frag.ma, metafor | unit/fragility-r-validation.*; 228 analyses |
| meta-regression | partial | full-pkg | metafor rma (location-scale included) | meta-regression/tests/review-p08/reference-metafor.{R,json}; tests/test_against_metafor.py; hub/shared/tests/fixtures/location-scale-metafor-corpus.R; ledger spec location-scale-parity (playwright, not run here) |
| rve-meta | partial | full-pkg | robumeta (CR2, HIER) | unit/rve-hier-r-validation.*; unit/p15-r5-reference.*; rve-meta/tests/p15-r5-verify-reference.R; ledger rve-meta-cr2-parity |
| pet-peese | partial | full-pkg | metafor (rma, trimfill) | unit/pet-peese-r-validation.*; 169 data sets, 4,875 numbers |
| transportability | partial (own R) | full-pkg | metafor rma(PM), predict | unit/transportability-r-validation.*; 477 transported effects |
| transported-nma | partial (own R) | full-pkg | ebal, netmeta, metafor | unit/transported-nma-r-validation.* |
| km-reconstructor | partial | full-pkg | IPDfromKM 0.1.10 | km-reconstructor/tests/fixtures/guyot-random-parity.{R,json}; tests/guyot_random_parity.test.cjs; 120 configs; the "simplified heuristic" option stays selectable and has no R check |
| surrogate-validation | partial | full-pkg + indep | metafor FE, mvmeta bivariate; Daniels-Hughes is independent R | surrogate-validation/validate/bivariate-exact.{R,json}; unit/surrogate-bivariate-exact.test.mjs; unit/surrogate-validation-dh-r-validation.* |
| mapriors | partial | **partial** | RBesT 1.12-2 mixtures; gMAP vs independent quadrature; bayesmeta for 4 normal sets | unit/mapriors-r-validation.*; RBesT's own ELIR is off for one Beta case (beta7), documented in the test. RBesT gMAP (Stan) itself is never matched |
| bayesian-mcmc | partial | full-pkg | bayesmeta 3.5 | unit/bayesian-mcmc-r-validation.*; bayesian-mcmc/tests/fixtures/mcmc-oracle*.json |
| bma-tau-priors | partial/no oracle | full-indep | independent R (stats::integrate, uniroot) | unit/bma-tau-priors-r-validation.test.mjs; bma-tau-priors/validate/bma-r-validation.{R,json}; 13 data sets x 6 priors. No bayesmeta cross-check |
| robma | partial | **partial** | bayesmeta 3.5 + base-R integrate (A11-oracle.R); RoBMA package not matched | unit/robma-r-validation.* (header: "not a check against the RoBMA package"); robma/tests/A11-oracle.{R,json} + A11.test.cjs (opened and run); F15-oracle.R is a standalone self-check |
| sequential-ma | partial/no oracle | full-pkg + indep | RTSA 0.2.2 boundaries + exact recursion | unit/sequential-ma-r-validation.*; sequential-ma/tests/fixtures/seqma-information-fraction-oracle.{R,json}; 585 boundaries, max difference 1.2e-8 (header). RTSA parts need `RTSA_SRC` and the shim to re-run |
| citation-dedup | partial | **none** | none run | benchmark/dedup_asysd_eval.cjs uses ASySD's labelled sets only; no R file under citation-dedup/ or benchmark/ |
| registry-pubbias | partial | full-pkg | metafor rma(PM), regtest | unit/registry-pubbias-r-validation.*; its live-R test is skipped unless `RSCRIPT` is set |
| gosh-metareg | partial | full-pkg | metafor rma(mods) | unit/gosh-metareg-r-validation.*; 41,813 subsets |
| quantile-ma | partial | full-pkg | metafor rma(DL); metamedian 1.2.2 for pooling medians | unit/quantile-ma-r-validation.*; quantile-ma/validate/pool-medians-reference.{R,json} |
| benford-screen | partial | full-pkg (base R) | base R chisq.test, formatC | unit/benford-screen-r-validation.*; 31 cases |
| bayesian-nma | partial | full-pkg | netmeta + base-R WLS (96 networks); gemtc shipped summaries for the MCMC panel | unit/bayesian-nma-r-validation.*; bayesian-nma/validate/gemtc-reference.{R,json}; netmeta on every 6th case only (16 of 96) |
| nmi | no | full-pkg | authors' NMI_Functions.R, netmeta, metafor | unit/nmi-r-validation.*; unit/nmi-authors-example-r-validation.*; hub/shared/tests/nmi-e2e-r-reference.{R,json} |
| cross-network | partial | full-indep | independent R built on metafor | unit/cross-network-r-validation.*; unit/cross-network-bias-prior-r-validation.*; 240 contrasts |
| living-rob-pool | partial | full-pkg | metafor rma (fixed weights) | unit/living-rob-pool-r-validation.*; living-rob-pool-sensitivity-r-validation.*; 227 snapshots |
| everything-model | partial | full-pkg | metafor rma.mv(ML) | unit/everything-model-r-validation.*; ...-outcomevar-r-validation.*; 240 data sets; rma.mv's own optimiser is short of the exact ML optimum in 4 of 240 |
| cross-design | no | full-indep | metafor components + independent power-prior quadrature | unit/cross-design-r-validation.*; unit/cross-design-prior-r-validation.*; 400 data sets |
| evidenceos | partial | full-indep | base-R recount of every displayed count | evidenceos/tests/r-validation.{R,json}; evidenceos/tests/test_r_validation.py (python) |
| living-meta | partial | full-pkg | metafor, meta | unit/living-meta-r-validation.*; unit/living-meta-real-corpus-r-validation.*; 160 sets + 6 published |
| Pairwiseai | partial | **partial** | metafor 5.2.1 for bias tests, PI, REML score; own R oracle benchmark files | Pairwiseai/tests/bias_reference.R, reml_score_reference.R (+ json), tests/test_bias_metafor.py, test_reml_score.py; Pairwiseai/oracle_output.json; METAFOR_COMPARISON.md is a claim table with no stored run. Open #906 not rechecked (other lane) |
| Truthcert1 | no | full-pkg | metafor, meta, boot | unit/truthcert1-r-validation.*, ...-panels-..., ...-bootstrap-...; Truthcert1/tests/engine_reference.R |
| nma-pro-v2 | partial | **partial** | netmeta (random effects, P-scores) | nma-pro-v2/tests/test_netmeta_compare.py; tests/fixtures/nma-oracle.{R,json}. Covers RE estimates and P-scores, not the page's other analyses (other lane) |
| vibration-of-effects | new/partial | full-pkg | metafor escalc + rma | unit/vibration-of-effects-r-validation.*; vibration-of-effects/tests/fixtures/oracle.json |
| analyse-my-data | new/partial | **partial** | metafor (BCG values hard-coded in the test) | unit/analyse-my-data.test.mjs; no R script or stored JSON; other pairwise types and routed types unchecked (other lane) |
| nma-dose-response-app | no packaged oracle | **partial** | dosresmeta::fracpol, network distance, metadata matrix oracles; metafor DL and fsn in e2e | nma-dose-response-app/tests/parity-{fp,distance,grid,metadata}-oracle.R + tests/fixtures/*.json; the dose-response NMA model itself and the 40+ methods have no R reference; MBNMAdose never run (other lane) |

## Runnability findings (R scripts that do not rerun as committed)

These do not change the counts, but a release re-execution gate (H8) needs them fixed or documented:
- `bayesian-mcmc/tests/fixtures/mcmc-oracle.R` writes to a hard-coded `C:/Projects/allmeta/...` path.
- `km-reconstructor/tests/fixtures/guyot-random-parity.R`, `unit/truthcert1-panels-r-validation.R`, `quantile-ma/validate/pool-medians-reference.R`, `unit/sequential-ma-r-validation.R` need R package source folders (`/host/cran/...`, `RTSA_SRC`, `METAMEDIAN_SRC`) that are not in the repository. The first three have environment-variable overrides; sequential-ma degrades silently to empty RTSA sections if the override is missing.
- `sequential-ma/tests/fixtures/seqma-information-fraction-oracle.R` overwrites its tracked JSON when run; `meta-regression/tests/review-p08/reference-metafor.R` refuses to run if its JSON exists.
- Treatment-label and study order in several outputs depends on the R locale (bayesian-nma, fragility, living-meta real corpus, everything-model outcomevar). A byte comparison of a re-run against the stored JSON fails on these; a keyed comparison passes.
- `unit/registry-pubbias-r-validation.test.mjs` has a live-R test with a fixed 30 s timeout that is skipped by default.

## Still open (unchanged; other lanes)

H1 RoBMA / bayesmeta (robma), H2 RBesT (mapriors), H3 MBNMAdose / dosresmeta (nma-dose-response-app), H4 netmeta / metafor on nma-pro-v2 and Pairwiseai, H5 analyse-my-data, H6 ASySD (citation-dedup).

## Laptop re-runs added 23 Dec 2026

Transported-nma, rare-events-glmm, registry-pubbias and nmi were re-run on the laptop (numbers in the table above) with R 4.6.0, netmeta 3.5.0, metafor 5.0.1 and ebal 0.2.1. mapriors was re-run there with RBesT 1.12-2: 7 of 2,652 numbers differ by more than 1e-9 (largest relative 1.7e-8, inside the test tolerances). These come from the coordinator's report, not from a run in this lane. netmeta 3.9-0 and meta 9.0-0 were not covered. mapriors also has the pc2 gMAP and automixfit comparison in PR 1439.
