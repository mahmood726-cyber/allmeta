# Validation protocol: Bayesian three-level meta-analysis (`bayesian-multilevel-ma`)

Pre-registered before any comparison run. The commit that first adds this file is the pre-registration.
Later changes go in the "Amendments" section at the end (A1, A2, ...) with a reason and the checks they affect;
the original text below is not edited.

## 1. Model and app computation

y_ij ~ N(theta_ij, v_ij) with v_ij known; theta_ij = mu + u_i + w_ij; u_i ~ N(0, sigma_b^2) (between clusters, level 3);
w_ij ~ N(0, sigma_w^2) (within clusters, level 2). Konstantopoulos (2011, Res Synth Methods 2:61-76) three-level model,
the model of `metafor::rma.mv(yi, vi, random = ~ 1 | cluster/es_id)`.

Priors: mu ~ Normal(m0, s0^2) or flat; sigma_b and sigma_w each half-normal(scale), half-Cauchy(scale) or
half-Student-t(df, scale). Default: mu ~ N(0, 10^2); sigma_b, sigma_w ~ half-normal(0.5) each, following the
half-normal(0.5) choice that Roever et al. (2021, Res Synth Methods 12:448-474) suggest for log-ratio heterogeneity
(the default is scale-dependent and the page says so).

App computation: mu is integrated analytically (conditionally Gaussian given the two SDs); the joint posterior of
(sigma_b, sigma_w) is integrated by deterministic adaptive 2-D Gauss-Kronrod cubature on a compactified domain.
No Monte Carlo.

## 2. Reference software and versions

| Role | Package | Version | Node |
|---|---|---|---|
| Frequentist parity | metafor `rma.mv(..., method="REML")`, `predict()` | 5.2.1 (R 4.6.0) | desktop-iljmsi3 |
| Exact (deterministic) reference | independent R code: full-matrix Gaussian likelihood (Cholesky, no Sherman-Morrison), mu integrated in closed form from the full covariance, nested `stats::integrate` (rel.tol 1e-10) over the two SDs, quantiles by `uniroot` | R 4.6.0 base | desktop-iljmsi3 |
| Bayesian MC reference | brms `brm(yi | se(sqrt(vi)) ~ 1 + (1 | cluster/es_id))` with matching priors, rstan backend | brms 2.23.0, rstan 2.32.7, posterior 1.6.1 (R 4.5.2) | baseimage |

Versions are recorded in the oracle JSON files.

## 3. Corpus

Real (metadat):
- K: `dat.konstantopoulos2011` (56 SMDs, schools in 11 districts; cluster = district, es_id = school).
- A: `dat.assink2016` (100 SMDs in 17 studies; cluster = study, es_id = esid).
- B: `dat.bornmann2007` (66 log odds ratios, `escalc(measure="OR", ai=waward, n1i=wtotal, ci=maward, n2i=mtotal)`, cluster = study, es_id = obs).
- C: `dat.crede2010` (97 Fisher-z correlations, `escalc(measure="ZCOR", ri, ni)`, cluster = studyid, es_id = row number, since one sample can contribute several criteria).

Synthetic (generated in R with a fixed seed inside the oracle script and stored in the fixture):
- S1 within-SD zero: 30 effects in 10 clusters, true sigma_w = 0, sigma_b = 0.3, v_ij = 0.04.
- S2 small k: 6 effects in 3 clusters (2 each).
- S3 single cluster with 12 effects (refusal expected).
- S4 all singletons: 10 clusters, one effect each (refusal expected).
- S5 k = 2 (refusal expected).

Prior configurations:
- P1 (default): mu ~ N(0, 10^2); sigma_b, sigma_w ~ half-normal(0.5). Applied to K, A, B, C, S1, S2.
- P2: mu ~ N(0, 10^2); sigma_b, sigma_w ~ half-Cauchy(0.5). Applied to K, A.
- P3: mu ~ N(0, 1^2); sigma_b, sigma_w ~ half-Student-t(3, 1). Applied to K, A.
That is 10 Bayesian fits.

## 4. Quantities and tolerances

Part 1 (REML parity, 6 fits: K, A, B, C, S1, S2; 7 quantities each = 42 checks): mu, SE(mu), sigma_b^2, sigma_w^2,
REML logLik, and the lower and upper limits of metafor's default `predict()` interval. Metric |app - R| / max(1, |R|) <= 1e-4.

Part 2 (exact reference, 10 fits x 19 quantities = 190 checks): posterior mean, SD and 2.5/50/97.5% quantiles of mu;
posterior mean and 2.5/50/97.5% quantiles of sigma_b and of sigma_w; 2.5/97.5% quantiles of the posterior predictive
distribution of a new effect in a new cluster; 2.5/97.5% quantiles for a new effect in the first existing cluster;
posterior mean of the ICC sigma_b^2/(sigma_b^2+sigma_w^2) and of I^2_between (Cheung 2014 typical sampling variance).
Tolerance: |app - ref| <= 1e-5 * max(1, |ref|).

