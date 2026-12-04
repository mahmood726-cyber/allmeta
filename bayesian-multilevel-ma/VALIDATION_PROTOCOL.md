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
