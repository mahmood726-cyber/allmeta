# App-to-paper audit refresh: R-validation coverage, 23 Dec 2026

> **Out of date.** Kept as the record of 23 December. The counts now are 86 full, 5 partial, 0 none and 51 without numerical output: see `AUDIT_REFRESH_2026-12-27.md`.

Re-audit of the 33 pages the 15 Dec table counted as partial (30, including the 2 pages added after it) or none (3), against origin/main d9eead9c9 (checked out read-only in a worktree). Includes the six pages the parity ledger lists as uncovered.

**Method and limits (read first).** This is a file-evidence audit. I read the committed R scripts, the stored R output (JSON), and the test headers, and I listed which R package each uses. **I did not run R and did not run the node tests.** "Full" below therefore means: a committed R script plus stored R output exist, a committed test compares the page's own engine to that stored output, and the test header states no unresolved disagreement. Each full row should be re-executed at release (see group H8). The other 109 rows of the 15 Dec table were not re-audited.

Definitions: **full-pkg** = reference is a published R package. **full-indep** = reference is independent R written from the paper/model (no package exists), labelled as such. **partial** = a reference exists but covers only part of the page, or the page's main claim is unmatched. **none** = no committed R reference.

## Corrected counts

| | 15 Dec table (as in F2F7) | This refresh |
|---|---|---|
| validated (full) | 58 (49 + 9 new) | **84** (58 + 26) |
| partial | 30 | **6** |
| none | 3 | **1** |
| no numerical output | 51 | 51 (not re-audited) |
| total pages | 142 | 142 |

Of the 26 newly full pages, 22 are full-pkg and 4 are full-indep (bma-tau-priors, cross-network, cross-design, evidenceos). One page moved the other way relative to the 15 Dec wording: citation-dedup was "partial: compared with ASySD", but only ASySD's labelled data is used; the ASySD R package was never run, so it is counted none for R.

**Finding: the parity ledger is stale.** `parity/parity-ledger.js` (generated 23 Dec) still lists six pages as having "no packaged R oracle". Five of the six now have a committed R reference under `hub/shared/tests/unit/` that the ledger generator does not pick up (it scans specs and py tests only). everything-model has metafor rma.mv; sequential-ma has RTSA 0.2.2; bma-tau-priors, cross-network and cross-design have independent R. Only nma-dose-response-app is genuinely still open. F-7 should not repeat "6 pages with no packaged reference" without that qualification.

## Table: all 33 pages

Unit tests are `hub/shared/tests/unit/<name>-r-validation.{R,json,test.mjs}` unless a page path is given.

