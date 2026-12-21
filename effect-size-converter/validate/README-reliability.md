# Reliability coefficients (Cronbach's alpha): check against R

The panel "Reliability coefficients (Cronbach's alpha)" (`../reliability.js`) is `metafor::escalc()` with the measures ARAW (raw alpha), AHW (Hakstian-Whalen transformation) and ABT (Bonett transformation), followed by `rma()` and `predict()` with the back-transformation (`transf.iahw`, `transf.iabt`). It is separate from the converter above it on the page and from its autosave.

`reliability-reference.R` ran metafor 4.8-0 (R 4.5.1) on 29 data sets (`dat.bonett2010`, 24 simulated, 4 hand-made: identical, negative, near 1, very small samples), three scales, five estimators of the between-study variance (REML, DerSimonian-Laird, Paule-Mandel, maximum likelihood, equal effects), with and without the Knapp-Hartung test. `reliability-reference-build.mjs` turns its output into `reliability-reference.json`. `hub/shared/tests/unit/reliability-alpha-r.test.mjs` compares the module with it; `hub/shared/tests/effect-size-converter-reliability.spec.mjs` checks what a user sees.

- `escalc`: 1,101 study values, largest relative difference 3.2e-15.
- Pooled coefficient: 953 fits; the mean, its standard error and the between-study variance agree to 2.6e-8 in units of a typical standard error; pooled alpha and its limits to 8.9e-10; Q to 2.2e-12; weights to 1.4e-8 percentage points. The 87 equal-effects fits with the Knapp-Hartung test are not compared, because the page does not apply that adjustment to an equal-effects model (R warns and applies it).

Where the page differs from metafor on purpose (each is asserted in the unit test):

- Maximum likelihood, one data set (a study with 20,000 participants beside small ones), AHW and ABT scales: metafor stops at a between-study variance of 0, where the log-likelihood is lower by 1.6 and 1.2 than at the page's estimate.
- With metafor's default settings (as a user would call it), REML stops with "Fisher scoring algorithm did not converge" for one data set (12 fits), and in 206 fits the between-study variance differs from the converged value by more than 0.01% (82 of them Paule-Mandel; 6% for Bonett's own example on the raw scale). The reference uses tight stopping rules; the page equals those.
- `transf.iahw` and `transf.iabt` return 0 for every value below 0. Alpha can be negative, so the page returns the inverse itself (143 pooled estimates or limits in the reference).
- `escalc` returns a variance for 1 or 2 participants (NA, 0, or a number from a formula that does not apply), for an alpha of exactly 1 (variance 0) and for fractional numbers of items or participants. The page refuses these and names the study.
- The prediction interval uses the t distribution with k - 1 degrees of freedom, the standard of this repository; `predict()` uses the normal distribution unless the Knapp-Hartung test is chosen. With that test the two are equal (7.9e-11).

metafor is licensed GPL (>= 2); the module is written from the published formulas (Bonett 2002, 2010; Hakstian and Whalen 1976) and compared with the package's output.
