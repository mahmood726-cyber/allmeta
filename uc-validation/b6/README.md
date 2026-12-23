# B6 (Bayesian pages): R validation of the use case

Lane uc-b6, 23 Dec 2026. Page code: allmeta main d9eead9c9 (worktree off origin/main). Page runs were made headlessly
(Chrome via Playwright, local static server) with the use-case inputs (`drive_pages.py`, `drive_map.py`); the page text and
each page's own exported R script are in `out/`. R 4.6.0; metafor 5.2.1, bayesmeta 3.5, rjags 5.6 / JAGS, coda 0.19.4.1, RBesT 1.12.2, RoBMA 5.0.0.

Data: `metadat::dat.normand1999`, nine trials; SMD and MD versions exactly as in the use-case Extended Data.

## Scripts (run from this folder; outputs in `out/`)
| Script | What it compares |
|---|---|
| `drive_pages.py`, `drive_map.py` | drive bma-tau-priors, bayesian-ma (conjugate and Full Bayesian panel), bayesian-mcmc (4 runs), robma, mapriors; save page text and exported R |
| `b6_bayesmeta_checks.R` | bayesian-ma Full Bayesian panel (SMD, MD) and bma-tau-priors against bayesmeta 3.5; conjugate plug-in against metafor + bayesmeta |
| `b6_mcmc_checks.R` | bayesian-mcmc runs against bayesmeta exact posterior and an independent JAGS sampler (Rhat, ESS gate) |
| `b6_robma_checks.R` | robma against an independent four-model integration (not a package) and RoBMA 5.0.0 with `prior_bias = NULL` |
| `b6_rbest_checks.R`, `b6_rbest_morita_followup.R` | mapriors against RBesT gMAP on RBesT::AS, five seeds; Morita/ELIR vs number of mixture components |
| `out/*_exported.R` + `*_exported_run.txt` | each page's own "Download R script", run unchanged in R 4.6.0 |

## Results (page value | R value; tolerance stated per row)
Tolerances: page-vs-R rounding of displayed digits for deterministic quantities; bayesmeta is a grid method so 0.2% of the effect scale
(run with delta 0.0005, epsilon 1e-5; the default grid differs by about 1e-3 on mu SD); MCMC 4 Monte Carlo SEs.

