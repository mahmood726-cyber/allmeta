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

# Parts 2 and 3: several effects per study, few studies (same day)
Script: `safeguards-eval.cjs <folder with runs/>`. 20 reviews have an effect + SE input in the project folder (not all 94).
- New panels on Analyse my data (`shared/analysis-safeguards.js`), shown beside the result; the shown pooled number and interval are not changed.
- **Several effects per study** (5 of 20 reviews): cluster-robust CR2 + Satterthwaite interval at working correlation 0.2 / 0.5 / 0.8, next to the "rows independent" interval. Width of the cluster-robust interval relative to the independent one: 1.00 (358 effects / 356 studies), 1.04, 1.25, 1.60 (112 / 31) and 3.34 (799 / 50). So for the worst cases the page's own interval was far too narrow; the panel now says so. Median ratio 1.25.
- Parity: the module reproduces the frozen robumeta CR2 numbers of the project's own reference fixture (estimate, interval, df) to 1e-8 (unit test). Same engine as the rve-meta page (a port of robumeta, GPL-2 notice already in `shared/rve.js`). Not an accuracy gain over R; it makes R's method reachable from the first page.
- **Few studies** (5 of 20 reviews with fewer than 10 studies and no repeated study): z interval, Hartung-Knapp (what the page already showed and still shows), Hartung-Knapp with the floor, and the t prediction interval. Hartung-Knapp is 1.17-1.25 times wider than z for k = 8-9, 6.5 times for k = 2, and narrower (0.58) for one k = 3 set; the panel says plainly which way it goes.
- Not changed: the default method (REML + Hartung-Knapp, as metafor's `test="knha"`), the existing k < 5 caution.
- Limits: cluster-robust intervals need roughly 4+ (better 10+) studies; the panel warns when df < 4. The three correlations give identical rows when the estimated between-study variance is 0 (the panel says so). No multilevel model is fitted here.

# "As published" setting and few-study conclusion note (28 Dec, after #2228)
- `shared/as-published.js`, panel "Match the paper's method" on Analyse my data: pick the between-study variance estimator (REML, DL, PM, ML, HE, HS, SJ) and interval (z, Hartung-Knapp, Hartung-Knapp with variance factor >= 1); the choice is shown beside the page's own result (unchanged) with the matching `metafor::rma` call, and a table of all 21 combinations. It says when the conclusion about no effect depends on the method.
- Check: BCG log risk ratio, REML and DL with z intervals equal the metafor documentation values (-0.7145, CI -1.0669 to -0.3622, tau2 0.3132; DL -0.7141, tau2 0.3088) to 5e-5 (unit test). All other cells come from the same `ma-core.js` pooling that is checked against metafor; the 21-cell grid itself was not compared with R cell by cell.
- Few-study panel now also says when the z interval excludes no effect and Hartung-Knapp does not.
- No claim of beating R: this makes R's alternatives visible and reproducible in one place.
