# NMA (frequentist)

Contrast-based GLS pooling.

JSON imports with no recognised fields leave inputs, results and the saved session unchanged.
Unsupported option values are ignored and named in a notice. Reference validation uses the resulting
dataset. If an imported reference is invalid, the current reference is retained when it still belongs
to that dataset; otherwise the first treatment is selected. Recognised legacy states without a tau setting restore DL.
Loading any example resets the direction of benefit, including the generic example's smaller-is-better default.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/nma/

## Displays panel

Forest against the reference, rank probabilities, contribution matrix and comparison-adjusted funnel (`displays-panel.js`), for the analysis on the page: `forest()`, `rankogram()` (with SUCRA, mean and median rank), `netcontrib()` (shortest path and random walk methods, from the aggregate hat matrix) and `funnel(order = )` with the Egger, Begg-Mazumdar and Thompson-Sharp tests of `metabias()`. Checked against netmeta 3.4 and meta 8.3 on the page's 12 example networks, common and random effects (`validate/displays-reference.R`, `hub/shared/tests/unit/b4-nma-displays-r.test.mjs`); deterministic values agree to 1e-9 or better. Where the page goes beyond R: (1) rank probabilities of netmeta's model are computed exactly, not simulated (R's simulation agrees within its error); a second mode ranks draws from the multivariate normal distribution with the covariances, which netmeta's model ignores; (2) the random walk contributions are computed without listing every path, so they also run on the 22-treatment network where R needs hours; (3) under the common effect model R's Begg statistic depends on the sign of a rounding error whenever a comparison has a single study; the page uses the exact centre 0.

## Few trials: Kenward-Roger intervals

`small-sample-panel.js` gives Kenward-Roger intervals for the random-effects model (REML), which allow for the
estimation of tau2. netmeta has no such interval; the CRAN package NMA has, and the page agrees with it. Works from the
page's contrasts, multi-arm trials included. Checks and coverage simulation: `validation/nma-kenward-roger/`.

## Net heat plot

`netheat-panel.js` draws the net heat plot of Krahn, Binder and König (2013) for the data on the page and gives the
design decomposition behind it: Q total, within designs and between designs, Q within each design, and the
between-designs Q after detaching each design. It follows `netmeta::netheat()` and `netmeta::decomp.design()`
(netmeta 3.4-0): the design-based model with multi-arm designs as blocks, the common effect model or random effects
with the method-of-moments τ within designs, and rows and columns ordered by complete-linkage clustering exactly as
`stats::hclust` orders them. Designs that cannot be detached without disconnecting the network are listed as not
estimable and left out of the plot, as in R. Treatments are taken in sorted order with no reference, which is what
`netheat()` does for a `netmeta` object without a reference group; the R code the panel exports sets that.

Checked with `validate/netheat-reference.R` on the 12 networks of `validate/displays-input.csv`, both models
(`hub/shared/tests/unit/b4-nma-netheat-r.test.mjs`): design table, direct and network estimates, covariance matrix,
τ within designs, the decomposition of Q, the detach statistics, the cell values, the hat-matrix elements and the
clustering heights agree to 4e-13; the set of designs that cannot be detached and the row order are identical in all
20 plots R draws; in the other 4 cases (2 networks with fewer than three designs) R and the page refuse the plot for
the same reason. Colours are the page's own scale (red for a fall in inconsistency, blue for a rise, clipped at ±8 as
in R), not R's `heat.colors`.

## Prediction intervals that allow for uncertain heterogeneity

`prediction-panel.js` averages the prediction for a new trial over the distribution of tau2 that the generalised Q
statistic gives, instead of using one estimate as netmeta does. No random numbers. Protocol, coverage simulation and
checks against netmeta, PINMA and brute force: `validation/nma-prediction/`.

## Ranking that allows for uncertain heterogeneity

`ranking-panel.js` averages rank probabilities over the prediction panel's generalised-Q distribution of tau2,
then reports P(best) and SUCRA. It uses the full covariance of the treatment effects and a fixed seed with
20,000 draws. It requires at least two residual degrees of freedom and follows the chosen reference and direction
of benefit. It always fits random effects, independently of the main table's model and tau estimator.