| Claim | R package | Page | R | Agree |
|---|---|---|---|---|
| bma-tau-priors BMA mean / SE / CrI (SMD) | page's exported base-R script | -0.5365 / 0.3432 / [-1.2261, 0.1432] | identical to 1e-14 | MATCH 30/30 |
| same, six prior weights | bayesmeta 3.5 (marginal likelihood of tau) | 0.1597 0.2768 0.1612 0.1893 0.0917 0.1213 | same to 1e-13 | yes |
| same, BMA mean / SE / CrI | bayesmeta 3.5 mixture | -0.536476 / 0.343163 / [-1.2261, 0.1432] | -0.536475 / 0.343169 / [-1.22616, 0.14328] | yes (max diff 6e-5) |
| Full Bayesian panel SMD (HN(1), flat): tau mean, mu mean, SD, CrI, predictive SD | bayesmeta 3.5 | 0.96309, -0.537008, 0.343795, [-1.2286, 0.145612], 1.05587 | 0.96309, -0.537006, 0.343811, [-1.22866, 0.145664], 1.05592 | yes (max diff 6e-5) |
| Full Bayesian panel MD (HN(10), flat) | bayesmeta 3.5 | mu -14.7281, SD 7.49562, CrI [-29.7692, -0.0160815], pred SD 22.9475 | -14.7281, 7.49608, [-29.7705, -0.015156], 22.949 | yes (max diff 1.5e-3, 0.01%) |
| Conjugate plug-in SMD (PM, N(0,1)) | metafor 5.2.1 + closed form (page's exported script) | tau2 0.7943, mean -0.490, CrI [-1.069, 0.089], P(<0) 0.951 | 0.794330, -0.490272, [-1.06940, 0.08886], 0.951466 | MATCH 7/7, diff 1e-16 |
| Conjugate plug-in MD (PM, N(0,40^2)) | metafor 5.2.1 | 728.2511, -14.382, [-31.981, 3.216], 0.945 | 728.251129, -14.382484, [-31.98123, 3.21626], 0.945397 | MATCH 7/7; also agrees with bayesmeta cond.moment within 5e-4 |
| bayesian-mcmc, four runs, mu mean (exact -0.53701) | bayesmeta 3.5 exact | -0.534, -0.539, -0.530, -0.535 | -0.53701 | within 2.72 MCSE (run 3), others <1.2 |
| same, tau mean (exact 0.96309) | bayesmeta 3.5 exact | 0.961, 0.964, 0.955, 0.956 | 0.96309 | within 1.50 MCSE |
| bayesian-mcmc, each run's own exported script (replays that run's seeded chain in R; code parity, not independent sampling) | R 4.6.0 base R | 16 quantities per run | agree to 1e-11 or better | MATCH 16/16 for all four runs |
| sampler convergence | page diagnostics | Rhat <= 1.002, ESS 15,572 to 17,700 (mu), 1,667 to 2,606 (tau) | JAGS 4 x 100,000: Rhat 1.0002, ESS 349,704 (mu), 129,339 (tau); matches exact within 3.2 JAGS MCSE | gate passed (Rhat<1.01, ESS>400) |
| robma effect inclusion BF | independent R implementation, not a package | 1.14 | 1.1390 | yes |
| robma P(effect), model-averaged effect, heterogeneity BF | independent R implementation | 0.532, -0.2566, 8.624e19 | 0.5325, -0.256628, 8.6243e19 | yes |
| robma, same four models | RoBMA 5.0.0 (JAGS), `prior_bias = NULL`, seeds 1 to 3 | BF 1.14, mean -0.2566 | BF 1.132, 1.145, 1.133; mean -0.256, -0.257, -0.256 | yes (MCMC error 1.5%) |
| robma heterogeneity BF | RoBMA 5.0.0 | 8.624e19 (exact) | ">39999" (MCMC cannot resolve) | not comparable beyond direction |
| MAP page vs RBesT::AS: MAP mean, SD | RBesT 1.12.2 gMAP, 5 seeds, Rhat<1.01, n_eff>400 | 0.2585, 0.0872 | 0.2580 to 0.2593, 0.0869 to 0.0886 | yes (inside seed range) |
| robust mean, robust moment ESS | RBesT | 0.3068, 5.63 | 0.3064 to 0.3074, 5.61 to 5.63 | yes |
| MAP 95% interval | RBesT | [0.1085, 0.4817] | [0.112 to 0.113, 0.468 to 0.475] | DIFFERS by 0.004 and 0.007 (about 3 to 4%) |
| Morita ESS (robust / MAP) | RBesT automixfit (4 components) | 47.05 / 55.28 | 74 to 80 / 87 to 93 | DISAGREE; with a 2-component refit RBesT gives 48.29 / 56.72, so the gap follows the mixture shape |
| ELIR ESS (robust / MAP) | RBesT automixfit | 24.19 / 34.69 | 25.5 to 26.5 / 36.4 to 37.7 (2-component refit: 24.67 / 35.35) | small gap, same cause |

## Not validated
- Full RoBMA with publication-bias models on this data set: `out/robma_exported_run.txt` (the page's own script; the page does not model bias, so no agreement with the page is claimed; see the section below).
- bayesian-ma conjugate page, MD and SMD: no JAGS/Stan comparison (the conjugate output is closed form).
- Reverse-bayes page: not in B6 text; not touched here.

## Full RoBMA (with bias models), page's own exported script, RoBMA 5.0.0, seed 1, this data set
Inclusion BF effect 0.752 (P(effect) 0.429), heterogeneity BF >14,999 (P = 1.000), publication bias BF 1.072, mu mean -0.164 (95% -0.921 to 0.239); max R-hat 1.005 (omega), min ESS 6,252.
The page's four-model result (BF 1.14, P 0.532) is not comparable: the page has no bias models. With bias models the weak evidence for an effect goes the other way (BF < 1).

## Defect of mine, kept for the record
`b6_bayesmeta_checks.R` first computed the bma-tau-priors weights with a hand-built list of break points that gave the uniform(5) prior half its evidence
(weights disagreed, e.g. uniform 0.065 vs 0.121). The page and its exported script were right (checked against a plain-R integral: evidence ratio 2.283 for
half-normal(1) vs uniform(5), the page's ratio). The integration was replaced by a direct `integrate` over [0, 5] or [0, Inf); that output is `out/b6_bayesmeta_checks_partC_output.txt`.
The first (buggy-C) log is kept as `out/b6_bayesmeta_checks_output_v1_AB_and_buggyC.txt`; parts A and B in it are valid.
