# B9 "beat the competitors" attempt, 21 Dec 2026

Goal given: improve the citation-dedup, screen and rob pages so they beat ASySD, ASReview and RobotReviewer, with
no tuning on test data, reporting any loss. **Result: no page was shown to beat its competitor.** The only change
shipped is an exact speed-up of citation-dedup. Numbers below were all measured here.

## 1. citation-dedup vs ASySD (labelled sets: OSF 2b8uq `duplicates_labelled`, truth = same `duplicateid`)
Harness: `node benchmark/dedup_asysd_eval.cjs <dir with the five CSVs> [Sets]` runs the shipped page code; pairwise
precision/recall/F1. Data is downloaded from https://osf.io/2b8uq/ (not committed; 220 MB).

| Set | records | false joins | missed pairs | pairwise F1 (shipped page) |
|---|--:|--:|--:|--:|
| Diabetes | 1,845 | 92 | 30 | 0.9764 |
| NeuroImaging | 3,438 | 28 | 21 | 0.9865 |
| Cardiac | 8,948 | 29 | 85 | 0.9850 |
| SRSR | 53,001 | 164 | 169 | 0.9927 |
| Depression | 79,880 | 107 | 1,192 | 0.9557 |

Diabetes, NeuroImaging and Cardiac match the figures in the B9 draft (0.977, 0.985); SRSR and Depression do not match
the draft's range (0.974-0.985): the draft's source of those numbers is not in the repository, so it could not be
reconciled. ASySD was not re-run (needs R packages; ASySD's own numbers were not available offline).

Two rules were tried to cut false joins/misses. Chosen on Diabetes + NeuroImaging + Cardiac, tested on SRSR (not looked at):
* Author-overlap veto (first surnames differ AND author-token Jaccard < 0.5 blocks a title match): Diabetes 0.9764 -> 0.9856, Neuro 0.9865 -> 0.9868, Cardiac 0.9850 -> 0.9842, **SRSR 0.9927 -> 0.9845** (recall drops, 169 -> 550 missed).
* Same-work override (title Jaccard >= 0.95, same first surname and year beat a DOI conflict): Neuro 0.9865 -> 0.9885, Cardiac 0.9850 -> 0.9859, Diabetes ~0, **SRSR 0.9927 -> 0.9899** (false joins 164 -> 363).
Both rules overfit the three development sets and lose on SRSR, so neither is shipped. ASySD stays ahead.

What did ship: `dedup()` no longer compares every pair (DOI index plus prefix filtering for the trigram-Jaccard
threshold). It returns identical clusters (checked on the three sets above and by `tests/b9_dedup_scale.test.cjs`) and
runs ~15-30x faster; the all-pairs version needed minutes to hours for the two largest sets.

## 2. screen vs ASReview (19 labelled sets, WSS@95)
The headless harness was broken against the current page (`dec` and `W` missing from the extracted functions, new
`ML_NGRAM_MAX` / `ML_DF_MAX_FRAC`); fixed in `benchmark/run_headless.mjs`. Reproduced shipped NB: 0.4449 (seeds 101,202).
A linear SVM (squared hinge, dual coordinate descent, C=0.11) and a z-scored NB+SVM blend were implemented in the page
for testing only and then removed (not shipped).

| Config (seeds 101,202) | all 19 | sets 0,2,4.. | sets 1,3,5.. |
|---|--:|--:|--:|
| NB (shipped) | 0.4449 | 0.4509 | 0.4382 |
| SVM ratio 9.8 | 0.4441 | 0.4610 | 0.4254 |
| blend 50/50 ratio 2 | 0.4511 | 0.4628 | 0.4382 |
| blend 50/50 ratio 9.8 | 0.4523 | 0.4752 | 0.4268 |

Selecting the best config on one half and testing on the other gave no gain over NB in either direction. The
pre-chosen blend (50/50, ratio 2) on 3 fresh seeds (303,404,505): NB 0.4518 vs blend 0.4521, 8 wins / 11 losses,
Wilcoxon p = 0.78. Seed noise is about +/-0.006, as large as every difference seen. **No robust improvement;
ASReview's default SVM (0.466) was not reached or beaten, and the page's own SVM only reached 0.444.**

## 3. rob vs RobotReviewer
Train (774) and test (906) RoBBR files fetched from Hugging Face; the rules were not changed. Weak domains on the full
test set: incomplete outcome data Macro-F1 47.9, selective reporting 49.7. A logistic model on 12-14 count features
(`benchmark/rob_features_fit.py`, fitted on the train file only, threshold by 5-fold CV) gave test Macro-F1 52.7-55.1
for incomplete data and 42-50 for reporting. The gain for incomplete data (+5 to +7) is inside the noise (n = 137, SE
about 8) and reporting did not improve, so nothing was shipped. A text-feature approach with ~100 training records per
domain does not separate these labels; the Cochrane authors' judgements rely on information outside the paper text.
The head-to-head subset (62.6 vs RobotReviewer's published 56.7, +/-8.4) is unchanged.
