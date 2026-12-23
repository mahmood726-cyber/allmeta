# citation-dedup vs the ASySD R package

ASySD 0.4.7 (github.com/camaradesuk/ASySD, commit 7b240f14) run under R 4.6.0 on the five labelled sets of
Hair et al. 2023 (OSF 2b8uq, `duplicates_labelled/`). Truth = shared `duplicateid`. Page = shipped
`citation-dedup/index.html` engine, threshold 0.85, year tolerance 0, as in `benchmark/dedup_asysd_eval.cjs`.

**Source review before install:** pure R, no `src/`, no configure/cleanup, no `.onLoad`/`.onAttach`, no `system()`,
`download.file`, `source()`, `eval(parse())` anywhere in `R/`. Dependencies are CRAN binaries. Installed into a
throwaway library, not the user library (`asysd-install.R`).

**Inputs:** the OSF files were re-encoded to UTF-8 once (Diabetes is cp1252; the others were already UTF-8) and the same copy
was given to R and to the page. ASySD saw the record fields only: `duplicateid`, `label`, `recordid` were removed.
Run with defaults: `dedup_citations(merge_citations = TRUE, manual_dedup = TRUE)`. ASySD's "manual review" pairs are
not counted as removed (the page has no such stage).

## Pair-level result (mode `full`: ASySD reads pages, volume, abstract, ... as it does by default)

| Set | n | page P / R / F1 | ASySD P / R / F1 | pairs both / page-only / ASySD-only | pair Jaccard |
|---|--:|---|---|---|--:|
| Diabetes | 1845 | .9648 / .9883 / .9764 | 1.0000 / .9933 / .9967 | 2524 / 93 / 14 | .959 |
| NeuroImaging | 3438 | .9846 / .9884 / .9865 | .9922 / .9857 / .9889 | 1777 / 42 / 23 | .965 |
| Cardiac | 8948 | .9923 / .9778 / .9850 | .9979 / .9908 / .9944 | 3715 / 51 / 80 | .966 |
| SRSR | 53001 | .9928 / .9926 / .9927 | .9952 / .9786 / .9868 | 22118 / 577 / 203 | .966 |
| Depression | 79880 | .9924 / .9216 / .9557 | .9928 / .9737 / .9831 | 13658 / 459 / 1252 | .889 |

The page figures reproduce the ones already recorded for the shipped rules (.9764, .9865, .9850, .9557).

## Same fields only (mode `pagefields`: ASySD given just title, author, year, journal, doi)

| Set | page F1 | ASySD F1 (P / R) |
|---|--:|---|
| Diabetes | .9764 | .9855 (.9859 / .9851) |
| NeuroImaging | .9865 | .9781 (.9971 / .9597) |
| Cardiac | .9850 | .9744 (.9973 / .9526) |

## Finding (not tuned)
On pair F1 ASySD is ahead on Diabetes, Cardiac and Depression and on NeuroImaging by .002; the page is ahead on SRSR (.9927 vs .9868).
The page is NOT equivalent to ASySD: they disagree on 1.4 to 11 percent of the union of linked pairs (Jaccard .889 to .966). Most of the page's
weakness is Depression recall (.9216 vs .9737). When ASySD is limited to the page's five fields the order reverses on NeuroImaging and
Cardiac, so part of ASySD's lead is the extra fields (pages, volume, abstract). The page's extra false pairs on Diabetes (92 vs 0) are page-side.
Each set was run once; ASySD is deterministic apart from its parallel steps and no repeat run was made.

Run times: ASySD 95 s (Diabetes), 147 s, 323 s, 1571 s (SRSR); Depression see `full/Depression.summary.json`.
Re-run: `Rscript asysd-r-validation.R <dir> asysd <Sets> [full|pagefields]`, then `node asysd-compare.cjs <dir> asysd full <Sets>`.
