# Dose-response plans checked in R

`*.csv`: data shipped with the R package dosresmeta 2.2.0 (6 significant digits, columns renamed; `coffee_mort_no_counts` is `coffee_mort` without cases and totals, `esoph_counts` is `alcohol_esoph` with counts only).

`cases.js` lists the runs (data set, changed options, every analysis ticked). `reference.js` writes the R check script of each run and collects what R printed:

    node reference.js scripts <dir>     one dose-<id>.R per run
    Rscript dose-<id>.R > o-dose-<id>.txt
    node reference.js collect <dir>     reads o-dose-<id>.txt, writes reference.json

R packages: metafor, mixmeta (and base R). dosresmeta is not used for the reference, because its covariance reconstruction for risks and its Hamling equations are wrong; the scripts rebuild the counts themselves. mixmeta is started from five places, because on `coffee_mort` its default start stops at a lower maximum of the likelihood.

Test: `hub/shared/tests/unit/analysis-plan-dose.test.mjs`.
