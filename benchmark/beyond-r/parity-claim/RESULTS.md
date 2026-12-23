# In-page R check: every page that has one

Pages with a live in-page R check, found from the source: **52**. The check gave a verdict on **48**; **41 agree** on every quantity they compare, 7 agree on what they compared but say part was not checked, **0 disagree**, 4 gave no verdict.
Comparisons made: **4176**. Median time from click to verdict: **93.7 s** (range 2.6 to 424.4 s), with the machine's processors a median 100% busy with other work, so these times are an upper bound for an idle computer. Pages showing a green verdict while one of their own rows fails: **0**.

Each page was opened in real Chromium with its built-in example, the check was pressed, and the verdict was read from the page's own status element. R ran in the page (webR). One page at a time, nothing cached between pages.

| Page | Verdict | Comparisons | Largest absolute difference | Tolerance | Largest share of tolerance | Seconds | CPU busy % |
|---|---|---|---|---|---|---|---|
| analyse-my-data | agree | 5 | 2.7e-11 | 0.000010 | 0.0000027 | 128 | 100 |
| bayesian-ma | agree | 7 | 1.1e-16 | 0 to 0.0000010 | 1.1e-10 | 124 | 100 |
| bayesian-mcmc | agree | 16 | 3.2e-12 | 0.0000010 | 0.0000032 | 114.9 | 100 |
| benefit-risk | agree | 10 | 1.4e-15 | 1.0e-9 | 0.0000014 | 26.8 | 100 |
| bma-tau-priors | agree | 30 | 3.2e-10 | 0 to 0.0000010 | 0.00032 | 53.2 | 100 |
| correlation-ma | agree | 12 | 8.3e-11 | 1.0e-9 to 0.0000010 | 0.083 | 111.1 | 100 |
| cumulative-subgroup | agree | 151 | 1.0e-13 | 1.0e-9 to 0.0000010 | 0.00010 | 127.9 | 100 |
| dose-response-ma | agree | 21 | 7.9e-9 | 1.0e-9 to 0.0010 | 0.000023 | 23.5 | 100 |
| dta-sroc | agree | 25 | 4.3e-14 | 0.0000010 | 4.3e-8 | 94.4 | 100 |
| effect-size-converter | amber | 13 | 1.1e-16 | see script |  | 55.4 | 100 |
| forest-plot | agree | 7 | 2.0e-15 | 0.00010 | 2.0e-11 | 58.7 | 100 |
| fragility | amber | 4 | 1.1e-16 | 0.00050 to 0.50 | 2.2e-13 | 132.8 | 100 |
| gosh | agree | 2566 | 2.2e-14 | 1.0e-9 | 0.000022 | 158.6 | 100 |
| heterogeneity | agree | 18 | 3.2e-14 | 0 to 0.0000010 | 3.2e-8 | 92.5 | 100 |
| HTA | agree | 14 | 1.8e-11 | see script |  | 14.8 | 100 |
| influence | agree | 177 | 1.0e-12 | 0 to 0.0000010 | 0.0000010 | 126.2 | 100 |
| inspect-sr | agree | 7 | 1.5e-10 | 0.00050 to 0.50 | 3.0e-7 | 147.4 | 100 |
| IPD-Meta-Pro__ipd-meta-pro.html | agree | 24 | 0.014 | 0 to 0.50 | 0.14 | 2.6 | 100 |
| limit-ma | agree | 32 | 6.9e-16 | 1.0e-9 | 6.9e-7 | 340.8 | 100 |
| mapriors | amber | 9 | 4.2e-15 | see script |  | 77.1 | 100 |
| median-to-mean | amber | 13 | 2.0e-15 | see script |  | 103.5 | 100 |
| meta-regression | agree | 291 | 1.6e-10 | 0 to 0.0000010 | 0.056 | 92.7 | 100 |
| mh-peto | agree | 16 | 1.1e-16 | 1.0e-9 | 1.1e-7 | 103.8 | 100 |
| multilevel-ma | agree | 7 | 7.0e-11 | 0.0000010 | 0.000070 | 92.9 | 100 |
| multiplicative-ma | agree | 22 | 2.0e-10 | 0 to 0.00010 | 0.12 | 83.4 | 100 |
| multiplicative-nma | agree | 21 | 3.8e-15 | 0 to 0.0000010 | 0.000012 | 359.7 | 100 |
| nma-dose-response-app | amber | 35 |  | see script |  | 67.7 | 100 |
| nma-inconsistency | agree | 87 | 3.5e-13 | 1.0e-9 | 0.00035 | 424.4 | 100 |
| nma-meta-reg | agree | 57 | 3.5e-11 | 0 to 0.00050 | 3.4e-7 | 300.8 | 100 |
| nma-survival-nph | agree | 14 | 6.7e-16 | see script |  | 146.6 | 100 |
| nma | agree | 31 | 2.8e-14 | 0.0000010 | 2.8e-8 | 215.7 | 100 |
| p-curve | amber | 12 | 7.1e-15 | see script |  | 15 | 100 |
| poth | agree | 10 | 1.1e-16 | 0 to 1.0e-9 | 1.1e-7 | 16.4 | 100 |
| powerma | agree | 9 | 0 | see script |  | 15.9 | 100 |
| proportion-ma | agree | 16 | 1.5e-15 | 1.0e-9 to 0.0000010 | 1.5e-9 | 118 | 100 |
| pubbias-tests | agree | 11 | 1.1e-15 | 0 to 0.0000010 | 0.0000011 | 185.9 | 100 |
| rare-events-glmm | agree | 11 | 3.3e-8 | 0.000050 to 0.50 | 0.00065 | 257.2 | 100 |
| reverse-bayes | amber | 11 | 1.4e-14 | see script |  | 10.6 | 100 |
| rmst-ma | agree | 14 | 5.9e-10 | 0.000050 to 0.050 | 2.3e-8 | 79.3 | 100 |
| robma | agree | 13 | 8.9e-15 | 0.0000010 | 8.9e-9 | 11.1 | 100 |
| sequential-ma | agree | 21 | 7.8e-9 | see script |  | 9.4 | 100 |
| spec-collapse | agree | 190 | 2.0e-11 | 0.0000010 | 0.000020 | 112.1 | 100 |
| surrogate-validation | agree | 19 | 7.5e-14 | see script |  | 98.1 | 100 |
| transportability | agree | 14 | 2.9e-13 | 0 to 0.0000010 | 2.9e-7 | 86.9 | 100 |
| transported-nma | agree | 28 | 3.1e-15 | 0.0000010 | 3.1e-9 | 96.1 | 100 |
| tsa | agree | 12 | 1.1e-9 | 0.00050 to 0.50 | 2.2e-7 | 91.9 | 100 |
| umbrella-overlap | agree | 34 | 0 | see script |  | 8.2 | 100 |
| webr-validator | agree | 9 |  | see script |  | 36.7 | 100 |

