# Planted defects, batch 3: results

Twenty curated single-site edits on each of the first five pages; 25 on Copas (20 shared-core and 5 worst-case formula sites). Offline Node tests run one at a time. [Scope and mapping](README.md), [all-site review](REVIEW.md), [manifest](mutants.json). Production and existing tests are unchanged.

| Page | Planted | Killed before, recorded Node tests | Killed after | Equivalent | Cosmetic | Gaps closed in the Node tests | Tests added |
|---|---:|---:|---:|---:|---:|---:|---:|
| grade-sof | 20 | 5 | 20 | 0 | 0 | 15 | 7 |
| gsdesign | 20 | 18 | 20 | 0 | 0 | 2 | 2 |
| tsa | 20 | 16 | 20 | 0 | 0 | 4 | 3 |
| benefit-risk | 20 | 18 | 20 | 0 | 0 | 2 | 2 |
| living-meta | 20 | 17 | 20 | 0 | 0 | 3 | 1 |
| copas | 25 | 23 | 24 | 1 | 0 | 1 | 1 |
| **Total** | **125** | **97** | **124** | **1** | **0** | **27** | **16** |

The "before" column counts only the Node tests recorded in the manifest. Older Python tests already caught 4 of the 27 initial survivors, all in grade-sof ([list](python-kills.json)). So the repository as a whole caught 101 of 125 before this batch, 9 of 20 in grade-sof, and 23 gaps were new to it.

Tests added counts Node test cases, not assertions or files. Equivalent/cosmetic cases are surviving mutants, not kills. These curated counts are not a population estimate or an aggregate with prior campaigns.

## Every initial survivor

