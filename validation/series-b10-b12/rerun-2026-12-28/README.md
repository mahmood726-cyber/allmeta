# Rerun of the planted changes on four network pages (28 Dec 2026)

- Pages: indirect comparison (`bucher`), global inconsistency (`nma-global-inconsistency`), ranking (`bayesian-nma`), transitivity (`transitivity`). Code: main at 82ffa0cd2.
- Every candidate site of the four files was changed, one at a time (not a sample of 60), and every unit test that runs the file was used (`PAGE_TESTS` in `../mutate.mjs`). The browser and Python tests of the pages were not used.
- `results/<page>.json`: every change and whether it was caught. `MISSED_SITES.md`: every missed change. Its "kind" was assigned from the code of the line, not by measuring the effect on the output, so a missed change can be harmless (for example `>` to `>=` at 0).
- Rerun, from the repository root: `PAGE_TESTS=1 N=all OUT_PREFIX=<prefix> node validation/series-b10-b12/mutate.mjs <page>`. `SHARD=0/3` runs a third of the sites. The runner changes the file in place, so use one worktree for each run.

| Page | Changes | Caught | Missed | Calculation or shown result | Limit or numerical setting | Reading of the input | Message or drawing |
|---|---|---|---|---|---|---|---|
| bucher | 58 | 16 | 42 | 1 | 0 | 23 | 18 |
| nma-global-inconsistency | 292 | 195 | 97 | 9 | 60 | 9 | 19 |
| bayesian-nma | 209 | 108 | 101 | 16 | 24 | 16 | 45 |
| transitivity | 43 | 24 | 19 | 6 | 8 | 0 | 5 |
| Total | 602 | 343 | 259 | 32 | 92 | 48 | 87 |

Known gap: no unit test covers the confidence limits in the table of the ranking page (`bayesian-nma/index.html`, line 405) or the 0.05 threshold of the verdict on the global inconsistency page (lines 410 and 411). These are gaps in the tests, not faults found in the pages.
