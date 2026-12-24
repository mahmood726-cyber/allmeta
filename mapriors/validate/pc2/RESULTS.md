# mapriors vs RBesT 1.12.2 on pc2 (22 Dec 2026)

Oracle: R 4.6.0, RBesT 1.12.2, rstan 2.39.1 (Rtools45 on PATH), 4 chains, 2000 warmup, 20000 kept per chain, `set.seed(36)`.
Data: RBesT `AS`, `colitis`, `transplant`, `crohn` (sigma 88); priors tau ~ HalfNormal(1) / HalfNormal(sigma/2), beta ~ N(0, 2) / N(0, 88).
Files: `rbest_ref.R` (oracle), `rbest_ref.json`, `data.json`, `compare.js` (page engine vs oracle), `compare_out.txt`, `elir_check.R`.

## Result: 69 of 76 checks pass; the 7 failures are not page arithmetic errors
| Block | Checks | Pass | Notes |
|---|--:|--:|---|
| gMAP predictive mean, sd, 2.5/50/97.5 %, tau mean/median, beta mean (tolerance 4 MCSE) | 32 | 32 | deterministic quadrature agrees with MCMC on all four datasets |
| page's own mixture refit (80000 stratified draws) mean vs RBesT draws | 4 | 4 | |
| ESS on the page's refit mixture, within 10 % of RBesT | 16 | 12 | 4 Morita misses: transplant ratio 1.110 (map and robust), crohn 0.896 (map and robust) |
| ESS on RBesT's exact mixture handed to the page, tolerance 1e-4 | 24 | 21 | 3 ELIR misses, all explained below |

* **Moment and Morita ESS match RBesT to 1e-5 or better on an identical mixture (all 8 mixtures).** The 4 Morita misses above come from the mixture fit, not the ESS code: Morita ESS is steep in the mixture shape and the page fits 4 or 3 components to its own predictive, RBesT to MCMC draws.
* **ELIR: the page is right and RBesT's `ess(method="elir")` is off.** Independent tight-tolerance integrals (`elir_check.R`): colitis MAP 36.77074 (page 36.770736, RBesT 36.46955, 0.83 % low because one beta component sits at a = 1 + 1e-8 where `integrate()` under-resolves), crohn MAP 41.35159 (page 41.351592, RBesT 41.35694). The same boundary component explains colitis robust ELIR (page 26.929, RBesT 26.688).
* Open: the app's mixture fit can differ from RBesT's `automixfit` by about 10 % in Morita ESS on some sets (transplant, crohn). That is a documented mixture-approximation limit, not shown to be a defect.

New offline test: `mapriors/tests/rbest_ess_identical_mixture.test.js` (24 checks, plus a planted 1 % weight shift that must be caught).
