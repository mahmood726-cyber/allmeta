# citation-dedup vs ASySD (native R on pc2)

Run 24 Dec 2026 on pc2 (Windows 11, R 4.6.0 ucrt). **ASySD 0.4.7**, installed from GitHub `camaradesuk/ASySD` at commit `7b240f14284e74d4d726e3a9a7e3c4e2bfd8a7f3`
(it is **not on CRAN**; `available.packages()` does not list it). Installed into a private library `C:/Users/mahmo/rlib_asysd` (`install_asysd.R`, `install_asysd.log`) because ASySD's dependency chain
(`bibliometrix` and others, binaries from CRAN) needs rlang >= 1.3.0 while a concurrent job held the user library's rlang 1.2.0.
Data: the five labelled sets of ASySD's evaluation project, OSF `2b8uq` / `duplicates_labelled` (Diabetes 1,845 records, NeuroImaging 3,438, Cardiac 8,948, SRSR 53,001, Depression 79,880; 220 MB,
downloaded to a scratch folder and not committed). Truth = records sharing `duplicateid`, exactly as `benchmark/dedup_asysd_eval.cjs`.

## What ran
* `asysd_run.R`: `ASySD::dedup_citations(raw, manual_dedup = FALSE, merge_citations = TRUE)`, default thresholds, ASySD's automatic step only (no manual review step). Each record's cluster
  is read from the `record_ids` column of the returned unique table; every record lands in exactly one cluster (asserted). Stored per set: `asysd_<Set>_clusters.csv` (row -> cluster), `asysd_<Set>_meta.json`
  (clusters, seconds, ASySD messages, versions). Run time 9 s / 16 s / 40 s / 240 s / 487 s.
* `compare.cjs`: the page engine (`citation-dedup/index.html`, `window.__almDedup`, threshold 0.85, year tolerance 0, author not required: the settings of `dedup_asysd_eval.cjs`) is run on the same CSV rows
  and scored pairwise against the truth, together with ASySD's stored clusters. Output `compare_results.json`, `compare.log`.
  The page engine's numbers are identical to those in `benchmark/b9-attempt-2026-12/README.md` (so the harness is the same), and the Depression run needs `node --max-old-space-size=10000` (4 GB default heap overflows).

## Result (pairwise precision / recall / F1 against the labels)
| Set | records | page P / R / F1 | ASySD P / R / F1 | page false pairs / missed | ASySD false / missed | pairs only the page / only ASySD links |
|---|--:|---|---|--:|--:|--:|
| Diabetes | 1,845 | 0.9648 / 0.9883 / **0.9764** | 1.0000 / 0.9933 / **0.9967** | 92 / 30 | 0 / 17 | 93 / 14 |
| NeuroImaging | 3,438 | 0.9846 / 0.9884 / **0.9865** | 0.9922 / 0.9857 / **0.9889** | 28 / 21 | 14 / 26 | 42 / 23 |
| Cardiac | 8,948 | 0.9923 / 0.9778 / **0.9850** | 0.9979 / 0.9908 / **0.9944** | 29 / 85 | 8 / 35 | 51 / 80 |
| SRSR | 53,001 | 0.9928 / 0.9926 / **0.9927** | 0.9952 / 0.9786 / **0.9868** | 164 / 169 | 107 / 486 | 577 / 203 |
| Depression | 79,880 | 0.9924 / 0.9216 / **0.9557** | 0.9928 / 0.9737 / **0.9831** | 107 / 1,192 | 108 / 400 | 459 / 1,252 |

**ASySD scores higher F1 on four of five sets (page higher only on SRSR).** The page's recall on Depression (0.922) is the clear weak spot: 1,192 missed pairs against ASySD's 400; both have
about 0.99 precision there. Pairwise agreement between the two tools' duplicate links is 0.89 to 0.97 (Jaccard of the linked pairs).
This confirms the "ASySD stays ahead" conclusion of the B9 note on all five sets and is a measured comparison, not a re-statement: ASySD itself had not been run before.

## Caveats
* The labels come from ASySD's own evaluation project; I did not check how they were produced (whether ASySD's output informed them), so a systematic advantage to ASySD on these sets cannot be excluded.
* One automatic ASySD setting only (defaults, no manual review step, `merge_citations = TRUE`). Its manual-review tier was not used, and neither tool was tuned.
* The page threshold is the default 0.85 of the harness; a different threshold or the `requireAuthor`/year options would move the page's numbers (the B9 note records two rules tried on the page and rejected).
