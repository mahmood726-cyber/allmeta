# Validation protocol: multivariate-outcomes (pre-registered)

Written and committed before any comparison between this app's engine (`shared/multivariate-outcomes.js`) and R.
The commit that adds this file is the pre-registration. Later changes go in the "Amendments" section at the end
(A1, A2, ...), each with its reason and the checks it affects; the original text is not edited.

## 1. What is validated

A random-effects multivariate meta-analysis of p >= 2 correlated outcomes (p >= 3 is the new capability):

    y_i (observed sub-vector of study i) ~ N( A_i mu , S_i + A_i Sigma A_i' )

with S_i the known within-study covariance of the observed outcomes, A_i the rows of the p x p identity for the
outcomes study i reports (studies may report a subset), mu the p pooled effects and Sigma an unstructured p x p
between-study covariance, parameterised as Sigma = L L' (L lower triangular, unconstrained real entries), so that
every candidate Sigma is positive semi-definite by construction and the boundary (rank-deficient Sigma) is
reachable. Estimation by REML (default) or ML. Methods: Jackson, Riley & White 2011 (Stat Med 30:2481-2498);
borrowing of strength per Jackson, White, Price, Copas & Riley 2017 (Stat Methods Med Res 26:2853-2868), equation 5
(both variances use the multivariate Sigma-hat); unknown within-study correlations per Riley, Thompson & Abrams
2008 (Biostatistics 9:172-186) overall-correlation model, and a user-supplied within-study correlation range.

## 2. References (R)

- Node desktop-iljmsi3, R 4.6.0: metafor 5.2.1 `rma.mv(yi, V, mods = ~ 0 + outcome, random = ~ outcome | study,
  struct = "UN", method = "REML" / "ML")` (primary reference) and mvmeta 1.0.3 `mvmeta(..., method = "reml" / "ml")`
  (secondary reference). metadat 1.6.0 supplies the data.
- metamisc `riley()` (bivariate only) for the Riley 2008 mode, installed into the node's user library from CRAN
  if available; its version is recorded in the oracle JSON. If it cannot be installed, the Riley mode is reported
  as "not compared with R" (no claim).
- Versions of R and every package are written into `multivariate-outcomes/tests/fixtures/oracle.json`.

## 3. Corpus (open data, each named)

| ID | Dataset | p | k | Within-study covariance |
|---|---|---|---|---|
| C1 | mvmeta `hsls` (High School Longitudinal Study, 8 races) | 3 | 8 | full, as supplied (V11..V33) |
| C2 | metadat `dat.craft2003`, all 6 correlations among acog, asom, conf, perf | 6 | 10 | metafor `rcalc()` (2 studies report a subset) |
| C3 | metadat `dat.craft2003`, the 3 subscale-performance correlations only | 3 | 10 | sub-blocks of the C2 `rcalc()` V |
| C4 | metadat `dat.ishak2007` (UPDRS change at 3, 6, 12, 12+ months) | 4 | 46 | AR(1), phi = 0.97 on the time index 1..4 (as in the metadat help example, `vcalc(..., time1 = time, phi = 0.97)`); many studies report a subset |
| C5 | metadat `dat.berkey1998` (PD, AL) | 2 | 5 | as supplied (v1i, v2i) |
| C6 | C1 with fixed, documented deletions: b3 removed for races 1 and 2, b1 removed for race 5 | 3 | 8 | sub-blocks of C1 |
| S1 | C4 data with exchangeable within-study correlation rho in {0, 0.3, 0.6, 0.9} (sensitivity mode) | 4 | 46 | rho x sqrt(v_ij v_il) |
| R1 | C5 and C1 outcomes (b1, b2) for the Riley 2008 mode (within-study correlations ignored) | 2 | 5 / 8 | variances only |

Edge-case inputs (synthetic, generated deterministically in `oracle.R` with a fixed seed and stored in the fixture;
they are controls with a designed property, not data, and are reported separately from C1-C6):

| ID | Designed property |
|---|---|
| E1 | p = 3, k = 12, true Sigma of rank 1 (between-study correlations +1) |
| E2 | p = 3, k = 10, one outcome with true between-study variance 0 (boundary) |
| E3 | p = 3, k = 8, outcome 3 reported by exactly 1 study (should be refused) |
| E4 | p = 3, k = 12, outcomes 1 and 3 never reported by the same study (their between-study correlation is not identified) |

## 4. Quantities compared and tolerances

For each of C1-C6 and each method (REML, ML): per outcome j the pooled effect mu_j, its SE, the between-study SD
tau_j; per pair the between-study correlation rho_jl; the (restricted) log-likelihood.

| Quantity | Tolerance (against metafor) |
|---|---|
| mu_j | abs diff <= 1e-3 x SE_j(R) + 1e-8 |
| SE_j | rel diff <= 1e-3 |
| tau_j | abs diff <= 1e-3 x max(tau_j(R), sqrt(median S_i,jj)) |
| rho_jl | abs diff <= 5e-3, compared only when both tau_j(R) and tau_l(R) exceed 1e-3 x sqrt(median S_i,jj) (else not identified; recorded, not scored) |
| log-likelihood | abs diff <= 1e-4 |
| 95% CI of mu_j (z) | each bound: abs diff <= 1e-3 x SE_j(R) + 1e-8 |

mvmeta is scored with the same tolerances as a second, separately reported denominator.

Derived quantities, computed independently in R from the metafor fit (not from the app):
- PI_j = mu_j +/- qt(0.975, k_j - 1) x sqrt(tau_j^2 + SE_j^2), where k_j is the number of studies reporting outcome
  j; undefined (refused) for k_j < 2. Tolerance: each bound abs diff <= 1e-3 x SE_j(R) + 1e-8 plus the tau tolerance
  propagated (bound tolerance = 1e-3 x SE_j + 2 x qt x tau-tolerance).
- BoS_j = 100 x (1 - Var_mv(mu_j) / Var_uv(mu_j)), Var_uv(mu_j) = 1 / sum_{i reports j} 1/(S_i,jj + Sigma_jj),
  Sigma_jj from the multivariate fit. Tolerance: abs diff <= 0.5 percentage points.
- S1: mu_j, SE_j at each rho of the grid, tolerances as above.
- R1: Riley-mode mu_j, SE_j, psi_j, rho against metamisc::riley with the same tolerances as mu/SE/tau/rho.

## 5. Failure classes

- App defect: the app disagrees with metafor beyond tolerance and metafor's (restricted) log-likelihood at its own
  estimate is >= the app's log-likelihood (as evaluated by metafor at the app's estimate) - 1e-4.
