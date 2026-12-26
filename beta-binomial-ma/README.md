# Beta-binomial meta-analysis (`beta-binomial-ma`)

Odds-ratio meta-analysis of rare binary events with the common-rho beta-binomial model, fitted by maximum
likelihood in the browser. Bundle B1 (pairwise / sparse data); it sits beside `rare-events-glmm` (P30) and can be a
section of that bundle.

## Method
Each arm j (treatment x = 1, control x = 0) of study i:

    y_ij ~ BetaBinomial(n_ij, mu_j, rho),   logit(mu_j) = b0 + b1 x_j,   Var(y) = n mu (1 - mu)(1 + (n - 1) rho)

with one overdispersion (intra-arm correlation) rho shared by both arms; b1 is the summary log odds ratio. Arms
enter as independent observations, so studies with no events in either arm (double-zero) are **kept** and
contribute to b0 and rho; no continuity correction is used. This is the model of Kuss (2015) ("BBST" in Felsch et
al. 2022) and the model fitted by `aod::betabin(cbind(y, n - y) ~ trt, ~ 1)` and
`glmmTMB(cbind(y, n - y) ~ trt, family = betabinomial)`.

Engine: `shared/beta-binomial-ma.js`. The likelihood is written as finite products in gamma = rho / (1 - rho),
exact at the binomial boundary rho = 0; long sums use log-Gamma / digamma / trigamma closed forms where they are
free of cancellation. Maximisation is projected Newton with analytic derivatives from seven starting values of rho,
with rho = 0 an admissible (reported) boundary. Output: OR with Wald CI (inverse observed information) and
profile-likelihood CI (LR, chi-square 1 df; b0 and rho re-maximised), rho, Wald and LR p-values, the pooled
binomial (rho = 0) contrast, and an R script reproducing the fit with aod and glmmTMB.

Refusals, each with a reason: non-integer, negative or non-numeric counts; events > n; an arm with n = 0; fewer
than 2 studies; no events at all; zero events in every treatment (or control) arm, or events in every participant
of every treatment (or control) arm (separation: no finite log OR); rho at its upper bound.

References: Kuss O. Statistical methods for meta-analyses including information from studies without any events -
add nothing to nothing and succeed nevertheless. Stat Med 2015;34:1097-1116. Bakbergenuly I, Kulinskaya E.
Beta-binomial model for meta-analysis of odds ratios. Stat Med 2017;36:1715-1734. Felsch M, Beckmann L, Bender R,
Kuss O, Skipka G, Mathes T. Performance of several types of beta-binomial models in comparison to standard
approaches for meta-analyses with very few studies. BMC Med Res Methodol 2022;22:319.
The Kuss (2015) full text is paywalled and was not read; the model specification was taken from the open texts of
Felsch et al. (2022) and Bakbergenuly & Kulinskaya (2017) and from the aod / glmmTMB documentation.

## Validation
Pre-registered protocol: `VALIDATION_PROTOCOL.md` (commit d5095e1f; amendments A1-A3 at its end). Corpus: 9 metadat
datasets (nissen2007 MI and CV death, axfors2021, li2007, egger2001, hine1989, damico2009, lee2004, gurusamy2011),
6 synthetic fits, 6 refusal inputs. References: an independent likelihood maximiser written in base R (IND),
aod 1.3.3, glmmTMB 1.1.15.2 (R 4.6.0).

- Checks: 201 / 211 pass. IND: 105 / 105 (15 fits x b1, b0, rho, log-likelihood, SE, profile lower, profile
  upper). Refusals: 6 / 6. Parity with aod / glmmTMB (clean R fits only): 90 / 100; all 10 failures are classed
  "R limitation" (aod off the maximum at the rho = 0 boundary on hine1989, gurusamy2011, syn_k2, syn_boundary,
  syn_sparse_ci; aod's SE on nissen_death and gurusamy2011).
- Planted defects: 5 / 5 detected (`tests/planted-defects.test.cjs`).

## Where it is better than R (each claim has a test)
| Claim | Test |
|---|---|
| aod::betabin is silently wrong at rho = 0 (code 0, no warning, b1 off by 0.045-0.084 on hine1989, gurusamy2011, syn_k2); the app equals the closed-form binomial MLE | `tests/beats-r-aod-boundary.test.cjs` |
| Profile-likelihood CI: aod has none (its `confint` is Wald); glmmTMB's profile lower bound on gurusamy2011 is -1.750 (with NaN warnings) where the profile deviance crosses 3.84 at -2.054; the app matches IND to 1e-4 on all 15 fits | `tests/beats-r-profile-ci.test.cjs` |
| Refusal with a reason where aod and glmmTMB return a log OR (no events, separation, non-integer counts); aod returns b1 = 25.7 with code 0 and no warning on a separated input | `tests/beats-r-refusals.test.cjs` |
| Certified boundary fit where glmmTMB reports "false convergence" (5 inputs). Modest: glmmTMB's b1 was within 1e-5 there | `tests/beats-r-tmb-convergence.test.cjs` |

Where it is **not** better: on interior fits glmmTMB agrees with the app and IND to about 1e-7 in b1 and its profile
CIs are within about 6e-4; the app is not more accurate there, only independent of R.

## What it does not do
- No study effects: arms of a study are independent given (b0, b1, rho), so the randomised within-study comparison
  is not used directly (the criticism in Felsch et al. 2022). Read it beside the binomial-normal GLMMs of
  `rare-events-glmm`.
- No separate rho per arm, no risk ratio or risk difference link (Kuss 2015 also gives these), no covariates.
- No prediction interval: the model has no between-study distribution of the log OR.
- The metafor CM.EL contrast was not run (BiasedUrn not installed on the node); UM.FS is recorded as a contrast.

## Tests
    node --test "beta-binomial-ma/tests/*.test.cjs"
Browser: `tests/playwright/beta-binomial-ma.spec.mjs` / `beta-binomial-ma.config.mjs` (chromium, firefox, webkit; port 8101).

## Regenerating the oracle
On a machine with R >= 4.6, aod, glmmTMB, metafor, metadat and jsonlite:

    cd beta-binomial-ma/tests
    Rscript --vanilla oracle.R fixtures/cases.json fixtures/oracle.json

R and package versions are written into the JSON (`meta`).
