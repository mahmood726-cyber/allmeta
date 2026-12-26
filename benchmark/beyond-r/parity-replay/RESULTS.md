# Parity replay: one-click in-browser R check

Run 2026-12-23T08:41:16.008Z against http://localhost:8107 (Chromium, real WebR, one page at a time, built-in example of each page).

Pages with a row below: 30. Check pressed: 28. **MATCH (every compared quantity): 23.** Partial match (everything compared agrees, some quantities not checked): 3. Cannot run in the browser: 1. Mismatch: 0. Refused or error: 1. Timeout: 0. Control disabled: 0. No control on the page: 2.
Time from click to verdict: median 10.6 s, range 1.5 to 51.3 s (WebR is downloaded and started on each fresh page load; nothing cached between pages here).

| Page | Kind | Clicks | Seconds | Result | Verdict line |
|---|---|---|---|---|---|
| heterogeneity | validate | 1 | 12.1 | match | 18/18 live R quantities passed. |
| pubbias-tests | validate | 1 | 37.7 | match | 11/11 live R quantities passed. |
| nma | validate | 1 | 51.3 | match | 31/31 live R quantities passed. |
| dta-sroc | validate | 1 | 13.6 | match | 25/25 live R quantities passed. |
| gosh | validate | 1 | 14.1 | match | 2566/2566 live R quantities passed. |
| influence | validate | 1 | 13.7 | match | 177/177 live R quantities passed. |
| limit-ma | validate | 1 | 39.3 | match | 32/32 live R quantities passed. |
| meta-regression | validate | 1 | 10.7 | match | 291/291 live R quantities passed. |
| mh-peto | validate | 1 | 12.1 | match | 16/16 live R quantities passed. |
| multilevel-ma | validate | 1 | 12.2 | match | 7/7 live R quantities passed. |
| proportion-ma | validate | 1 | 12.1 | match | 16/16 live R quantities passed. |
| correlation-ma | validate | 1 | 10.6 | match | 12/12 live R quantities passed. |
| cumulative-subgroup | validate | 1 | 10.6 | match | 151/151 live R quantities passed. |
| dose-response-ma | validate | 1 | 4.6 | match | 21/21 live R quantities passed. |
| nma-inconsistency | validate | 1 | 49.7 | match | 87/87 live R quantities passed. |
| multivariate-ma | validate |  |  | no-control | no live R button; widget says: Current-analysis comparison runs reference software on your data. Corpus replay runs the shipped JavaScript on published benchmark inputs against stored reference values; it does not run R or Python or validate your current data. Live reference-software compar |
| screen | validate |  |  | no-control | no live R button; widget says: Screen benchmark scope: Full: 19 datasets, 10 seeds (190 simulations, 29 comparisons) Quick: antihistamines, estrogens, NSAIDs, urinary incontinence; seed 101 (4 comparisons) Full replay may take several minutes. Remaining time is estimated after the first see |
| bayesian-ma | button | 1 | 10.6 | match | R says: MATCH 7/7 |
| bayesian-mcmc | button | 1 | 10.6 | match | R says: MATCH 16/16 |
| bma-tau-priors | button | 1 | 4.6 | match | R says: MATCH 30/30 |
| robma | button | 1 | 3.1 | match | R says: MATCH 13/13 |
| fragility | button | 1 | 9.1 | partial-match | R (WebR 0.5.5, metafor 4.8-0): MATCH 4/4 (partial: pooled estimate only; FI/FQ NOT checked, package fragility unavailable) |
| inspect-sr | button | 1 | 1.5 | refused-or-error | Nothing to check: enter an effect and SE for at least one trial (the re-pool table is empty). |
| rare-events-glmm | button | 1 | 21.1 | match | R (WebR 0.5.5, metafor 4.8-0, lme4 2.0-1): MATCH 11/11 |
| rmst-ma | button | 1 | 10.6 | match | R (WebR 0.5.5, metafor 4.8-0): MATCH 14/14 |
| tsa | button | 1 | 10.6 | match | R (WebR 0.5.5, metafor 4.8-0, mvtnorm 1.2-4): MATCH 12/12 |
| effect-size-converter | button | 1 | 9.1 | partial-match | MATCH 13/13 (2 more NOT CHECKED: see above) |
| evalue | button | 1 | 1.5 | unavailable | Verify in R cannot run in this browser: the R package EValue, which this check uses (as the P22 validation did), is not in this site's pinned WebR package repository, so nothing was run in the browser. Use "Download R script" and run it in R with EValue installed; its last line is MATCH n/n or MISMA |
| median-to-mean | button | 1 | 9.1 | partial-match | PARTIAL MATCH 13/13 (2 more NOT CHECKED: see above) |
| analyse-my-data | analyse | 2 | 9 | match | R (WebR 0.5.5, metafor 4.8-0): MATCH 5/5 |

Clicks = clicks from opening the page to a verdict, counting loading the example only where the page does not pre-fill it. A page that matches on what it compared but says some quantities were "NOT CHECKED" is listed as partial-match, never as match. Pages whose R check is only on an open pull request branch (heterogeneity and pubbias-tests Check-in-R panels, PRs 1231, 1232, 1265) are not on main and are not in this table; heterogeneity and pubbias-tests are listed here through their shared validate widget, which is a different panel.