IPD-Meta-Pro starts R and runs its reference data by itself when the panel opens, so its seconds do not include starting R.

"See script" means the check rounds to the displayed digits or states its tolerance in words, so no single number was read.

The largest difference is taken over the numeric rows R printed one by one. These pages also compare words or print a summary per block, which the check counts but we did not re-read: HTA (7 of 14 re-read), sequential-ma (16 of 21 re-read), spec-collapse (7 of 190 re-read), umbrella-overlap (31 of 34 re-read).

## No verdict

- **evalue** (not-run): Verify in R cannot run in this browser: the R package EValue, which this check uses (as the P22 validation did), is not in this site's pinned WebR package repository, so nothing was run in the browser. Use "Download R script" and run it in R with EValue installed; its last line is MATCH n/n or MISMA
- **gsdesign** (not-run): R finished (R version 4.5.1 (2025-06-13), webR 0.5.5): NOT CHECKED 0/24 (package gsDesign not available)
- **km-reconstructor** (not-run): NOT CHECKED: package IPDfromKM is not installed here (in R: install.packages('IPDfromKM')); the Guyot method is checked only against it — R R version 4.5.1 (2025-06-13); webR 0.5.5
- **nma-pro-v2__nma-pro-v8.0.html** (not-run): The in-browser R engine could not complete validation.Common causes: (1) page not served over HTTPS, (2) browser does not support SharedArrayBuffer, (3) NMA analysis not yet run, (4) network issue downloading R packages.Technical detailsError in `library(jsonlite)`: there is no package called ‘jsonl

## Agree only in part