Part 3 (brms long run, same 10 fits x 19 quantities = 190 checks): for each quantity, |app - brms| <= 4 x MCSE + 1e-6,
MCSE from `posterior::mcse_mean` / `mcse_quantile` (SD of mu: `mcse_sd`), computed on the draws of the parameter or of
the derived quantity (predictive draws use one standard-normal draw per posterior draw per level). Long run:
4 chains, iter = 12000, warmup = 2000 (40,000 draws), adapt_delta = 0.95, fixed seed.
Gate before comparing: Rhat <= 1.01, bulk-ESS and tail-ESS >= 400 for b_Intercept and both SDs, and zero divergent
transitions. A fit failing the gate is rerun once with iter = 24000 and adapt_delta = 0.99; if it still fails the gate,
its 19 checks are classed "not evaluable (R limitation)" and reported as such, not as passes.

Part 4 (refusals, 3 checks): S3, S4, S5 must return ok = false with a stated reason and no estimates.

Total pre-registered checks: 42 + 190 + 190 + 3 = 425.

## 5. Failure classes

- App defect: the app disagrees with a reference that is right (Parts 1-3) or fails to refuse (Part 4).
- R limitation: the reference fails, does not converge, or fails the MCMC gate.
- Specification ambiguity: the app and the reference compute different well-defined quantities (e.g. a prior
  parameterisation that differs); resolved by amendment, never by silently changing a tolerance.

## 6. Planted defects (planted-defects.test.cjs)

Applied in memory to `shared/bayesian-multilevel-ma.js` source; each must make at least one fixture comparison fail:
1. Drop the log(denom) term of the block log-determinant (wrong likelihood).
2. Omit the Jacobian of the compactifying map s = c u / (1 - u).
3. Leave out sigma_w^2 in the predictive variance for a new effect in an existing cluster.
4. Use the normal quantile instead of t(k-1) in the REML-panel prediction interval.
5. Use sigma_b instead of sigma_b^2 in the Sherman-Morrison denominator.
6. Use scale^2 in place of scale in the half-Cauchy prior density.
Report detected / planted.

## 7. What counts as "beats R"

A claim is made only if a `tests/beats-r-*.test.cjs` shows it on committed fixture data. Candidate claims (each is
dropped, and the PR says so, if the data do not show it):
- R1 No Monte Carlo error: the app agrees with the exact reference to 1e-5 while brms at default settings
  (4 chains x 1000 post-warmup draws), over 5 seeds on K and A, shows a run-to-run spread in the 2.5% quantile of
  sigma_b at least 100 times the app's error against the exact reference.
- R2 Divergences: if brms at default settings emits divergent transitions on any corpus fit where the app's result
  agrees with the exact reference. Claimed only if observed.
- R3 Prediction interval: metafor's default `predict()` for `rma.mv` uses the normal quantile; on S1 (or any fit where
  both variance components are estimated at or near 0) its PI is (nearly) identical to the CI. The app's REML panel uses
  t(k-1) and its Bayesian predictive interval propagates the SD uncertainty; both are wider than the CI.
- R4 Boundary estimates: where REML returns a variance component of exactly 0 (expected on S1), the app reports
  an informative posterior (95% upper limit > 0) instead of a point at the boundary.
- R5 Unidentified levels: on S3 (single cluster) brms returns a posterior for sigma_b that is its prior (quantiles within
  4 MCSE of the half-normal(0.5) quantiles) without a warning; the app refuses with a reason.

## Amendments

### A1 (4 Dec 2026, before any Part 1-3 comparison was scored)
Reason: brms 2.23.0 is installed on baseimage but cannot compile any Stan model there: there is no C++ toolchain
(Rtools absent; `make` not found) and the node has 1.2 GB of free disk, too little for Rtools. No node has rstan/brms
plus a toolchain, and the brief forbids installing system software. A smoke run of `tests/brms-oracle.R` failed at
compilation (log kept in the PR description). Changes:
1. Part 3 Monte Carlo reference: MCMCglmm 2.36 (CRAN binary, user library on desktop-iljmsi3, R 4.6.0; posterior 1.8.0
   for Rhat/ESS/MCSE) replaces brms. MCMCglmm is a Gibbs sampler (no divergences exist, so candidate claim R2 is dropped).
   Model: `MCMCglmm(y ~ 1, random = ~ cluster + esrow, mev = v)`, residual variance fixed at 1e-8.