| Page | 15 Dec | Now | R reference (package) | Evidence (path) |
|---|---|---|---|---|
| rare-events-glmm | partial | full-pkg | metafor rma.glmm, lme4 | unit/rare-events-glmm-r-validation.*; rare-events-glmm/tests/fixtures/parity-oracle.json; 50 data sets, 200 fits |
| fragility | partial | full-pkg | fragility::frag.ma, metafor | unit/fragility-r-validation.*; 228 analyses |
| meta-regression | partial | full-pkg | metafor rma (location-scale included) | meta-regression/tests/review-p08/reference-metafor.{R,json}; tests/test_against_metafor.py; hub/shared/tests/fixtures/location-scale-metafor-corpus.R; ledger spec location-scale-parity |
| rve-meta | partial | full-pkg | robumeta (CR2, HIER) | unit/rve-hier-r-validation.*; unit/p15-r5-reference.*; rve-meta/tests/p15-r5-verify-reference.R; ledger rve-meta-cr2-parity |
| pet-peese | partial | full-pkg | metafor (rma, trimfill) | unit/pet-peese-r-validation.*; 169 data sets, 4,875 numbers |
| transportability | partial (own R) | full-pkg | metafor rma(PM), predict | unit/transportability-r-validation.*; 477 transported effects; earlier by-hand base R replaced |
| transported-nma | partial (own R) | full-pkg | ebal, netmeta, metafor | unit/transported-nma-r-validation.* |
| km-reconstructor | partial | full-pkg | IPDfromKM 0.1.10 | km-reconstructor/tests/fixtures/guyot-random-parity.{R,json}; tests/guyot_random_parity.test.cjs; 120 configs; default method is Guyot. The "simplified heuristic" option stays selectable and has no R check |
| surrogate-validation | partial | full-pkg + indep | metafor FE, mvmeta bivariate; Daniels-Hughes is independent R | surrogate-validation/validate/bivariate-exact.{R,json}; unit/surrogate-validation-dh-r-validation.* (header: no package fits the DH model without JAGS/Stan). Test-to-page linkage for the bivariate file not opened |
| mapriors | partial | **partial** | RBesT 1.12-2 mixtures; gMAP vs independent quadrature; bayesmeta for 4 normal sets | unit/mapriors-r-validation.*; RBesT's own ELIR is off for one Beta case (beta7), documented in the test. RBesT gMAP (Stan) itself is never matched |
| bayesian-mcmc | partial | full-pkg | bayesmeta 3.5 | unit/bayesian-mcmc-r-validation.*; bayesian-mcmc/tests/fixtures/mcmc-oracle*.json |
| bma-tau-priors | partial/no oracle | full-indep | independent R (stats::integrate, uniroot) | unit/bma-tau-priors-r-validation.test.mjs; bma-tau-priors/validate/bma-r-validation.{R,json}; 13 data sets x 6 priors. No bayesmeta cross-check |
| robma | partial | **partial** | bayesmeta 3.5 + base-R integrate; RoBMA package not matched | unit/robma-r-validation.* (header: "not a check against the RoBMA package"); robma/tests/A11-oracle.R and F15-oracle.R not opened |
| sequential-ma | partial/no oracle | full-pkg + indep | RTSA 0.2.2 boundaries + exact recursion | unit/sequential-ma-r-validation.*; sequential-ma/tests/fixtures/seqma-information-fraction-oracle.{R,json}; 585 boundaries, max difference 1.2e-8 (header) |
| citation-dedup | partial | **none** | none run | benchmark/dedup_asysd_eval.cjs uses ASySD's labelled sets only; no R file under citation-dedup/ or benchmark/ |
| registry-pubbias | partial | full-pkg | metafor rma(PM), regtest | unit/registry-pubbias-r-validation.* (R 4.6.0) |
| gosh-metareg | partial | full-pkg | metafor rma(mods) | unit/gosh-metareg-r-validation.*; 41,813 subsets |
| quantile-ma | partial | full-pkg | metafor rma(DL) | unit/quantile-ma-r-validation.*; quantile-ma/validate/pool-medians-reference.{R,json} |
| benford-screen | partial | full-pkg (base R) | base R chisq.test, formatC | unit/benford-screen-r-validation.*; 31 cases; 6 differed on the pre-fix main, fixed |
| bayesian-nma | partial | full-pkg | netmeta + base-R WLS (96 networks); gemtc shipped summaries for the MCMC panel | unit/bayesian-nma-r-validation.*; bayesian-nma/validate/gemtc-reference.{R,json}; netmeta on every 6th case only |
| nmi | no | full-pkg | authors' NMI_Functions.R, netmeta, metafor | unit/nmi-r-validation.*; unit/nmi-authors-example-r-validation.*; hub/shared/tests/nmi-e2e-r-reference.{R,json} |
| cross-network | partial | full-indep | independent R built on metafor | unit/cross-network-r-validation.*; unit/cross-network-bias-prior-r-validation.*; 240 contrasts; header: no R package for this estimator |
| living-rob-pool | partial | full-pkg | metafor rma (fixed weights) | unit/living-rob-pool-r-validation.*; living-rob-pool-sensitivity-r-validation.*; 227 snapshots |
| everything-model | partial | full-pkg | metafor rma.mv(ML) | unit/everything-model-r-validation.*; ...-outcomevar-r-validation.*; 240 data sets; rma.mv's own optimiser is short of the exact ML optimum in 4 of 240 (header states it) |
| cross-design | no | full-indep | metafor components + independent power-prior quadrature | unit/cross-design-r-validation.*; unit/cross-design-prior-r-validation.*; 400 data sets |
| evidenceos | partial | full-indep | base-R recount of every displayed count | evidenceos/tests/r-validation.R (the page shows counts, not estimates). Stored JSON and the test comparing it not found by name; confirm before counting |
| living-meta | partial | full-pkg | metafor, meta | unit/living-meta-r-validation.*; unit/living-meta-real-corpus-r-validation.*; 160 sets + 6 published |
| Pairwiseai | partial | **partial** | metafor 5.2.1 for bias tests, PI, REML score; own R oracle benchmark files | Pairwiseai/tests/bias_reference.R, reml_score_reference.R (+ json), tests/test_bias_metafor.py, test_reml_score.py; Pairwiseai/oracle_output.json; METAFOR_COMPARISON.md is a claim table with no stored run. Open #906 (nine wrong numbers) not rechecked |
| Truthcert1 | no | full-pkg | metafor, meta, boot | unit/truthcert1-r-validation.*, ...-panels-..., ...-bootstrap-...; Truthcert1/tests/engine_reference.R |
| nma-pro-v2 | partial | **partial** | netmeta (random effects, P-scores) | nma-pro-v2/tests/test_netmeta_compare.py; tests/fixtures/nma-oracle.{R,json}; fixtures/nmapro5-export/*.R. Covers RE estimates and P-scores, not the page's other analyses |
| vibration-of-effects | new/partial | full-pkg | metafor escalc + rma | unit/vibration-of-effects-r-validation.*; vibration-of-effects/tests/fixtures/oracle.json |
| analyse-my-data | new/partial | **partial** | metafor (BCG values hard-coded in the test) | unit/analyse-my-data.test.mjs checks BCG RR REML against published metafor numbers; no R script or stored JSON; other 4 pairwise types and the routed types unchecked |
| nma-dose-response-app | no packaged oracle | **partial** | dosresmeta::fracpol, network distance, metadata matrix oracles; metafor DL and fsn in e2e | nma-dose-response-app/tests/parity-{fp,distance,grid,metadata}-oracle.R + tests/fixtures/*.json; tests/upper_tail_reference.R; hub/shared/tests/nma-dose-response-app-e2e.spec.mjs. The dose-response NMA model itself and the 40+ methods have no R reference; MBNMAdose never run |

## Still open: 7 pages in 6 work groups, plus 2 verification groups

Each group is one builder. Engine entry points are loaded headlessly in node (vm or require) as the existing r-validation tests do.

**H1. RoBMA / bayesmeta (robma; upgrade bma-tau-priors).** Package: RoBMA 3.x (installed, needs rjags), bayesmeta 3.5. Engine: `shared/robma.js` (four-model ensemble); `shared/bma-tau.js` for bma-tau-priors. Plan: fit RoBMA with only effect and heterogeneity components (no publication-bias models, `priors_bias = NULL`) on the six existing data sets and compare Bayes factors and E[mu]; state MCMC error (tolerance by Monte Carlo SE, not 1e-6). For bma-tau-priors add a bayesmeta marginal-likelihood cross-check to turn full-indep into full-pkg.

**H2. RBesT (mapriors).** Package: RBesT 1.12 (installed; rstan). Engine: MAPEngine read out of `mapriors/index.html` via `hub/shared/tests/unit/mapriors-r-validation-engine.mjs`. Plan: run RBesT `gMAP()` and `automixfit()` on the binary, normal and Poisson data sets from `mapriors/validate/PREREG.md`; compare MAP mixture quantiles and ESS to the page with Monte Carlo SE bands; report RBesT's own ELIR error (beta7) as a reference-side finding.

**H3. MBNMAdose / dosresmeta (nma-dose-response-app).** Packages: MBNMAdose (not installed; install, needs JAGS), dosresmeta, metafor. Engine: the page script loaded by `nma-dose-response-app/tests/p61_page.cjs` (engine tests in `p61_engine.test.cjs`). Plan: fit linear, Emax and fractional-polynomial dose-response NMA on the page's 13-row example and two simulated networks in MBNMAdose; compare effect estimates and tau. Anything the 40 novel methods do that MBNMAdose cannot fit stays labelled "no R reference" in the paper, not claimed.

**H4. netmeta / metafor on the legacy suites (nma-pro-v2, Pairwiseai).** Packages: netmeta, metafor 5.x, meta. Engines: nma-pro-v2 and Pairwiseai app scripts (vm-load as `unit/truthcert1-r-validation.test.mjs` does for Truthcert1, which is the template). Plan: extend nma-pro-v2 beyond RE estimates and P-scores (tau2, I2, league table, node-splitting if present); for Pairwiseai, store a metafor run for the pooling methods the page claims and replace the METAFOR_COMPARISON.md claim table with it; recheck open #906 and #926 first.

**H5. metafor escalc/rma/meta for the front-door page (analyse-my-data).** Packages: metafor (escalc, rma), meta (metaprop). Engine: `shared/analyse-my-data.js` functions `toEffects` and `analyse`, with `analyse-my-data/examples.js`. Plan: R script over the five pairwise types (binary RR/OR/RD, continuous MD/SMD, effect+SE, effect+CI/HR, correlation Fisher z, proportions logit/PLO) with a seeded random set per type; store JSON; add `analyse-my-data-r-validation.test.mjs`. Routed types (DTA, network, dose-response) get a routing test only, stated as such.

**H6. ASySD (citation-dedup).** Package: ASySD (GitHub, camaradesuk; read its source first, install in a throwaway folder). Engine: the page's dedup script as loaded by `benchmark/dedup_asysd_eval.cjs`. Plan: run ASySD on the five labelled sets (OSF 2b8uq) under defaults, store its duplicate groups, and compare pair-level precision/recall and the group overlap with the page; if they differ, that is a finding, not a tuning target.

**H7. Ledger and counts hygiene (no R).** `scripts/build-parity-ledger.mjs` does not read `hub/shared/tests/unit/*-r-validation.*`. Teach it to, regenerate `parity/parity-ledger.js`, and replace the stale six-page "uncovered" list. Then F-2/F-7 can state the new counts from the generator, not from this audit.

**H8. Re-execution gate for the 26 newly full pages.** Run `node --test` on each unit `*-r-validation.test.mjs` named above plus the page-folder tests (km-reconstructor guyot, sequential-ma, bayesian-mcmc, surrogate bivariate) and regenerate each JSON with Rscript where the R script is runnable; record pass counts and any difference above the stated tolerance. Also open evidenceos (stored JSON/test name), surrogate-validation bivariate linkage, and robma A11/F15 oracles, the three rows I marked unopened. Until this runs, "84" is a file-evidence count.

## Not claimed here
Nothing in this document was executed. Numbers quoted (50 data sets, 585 boundaries, 41,813 subsets, and so on) are read from test and R-script headers, not reproduced.
