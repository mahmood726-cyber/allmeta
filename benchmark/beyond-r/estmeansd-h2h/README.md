# Page vs `estmeansd::get_SE()` on identical summaries (B8)

Owed comparison for the two median-to-mean pages: PR #1264 (SE of the converted **mean**) and PR #1388 (band for the converted **SD**). estmeansd 1.0.1 (R 4.6.0) `bc.mean.sd()` / `qe.mean.sd()` + `get_SE()` were run on **exactly the summaries the page saw**: `export-1264.cjs` / `export-1388.cjs` replay the two PRs' seeded settings and write every replicate's summary and the page's own answer to CSV; R reads those CSVs. Interval = estimate +/- 1.96 x bootstrap SE (the rule #1264 uses); for the SD, SE = `sd(boot_sds)` (my construction: `get_SE` returns bootstrap SDs, not an interval).

**Scope/limits:** `get_SE` costs seconds per summary on this loaded PC, so only the **first 20 replicates of each setting** are scored (720 summaries for #1264, 560 for #1388), not the PRs' 100-400. Binomial MC SE of a coverage near 0.9: 0.011 (720) / 0.013 (560); per setting about 0.05-0.07. The nboot is 200 (#1264, as the page's B) and 100 (#1388). Timings are wall-clock with about 40 other R processes running, so only ratios mean anything. Needs the files of PRs #1264 and #1388 (`M2M_DIR` points at a folder containing them plus `shared/copas-core.js` beside it; without it the SD band silently comes back empty, which I hit once).

## 1. Converted mean (#1264): estmeansd is ahead on coverage
Coverage of the true mean by the 95% interval, 36 settings (4 shapes x n 15/50/200 x 3 summary types), 720 summaries:

| tool | coverage | median width / true mean | median time | failures |
|---|---|---|---|---|
| estmeansd `qe` + get_SE | **0.938** | 0.668 | 7.9 s | 0 |
| estmeansd `bc` + get_SE | **0.928** | 0.540 | 1.8 s | 0 |
| page Box-Cox mean + bootstrap SE | 0.910 | 0.506 | 39 ms | 0 |
| page Luo mean + propagated SE | 0.757 | 0.429 | 3.6 ms | 0 |

Paired on the same summaries (exact McNemar): page BC vs estmeansd bc, 4 vs 17 discordant, p = 0.007; page BC vs qe 4 vs 24, p = 0.0002; page Luo vs bc 3 vs 126, p = 1e-33. The page's bootstrap SE is about 4% smaller than estmeansd's (median ratio 0.958) and its Luo-based interval 15% smaller, and Luo's median |bias| is 12% of the mean, which an SE-only interval cannot cover: coverage falls to 0.58 at n = 200. **Verdict: behind on coverage** (BC by 1.8-2.8 points, Luo by 17-18 points), **ahead on speed** (about 45x vs bc at nboot 200, indicative only). It is not a better interval; the credit `#1393` adds for `get_SE()` is right. Not tested here: the page's bias-corrected variant (`meanCorrected`).

By summary type the weak spot is Q1/median/Q3: page BC 0.858 vs estmeansd bc 0.892 / qe 0.867. Details: `summary-1264.csv`, `paired-1264.txt`.

## 2. Converted SD (#1388): level with estmeansd qe, wider; ahead of bc
Coverage of the true SD, 28 settings (7 true shapes x n 20/100 x S1/S2), 560 summaries; "page" = band over the plausible families; a replicate with no plausible family has no band (counted as a failure):

| group | tool | coverage (of successes) | failures | median width / true SD |
|---|---|---|---|---|
| all | page band | 0.893 | 11 | 1.29 |
| all | estmeansd qe | 0.866 | 0 | 1.03 |
| all | estmeansd bc | 0.800 | 0 | 0.81 |
| in-family truths (400) | page band | 0.947 | 3 | 1.40 |
| | estmeansd qe | 0.927 | 0 | 1.14 |
| | estmeansd bc | 0.863 | 0 | 0.93 |
| out-of-family truths (160) | page band | 0.750 | 8 | 0.98 |
| | estmeansd qe | 0.713 | 0 | 0.82 |
| | estmeansd bc | 0.644 | 0 | 0.67 |

Counting no-band replicates as misses the page is 0.875 / 0.940 / 0.713. The page's coverage is higher than estmeansd's, but only 0.013-0.020 above qe on in-family truths (MC SE 0.015: **level**), and it buys that with 22-26% wider intervals (in-family 1.40 vs 1.14; all 1.29 vs 1.03); against bc, in-family, it is 8 points higher at 50% wider. The page's median band spans a 3.4-fold ratio (hi/lo). Neither tool reaches 95% on out-of-family shapes. **Verdict: level with estmeansd `qe`, ahead of `bc` on coverage, at the price of width; not a clear win.** Caveat: my estmeansd interval (estimate +/- 1.96 sd of the bootstrap SDs) is one reasonable choice, a percentile interval might do better and I did not try it.

## Reproduce
`node export-1264.cjs 100 200` -> `Rscript r-estmeansd-1264.R 200 data-1264.csv results-1264.csv 3 20` -> `Rscript score-1264.R` and `Rscript paired-1264.R`; `node export-1388.cjs 20 60` -> `Rscript r-estmeansd-1388.R 100 20 3` -> `Rscript score-1388.R 20`.
