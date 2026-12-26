# Two-group, single-group and correlation plans against R

Data and R results for `shared/analysis-plan-pairwise.js`; the comparison is `hub/shared/tests/unit/analysis-plan-pairwise.test.mjs`.

- `*.csv`: 15 published meta-analyses shipped with the R package metadat (`dat.<name>`), columns renamed; `linde2005` without the trials that have no counts, `curtis1998` every second row.
- `cases.mjs`: the data sets, the page's own examples, five made-up edge cases, and the settings compared (42 runs, everything ticked that can be ticked).
- `reference.json`: R's value for every number the page shows (metafor 4.8-0).

To renew after a change: `node make-reference.mjs scripts <dir>`, run each script with R, then `node make-reference.mjs collect <outdir>`.

## What the comparison found (settled before the first commit)

- The page counted studies with no events in either arm towards the degrees of freedom of Peters' test, although their weight is 0; R's `lm` does not. The page was wrong (nielweise2007, yusuf1985, linde2005) and was corrected.
- With maximum likelihood and the first six BCG trials, metafor's default start stops at tau-squared = 0, a lower top of the likelihood (1.966) than the one the page finds (tau-squared 0.054, 2.082). The R scripts now start from two places and keep the better fit.
- `selmodel` did not converge, or stopped at a lower likelihood, on three small data sets. The R scripts try three optimisers and three starting values and keep the best.
