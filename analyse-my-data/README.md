# Analyse my data

The Assumptions panel is **a what-if tool checked against R**: fixed tau-squared (0–3 times the analysed estimate), fixed step-function selection weight d (1–0.05), and an MCID threshold with a live forest. It uses conditional Wald intervals, not Hartung–Knapp; the main pooled result is unchanged. **Not built:** rho for dependent effects; baseline risk. A tipping point is not a probability.

Selection favours positive one-sided p < 0.025, matching `selmodel(type="stepfun", steps=0.025, delta=c(1,d))` on an `rma` fit with fixed tau-squared. Only the mean is estimated; tau-squared is not refitted under selection. The forest is on the analysis scale; MCID input can also be back-transformed (log ratios, Fisher correlations, logit proportions). Null 0 on a logit scale means 50%.

Each tipping search varies one assumption from the analysed tau-squared, d=1, or the typed starting MCID, holding the others at those starting values. It finds entry of the 95% CI into the selected target (null or MCID). It searches both directions over the displayed range with 256 brackets per direction, then bisects to 1e-8; very narrow excursions between nodes can be missed. The selection likelihood uses a bounded 128-bracket stationary-point search. “No tipping point inside the range” means none detected by this search, not a general robustness guarantee. MCID changes a decision threshold, not an estimate.

Native R references: [script](../hub/shared/tests/unit/tipping-point-r-validation.R), [frozen JSON](../hub/shared/tests/unit/tipping-point-r-validation.json). These cover BCG log RR, Hackshaw log OR, and the explicitly labelled first five Hackshaw studies, with 101 points on each assumption grid and `uniroot` crossings. Checks concern these fixtures, not every possible dataset. The existing Check in R button does not run this panel.

| Static definition | Computed from entered/source data |
| --- | --- |
| One-sided cutoff .025, d range .05–1, tau multiplier 3, normal 95% quantile, scan sizes and bisection tolerance | Pooled mean, conditional SE/CI, tau range endpoints, forest bounds, MCID conversions and tipping points |
| Frozen R validation fixtures from named metadat records | Browser fits use only `fx.studies` yi/vi and the analysed tau-squared; no fixture results are loaded by the app |

Copy link shares the entered table, effect measure and plan last saved with the outcome (within size limits); anyone with the address can read the data, and opening it repeats the checks and lets them rerun the plan.

A front door for people who do not know which of the ~150 pages to open. Paste or drop a spreadsheet; the page:

1. recognises the kind of data (binary events/totals, mean/SD/n, effect + SE, effect + confidence limits for OR/RR/HR, correlations, single proportions, diagnostic TP/FP/FN/TN, network arms, dose-response),
2. checks it (duplicates, events above totals, non-numeric cells, SD or SE of zero, correlation of 1, CI not around the estimate, percent signs, decimal commas, robust outliers, zero cells),
3. recommends the page to use and says why (rare events go to the exact method; DTA, network and dose-response data go to the page that can fit them),
4. pools the pairwise types itself (random effects, REML, Hartung-Knapp CI, t(k-1) prediction interval; the engine is `shared/ma-core.js`),
5. explains the result in plain English, writes the methods paragraph, and writes the metafor script,
6. checks pooled estimate, interval, tau-squared and I-squared against R metafor in the browser (WebR) and shows the parity badge.

Files: `index.html`, `page.js` (page), `examples.js` (examples; only the BCG set is real, the rest are artificial), `../shared/analyse-my-data.js` (engine).

## Plan my analysis
Pasting data, dropping a file or pressing "Plan my analysis" shows a proposed plan and no result. Every analysis that fits the data is listed with a reason, ticked if suggested, marked "Not advised" if the data are thin, and listed separately if impossible. The reader ticks, changes options, chooses the main analysis and presses "Run the plan". Then come the main result, how many alternatives agree with it, one panel per analysis with its figure, the plan in words (with what was changed before and after results were seen), one R script, and a check of every number in R in the browser. Plans can be saved and used on updated data. It covers all nine recognised kinds of data, diagnostic, network and dose-response included.

Files: `plan.js` (panel), `../shared/analysis-plan.js` (the plan), `../shared/analysis-plan-{pairwise,dta,network,dose}.js` (the analyses), `../shared/plan-figures.js` (figures). Comparison with R and limits: `../benchmark/beyond-r/analysis-plan/`. Tests: `hub/shared/tests/unit/analysis-plan-*.test.mjs`, `hub/shared/tests/analyse-plan.spec.mjs`.

