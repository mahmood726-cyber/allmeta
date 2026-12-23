# Protocol, fixed before the full run (2026-12-23)

Question: when M studies are truly unpublished and M is given to the method, how often does the true publication bias
exceed the stated worst case?

Comparators: `metasens::orbbound(metagen(TE, seTE), k.suspect = M)` (Copas-Jackson bound, default tau = REML) against
the page's `anySelect` and `corrected` bounds from the same studies, same tau^2 (REML from the metagen object).

Scenarios: the eight experiments of Hu et al. 2025 (arXiv:2508.17716, sections 5 and Web Appendix C): S = 25 studies,
log(se) ~ N(0, 0.5) (0.5 read as the SD), y ~ N(mu, tau^2 + se^2).
Copas-Heckman (mu, tau, rho, gamma1): H1 (1.5, 2.5, 0.8, 0.2), H2 (1, 1, 0.2, 2), H3 (1, 0.5, 0.2, 2), H4 (1, 0.3, 0.2, 1).
Probit on t = y/se (mu, tau, beta): P1 (1.5, 2.5, 4), P2 (1, 1, 2), P3 (1, 0.5, 2), P4 (1, 0.3, 1).
The intercept is solved in each data set so that the mean publication probability is p; p = 0.9, 0.7, 0.5, 0.3.
500 data sets per cell (16,000), seed 20261223, run in Node with the page's metasens-checked port
of orbbound(); metasens itself is run on a subset generated in R (sim.R, 10 per cell), because the shared
PC needed minutes per cell in R. This change was made before any result was looked at. Data sets with fewer than 3 published studies are skipped and counted.
M = 25 - N, the realised number.

Primary metric: % of data sets with |estimate(published) - estimate(all 25)| > bound (the paper's metric; both estimates
are metagen's REML random-effects estimates). Lower is better; a bound should hold in at least 95%.
Secondary: median width relative to orbbound; coverage of the true mu by [estimate -+ (bound + 1.96 se)].
Verdict "beats" only if the primary rate is lower than orbbound's by more than 2 MCSE overall AND in no scenario group
(H, P) worse; the extra width is always reported beside it. MCSE of a rate = sqrt(r(1-r)/n).