| Page / mutant | Line | Edit | Classification | Evidence / reason |
|---|---:|---|---|---|
| grade-sof/M01 | shared/integrity-panel-v1.js:26 | `< 4` → `< 5` | real gap closed | Original added suite passes; mutant added-only failure: not ok 1 - PD3 GRADE: exactly four studies run the grid; three cannot; not ok 2 - PD3 GRADE: multiverse verdict uses the actual standard errors and both robustness judgements; not ok 5 - PD3 GRADE: invalid SE is removed, valid zero effects retained, and summary counts describe executed checks |
| grade-sof/M02 | shared/integrity-panel-v1.js:29 | `est: s.est` → `est: -s.est` | real gap closed | Original added suite passes; mutant added-only failure: not ok 7 - PD3 GRADE: effect signs are preserved when equal-SE trim-and-fill fixes the missing side to left |
| grade-sof/M03 | shared/integrity-panel-v1.js:29 | `se: s.se` → `se: s.se * s.se` | gap in the Node tests only | Already caught by an older Python test, grade-sof/tests/test_integrity_panel.py::test_false_robust_is_flagged_on_the_atlas_example. Original added suite passes; mutant added-only failure: not ok 2 - PD3 GRADE: multiverse verdict uses the actual standard errors and both robustness judgements |
| grade-sof/M04 | shared/integrity-panel-v1.js:31 | `&&` → `\|\|` | real gap closed | Original added suite passes; mutant added-only failure: not ok 1 - PD3 GRADE: exactly four studies run the grid; three cannot; not ok 2 - PD3 GRADE: multiverse verdict uses the actual standard errors and both robustness judgements; not ok 5 - PD3 GRADE: invalid SE is removed, valid zero effects retained, and summary counts describe executed checks; not ok 7 - PD3 GRADE: effect signs are preserved when equal-SE trim-and-fill fixes the missing side to left |
| grade-sof/M05 | shared/integrity-panel-v1.js:33 | `falseRobust ?` → `!falseRobust ?` | gap in the Node tests only | Already caught by an older Python test, grade-sof/tests/test_integrity_panel.py::test_false_robust_is_flagged_on_the_atlas_example. Original added suite passes; mutant added-only failure: not ok 1 - PD3 GRADE: exactly four studies run the grid; three cannot; not ok 2 - PD3 GRADE: multiverse verdict uses the actual standard errors and both robustness judgements; not ok 5 - PD3 GRADE: invalid SE is removed, valid zero effects retained, and summary counts describe executed checks; not ok 7 - PD3 GRADE: effect signs are preserved when equal-SE trim-and-fill fixes the missing side to left |
| grade-sof/M08 | shared/integrity-panel-v1.js:48 | `< 0.10` → `<= 0.10` | real gap closed | Original added suite passes; mutant added-only failure: not ok 3 - PD3 GRADE: exact Egger p=0.10 is not flagged and ten studies do not carry the k<10 caution |
| grade-sof/M10 | shared/integrity-panel-v1.js:54 | `< 10` → `<= 10` | real gap closed | Original added suite passes; mutant added-only failure: not ok 3 - PD3 GRADE: exact Egger p=0.10 is not flagged and ten studies do not carry the k<10 caution |
| grade-sof/M12 | shared/integrity-panel-v1.js:67 | `ev.ci == null` → `ev.ci === 0` | gap in the Node tests only | Already caught by an older Python test, tests/test_evalue.py::test_a4_integrity_panel_reports_missing_ci_limit_not_null_crossing. Original added suite passes; mutant added-only failure: not ok 4 - PD3 GRADE: missing nearest E-value limit is available as point-only, while a null-touching CI includes the null |
| grade-sof/M13 | shared/integrity-panel-v1.js:76 | `<= 1` → `< 1` | real gap closed | Original added suite passes; mutant added-only failure: not ok 4 - PD3 GRADE: missing nearest E-value limit is available as point-only, while a null-touching CI includes the null |
| grade-sof/M14 | shared/integrity-panel-v1.js:85 | `s.se > 0` → `s.se >= 0` | real gap closed | Original added suite passes; mutant added-only failure: not ok 5 - PD3 GRADE: invalid SE is removed, valid zero effects retained, and summary counts describe executed checks |
| grade-sof/M15 | shared/integrity-panel-v1.js:85 | `num(s.est)` → `num(s.est) && s.est !== 0` | real gap closed | Original added suite passes; mutant added-only failure: not ok 5 - PD3 GRADE: invalid SE is removed, valid zero effects retained, and summary counts describe executed checks |
| grade-sof/M16 | shared/integrity-panel-v1.js:96 | `c.status === "flag"` → `c.status === "ok"` | real gap closed | Original added suite passes; mutant added-only failure: not ok 6 - PD3 GRADE: flags include a real Egger signal, and successful E-value checks count as run |
| grade-sof/M17 | shared/integrity-panel-v1.js:97 | `c.status === "warn"` → `c.status === "flag"` | real gap closed | Original added suite passes; mutant added-only failure: not ok 5 - PD3 GRADE: invalid SE is removed, valid zero effects retained, and summary counts describe executed checks |
| grade-sof/M18 | shared/integrity-panel-v1.js:98 | `c.status !== "na"` → `c.status === "na"` | gap in the Node tests only | Already caught by an older Python test, grade-sof/tests/test_integrity_panel.py::test_runs_all_three_engines_on_a_clean_pool. Original added suite passes; mutant added-only failure: not ok 5 - PD3 GRADE: invalid SE is removed, valid zero effects retained, and summary counts describe executed checks; not ok 6 - PD3 GRADE: flags include a real Egger signal, and successful E-value checks count as run |
| grade-sof/M19 | shared/integrity-panel-v1.js:100 | `k: studies.length` → `k: studies.length + 1` | real gap closed | Original added suite passes; mutant added-only failure: not ok 5 - PD3 GRADE: invalid SE is removed, valid zero effects retained, and summary counts describe executed checks |
| gsdesign/M11 | shared/gsdesign.js:583 | `out.nI[K - 1] / nfix` → `out.nI[K - 1] * nfix` | real gap closed | Original added suite passes; mutant added-only failure: not ok 1 - PD3 gsdesign: a one-look fixed design has unit inflation at non-unit sample size |
| gsdesign/M19 | shared/gsdesign.js:741 | `>=` → `>` | real gap closed | Original added suite passes; mutant added-only failure: not ok 2 - PD3 gsdesign: equality stops a replayed trial and expected subjects retain their fractional mean |
| tsa/M12 | shared/sequential-ma.js:381 | `z >= b;` → `z > b;` | real gap closed | Original added suite passes; mutant added-only failure: not ok 1 - PD3 TSA: one-sided efficacy includes equality at the finite full-information boundary |
| tsa/M16 | shared/sequential-ma.js:410 | `r.weight_cum \|\|` → `0 \|\|` | real gap closed | Original added suite passes; mutant added-only failure: not ok 2 - PD3 TSA: supplied information takes precedence, otherwise inverse variance gives the information fraction |
| tsa/M17 | shared/sequential-ma.js:410 | `r.se_cum * r.se_cum` → `r.se_cum` | real gap closed | Original added suite passes; mutant added-only failure: not ok 2 - PD3 TSA: supplied information takes precedence, otherwise inverse variance gives the information fraction |
| tsa/M20 | shared/sequential-ma.js:404 | `return [];` → `return [{t: 1, z: 0}];` | real gap closed | Original added suite passes; mutant added-only failure: not ok 3 - PD3 TSA: an empty cumulative series cannot invent a terminal look |
| benefit-risk/M04 | shared/benefit-risk-v1.js:66 | `Z95 * p.se` → `p.se` | real gap closed | Original added suite passes; mutant added-only failure: not ok 1 - PD3 benefit-risk: automatic scales use the entire normal 95% interval |
| benefit-risk/M08 | shared/benefit-risk-v1.js:85 | `(x - range.worst) / (range.best - range.worst)` → `clamp01((x - range.worst) / (range.best - range.worst))` | real gap closed | Original added suite passes; mutant added-only failure: not ok 2 - PD3 benefit-risk: automatic ranges allow tail draws; explicitly entered endpoints clamp them |
| living-meta/M08 | living-meta/living-meta-complete.html:1653 | `res.k >= 2` → `res.k > 2` | real gap closed | Original added suite passes; mutant added-only failure: not ok 1 - PD3 living-meta: two-study PI uses t_(k-1), and a single study has no PI |
| living-meta/M09 | living-meta/living-meta-complete.html:1653 | `k: res.k` → `k: res.k - 1` | real gap closed | Original added suite passes; mutant added-only failure: not ok 1 - PD3 living-meta: two-study PI uses t_(k-1), and a single study has no PI |
| living-meta/M10 | living-meta/living-meta-complete.html:1656 | `res.k - 1` → `res.k - 2` | real gap closed | Original added suite passes; mutant added-only failure: not ok 1 - PD3 living-meta: two-study PI uses t_(k-1), and a single study has no PI |
| copas/M20 | shared/copas-core.js:2563 | `new Array(TE.length)` → `new Array(TE.length + 1)` | equivalent | The extra uninitialized tail slot of vi is never read. metaforStart fills indices 0..TE.length-1; metaforTau2Exact derives k from TE.length and bounds every vi access by k (including its likelihood closure). Subsequent metagenPool receives seTE, not vi. The extra array slot cannot change a returned value. Supporting differential evidence compares every output field of 120 DL/REML fits (k=1..10) exactly, including iteration and convergence diagnostics; zero differences. Allocation cost alone is outside this numerical contract. |
| copas/M25 | copas/copas-worstcase.js:138 | `<= 0` → `< 0` | real gap closed | Original added suite passes; mutant added-only failure: not ok 1 - PD3 Copas: an interval already touching zero needs zero unpublished studies to tip |