2. MCMCglmm cannot express a half-normal prior. Its parameter-expanded prior (V = 1, nu, alpha.mu = 0, alpha.V = A^2)
   should put a half-t(nu, A) prior on each SD (Gelman 2006), but a prior-only diagnostic run (sampling variances 1e6,
   200,000 iterations) gave SD quartiles 0.87 / 1.48 / 3.03 for nu = 1, A = 0.5, against 0.21 / 0.50 / 1.21 for
   half-Cauchy(0.5). The correspondence could not be confirmed, so P2 and P3 cannot be matched in MCMCglmm. Its plain
   inverse-Wishart prior on a single variance is inverse-gamma(nu/2, nu V/2); a prior-only run with V = 0.025, nu = 4 gave
   SD quartiles 0.1362 / 0.1720 / 0.2273 against 0.1363 / 0.1726 / 0.2281 for inverse-gamma(2, 0.05), so it matches.
   The app therefore gains an inverse-gamma(shape, scale) prior option on each variance, and a new configuration
   P4: mu ~ N(0, 10^2); sigma_b^2, sigma_w^2 ~ inverse-gamma(2, 0.05) each, applied to K, A, B, C.
3. Part 3 becomes: 4 fits (K, A, B, C under P4) x 19 quantities = 76 checks, same tolerance (4 x MCSE + 1e-6) and gate
   (Rhat <= 1.01, bulk/tail ESS >= 400 for mu and both SDs). Long run: 4 chains (seeds 1-4), nitt 1,010,000, burnin
   10,000, thin 25 (160,000 draws). MCMCglmm P2/P3 runs are recorded in the fixture but not scored (reference prior not
   verified: specification ambiguity). P1 fits have no Monte Carlo reference (R limitation) and are scored in Part 2 only.
4. Part 2 adds P4 on K, A, B, C: 14 fits x 19 = 266 checks. The exact reference integrates with `cubature::hcubature`
   (Genz-Malik, tol 1e-9 per component) instead of nested `stats::integrate`, because the 19 quantities need a
   vector-valued integrand; quantiles use safeguarded Newton on the reference's own CDF from a moment-matched start.
   A smoke run of this script on S2_P1 was made before this amendment to confirm that it runs; its values are
   superseded by the full run.
5. Part 1 is unchanged (42 checks). Part 4 unchanged (3 checks). New total: 42 + 266 + 76 + 3 = 387.
6. R1 is evaluated with MCMCglmm at its defaults (nitt 13000, burnin 3000, thin 10: 1000 draws, one chain), 5 seeds,
   on K and A under P4. R5 is evaluated with MCMCglmm on S3 under P4: its 2.5% and 50% quantiles of sigma_b are compared
   with the inverse-gamma(2, 0.05) prior quantiles of the SD (within 4 MCSE), and any warning it raises is recorded.

### A2 (4 Dec 2026, before Parts 1-3 were scored)
Reason: R3 as written relied on S1 having both variance components at 0; S1 has only sigma_w^2 at 0 (REML
sigma_b^2 = 0.134), so the "PI equals CI" form of R3 cannot be shown on this corpus. Replacement, plus one supplementary
parity block:
1. Supplementary parity (12 checks, reported separately from the 387): the app's REML-panel t(k-1) prediction interval
   against `predict()` of `rma.mv(..., method = "REML", test = "t")` (metafor 5.2.1, which uses k - 1 df), lower and
   upper limit, K, A, B, C, S1, S2; tolerance 1e-4 as in Part 1. Script `tests/t-pi-oracle.R` (seconds; run on pc2).
2. R3 is restated as a coverage claim: 400 replicates (seed 20261205, JS mulberry32 + Box-Muller) of a design with
   4 clusters x 3 effects, mu = 0, sigma_b = 0.3, sigma_w = 0.2, v = 0.04; target = a new effect in a new cluster drawn
   from N(0, sigma_b^2 + sigma_w^2). Intervals: metafor's default `predict()` formula mu +/- 1.96 sqrt(sigma_b^2 +
   sigma_w^2 + SE^2) computed from the app's REML fit (parity with rma.mv shown in Part 1), the app's t(k-1) REML
   interval, and the app's Bayesian predictive interval with default priors. R3 is claimed only if the Wilson 95% upper
   limit of the z-interval coverage is below 0.95 and the Wilson 95% interval of the Bayesian coverage contains 0.95.

### A3 (4 Dec 2026, before Part 2 was scored)
Reason: runtime. The `hcubature` version of the exact reference (A1.4) needed more than 25 minutes for the first real
fit (K_P1) without finishing, against an estimated 14-fit total far beyond the deadline, and an earlier attempt stopped
on a divergent Newton step. Change: the exact reference evaluates the full-matrix posterior on a fixed tensor
Gauss-Legendre panel rule over the compactified square (32 panels x 16 nodes per dimension; Golub-Welsch nodes), with
mixture quantiles by bisection on the exact normal-mixture CDF and SD quantiles by bisection on the marginal CDF
(integrated inside the cut panel through its Legendre expansion). The same rule at 24 x 12 is evaluated as well and
|fine - coarse| is recorded per quantity as `grid_error`. Independence from the app is unchanged in the likelihood
(full multivariate normal via Cholesky, generic Gaussian conditioning) and differs in the integration rule (fixed
Gauss-Legendre panels versus adaptive Gauss-Kronrod). Quantities, fits and the 1e-5 tolerance of Part 2 are unchanged.
A two-fit smoke run (S2_P1, K_P1) was made to check runtime before this amendment; it is superseded by the full run.
