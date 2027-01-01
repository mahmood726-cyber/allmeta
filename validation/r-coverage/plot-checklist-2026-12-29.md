# Do we have the plots R draws for meta-analysis? Checklist, 29 Dec 2026

Main at e9fe806. Method: (1) keyword search of page source, excluding tests and archived copies; (2) a headless Chromium load of the main page for each plot's host, counting svg/canvas elements and plot-named headings and buttons at load. "Draws" means the control exists and an svg or canvas is present at load; many plots need data first, so this is NOT a full render test. "Numbers checked" is the class of the whole page in page-triage-2026-12-29.csv: "page: live R" = saved R references, and R re-run in the CI browser tests; "page: saved R" = saved references only; "page: partly" = differences recorded. It does not show that the points of that particular plot were compared. A plot's picture is never compared with R's picture, only the numbers behind it.

| R plot (package::function) | Ahmadmeta page | Draws at load | Numbers checked |
|---|---|---|---|
| metafor forest / meta forest | forest-plot (and every pooling page) | yes | page: live R |
| metafor funnel, meta funnel, contour-enhanced | funnel-plot, limit-ma, pubbias-tests | yes | page: saved R / live R |
| metafor trim-and-fill funnel | pubbias-tests, limit-ma | yes (control present) | page: live R |
| metafor/meta radial (Galbraith) | influence | yes | page: live R |
| metafor/meta baujat | influence, heterogeneity | yes | page: live R |
| metafor/meta L'Abbé | mh-peto, rare-events-glmm | yes (mh-peto) | page: live R |
| metafor qqnorm | Pairwise app bundle, IPD-Meta-Pro | present in code | not checked |
| metafor leave1out forest | influence, forest-plot, mh-peto | yes | page: live R |
| metafor cumul forest | cumulative-subgroup | yes | page: live R |
| metafor regplot / meta bubble | meta-regression | yes | page: saved R |
| metafor plot.infl (Cook, DFFITS, hat, DFBETAS) | influence | yes | page: live R |
| metafor plot.gosh | gosh | yes (canvas) | page: partly (enumeration and clustering not covered) |
| metafor profile.rma (profile likelihood plot) | multilevel-ma (one curve per variance component); IPD-Meta-Pro (Q-profile curve) | multilevel-ma yes, after Run analysis; IPD-Meta-Pro present in code | not separately checked |
| metafor selmodel weight-function plot | none found: the selection-model panel of pubbias-tests draws no plot | NO | n/a |
| meta drapery | forest-plot | yes | not separately checked |
| meta forest.metabind / subgroup forest | cumulative-subgroup, subgroup pages | yes | page: live R |
| netmeta netgraph | nma, nma-inconsistency | yes | page: live R / partly |
| netmeta forest.netmeta | nma | yes | page: live R |
| netmeta netheat | nma (netheat-panel.js) | control present | page: live R |
| netmeta netsplit forest | nma-inconsistency | yes | page: partly |
| netmeta decomp.design | nma-inconsistency | present in code | page: partly |
| netmeta rankogram / SUCRA / P-score | nma, poth | nma yes; poth none at load (needs data) | page: live R / saved R |
| netmeta contribution / hat matrix (netcontrib) | nma ("Contribution matrix") | control present | page: live R |
| netmeta comparison-adjusted funnel | nma | control present | page: live R |
| netmeta league table | nma | yes | page: live R |
| mada plot.reitsma (SROC) / ROC ellipse | dta-sroc | yes | page: live R |
| mada crosshair, forest.madad | dta-sroc | yes | page: live R |
| mada Deeks funnel | dta-sroc | yes | page: live R |
| metaviz viz_forest (standard, summary-only, cumulative) | forest-plot | partly (standard, cumulative) | page: live R |
| metaviz viz_funnel (contours, Egger line) | funnel-plot | yes | page: saved R |
| metaviz viz_sunset (power-enhanced funnel) | Pairwise app bundle ("Sunset Plot", Generate button) | present in code, needs a click | not checked |
| metaviz viz_thickforest, rainforest (viz_forest type rain) | none found | NO | n/a |
| metaviz/other caterpillar (ordered, summary-only) | nma-pro-v2 (in the hub catalogue) | yes | not separately checked |
| dmetar InfluenceAnalysis plots | influence | yes | page: live R |
| dmetar p-curve / power plots | p-curve, powerma | p-curve yes | page: saved R |
| robvis traffic-light / summary | rob-traffic-light | not tested here | no R number check (picture) |

## Gaps (listed, not built)
1. **Rainforest and thick forest (metaviz): missing.** No source hit anywhere.
2. **Selection-model weight-function plot (metafor plot of selmodel): missing.** The page fits the models but draws no curve.
3. **Only inside large all-in-one pages:** caterpillar (nma-pro-v2), sunset and Q-Q plot (Pairwise app; Q-Q also IPD-Meta-Pro). None is on a smaller single-purpose page.
4. **Profile-likelihood curve: only on multilevel-ma** (and a Q-profile curve in IPD-Meta-Pro), not for the ordinary two-level model.
5. **NMA netheat, contribution and comparison-adjusted funnel: controls present, but not rendered or checked in this pass, and numbers are checked only at page level.**
6. **No picture-level comparison with R for any plot.**
7. **poth drew nothing at load; needs data first. A render test with the example data is needed for every plot, not only a load check.**

Next steps if wanted: a Playwright test per page that loads the example data and asserts each plot's svg or canvas is non-empty; then build the missing three (rainforest, thick forest, selection-model weight function), and give caterpillar and sunset a place on the shared forest and funnel code.
