# Multivariate outcomes meta-analysis (`multivariate-outcomes`)

Random-effects multivariate meta-analysis of p >= 2 correlated outcomes (p >= 3 is what this app adds to the
bivariate `multivariate-ma` app), in the browser. Engine: `shared/multivariate-outcomes.js` (UMD; also loads with
`require()`); it needs `shared/stats-qt.js`.

## Method

    y_i (outcomes reported by study i) ~ N( A_i mu , S_i + A_i Sigma A_i' )

- S_i: within-study covariance of the outcomes the study reports, from the variances and within-study correlations.
- Studies may report any subset of outcomes (A_i selects them); the likelihood uses only the observed sub-vector.
- Sigma: unstructured between-study covariance, Sigma = L L' with L lower triangular and unconstrained, so every
  candidate is positive semi-definite and a rank-deficient (boundary) estimate can be reached and reported.
- REML (default) or ML; BFGS with the analytic gradient from several starts, then a damped Newton polish.
  Log-likelihoods use metafor's constants, so they can be compared with `logLik(rma.mv(...))` directly.
- Per outcome: pooled effect, SE, z CI (as rma.mv and mvmeta), between-study SD, the prediction interval
  mu_j +/- qt(0.975, k_j - 1) sqrt(tau_j^2 + SE_j^2) with k_j the number of studies reporting outcome j, and the
  borrowing-of-strength statistic BoS_j = 100 (1 - Var_mv / Var_uv), Var_uv = 1 / sum 1/(S_i,jj + Sigma_jj)
  (Jackson et al. 2017, eq. 5, both variances using the multivariate Sigma).
- Between-study correlations; "not identified" when no study reports both outcomes or a between-study SD is ~0.
- Unknown within-study correlations: (a) a common value fills the missing ones; (b) the Riley, Thompson & Abrams
  (2008) overall-correlation model, extended here to p outcomes (Cov = R_jl sqrt((s_ij^2 + psi_j^2)(s_il^2 + psi_l^2)),
  R a correlation matrix, REML); (c) a sensitivity table over a range of common within-study correlations.
- Refusals with a reason: fewer than 2 outcomes; an outcome reported by fewer than 2 studies; a study whose
  within-study covariance is missing an entry or is not positive definite; non-finite input. A refused fit clears
  the previous results on the page.

References: Jackson D, Riley R, White IR. Multivariate meta-analysis: potential and promise. Stat Med 2011;30:2481-2498.
Jackson D, White IR, Price M, Copas J, Riley RD. Borrowing of strength and study weights in multivariate and network
meta-analysis. Stat Methods Med Res 2017;26:2853-2868 (read in full, PMC4964944). Riley RD, Thompson JR, Abrams KR.
An alternative model for bivariate random-effects meta-analysis when the within-study correlations are unknown.
Biostatistics 2008;9:172-186 (full text not fetched; the model was taken from the abstract and checked against the
source of metamisc 0.4.0 `rileyES` / `negfullloglikRiley`).

## Validation

Pre-registered protocol: `VALIDATION_PROTOCOL.md` (commit 9af9b844; amendments A1-A6). Oracle: `tests/oracle.R`
(R 4.6.0, metafor 5.2.1, mvmeta 1.0.3, metadat 1.6.0, metamisc 0.4.0) writes `tests/fixtures/oracle.json`;
`node multivariate-outcomes/tests/report.cjs` writes every check to `tests/fixtures/comparison-results.json`.

| Group | Pass / scored | Not scored |
|---|---|---|
| Corpus vs metafor (C1-C6 x REML/ML: mu, SE, tau, CI, PI, BoS, rho, logLik) | 410 / 410 | 0 |
| Corpus vs mvmeta (mu, SE, tau, rho; logLik for ML) | 194 / 194 | 0 |
| Edge cases vs metafor (E1, E2, E4 identified parts) | 56 / 56 | 1 (E4 rho o1-o3, not identified) |
| Edge-case design checks (E3 refusal, E4 not identified, E4 PSD) | 3 / 3 | 0 |
| Sensitivity grid vs metafor (C4, rho in {0, .3, .6, .9}) | 32 / 32 | 0 |
| Riley mode vs metamisc::riley (C5, C1 b1/b2) | 10 / 14 | 4 SE checks fail: specification ambiguity (A3) |

Corpus: C1 mvmeta `hsls` (p = 3), C2/C3 metadat `dat.craft2003` (p = 6 and 3), C4 `dat.ishak2007` (p = 4, studies
report subsets), C5 `dat.berkey1998` (p = 2), C6 `hsls` with documented deletions.

Planted defects (`tests/planted-defects.test.cjs`): 6 / 6 detected (z for t in the PI, df = k_j, REML term dropped,
within-study covariance sign flip, complete-case deletion, BoS without the between-study variance).

## Where it is better than R (each with a test)

| Claim | Test |
|---|---|
| Per-outcome t(k_j - 1) prediction intervals; mvmeta gives none, metafor's default `predict()` gives none for `struct = "UN"` and a z-based one when `tau2.levels` is named | `tests/beats-r-prediction-interval.test.cjs` |
| Borrowing-of-strength per outcome (no such function in metafor or mvmeta) | `tests/beats-r-bos.test.cjs` |
| Outcome reported by one study is refused with a reason; metafor fixes its tau2 to 0 and reports an effect, mvmeta reports a between-study SD | `tests/beats-r-refusal.test.cjs` |
| Two outcomes never reported together: metafor returns a between-study covariance with a negative eigenvalue, mvmeta stops with an error; the app returns a PSD Sigma, labels the correlation "not identified" and matches metafor on the identified parts | `tests/beats-r-not-identified.test.cjs` |

## Where it is not better

- On rank-deficient (boundary) between-study covariances with every pair co-reported (C1, E1, E2) metafor and mvmeta
  reach the same optimum as the app; no advantage is claimed there.
- No profile-likelihood CIs for between-study correlations (metafor's `confint()` offers profile CIs for some
  rma.mv parameters; not compared).
- No meta-regression (moderators), no multi-arm network structure, no alternative between-study structures (CS, AR).
- CIs for pooled effects are z-based, as in rma.mv and mvmeta defaults (no Knapp-Hartung type adjustment).
- Riley-mode SEs are GLS SEs at the estimate; metamisc reports SEs from its joint Hessian (Amendment A3); the Riley
  mode for p > 2 has no R reference.
- Between-study correlations are poorly estimated with few studies; the page shows the rank and warnings but no
  interval for them.

## Run the tests

    node --test "multivariate-outcomes/tests/*.test.cjs"

Browser: `tests/playwright/multivariate-outcomes.spec.mjs` with `multivariate-outcomes.config.mjs` (port 8108).

## Regenerate the oracle

    Rscript --vanilla multivariate-outcomes/tests/oracle.R multivariate-outcomes/tests/fixtures/oracle.json

Needs metafor, mvmeta, metadat, jsonlite, Matrix and (for the Riley comparison) metamisc.
