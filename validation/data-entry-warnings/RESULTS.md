# Data-entry warnings for effect + standard-error tables (28 Dec 2026)

What was already there (not changed): binary and continuous tables already get impossible counts, repeated rows, swapped arms, SD of zero, SD far smaller than the others, GRIM, effect-with-CI checks. The effect + SE table (`yi, sei`, the commonest table in the 94 reviews) got only "SE not positive" and a median-based outlier flag.

## Added (warnings only, no number changes)
- `SE_SCALE_ODD`: a standard error at least about 4 times smaller or larger than typical (robust z on log SE, floor 0.35). Hint: a variance, an SD, or a digit slip.
- `DUPLICATE_STUDY` for effect + SE: same estimate and SE as an earlier row (shown only when the older whole-row repeat check has not already fired).
- `EFFECT_OUTLIER` (leave-one-out) for effect + SE up to 200 rows; shown only when the older outlier flag is silent.
- Fixed a display bug: the page ate the space after a row list in new messages ("row 4is").

## Test on the 94 re-run reviews (script: `eval.cjs <folder with runs/>`)
Only the study-level input files of the re-run sit in the project folder (raw deposits stay on pc2), so this covers the **19 reviews whose input is an effect + SE table** (one file each, the largest), not all 94.
- Clean inputs, new warnings: 5 reviews get a duplicate-study warning (multi-effect tables where the same estimate and SE appear twice; legitimate in some), 1 gets an SE-scale warning (a correlation of 0.99 with SE 0.003, a real oddity), 3 get a leave-one-out outlier flag the old flag did not give. 13 of 19 get nothing new. No review was blocked; all are notes.
- Planted slips (one random row per trial, 5 trials per review, 95 trials per kind, clustered by review). Share of trials in which the planted row was newly named:

| slip | before | now |
|---|---|---|
| SE typed as its square (variance) | 0% | 30% |
| SE divided by 10 | 0% | 42% |
| SE multiplied by 10 | 0% | 38% |
| estimate and SE swapped | 36% | 40% |
| study copied to another row (estimate, SE, other numbers) | 42% | 81% |
| estimate times 10 | 58% | 60% |

## Limits, plainly
- A slip is found only when it moves the SE (or the effect) far outside the spread of the other studies. Small datasets and wide natural SE spread hide it: 58-70% of scale slips are still missed.
- Not compared with R: no R package gives this kind of warning, so there is no "better than R" claim, only "warns where it was silent".
- Misread columns (the page reading the wrong column as SE) are not tested here: detection is by header names and was left unchanged.
- Corpus is small and clustered; rates are rough.
