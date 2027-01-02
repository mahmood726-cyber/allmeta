# Rerun of the planted changes on four network pages (28 Dec 2026)

- Pages: indirect comparison (`bucher`), global inconsistency (`nma-global-inconsistency`), ranking (`bayesian-nma`), transitivity (`transitivity`). Code: main at 82ffa0cd2.
- Every candidate site of the four files was changed, one at a time (not a sample of 60), and every unit test that runs the file was used (`PAGE_TESTS` in `../mutate.mjs`). The browser and Python tests of the pages were not used.
- `results/<page>.json`: every change and whether it was caught. `MISSED_SITES.md`: every missed change. Its "kind" was assigned from the code of the line, not by measuring the effect on the output, so a missed change can be harmless (for example `>` to `>=` at 0).
- Rerun, from the repository root: `PAGE_TESTS=1 N=all OUT_PREFIX=<prefix> node validation/series-b10-b12/mutate.mjs <page>`. `SHARD=0/3` runs a third of the sites. The runner changes the file in place, so use one worktree for each run.

| Page | Changes | Caught | Missed | Calculation or shown result | Limit or numerical setting | Reading of the input | Message or drawing |
|---|---|---|---|---|---|---|---|
| bucher | 58 | 17 | 41 | 0 | 0 | 23 | 18 |
| nma-global-inconsistency | 292 | 204 | 88 | 2 | 58 | 9 | 19 |
| bayesian-nma | 209 | 120 | 89 | 4 | 24 | 16 | 45 |
| transitivity | 43 | 29 | 14 | 1 | 8 | 0 | 5 |
| Total | 602 | 370 | 232 | 7 | 90 | 48 | 87 |

The tests that existed before caught 343 changes. The new tests `hub/shared/tests/unit/b4-missed-*.test.mjs` were then run on the 259 missed ones and caught 27 more, 25 of them in a calculation or a shown result (`caughtBy` in the results). The seven of that kind still missed change no number; `MISSED_SITES.md` gives the reason for each.
