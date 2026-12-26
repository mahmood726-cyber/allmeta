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
- 95% profile-likelihood CIs for every between-study SD and every identified between-study correlation (REML or ML,
  matching the fit): a bound is where 2 (l(hat) - max l | parameter fixed) = qchisq(0.95, 1) = 3.841, with every other
  between-study parameter re-optimised at each value. The parameter is fixed through a constrained Cholesky factor
  (tau_j = t: first row (t, 0, ...); rho_jl = r: first rows (a), (b r, b sqrt(1 - r^2)) after permuting the outcomes),
  so the re-optimisation covers the whole positive semi-definite cone, boundary included. Bounds by Brent root-finding.
  A limit (SD 0, correlation -1 or +1) that stays inside the cut-off is reported as a boundary, with the deviance at
  the limit, not as a root. Not-identified correlations get no interval and the reason.
- Unknown within-study correlations: (a) a common value fills the missing ones; (b) the Riley, Thompson & Abrams
  (2008) overall-correlation model, extended here to p outcomes (Cov = R_jl sqrt((s_ij^2 + psi_j^2)(s_il^2 + psi_l^2)),
  R a correlation matrix, REML); (c) a sensitivity table over a range of common within-study correlations.
- Refusals with a reason: fewer than 2 outcomes; an outcome reported by fewer than 2 studies; a study whose
  within-study covariance is missing an entry or is not positive definite; non-finite input; two outcomes with the
  same name; a value with a redundant leading zero such as `01` (what a decimal comma leaves: `0,01` splits into `0`
  and `01`). Data with no decimal point anywhere carry a note asking to check for decimal commas. A refused fit clears
  the previous results on the page.
- The p-value of a pooled effect is the two-sided normal tail 2 pnorm(-|z|) computed as the tail itself, so it stays
  correct for large |z| (`hub/shared/tests/unit/multivariate-outcomes-breaktest-1148.test.mjs`).

References: Jackson D, Riley R, White IR. Multivariate meta-analysis: potential and promise. Stat Med 2011;30:2481-2498.
Jackson D, White IR, Price M, Copas J, Riley RD. Borrowing of strength and study weights in multivariate and network
meta-analysis. Stat Methods Med Res 2017;26:2853-2868 (read in full, PMC4964944). Riley RD, Thompson JR, Abrams KR.
An alternative model for bivariate random-effects meta-analysis when the within-study correlations are unknown.
Biostatistics 2008;9:172-186 (full text not fetched; the model was taken from the abstract and checked against the
source of metamisc 0.4.0 `rileyES` / `negfullloglikRiley`).

## Validation

Pre-registered protocol: `VALIDATION_PROTOCOL.md` (commit 9af9b844; amendments A1-A6; A7, the profile CIs,
pre-registered in commit b4fc979c before any profile comparison). Oracle: `tests/oracle.R`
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

### Profile-likelihood CIs (Amendment A7)

Oracle: `tests/oracle-profile.R` (node desktop-iljmsi3, R 4.6.0, metafor 5.2.1) writes `tests/fixtures/oracle-profile.json`:
metafor `confint(rma.mv(struct = "UN"), tau2 = j / rho = m, control = list(tol = 1e-10))` and an independent profile
written directly in R (own likelihood, constrained Cholesky parameterisation, `optim` + `uniroot`).
`node multivariate-outcomes/tests/report-profile.cjs` writes every check to `tests/fixtures/profile-comparison-results.json`.

15 fits compared: C1-C6 x REML/ML and E1, E2, E4 (REML). A check is one bound (lower or upper) of one tau_j or one
identified rho_jl.

| Group | Pass / scored | Not scored | Failures by class |
|---|---|---|---|
| Corpus vs independent R profile | 208 / 208 | 0 | - |
| Corpus vs metafor `confint()` | 105 / 114 | 94 (metafor bound marked "<" / ">" because its search range shrank, or no bound with a convergence warning) | 9 R limitation |
| Edge cases vs independent R profile | 34 / 34 | 0 | - |
| Edge cases vs metafor `confint()` | 28 / 31 | 3 | 3 R limitation |
| Design: not-identified correlation (E4 o1-o3) gets no CI and a reason | 1 / 1 | 0 | - |

Every one of the 12 app-vs-metafor disagreements was classed by the pre-registered arbiter
(`tests/fixtures/profile-arbiter.json`): the independent profile deviance is 3.8415 (within 3e-8) at the app's bound and between 0.0006 and 9.52 at metafor's bound, never within 0.01
of 3.841. No app defect was found; no disagreement with the independent profile.

