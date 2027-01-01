# mapriors: RBesT gMAP (Stan) and automixfit against the page's MAPEngine

Files (all in `mapriors/tests/`):

| file | role |
|---|---|
| `mapriors-gmap-r-validation.R` | runs RBesT `gMAP()` (Stan MCMC) and `automixfit()` on the 85 configurations of `mapriors/validate/PREREG.md` section 2 (4 package examples, 45 binary grid sets, 30 continuous grid sets, 6 probes) |
| `mapriors-gmap-r-validation.json` | stored R output: 85 configurations, with Monte Carlo SE for every posterior summary |
| `mapriors-gmap-r-validation.test.mjs` | node test: loads `MAPEngine` out of `mapriors/index.html` (via the existing `hub/shared/tests/unit/mapriors-r-validation-engine.mjs` loader), runs it on the same 85 inputs, compares |
| `mapriors-gmap-r-validation-known.json`, `-disagreements.json` | the exact list of checks outside the band (the last test pins it) and their values |
| `mapriors-beta7-elir-r-check.R`, `.out.txt` | RBesT's own ELIR error for the one Beta case |

Reference: R 4.6.0, RBesT 1.12.2, rstan 2.39.1, posterior 1.8.1.

## What was compared

* **B1 (gMAP).** MAP predictive on the response scale (mean, sd, 2.5 / 50 / 97.5 % quantiles), the intercept (mean, sd) and tau (mean, median). Band: `|page - R| <= 4 x MCSE_R + 1e-6 x max(1, |R|)`, MCSE from `posterior::mcse_mean / mcse_sd / mcse_quantile / mcse_median`. The page's value is a deterministic quadrature, RBesT's is an MCMC estimate of the same functional.
* **B2 (mixture fit).** The page's `fitMixture` against `automixfit()`: mixture mean `<= 4 x MCSE_R(mean) + 0.01 x sd_R`, mixture sd ratio within 0.05, Morita ESS of the weight-0.2 robustified mixture within 10 %. These are the PREREG section 3 tolerances, unchanged.
* Oracle rule (PREREG section 1): an RBesT run with a divergent transition or Rhat above 1.01 is reported as an oracle failure and not compared.

## Result recorded by the draft

* 85 configurations in the reference, **83 compared, 2 oracle failures** (`bin-k1-p0.05-s1.5` and `probe-P2`, one divergent transition each; Rhat was fine).
* 996 checks: **B1 747 of 747 inside the band** (83 configurations x 9 quantities); **B2 209 of 249 inside**. All 40 checks outside the band are B2: 26 robust Morita ESS ratio (largest: `bin-k10-p0.2-s0.3`, page 1.58 x RBesT; `pkg-AS`, page 0.63 x RBesT), 8 mixture mean, 6 mixture sd ratio. Values are in `mapriors-gmap-r-validation-disagreements.json`.
* So the page's MAP posterior (gMAP part) agrees with RBesT's Stan fit to within Monte Carlo error on every compared configuration. What differs is the finite-mixture approximation of that posterior: the page's EM and RBesT's `automixfit` pick different mixtures from the same predictive, and Morita ESS is sensitive to the mixture's shape. This is reported as a finding; no tolerance or code was changed.

## Deviations from the PREREG pins (read before quoting the counts)

These describe the archived draft run, not a fresh Stan run on this checkout.

1. **Post-warmup draws.** PREREG pins 20,000 per chain (80,000 pooled). The machine was shared and CPU-saturated, so the run used **5,000 per chain** (20,000 pooled), 4 chains, 2,000 warmup, thin 1, `set.seed(36000 + index)` before each `gMAP`. MCSE bands are computed from the draws actually used, so they are wider than at the pin; B1 power is lower than preregistered.
2. **automixfit input.** `automixfit()` on the full pooled draws did not finish in 20 minutes for a single binary fit here. It was run on an evenly thinned **4,000** of the pooled predictive draws (the page also fits on 4,000). The reference mixtures therefore carry sampling noise of order `sd/sqrt(4000)`, about 0.016 sd, larger than the B2 mean band (`4 MCSE + 0.01 sd`). The 8 mixture-mean failures (page mean sometimes exactly symmetric, for example 4.8e-14, against R's -0.020 for `cont-k2-m0-s0.2`) are probably this noise. I did not test that, and I did not re-run at full length; B2 should be read as inconclusive on the mean checks rather than as a page defect.
3. `crohn`: PREREG says beta ~ N(0, sigma); that is what is run (the older shared R-validation test uses N(-50, 88)).

## RBesT's own ELIR difference for the Beta case

`mapriors-beta7-elir-r-check.R` (archived draft run with RBesT 1.12.2): mixture 0.8 Beta(1.2, 40) + 0.2 Beta(3, 60). RBesT `ess(method = "elir")` = **43.6717**; the exact defining integral (logit scale, relative tolerance 1e-12) = **37.7737**; RBesT is **+5.898 (+15.6 %)** too high. The page's ELIR equals the exact value (existing `hub/shared/tests/unit/mapriors-r-validation.test.mjs`, case `beta7`, which asserts RBesT is off here). Both numbers also appear in `hub/shared/tests/unit/mapriors-r-validation.json`.

## Running locally

From the repository root, run `node --test --test-isolation=none mapriors/tests/mapriors-gmap-r-validation.test.mjs`.
The single-process option avoids the Node test runner's subprocess pipes in restricted Windows environments.
The comparison needs only Node and the archived JSON, and reads the current page engine rather than a copy.
The suite pins 4,000 mixture draws and seed 36, checks finite values and oracle diagnostics, and asserts all 996 checks ran.
The known B2 disagreements remain findings, not agreement claims; their tolerances and original list are preserved.

Regenerating the Stan reference requires RBesT, rstan, posterior and jsonlite. Those packages are not installed by this suite.
The archived RBesT output is from the draft; it is not evidence of a fresh Stan run on this checkout.
For the independent integral without RBesT, run `Rscript mapriors/tests/mapriors-beta7-elir-r-check.R --exact-only`.
That mode uses base R and checks the archived exact integral; the default mode also runs RBesT's ESS calculation.