- **effect-size-converter**: MATCH 13/13 (2 more NOT CHECKED: see above) R version 4.5.1 (2025-06-13) in WebR 0.5.5, metafor 4.8-0, ran the same script as the download. Not in this site's pinned WebR package repository: EValue (the E-value lines show NOT CHECKED; run the downloaded script in R with EValue installed to check the
- **fragility**: R (WebR 0.5.5, metafor 4.8-0): MATCH 4/4 (partial: pooled estimate only; FI/FQ NOT checked, package fragility unavailable)
- **mapriors**: ALL MATCH Not this page's model: the RBesT-model posterior shown above (beta and tau posterior, MAP and robust mixtures) is not re-fitted by R here, because RBesT needs Stan, which WebR does not provide. This check re-fits the page's frequentist REML/DL pool of the same studies (used by the quick mo
- **median-to-mean**: PARTIAL MATCH 13/13 (2 more NOT CHECKED: see above) R version 4.5.1 (2025-06-13) in WebR 0.5.5 ran the same script as the download. Not in this site's pinned WebR package repository: metaBLUE (its lines show NOT CHECKED; run the downloaded script in R with metaBLUE installed to check them).
- **nma-dose-response-app**: R Engine: metafor 4.8-0 rma(method="DL"), webR 0.5.5 4 treatments, 13 data pointsNote: This cross-check pools all effect sizes within each treatment arm using standard DerSimonian-Laird random-effects meta-analysis. The app's dose-response curves use non-linear regression (Emax/Hill/RCS/FP), so the 
- **p-curve**: R finished (R version 4.5.1 (2025-06-13), webR 0.5.5): MATCH 12/12 (5 p-uniform quantities NOT CHECKED: package puniform not available)
- **reverse-bayes**: R finished (R version 4.5.1 (2025-06-13), webR 0.5.5): MATCH 11/11 (ReplicationSuccess cross-check NOT CHECKED: package not available)

## Agree, but an extra cross-check with another R package did not run in the browser

bayesian-mcmc, benefit-risk, bma-tau-priors, HTA

Their verdict covers the comparisons counted above; the extra package is only used by the downloaded script.

## Pages that call the R runner but were not counted

- `multivariate-ma/index.html`: The validation widget is mounted without a live R adapter: it offers a replay of stored references only, so no R runs in the page.
- `screen/index.html`: The validation widget is mounted without a live R adapter: it offers a replay of stored references only, so no R runs in the page.
- `webr-studio/index.html`: A free R console in the browser. It runs the user's own R code and has no page result to compare with R.
- `webr-pilot/index.html`: A technical pilot of running R in a shared worker. It has no analysis result to compare with R.
- `HTA/Submission/index.html`: Frozen submission copy of HTA/index.html; the live page is checked instead.
- `nma-dose-response-app/Submission/index.html`: Frozen submission copy of nma-dose-response-app/index.html; the live page is checked instead.
- `nma-dose-response-app/e156-submission/assets/index.html`: Frozen submission copy of nma-dose-response-app/index.html; the live page is checked instead.
- `nma-dose-response-app/index.prod.html`: Production build of nma-dose-response-app/index.html with the same check code; the source page is checked instead.
- `nma-dose-response-app/nma-studio-standalone.html`: Single-file build of nma-dose-response-app/index.html with the same check code; the source page is checked instead.

## Steps to verify one result

Rule, the same for both: one step is one thing the person does (open, click, choose, type or paste one block, issue one command, compare by eye). For R we count the fewest steps that could work: open R, install and load each package the check used, enter the data, **one** call for everything, and compare with the reported numbers by eye.

Median over the 48 pages: **allmeta 2**, R 6 the first time and 5 once the packages are installed. The allmeta count uses the built-in example; pasting your own data adds a step, and typing it by hand adds more on either side. Steps are not minutes: someone with a saved R script re-runs it in one command.

## Limits

- One data set per page: the built-in example. Agreement there is not agreement for every input.
- The checks agree with the R version and packages shipped with the site (webR 0.5.5, R 4.5.1), which are older than current CRAN for some packages.
- A page can only be checked on the quantities its authors chose to compare. How often a wrong number elsewhere on the page would be missed is measured separately, in `check-sensitivity`.

Regenerate: serve the repository, then `PW_PACKAGE=<playwright-core folder> node run.cjs --base http://localhost:<port>` and `node report.cjs`.
