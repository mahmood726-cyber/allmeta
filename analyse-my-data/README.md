# Analyse my data

A front door for people who do not know which of the ~150 pages to open. Paste or drop a spreadsheet; the page:

1. recognises the kind of data (binary events/totals, mean/SD/n, effect + SE, effect + confidence limits for OR/RR/HR, correlations, single proportions, diagnostic TP/FP/FN/TN, network arms, dose-response),
2. checks it (duplicates, events above totals, non-numeric cells, SD or SE of zero, correlation of 1, CI not around the estimate, percent signs, decimal commas, robust outliers, zero cells),
3. recommends the page to use and says why (rare events go to the exact method; DTA, network and dose-response data go to the page that can fit them),
4. pools the pairwise types itself (random effects, REML, Hartung-Knapp CI, t(k-1) prediction interval; the engine is `shared/ma-core.js`),
5. explains the result in plain English, writes the methods paragraph, and writes the metafor script,
6. checks pooled estimate, interval, tau-squared and I-squared against R metafor in the browser (WebR) and shows the parity badge.

Files: `index.html`, `page.js` (page), `examples.js` (examples; only the BCG set is real, the rest are artificial), `../shared/analyse-my-data.js` (engine).

## What was checked
- Engine: `hub/shared/tests/unit/analyse-my-data.test.mjs` (21 tests): 9 data types detected, BCG trials reproduce the published metafor result (REML, RR: -0.7145, SE 0.1798, tau-squared 0.3132, I-squared 92.2), binary effects equal the fragility engine's escalc, the messy example is caught, routing rules, R script contents.
- Browser: `hub/shared/tests/analyse-my-data.spec.mjs` (Chromium).
- Real R: on the built-in examples the in-browser R check (WebR, metafor 4.8-0) returned MATCH 5/5 for binary (BCG), continuous, HR with CI, correlation and proportion. Tolerance 1e-5 (1e-3 for I-squared); R is run with `control = list(threshold = 1e-8)` because metafor's default REML stopping rule leaves differences of about 1e-6 on low-heterogeneity data.

- R reference for every pairwise type: `hub/shared/tests/unit/analyse-my-data-r-validation.{R,json,test.mjs}`. 212 generated data sets (binary OR/RR/RD with zero cells, continuous SMD/MD, correlation, proportion with 0 and all events, effect + SE, effect + confidence limits), each fitted four ways (REML+HK, REML Wald, DL+HK, ML+HK) in metafor (escalc/rma/predict); the same rows are pasted into the page pipeline: 8,772 numbers compared, all within 1e-5 (effects within 1e-9). metafor's own REML did not converge on 2 of 848 fits. predict() uses a z quantile for the Wald fit; the page always uses t(k-1), so that interval is compared with R's tau2 and SE plugged into qt(k-1). The routed types (diagnostic, network, dose-response) are not pooled here and have no numbers to check.
- Found by this check: Hedges' g used the approximation 1 - 3/(4m - 1); metafor uses the exact gamma-function form (difference 1e-4 at m = 18, 1% at m = 2). The page now uses the exact form.

## Limits (v1)
- Diagnostic, network and dose-response data are recognised and checked only lightly, then routed; they are not pooled here, and the other pages do not yet receive the data automatically (only forest plot, heterogeneity, funnel, influence and meta-regression read the study bus).
- Column recognition is by header name; unusual names fall through to "not recognised" and the page says what it expected.
- Only CSV/TSV/pasted text; no RevMan or Excel file import yet.
- Interpretation text is rule-based wording, not a substitute for judgement; it never claims causation.

## Reproducibility bundle
"Download reproducibility bundle (.zip)" writes one store-only zip (`shared/repro-bundle.js`): `data.txt` (as pasted), `settings.json`, a timestamped `log.txt`, `results.json`, `analysis.R`, `methods.txt`, `report.html` (`shared/analysis-report.js`, an identical copy of the file in PR #1240), `README.txt` and `MANIFEST.json` (SHA-256 of every other file, tool version and build). "Check a reproducibility bundle" on the same page recomputes every hash and re-runs the analysis from `data.txt`, comparing k, pooled estimate, SE, tau-squared, I-squared and Q to 1e-9. Equal inputs give byte-identical zips; Python's `zipfile` reads them and its SHA-256 equals the manifest (unit test).
What a pass means: the files are unchanged since written and this code reproduces the stored numbers from the stored data. Hashes are not signatures: it does not show who wrote the bundle, and a forger who also edits the manifest is still caught only if the numbers no longer reproduce. It says nothing about whether the data are right. The build stamp in a locally served copy is the all-zero placeholder; a deployed copy carries the real commit.
