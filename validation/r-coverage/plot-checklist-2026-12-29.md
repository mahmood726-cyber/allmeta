# Do we have the plots R draws for meta-analysis? Checklist, 29 Dec 2026

Main at e9fe806. Method: (1) keyword search of page source, excluding tests and archived copies; (2) a headless Chromium load of the main page for each plot's host, counting svg/canvas elements and plot-named headings and buttons at load. "Draws" means the control exists and an svg or canvas is present at load; many plots need data first, so this is NOT a full render test. "Numbers checked" is the page's class in page-triage-2026-12-29.csv (12a = saved R references and live R in CI browser tests; 22a = saved references; 4 = partly matching; none = no R number check). A plot's picture is never compared with R's picture, only the numbers behind it.

| R plot (package::function) | Ahmadmeta page | Draws at load | Numbers checked |
|---|---|---|---|
| metafor forest / meta forest | forest-plot (and every pooling page) | yes | 12a |
| metafor funnel, meta funnel, contour-enhanced | funnel-plot, limit-ma, pubbias-tests | yes | 22a / 12a |
| metafor trim-and-fill funnel | pubbias-tests, limit-ma | yes (control present) | 12a |
| metafor/meta radial (Galbraith) | influence | yes | 12a |
| metafor/meta baujat | influence, heterogeneity | yes | 12a |
| metafor/meta L'Abbé | mh-peto, rare-events-glmm | yes (mh-peto) | 12a |
| metafor qqnorm | shared engine, no single page found | not tested | not checked |
| metafor leave1out forest | influence, forest-plot, mh-peto | yes | 12a |
| metafor cumul forest | cumulative-subgroup | yes | 12a |
| metafor regplot / meta bubble | meta-regression | yes | 22a |
| metafor plot.infl (Cook, DFFITS, hat, DFBETAS) | influence | yes | 12a |
| metafor plot.gosh | gosh | yes (canvas) | 4 (enumeration and clustering not covered) |
| metafor profile.rma (profile likelihood plot) | none standalone; tau² CI panel in heterogeneity | partial: CI only, no profile curve found | not checked |
| metafor selmodel weight-function plot | selection-model panels on pubbias pages | not verified | not checked |
| meta drapery | forest-plot | yes | not separately checked |
| meta forest.metabind / subgroup forest | cumulative-subgroup, subgroup pages | yes | 12a |
| netmeta netgraph | nma, nma-inconsistency | yes | 12a / 4 |
| netmeta forest.netmeta | nma | yes | 12a |
| netmeta netheat | nma (netheat-panel.js) | control present | 12a (page level) |
| netmeta netsplit forest | nma-inconsistency | yes | 4 |
| netmeta decomp.design | nma-inconsistency | present in code | 4 |
| netmeta rankogram / SUCRA / P-score | nma, poth | nma yes; poth none at load (needs data) | 12a / 22b |
| netmeta contribution / hat matrix (netcontrib) | nma ("Contribution matrix") | control present | 12a (page level) |
| netmeta comparison-adjusted funnel | nma | control present | 12a (page level) |
| netmeta league table | nma | yes | 12a |
| mada plot.reitsma (SROC) / ROC ellipse | dta-sroc | yes | 12a |
| mada crosshair, forest.madad | dta-sroc | yes | 12a |
| mada Deeks funnel | dta-sroc | yes | 12a |
| metaviz viz_forest (standard, summary-only, cumulative) | forest-plot | partly (standard, cumulative) | 12a |
| metaviz viz_funnel (contours, Egger line) | funnel-plot | yes | 22a |
| metaviz viz_sunset (power-enhanced funnel) | none standalone; appears in a legacy bundle (living-meta-complete.html) | not on a current page | not checked |
| metaviz viz_thickforest, rainforest (viz_forest type rain) | none found | NO | n/a |
| metaviz/other caterpillar (ordered, summary-only) | only nma-pro-v2 (legacy single file) | NO on current pages | not checked |
| dmetar InfluenceAnalysis plots | influence | yes | 12a |
| dmetar p-curve / power plots | p-curve, powerma | p-curve yes | 22a |
| robvis traffic-light / summary | rob-traffic-light | not tested here | no R number check (picture) |

## Gaps (listed, not built)
1. **Rainforest and thick forest (metaviz): missing.** No source hit anywhere.
2. **Caterpillar plot: only in the legacy NMA Pro v8 single file**, not on a current page.
3. **Sunset (power-enhanced funnel): only in a legacy bundle**, not on a current page.
4. **Profile-likelihood curve (metafor profile): not found as a plot.**
5. **qqnorm and selection-model weight plot: no clear standalone host; not verified.**
6. **NMA netheat, contribution and comparison-adjusted funnel: controls present, but not rendered or checked in this pass, and numbers are checked only at page level.**
7. **No picture-level comparison with R for any plot.**
8. **poth drew nothing at load; needs data first. A render test with the example data is needed for every plot, not only a load check.**

Next steps if wanted: a Playwright test per page that loads the example data and asserts each plot's svg or canvas is non-empty; then build the missing four (rainforest, thick forest, caterpillar, sunset) on the shared forest and funnel code.