## Direct verification and fingerprints

**500/500 tests pass across 40 files**, 0 failures, 0 skipped. Node v24.15.0, checkout `e119962d4173ce37d698b9081c738cfa7267096e`. [Verification archive](results/final-verification.json), [complete TAP](results/final-tests.tap), [measured summary](results/summary.json).

The Copas cases file contributes only its two named common-effect arithmetic cases; every other final-verification file runs without a name filter. This existing-suite expansion was found during source review, followed by a complete Copas before rerun; see RUN_NOTES.md. Counts describe the recorded suite, not all tests anywhere in the repository.

| Page | Existing baseline tests | After baseline tests | LF-normalized source SHA-256 |
|---|---:|---:|---|
| grade-sof | 13 | 20 | `d3ae47be6e1204093578a27604c2bc75175408b4d106fccf76ec78eee5aa5161` |
| gsdesign | 42 | 44 | `a7ea03271778ff73242f27bebe66cf0ce135d3b329f49286705e8775dd502b44` |
| tsa | 56 | 59 | `d9ae3407ac0053134b303831ddba596fb0cea17b81445ba41e01d8bd06f4531d` |
| benefit-risk | 9 | 11 | `d2a4192d8dcb499c1a03c3c74feef4067d5e94e7b2b1e36138a35f9f20778caf` |
| living-meta | 324 | 325 | `4114cac96dbd22a7afc93247a18e1656008a6643737e1974faff99d0b7fcc7f8` |
| copas | 46 | 47 | `38e024f2d44b264d0ffc558e9d7bd6fdd4b8aa9b8dcfc519559f36ed00adc109`<br>copas/copas-worstcase.js: `80ced8e3de392aa3e214a8786cd7146343f0a071b8ea96da9a00a555f70042ce` |

Shared files occur in more than one page baseline; the final verification deduplicates them. Before/after archives retain test hashes, original baselines, each edit, failure names, and added-only proofs. Scratch logs retain full diagnostics. [Differential evidence](results/comparison.json) summarizes comparisons of every output field for the equivalent case and records the material GRADE sign-reflection counterexamples.

## Limits and remaining work

All real survivors in this selected campaign are closed by new offline tests. Remaining equivalent/cosmetic cases are individually justified above. See [RUN_NOTES.md](RUN_NOTES.md) for execution limits and any corrected harness/test-development failures. No browser E2E, new R run, full-page coverage, release or Overmind certification is claimed. Copas includes its requested shared core plus five actual worst-case formula sites; the complete selection likelihood optimizer is not covered.

See [NEXT_BATCH.md](NEXT_BATCH.md) for remaining pages and panels.
