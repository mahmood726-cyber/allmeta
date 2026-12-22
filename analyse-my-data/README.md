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
- Engine: `hub/shared/tests/unit/analyse-my-data.test.mjs` (17 tests): 9 data types detected, BCG trials reproduce the published metafor result (REML, RR: -0.7145, SE 0.1798, tau-squared 0.3132, I-squared 92.2), binary effects equal the fragility engine's escalc, the messy example is caught, routing rules, R script contents.
- Browser: `hub/shared/tests/analyse-my-data.spec.mjs` (Chromium).
- Real R: on the built-in examples the in-browser R check (WebR, metafor 4.8-0) returned MATCH 5/5 for binary (BCG), continuous, HR with CI, correlation and proportion. Tolerance 1e-5 (1e-3 for I-squared); R is run with `control = list(threshold = 1e-8)` because metafor's default REML stopping rule leaves differences of about 1e-6 on low-heterogeneity data.

## Limits (v1)
- Diagnostic, network and dose-response data are recognised and checked only lightly, then routed; they are not pooled here, and the other pages do not yet receive the data automatically (only forest plot, heterogeneity, funnel, influence and meta-regression read the study bus).
- Column recognition is by header name; unusual names fall through to "not recognised" and the page says what it expected.
- Only CSV/TSV/pasted text; no RevMan or Excel file import yet.
- Interpretation text is rule-based wording, not a substitute for judgement; it never claims causation.

## Hand-over to other pages
The "Open in" buttons now carry your data to these pages, converted to each page's own paste format (`shared/handoff.js`, received by `shared/handoff-load.js`; opened with `?fromAnalyse=1`, one slot in localStorage, consumed once, expires after 10 minutes, nothing sent anywhere): diagnostic 2x2 -> HSROC and DTA SROC explorer; network arms (study, treatment, events, total) -> network meta-analysis and NMA inconsistency as pairwise log odds ratios; dose-response -> dose-response meta-analysis; two-group counts -> exact rare events, Mantel-Haenszel/Peto, rare-events GLMM and fragility; correlations; single proportions. The receiving page shows a note saying what was loaded and what was assumed.
Checked: the network contrasts equal `netmeta::pairwise(sm = "OR", incr = 0.5, allincr = FALSE, addincr = FALSE)` on the same arms in real WebR (largest difference 3e-10, including a three-arm study with a zero cell). Layouts the receiving page cannot take (e.g. network data with means or effects instead of counts, a binary table sent to a correlation page) are refused with the reason and the page opens empty. The dose-response hand-over has blank cases and n, so the page is set to independent covariance and says so; it cannot reconstruct Greenland-Longnecker covariance from effect and SE alone.
