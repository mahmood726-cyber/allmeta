# Which numbers to double-check first: benchmark

**Question.** One number in a table was mistyped and that changed the conclusion. How many numbers must be checked against the papers before the wrong one is found?

**Data.** 27 published datasets from the R packages metadat and meta (`datasets.tsv`; dat.colditz1994 left out because it repeats dat.bcg). Some share trials (magnesium, aspirin), so they are not 27 independent reviews. Datasets were split alternately into a development half (14) and a test half (13) before anything was run.

**Errors.** Up to 25 conclusion-changing errors per dataset and family, drawn at random with a fixed seed. *Slip*: one typing slip of the kinds the page tries, generated forwards by separate code. *Other*: errors the page was not built for (another study's value copied in, two digits wrong). Four datasets are too robust to give any, so 23 count (13 and 10).

**Orders compared.** The page; and studies sorted by leave-one-out influence, by how far they lie from the others, by weight, as listed, or at random (numbers within a study in column order). Three ways of scoring the page's list were tried on the development half; the best there (`lr`, now the page's) was kept. No change was made after seeing the test half.

**Result, test half** (share of all numbers checked before the wrong one is found; each dataset counts once; lower is better)

| Order | Slip, mean | Slip, median | Slip, found in first 10 | Other, mean | Other, found in first 10 |
|---|---|---|---|---|---|
| **Page** | **14.5%** | **4.7%** | **77%** | 19.0% | 67% |
| Furthest from the others first | 20.7% | 6.3% | 64% | 19.9% | 72% |
| Most influential first | 21.3% | 6.3% | 73% | 21.0% | 72% |
| Heaviest first | 38.6% | 35.7% | 32% | 38.8% | 35% |
| As listed | 67.3% | 68.5% | 9% | 70.8% | 8% |

- For typing slips the page needs 6.2 percentage points fewer checks than the best simple order (95% bootstrap interval over datasets 1.5 to 11.9). Against influence the difference is 6.8 points and could be nil (-1.1 to 17.2).
- **For other errors it is not better** than sorting by outlier or influence (test half: level, both intervals include zero; development half: worse, by 11 and 9 points). Those errors can sit in a number no single slip of which matters.
- Every planted slip in the development half, and 99% in the test half, was on the page's list. The list held 47% of the numbers on average, because the tables here already contained a conclusion-changing error; in the clean datasets it is often far shorter (`results.json`).

**metafor.** `r-cases.cjs` re-runs 300 slips (100 from each of three examples) in metafor 4.8-0 from the raw numbers; for counts the script leaves out the studies the page leaves out and adds the page's arm-size-based amount to empty cells; estimate, both limits and the conclusion agree within 1e-6, and the 16 metafor refuses are the ones the page refuses (`r-out.tsv`, unit test `entry-slips.test.mjs`).

**Safe wording.** "The page lists the numbers in which a single typing slip would change the conclusion. In 10 held-out datasets, checking in that order found a planted slip after a mean of 14.5% of the numbers, against 20.7% when starting with the most outlying study." Not: that it finds errors, or that unlisted numbers are right.

Rerun: `node run.cjs` (about two and a half minutes on four cores).