"Analyse" still gives the standard pooled result at once. The two can differ in the interval: the plan uses the Wald interval with two studies or when tau-squared is 0 (Cochrane's rule), the quick result always uses Hartung-Knapp.

## Getting the data in
- **Excel** (`shared/xlsx-read.js`): `.xlsx` and `.xlsm` files are unpacked in the browser, without a library. The first sheet with a recognised table is taken; others can be chosen. A title above the table is skipped, merged two-line headings are joined, years and percentages are read as Excel shows them, and hidden rows are counted in a note.
- **Columns and rows** (`columns.js`): the reader can say what kind of data the table holds, which column is which, whether an effect is a ratio, a logarithm or a difference, that events are percentages, and which rows to use (one outcome of a long table). The page never guesses the scale of an effect with an unknown name. The choice is written above the data as comment lines (`# columns: ...`, `# rows: ...`), so a saved outcome, a bundle or a comparison reads the table the same way.
- **Networks with one row per comparison**: a table with two treatment columns (treat1, treat2; treatment, comparator; ...) and several different pairs is analysed as a network, not pooled as one comparison. Effects with standard errors or limits are read as the first treatment compared with the second, as netmeta does; the page shows the first row in words. A study with three or more treatments must give every comparison. Rounded effects that do not add up exactly are replaced by the nearest set that does, with a note. "Pool these rows as one comparison instead" remains possible, with a warning.

Tests: `hub/shared/tests/unit/analyse-data-entry.test.mjs`, `hub/shared/tests/analyse-data-entry.spec.mjs`.

## Check your numbers against the papers
Paste text from a study's paper and `shared/source-check.js` shows, for each number typed, the sentence it is in together with the numbers it belongs with, or says that it is not there and names a number one typing slip away. Numbers are read however they are printed (0·78, 12,345, "twelve", a true minus sign); percentages never pass for counts. The text stays in the tab: it is not stored, sent or put in the bundle. It cannot tell whether a sentence is about the right outcome or group. Benchmark: `benchmark/beyond-r/source-check/`.

## What was checked
- Engine: `hub/shared/tests/unit/analyse-my-data.test.mjs` (21 tests): 9 data types detected, BCG trials reproduce the published metafor result (REML, RR: -0.7145, SE 0.1798, tau-squared 0.3132, I-squared 92.2), binary effects equal the fragility engine's escalc, the messy example is caught, routing rules, R script contents.
- Browser: `hub/shared/tests/analyse-my-data.spec.mjs` (Chromium).
- Real R: on the built-in examples the in-browser R check (WebR, metafor 4.8-0) returned MATCH 5/5 for binary (BCG), continuous, HR with CI, correlation and proportion. Tolerance 1e-5 (1e-3 for I-squared); R is run with `control = list(threshold = 1e-8)` because metafor's default REML stopping rule leaves differences of about 1e-6 on low-heterogeneity data.

- R reference for every pairwise type: `hub/shared/tests/unit/analyse-my-data-r-validation.{R,json,test.mjs}`. 212 generated data sets (binary OR/RR/RD with zero cells, continuous SMD/MD, correlation, proportion with 0 and all events, effect + SE, effect + confidence limits), each fitted four ways (REML+HK, REML Wald, DL+HK, ML+HK) in metafor (escalc/rma/predict); the same rows are pasted into the page pipeline: 8,772 numbers compared, all within 1e-5 (effects within 1e-9). metafor's own REML did not converge on 2 of 848 fits. predict() uses a z quantile for the Wald fit; the page always uses t(k-1), so that interval is compared with R's tau2 and SE plugged into qt(k-1). The routed types (diagnostic, network, dose-response) are not pooled here and have no numbers to check.
- Found by this check: Hedges' g used the approximation 1 - 3/(4m - 1); metafor uses the exact gamma-function form (difference 1e-4 at m = 18, 1% at m = 2). The page now uses the exact form.

## Limits (v1)
- Diagnostic, network and dose-response data are recognised and checked only lightly, then routed by "Analyse"; "Plan my analysis" pools them here. See "Your review" below for which other pages receive the data.
- Column recognition is by header name; when a name is unusual the reader matches the columns by hand (see below).
- RevMan `.rm5`, `.rm6` and `.revman` XML files (including ZIP-wrapped files) use `shared/revman-reader.js`. Choose one comparison, outcome and subgroup; dichotomous counts or continuous means/SDs/sample sizes become the existing table input, with study names and years. ZIP archives offer outcomes from every review document, labelled by file and review title; exclusion counts span the archive. Non-review XML files are counted and named separately. Arm 1 is treatment and arm 2 control, as stated in the import note. Subgroups are not merged. Counts and reasons identify rows left out, including generic inverse-variance and O-E/variance outcomes and incomplete rows. Unrecognised analysis elements ending in `_OUTCOME` or `_DATA` are counted and named in the “Not carried over” note; data nodes count as excluded rows, while outcome containers are reported separately. RevMan model settings and pooled results are not imported; review the analysis plan. RevMan Web's CSV export is also read. Old Excel files (`.xls`) must be saved as `.xlsx` first.
- Interpretation text is rule-based wording, not a substitute for judgement; it never claims causation.

## Which numbers to double-check first
`shared/entry-slips.js` replaces every number used by each value it could have been after one typing slip (wrong digit, two digits exchanged, a digit left out or typed twice, decimal point one place out, lost minus sign, a standard error typed as an SD), re-runs the analysis each time, and lists the numbers where a slip changes the side of no effect on which the interval lies. It also names the studies where swapping the two arms would. It says which mistakes would matter, not how likely any number is to be wrong. Benchmark and metafor check: `benchmark/beyond-r/check-first/`.

## Reproducibility bundle
"Download reproducibility bundle (.zip)" writes one store-only zip (`shared/repro-bundle.js`): `data.txt` (as pasted), `settings.json`, a timestamped `log.txt`, `results.json`, `analysis.R`, `methods.txt`, `report.html` (`shared/analysis-report.js`, an identical copy of the file in PR #1240), `README.txt` and `MANIFEST.json` (SHA-256 of every other file, tool version and build). "Check a reproducibility bundle" on the same page recomputes every hash and re-runs the analysis from `data.txt`, comparing k, pooled estimate, SE, tau-squared, I-squared and Q to 1e-9. Equal inputs give byte-identical zips; Python's `zipfile` reads them and its SHA-256 equals the manifest (unit test).
What a pass means: the files are unchanged since written and this code reproduces the stored numbers from the stored data. Hashes are not signatures: it does not show who wrote the bundle, and a forger who also edits the manifest is still caught only if the numbers no longer reproduce. It says nothing about whether the data are right. The build stamp in a locally served copy is the all-zero placeholder; a deployed copy carries the real commit.

## What changed since an earlier version?
Paste the earlier version of the same table. `shared/what-changed.js` matches studies by name, lists what was added, removed or corrected (naming the cells), and shares the move in the pooled estimate, both confidence limits and tau-squared out between the changes so that the shares add up exactly. If the conclusion changed, it names the smallest set of changes that is enough on its own. Checked against metafor by brute force in `validation/what-changed/`. A renamed study counts as removed plus added.

## Your review: one path, and every separate page

- Each outcome you run is kept in this browser (`localStorage` key `alm-review-v1`): the pasted table, its name, the plan and the main result. Several outcomes make a review. Nothing is sent anywhere. Remove deletes an outcome.
- After a run, "Go further on a separate page" lists the pages that suit the data. A link such as `../heterogeneity/?review=<id>` makes that page fill its own boxes and run its own calculation; a bar at the top says what was loaded and leads back. Opened by its plain address, a page is what it always was.
- The pages keep their own engines and their own checks against R. Where a page uses another method or another estimator than the plan, its bar says so.
- Pages about small-study effects are listed from 10 studies.
- "Download everything (.zip)" holds the data, the plan (loadable again), all figures as SVG and PNG, methods and results in words, an HTML report and the R script, plus the R comparison if it was run.
- Not yet connected: network and dose-response pages, risk of bias and certainty coming back into the report, search and screening.

Code: `shared/review-path.js` (store, list of pages, filling a page), `shared/plan-package.js` (the zip), `analyse-my-data/review.js` (the panels). To connect another page, add one entry to `PAGES` and the script tag to that page.

Extra numeric columns support exploratory one-moderator REML meta-regression (Knapp-Hartung); text categories support separate REML subgroup fits and normal-theory inverse-variance Q-between (not the common-tau2 moderator test). These observational tests have low power with fewer than 10 studies; constant/collinear moderators, fewer than 3 usable values, and singleton subgroups are refused. BCG latitude and Hackshaw examples are checked against fresh metafor at 1e-6 in `hub/shared/tests/unit/analyse-moderators-r-validation.R` and its frozen JSON. The quick-analysis R download includes all candidate columns in isolated scopes; the five-number R check, saved plan and report retain their existing main-analysis scope.

A column with any numeric values remains a regression candidate even when other cells contain text; when such a column repeats its values (phase 2, 2/3, 3) it is offered as groups as well. Missing or non-numeric moderator cells exclude only those rows from that regression; the page lists the count, original data-row numbers, study labels and reasons, including when fewer than three usable rows remain. Entirely missing columns remain selectable so the refusal can be explained. The synthetic mixed-value regression fixture and native metafor reference are in `hub/shared/tests/unit/analyse-moderators-invalid-r.R` and its frozen JSON.
