# nma-dose-response-app vs MBNMAdose and dosresmeta (native R on pc2)

Run 24 Dec 2026 on pc2 (Windows 11, R 4.6.0 ucrt). Packages: **MBNMAdose 0.5.1**, **dosresmeta 2.2.0**, rjags 5.6 / **JAGS 5.0.3**, jsonlite 2.0.0.
The page engine is `nma-dose-response-app/app.js`, driven from node through `tests/p61_page.cjs` (the page's own scripts in a vm; `run_page.cjs`).
Nothing on the page or in the R calls was tuned after seeing a result. MBNMAdose priors are its defaults, MCMC: 3 chains x 30,000 iterations (log-linear), 40,000 (Emax; the `alog_pcfb` Emax fit used 60,000), burn-in half.

## Data (8 sets, `data/*.csv`, written by `prep_data.R`)
MBNMAdose built-ins: continuous `alog_pcfb`, `gout`, `osteopain` as given; binary `triptans`, `ssri`, `psoriasis75/90/100` converted to **arm-level empirical logits**
(`logit((r+.5)/(n-r+.5))`, `se = sqrt(1/(r+.5)+1/(n-r+.5))`) because the page takes arm-level effect/se only. MBNMAdose is run on the SAME transformed numbers with a normal likelihood, so this is
a like-for-like comparison and **not** a comparison with MBNMAdose's binomial/logit likelihood. `triptans` doses are multiplied by 4 (see header of `prep_data.R`). The page's built-in example (14 rows) is covered by the page's own
engine tests and was not repeated. 8 sets, 52 agents, 68 page runs (`page_results.json`).

## What was compared, and how far it is a real test
| Block | Page model | R model | Result |
|---|---|---|---|
| A | log-linear, fixed effect, fitted to one agent + Placebo (52 runs) | `dosresmeta(y ~ z, covariance = "user", method = "fixed")`, z = log(dose + shift), reference-arm contrasts with the shared-reference covariance | **44 of 48 comparable runs agree, max relative difference 5.7e-14**. 4 differ (below). 4 runs: page returns no curve while dosresmeta fits (below). |
| B | log-linear in the whole network, 51 agents | `MBNMAdose::mbnma.run(dloglin(), method = "common")` with doses remapped per agent so that `lambda * log(x'+1) = lambda * log(dose + shift)` is exactly the page's curve | **51 of 51 slopes within 4 MCMC SE** (posterior mean of `rate[a]` vs the page's slope); max abs difference 4.1e-3, max 0.045 posterior SD, max |z| 2.35. |
| C | Emax per agent (nonlinear weighted LS, study offsets) | `demax(emax = "rel", ed50 = "rel")`, effect vs Placebo at every observed dose, 127 points | Descriptive. Median |page - MBNMAdose| = 0.38 posterior SD, 90th percentile 1.6 SD, max 3.7 SD (ssri, osteopain). **MBNMAdose itself did not converge on most sets** (Rhat up to 3.2, n.eff down to 4): only 26 of 127 points come from runs with Rhat < 1.05 and n.eff >= 400 (max 3.7 SD there too). Emax/ED50 are weakly identified on most agents; the page reports an optimiser mode (possibly at its bounds), MBNMAdose a posterior mean. Not an agreement test either way. |
| D | log-linear as the page defines it | MBNMAdose's native `dloglin()` = `lambda * log(dose + 1)` | Descriptive: a different curve by construction (137 points, median 0.32 SD, 90th percentile 3.3 SD, max 9.3 SD). |

Block A mismatches (`compare_summary.txt`): gout/Febu (page -2.27, dosresmeta -1.29), gout/Allo (45.9 vs -0.059), gout/Arha (-2.33 vs -0.299), osteopain/Valdecoxib (-0.1797 vs -0.1826).
**Same cause in all four, and the page prints it as a warning:** "No curve for Placebo: too few different doses for this model. Reference Placebo not fitted; showing absolute effects."
With a sparse Placebo (one or two Placebo arms in the subset, all at dose 0) the page gives Placebo no curve, and its Placebo arms then play no part in the fit. gout/Allo shows it: the page slope 45.92 is exactly what the one study
without a Placebo arm gives alone (1.681 / (ln 306 - ln 295)), while dosresmeta, which keeps the Placebo-controlled study, gives -0.059. The warning is displayed, but the numbers shown are not the fixed-effect
least-squares fit to all the data, and the difference can be large (sign change). This is a page limitation found by the reference, not a tuning issue; I did not change the page.
Block A "no curve": Guselkumab (psoriasis75/90/100) and Infliximab (psoriasis90) are single-study agents with one non-zero dose; the page declines ("too few different doses") where dosresmeta returns an estimate (lambda 0.96 to 1.55).
The page is not wrong to decline an estimate resting on one study, but it is a difference in what is reported.

## What this does NOT cover (be explicit)
* Only **log-linear and Emax** were run against R. The page's Hill (sigmoid Emax), restricted cubic spline, fractional-polynomial and "Auto (AICc)" selections, the random-effects tau^2 estimators
  (REML / DL / PM / SJ / EB), multi-arm adjustment, covariates, bootstrap and the 40-odd add-on methods in `40_NOVEL_METHODS_IMPLEMENTATION.md` were **not** compared here.
  Package counterparts exist for some (MBNMAdose `dspline`, `dfpoly`, Hill via `demax(hill=)`; metafor for tau^2; netmeta/multinma for the NMA add-ons; `dosresmeta::fracpol` is already used by the page's fp utility test),
  but the page's own knot and power rules would have to be matched first, so I did not claim agreement. Counterparts that I could not identify as packages: most of the novel-methods list (ARFIS, composite-likelihood NMA,
  IPW publication-bias adjustment, tail-free prior clustering, dynamic borrowing) - those are the page's own constructions, so there is no package reference for them.
* MBNMAdose is Bayesian; B's yardstick is MCMC error (4 SE), so it verifies the model and the linear algebra to ~1e-3 on the slope scale, not to 1e-6. Block A is the sharp (1e-6) check.
* Binary data were analysed on the empirical-logit scale for both sides; the binomial likelihood of MBNMAdose was not used.
* Page runs use fixed effects and no free baseline (`baselineToggle` off), as the page's engine tests do.

## Files
`prep_data.R`, `data/`, `run_page.cjs` -> `page_results.json`, `mbnma_ref.R` -> `mbnma_results.json`, `dosresmeta_ref.R` -> `dosresmeta_results.json`,
`compare.cjs` -> `compare_results.json`, `compare_summary.txt`; logs `run_page.log`, `mbnma_ref.log`. Reproduce from the repo root, in that order (about 1 hour; MBNMAdose is the slow part).