Planted defects for the profile (`tests/planted-defects-profile.test.cjs`, run on C1, C3, C5, C6, E1, E2, E4 and
counted against the independent profile and the design checks): 4 / 4 detected (cut-off 1.96 instead of 3.841;
nuisance parameters held at the estimate instead of re-optimised; ML profile under a REML label; 3.841 applied to the
log-likelihood instead of the deviance).

## Where it is better than R (each with a test)

| Claim | Test |
|---|---|
| Per-outcome t(k_j - 1) prediction intervals; mvmeta gives none, metafor's default `predict()` gives none for `struct = "UN"` and a z-based one when `tau2.levels` is named | `tests/beats-r-prediction-interval.test.cjs` |
| Borrowing-of-strength per outcome (no such function in metafor or mvmeta) | `tests/beats-r-bos.test.cjs` |
| Outcome reported by one study is refused with a reason; metafor fixes its tau2 to 0 and reports an effect, mvmeta reports a between-study SD | `tests/beats-r-refusal.test.cjs` |
| Two outcomes never reported together: metafor returns a between-study covariance with a negative eigenvalue, mvmeta stops with an error; the app returns a PSD Sigma, labels the correlation "not identified" and matches metafor on the identified parts | `tests/beats-r-not-identified.test.cjs` |
| Profile CIs: where metafor `confint()` returns no bound (convergence warning), the app returns the bound the independent R profile gives | `tests/beats-r-profile-metafor-failures.test.cjs` |
| Profile CIs: at every bound where the app and metafor disagree beyond tolerance, the independent R profile deviance is 3.8415 at the app's bound and between 0.0006 and 9.52 at metafor's (12 bounds on C1, C2, C3, C4, E1). At 3 bounds metafor's interval is narrower (C1/ML tau[2].ub, C4/REML rho[0,1].ub, rho[1,3].lb): its re-optimisation stopped short of the constrained maximum. At the other 9 it is wider: metafor re-optimises over correlation matrices that are not positive semi-definite (at E1 rho[1,2] = -0.468 and C3/ML rho[0,2] = 0.353 its fitted G has a negative eigenvalue, -0.021 and -1.5e-4), so it reaches likelihoods no valid G gives | `tests/beats-r-profile-metafor-failures.test.cjs` |
| Profile CIs that reach a limit are flagged as boundaries with the deviance at the limit; metafor returns 0 / -1 / +1 as unflagged numbers | `tests/beats-r-profile-boundary.test.cjs` |

## Where it is not better

- On rank-deficient (boundary) between-study covariances with every pair co-reported (C1, E1, E2) metafor and mvmeta
  reach the same optimum as the app; no advantage is claimed there.
- Profile-likelihood CIs are for the between-study SDs and correlations only; the pooled effects keep z-based Wald CIs.
- A not-identified correlation (two outcomes never reported together, E4) gets no interval; metafor does not return
  numbers there either (it stops: "Specified 'rho' component was fixed"), so no advantage is claimed.
- The profile is slow for many outcomes: on C2 (p = 6, 21 components) it takes about 20 s in node; the page computes it
  after showing the fit.
- No meta-regression (moderators), no multi-arm network structure, no alternative between-study structures (CS, AR).
- CIs for pooled effects are z-based, as in rma.mv and mvmeta defaults (no Knapp-Hartung type adjustment).
- Riley-mode SEs are GLS SEs at the estimate; metamisc reports SEs from its joint Hessian (Amendment A3); the Riley
  mode for p > 2 has no R reference.
- Between-study correlations are poorly estimated with few studies; most of their profile CIs reach -1 or +1.

## Run the tests

    node --test "multivariate-outcomes/tests/*.test.cjs"

Browser: `tests/playwright/multivariate-outcomes.spec.mjs` with `multivariate-outcomes.config.mjs` (port 8108).

## Regenerate the oracle

    Rscript --vanilla multivariate-outcomes/tests/oracle.R multivariate-outcomes/tests/fixtures/oracle.json
    Rscript --vanilla multivariate-outcomes/tests/oracle-profile.R multivariate-outcomes/tests/fixtures/oracle.json multivariate-outcomes/tests/fixtures/oracle-profile.json

The profile oracle takes 25-45 minutes per method for C2 and C4 (metafor `confint()` refits rma.mv at every step);
`MVO_ONLY=C1,C3` limits it to the named datasets, and `MVO_ARBITER=<items.json>` evaluates the independent profile
deviance at given values (the A7 arbiter; `tests/fixtures/profile-arbiter.json`).

Needs metafor, mvmeta, metadat, jsonlite, Matrix and (for the Riley comparison) metamisc.