- R limitation: R errors, does not converge, returns a non-PSD Sigma, or returns an estimate whose log-likelihood
  (evaluated by metafor with Sigma fixed at each candidate) is lower than at the app's estimate by more than 1e-4.
- Specification ambiguity: the two references disagree with each other beyond tolerance, or the quantity is not
  identified (Section 4, rho rule; E4).

## 6. What counts as "beats R" (claimed only with a passing test in `multivariate-outcomes/tests/beats-r-*.test.cjs`)

1. Per-outcome prediction intervals with t(k_j - 1): mvmeta reports none; metafor's `predict()` on a default
   (`test = "z"`) fit is z-based. Claimed only if the fixture shows the R default differs from the t(k_j - 1)
   interval.
2. Borrowing-of-strength statistic reported per outcome (neither package reports it).
3. Refusal with a stated reason when an outcome is reported by fewer than 2 studies (E3), where R returns numbers;
   claimed only if the fixture shows R returning an estimate for that outcome's between-study variance.
4. Boundary / rank-deficient Sigma (E1, E2): claimed only if R errors, fails to converge, returns a non-PSD Sigma, or
   reaches a lower log-likelihood than the app as evaluated by metafor itself.
5. Non-identified between-study correlation (E4) reported as "not identified" where R returns a number; claimed only
   if the fixture shows R returning a number.
Anything not shown by a test is not claimed. Axes on which the app is not better are listed in the README.

## 7. Planted defects (`multivariate-outcomes/tests/planted-defects.test.cjs`)

Each mutation is applied to the engine source in memory and must make at least one comparison check fail:
- D1 prediction interval uses the normal quantile instead of t(k_j - 1);
- D2 prediction interval uses df = k_j instead of k_j - 1;
- D3 REML adjustment term (log det of sum A_i' W_i A_i) dropped, so "REML" is ML;
- D4 sign of the within-study covariances flipped;
- D5 missing outcomes handled by complete-case deletion (studies with any missing outcome dropped);
- D6 BoS computed with the between-study variance omitted from the univariate variance
  (Var_uv = 1 / sum 1/S_i,jj, a fixed-effect denominator).
Reported as detected / planted.

## 8. Reporting

Pass counts are n_pass / n_checks with the denominator enumerated (datasets x methods x quantities, refusals
separately). Failures are listed by class. Browser runs (Chromium, Firefox, WebKit) are reported per engine.

## Amendments

(none yet)
