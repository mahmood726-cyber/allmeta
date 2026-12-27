# Last fresh test: the second repair of the suggested analysis

Made by `fresh-score.cjs`. "In band": 95% interval coverage 0.93 to 0.97 and no answer in at most 1% of datasets. The R arms are the engines and emulations that agreed with real R to 1e-3 on 14,400 datasets (RESULTS.md); real R was not rerun here.

## the 144 first settings, repetitions 1501 to 2500 (never used before)

| Analysis | settings in band (of 144) | coverage under 0.90 | coverage over 0.99 | lowest coverage (setting) | most datasets without an answer | median interval width (log odds ratio) |
|---|---|---|---|---|---|---|
| allmeta suggested analysis, second repair | 99 | 7 | 0 | 0.870 (124) | 5.7% | 1.72 |
| allmeta suggested analysis, first repair | 75 | 7 | 0 | 0.806 (110) | 33.2% | 1.72 |
| allmeta suggested analysis, before | 59 | 21 | 7 | 0.773 (125) | 40.0% | 1.49 |
| R metafor rma() default | 47 | 14 | 19 | 0.783 (114) | 5.7% | 1.31 |
| R meta metabin() default, common | 58 | 49 | 6 | 0.498 (137) | 5.7% | 1.19 |
| R meta metabin() default, random | 48 | 10 | 16 | 0.833 (35) | 5.7% | 1.39 |
| R metafor rma(test = "knha") (an option) | 57 | 37 | 0 | 0.410 (110) | 5.7% | 1.26 |
| R meta metabin(method.random.ci = "HK") (an option) | 88 | 9 | 0 | 0.806 (110) | 5.7% | 1.72 |

## 48 further settings (ids 3001 to 3048), 1,000 repetitions

| Analysis | settings in band (of 48) | coverage under 0.90 | coverage over 0.99 | lowest coverage (setting) | most datasets without an answer | median interval width (log odds ratio) |
|---|---|---|---|---|---|---|
| allmeta suggested analysis, second repair | 27 | 13 | 0 | 0.749 (3040) | 0.1% | 1.22 |
| allmeta suggested analysis, first repair | 25 | 14 | 0 | 0.497 (3038) | 1.1% | 1.22 |
| allmeta suggested analysis, before | 25 | 4 | 0 | 0.863 (3048) | 11.3% | 1.22 |
| R metafor rma() default | 18 | 9 | 1 | 0.469 (3040) | 0.1% | 1.13 |
| R meta metabin() default, common | 29 | 12 | 0 | 0.809 (3040) | 0.1% | 1.04 |
| R meta metabin() default, random | 21 | 6 | 0 | 0.726 (3040) | 0.1% | 1.15 |
| R metafor rma(test = "knha") (an option) | 10 | 23 | 0 | 0.148 (3038) | 0.1% | 1.04 |
| R meta metabin(method.random.ci = "HK") (an option) | 25 | 14 | 0 | 0.497 (3038) | 0.1% | 1.22 |

## The rule fixed beforehand

Pass = in band in at least 10 more of the 144 and at least 4 more of the 48 settings than each of R's three defaults, with a higher lowest coverage than each.

First set: met. New settings: NOT met. Overall: FAIL.
## What this shows

- **Missed, and we stop here.** The second repair passes on the 144 first settings (in band in 99; R's defaults 47, 58, 48; lowest coverage 0.870 against 0.783, 0.498, 0.833) and fails on the 48 further settings (in band in 27, two fewer than metabin's common-effect default at 29, and a lower lowest coverage, 0.749 against 0.809).
- Against R's Hartung-Knapp option, which was not part of the bar: 11 more settings in band on the first set and 2 more on the further settings, with a higher lowest coverage on both (0.870 against 0.806, 0.749 against 0.497).
- **Where it fails.** All 13 further settings with coverage under 0.90 have 1:4 allocation. The pooled log odds ratio is too low by 0.11 to 0.31 there, also at a control risk of 3%, where few cells are empty. The amount added to empty cells is therefore not the cause; averaging study log odds ratios with weights that depend on the same sparse counts is. More studies make it worse (0.75 at 25 studies), because the bias stays and the interval narrows.
- **The analysis before any repair does better in exactly these settings**: Mantel-Haenszel without a correction, which it made the main analysis when a quarter of the studies had an empty cell, covers 0.93 to 0.97 in 9 of the 13. Its failure there is the share of datasets without an answer (up to 11%). So the rule "random effects is always the main analysis" helps on the first set and hurts here. The first set has 1:1 and 1:3 allocation only, and this was not seen before the last test.
- No rule tried in three rounds passes the bar on settings it was not chosen on.

## What would be needed

1. A main analysis for sparse counts with unequal arms that does not average study log odds ratios: Mantel-Haenszel with an allowance for differences between studies, or a one-stage model whose interval holds (the four mixed models here were in band in 39 to 57 of 144 settings in the first round, so they are not it as they stand).
2. A benchmark round designed for that question from the start: allocation up to 1:4 in every part of the grid, and the rule for when to use which analysis fixed before any data are looked at.
3. Real R rerun on the final rule. The R arms of the two fresh tests are the engine and the emulations that agreed with real R in the first round.

## All rounds

| Round | Data | Suggested analysis in band | Bar | Result |
|---|---|---|---|---|
| 1 | 144 settings x 500 | 57 (rma 51, metabin common 65, random 50) | better than R's defaults | missed |
| 2, first repair | 144 x 1,000 new; 48 new settings x 1,000 | 68 and 29 | +10 and +4 over each R default, higher lowest coverage | missed |
| 3, second repair | 144 x 1,000 new; 48 further settings x 1,000 | 99 and 27 | the same | passed on the first set, missed on the further settings |

Page code of the second repair: branch `claude/beyond-r-binary-defaults` (draft PR 2203). One mixed-model repair was tried between rounds 1 and 2 on used data and dropped (38 of 144).