The comparison columns use one DL estimate of tau2 with the full covariance. They are not labeled as
`netmeta::rankogram`, whose independent-treatment model differs. No performance advantage over netmeta or NMA
is claimed here. Existing rankings stay unchanged; changing page inputs clears the new results and CSV export.

The draft's tests are adapted under `tests/ranking.test.mjs`, `tests/ranking-dom.test.mjs` and
`tests/ranking.spec.mjs`. The R check uses four simulated networks from the draft, both benefit directions,
a non-default reference and two hand-made two-treatment cases. R 4.6.0 agrees within 0.00781 for P(best) and SUCRA
in both columns; DL tau2 agrees within 1e-9. The probability tolerance is 0.02 because R uses an independent seed.

Run `node --test --test-isolation=none nma/tests/ranking.test.mjs nma/tests/ranking-dom.test.mjs` from the repository root.
Regenerate the R reference with `node nma/tests/ranking-r-check.cjs <path-to-Rscript> --write`.
Where subprocesses are blocked, use `node nma/tests/ranking-r-check.cjs --emit ranking-check.R`, run
`Rscript --vanilla ranking-check.R` and save its stdout, then use
`node nma/tests/ranking-r-check.cjs --read <saved-stdout> --write`.
The browser tests use `nma/tests/ranking.config.mjs` and require Playwright and `@axe-core/playwright`.

## Rare events: Mantel-Haenszel and non-central hypergeometric network models

`netmetabin-panel.js` analyses event counts per arm (study, treatment, events, total) without a continuity
correction, as `netmeta::netmetabin()` does (netmeta 3.4-0): the Mantel-Haenszel method of Efthimiou et al. (2019)
and the common-effect non-central hypergeometric model of Stijnen et al. (2010). It has its own data box and does not
change the page's analysis. It reports odds ratios against a chosen reference, every pairwise comparison with its
direct Mantel-Haenszel estimate, direct share and indirect estimate, and for Mantel-Haenszel the Q statistic for
inconsistency between designs. Studies without events, arms without events across a design and designs left with
one arm are set aside by R's rules and listed; ticking the pooled correction adds 0.5 to every arm of such a design
instead (`cc.pooled = TRUE`).

Checked with `validate/netmetabin-reference.R` (`hub/shared/tests/unit/b4-nma-netmetabin-r.test.mjs`): 27 data sets (the netmeta data sets Dong2013, Gurusamy2011, Dogliotti2014, Baker2009, Woods2010, smokingcessation and two outcomes of Linde2015, thinned
copies of them with rarer events, and six hand-made edge cases), each with both methods, with and without the pooled
correction: 108 fits. The studies, arms and designs kept are the same as in R in every fit. Mantel-Haenszel (49 fits
R completes): network log odds ratios, standard errors, intervals, p-values and Q agree to 8e-15; direct estimates,
their Q, τ² and I², direct shares and indirect estimates (830 comparisons) agree to 1e-12.

Where the panel differs from R on purpose:

- Non-central hypergeometric model: R maximises the likelihood with `optim()` (L-BFGS-B) and reads standard errors
  off a finite-difference Hessian. The panel uses Newton's method with the exact gradient and Hessian. The reference
  script finds the exact maximum in R as well; the panel agrees with it to 7e-11 (51 fits), while `netmetabin()` is up to
  0.006 away on a log odds ratio and never has the higher likelihood.
- Mantel-Haenszel: when every study of a design has either no event or only events on one arm, `netmetabin()`
  divides 0 by 0 in a term that does not enter the estimate and returns `NaN` for the whole network. The panel leaves
  that term out. For networks of two-arm designs the reference script also computes the estimate by a second route
  (Mantel-Haenszel odds ratio and Robins-Breslow-Greenland variance per design, combined by `netmeta()`); the panel
  equals that route everywhere, including the case where `netmetabin()` gives `NaN`.
- If the network falls into separate parts after arms are set aside, R stops with a matrix error ("system is exactly
  singular"); the panel says what happened and which arms were set aside. If nothing is left at all, R fails with
  "replacement has 1 row, data has 0"; the panel says that nothing is left to analyse.

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Network MA
- **Data shape:** multi-arm trials in NMA shape — multiple rows per study, one per arm.
- **Purpose:** Contrast-based GLS pooling.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
