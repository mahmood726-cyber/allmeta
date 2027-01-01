# Fresh test of the repaired suggested analysis

Made by `fresh-score.cjs`. "In band": 95% interval coverage 0.93 to 0.97 and no answer in at most 1% of datasets. The R arms are the engines and emulations that agreed with real R to 1e-3 on 14,400 datasets (RESULTS.md); real R was not rerun here.

## the 144 first settings, repetitions 501 to 1500 (not used to choose the repair)

| Analysis | settings in band (of 144) | coverage under 0.90 | coverage over 0.99 | lowest coverage (setting) | most datasets without an answer | median interval width (log odds ratio) |
|---|---|---|---|---|---|---|
| allmeta suggested analysis, repaired | 68 | 7 | 0 | 0.816 (112) | 34.3% | 1.72 |
| allmeta suggested analysis, before | 60 | 21 | 3 | 0.775 (131) | 38.8% | 1.47 |
| R metafor rma() default | 47 | 17 | 19 | 0.776 (114) | 5.6% | 1.30 |
| R meta metabin() default, common | 57 | 49 | 2 | 0.535 (137) | 5.6% | 1.20 |
| R meta metabin() default, random | 49 | 11 | 14 | 0.819 (30) | 5.6% | 1.39 |
| R metafor rma(test = "knha") (an option) | 55 | 37 | 0 | 0.395 (112) | 5.6% | 1.26 |
| R meta metabin(method.random.ci = "HK") (an option) | 79 | 8 | 0 | 0.816 (112) | 5.6% | 1.72 |

## 48 new settings (ids 2001 to 2048), 1,000 repetitions

| Analysis | settings in band (of 48) | coverage under 0.90 | coverage over 0.99 | lowest coverage (setting) | most datasets without an answer | median interval width (log odds ratio) |
|---|---|---|---|---|---|---|
| allmeta suggested analysis, repaired | 29 | 0 | 0 | 0.907 (2036) | 4.0% | 1.51 |
| allmeta suggested analysis, before | 19 | 10 | 0 | 0.865 (2012) | 5.8% | 1.18 |
| R metafor rma() default | 16 | 2 | 2 | 0.894 (2031) | 0.7% | 1.18 |
| R meta metabin() default, common | 27 | 13 | 0 | 0.751 (2043) | 0.7% | 1.06 |
| R meta metabin() default, random | 20 | 2 | 2 | 0.894 (2031) | 0.7% | 1.21 |
| R metafor rma(test = "knha") (an option) | 18 | 4 | 0 | 0.862 (2034) | 0.7% | 1.28 |
| R meta metabin(method.random.ci = "HK") (an option) | 32 | 0 | 0 | 0.907 (2036) | 0.7% | 1.51 |

## The rule fixed beforehand

Pass = in band in at least 10 more of the 144 and at least 4 more of the 48 settings than each of R's three defaults, with a higher lowest coverage than each.

First set: NOT met. New settings: NOT met. Overall: FAIL.
## Why it fails, and what did improve

- The repaired analysis is better than the one before it on every count: in band in 68 against 60 of the 144 settings and 29 against 19 of the 48; coverage under 0.90 in 7 against 21 and 0 against 10 settings; lowest coverage 0.816 against 0.775 and 0.907 against 0.865.
- It does not pass the bar set beforehand. On the first set its lowest coverage (0.816, setting 112) is not above that of metabin's random-effects default (0.819). On the new settings it is in band in 29, two more than metabin's common-effect default (27), and four more were required.
- Most of the gap is datasets without an answer. The page gives no pooled result when fewer than two studies have an event; R gives the result of the one study that is left. That is more than 1% of datasets in 36 of the 144 settings (R's defaults: 14, the datasets with no event at all) and in 8 of the 48 (R: 0). Whether one study should be reported as a "pooled" result is a choice, not an error, but the rule counts it as a failure and it stays counted.
- Where the repaired analysis answers, its coverage is in band in 97 of 144 and 37 of 48 settings (metabin with Hartung-Knapp: 83 and 32). This is not a fair comparison, because the datasets it does not answer are the hardest ones; it is given so that nobody has to work it out and misread it.
- The repaired analysis is close to an option R already has: `metabin(method.random.ci = "HK")` is in band in 79 and 32 settings. Nothing here shows the page doing better than R can; it shows the page's suggested analysis doing better than R's defaults in some respects and not by the margin we set.

## Departures from the rule as written beforehand

- The rule said studies with only events in both arms are left out of ratios. The code leaves them out of the odds ratio only and keeps them for the risk ratio, where such a study still says the ratio is near 1. No simulated dataset here has such a study (risks of 10% at most), so the test is not affected.
- A new interval choice was needed in the code to keep "two studies as before" inside the cumulative and subgroup analyses ("Hartung-Knapp; Wald with 2 studies").
- R's arms are the engine and the emulations checked against real R earlier (largest difference 2.3e-4 on 14,400 datasets), not a new run of R.
- Page code tested: branch `claude/beyond-r-binary-defaults`, commit 230c6c6. Old code and R arms: commit 262ccdc.
