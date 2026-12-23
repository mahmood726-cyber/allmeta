# H8 re-execution record, 23 Dec 2026

Environment: Windows 11, R 4.6.0 (metafor 5.2.1, metadat 1.6.0, meta 8.5.0, mvtnorm 1.4.1), Node 24, origin/main d9eead9c9. The machine was heavily loaded by other jobs, so timings are inflated.

## What was run

1. `node --test <file>` for each unit r-validation test and the page-folder tests named in `../AUDIT_REFRESH_2026-12-23.md`; pass counts in `node-test-counts.txt` (tests / pass / fail / skipped, all failures zero). Plus python: `evidenceos/tests/test_r_validation.py` (83 passed), `meta-regression/tests/test_against_metafor.py` (1 passed, runs R live), and `node --test robma/tests/A11.test.cjs` (27 passed).
2. Each R script re-run as `Rscript <script> > fresh.json` from the repository root and compared with the committed JSON by `compare-json.mjs <committed.json> <fresh.json>` (numbers: counted as different only above 1e-9 absolute and 1e-9 relative; strings reported separately).
   `r-rerun-first-pass.tsv` is the raw log of the first pass. Read it with the notes below; several rows were superseded:
   - `rve-hier`, `pet-peese`: "(not JSON)" is a bug in the first version of the comparison script, not an R failure. Re-compared: rve-hier 9,870 numbers, largest difference 1.1e-14; pet-peese 6,422 numbers, 1e-15.
   - `sequential-ma` (shape mismatch 3): RTSA parts were empty because the script needs `RTSA_SRC` (clone of github.com/cran/RTSA, 0.2.2) and `source("unit/rtsa-0.2.2-cpp-shim.R")`. Re-run with both: 3,925 numbers, 2.3e-16, no shape mismatch.
   - `bayesian-mcmc` exit 124: the script wrote its complete JSON and then exceeded my 30-minute cap; 524 numbers, no difference.
   - `bayesian-nma`: treatment labels sort differently under R 4.6.0 (stored file is C-locale order). Compared by treatment name: 2,594 numbers, relative difference 3.6e-14.
   - `fragility`: cases come back in a different order. Matched by id + measure: all 228 reproduce.
   - `living-meta-real`: two of 46 data sets have their study rows in a different order; pooled scalars agree to 1e-14.
   - `everything-model-ov`: 44 values differ above 1e-9 (optimiser noise on flat likelihoods, largest relative 3e-8 in tau2) and data set 72 has its rows in a different order; the test checks the page's log-likelihood is at least R's.
   - `truthcert1-panels` (exit 1: needs `/host/cran/EValue` and `/host/cran/bayesmeta`): re-run with `EVALUE_SRC` and `BAYESMETA_SRC` pointing at clones of cran/EValue 4.1.4 and cran/bayesmeta 3.5: 732 numbers, 3.3e-16.
   - `meta-regression` (exit 1: the script refuses to overwrite its JSON): re-run in a scratch copy of the tree: 435 numbers, no difference.
   - `quantile-pool-medians` (exit 1: needs metamedian): re-run with `METAMEDIAN_SRC` and `HMISC_SRC` (cran/metamedian 1.2.2, cran/Hmisc 5.3-2) in a scratch copy, then `pool-medians-reference-build.mjs`: 10,853 numbers, 1.8e-15.
   - `seqma-oracle` (script overwrites the tracked JSON): restored with `git checkout` after copying the fresh output aside; 101 numbers, no difference.
   - `mcmc-oracle` (hard-coded output path `C:/Projects/allmeta/...`): re-run with the path replaced: 23 numbers, no difference. `mcmc-oracle-priors.R` prints text, not JSON: the 12 printed means and SDs equal the committed JSON.
   - `km-guyot-random` (needs `/host/cran/ipdfromkm/R`): re-run with `IPDFROMKM_SRC` pointing at a clone of cran/IPDfromKM 0.1.10: 21,153 numbers, no difference.
   - `robma/tests/A11-oracle.R`: 150 numbers, no difference. `F15-oracle.R` prints PASS and stores nothing.
3. Not re-run: transported-nma R script (about 2 h CPU), nmi R scripts (need the authors' code and data via NMI_FUNCTIONS_R / NMI_DIR; not fetched), `rve-meta/tests/p15-r5-verify-reference.R`, rare-events-glmm (full rerun was still running when this was written).

No tracked file was changed by these runs (checked with `git status` after the runs).
