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

(The original text above is unchanged since the pre-registration commit 9af9b844.)

- **A1 (C2, C3 construction).** In `dat.craft2003`, studies 6 and 17 report a subset of the six correlations, so
  `rcalc()` cannot give some within-study covariances (they are NA). On the first oracle run metafor omitted those
  3 rows ("rows with NAs omitted"), mvmeta received the NAs as zeros, and the app refused the input naming study 17.
  The references therefore saw different data. The oracle now removes, within each study, the outcomes whose row of
  the `rcalc` V has a missing entry among that study's reported outcomes (exactly the rows metafor omits), so all
  three see the same data. Affects all C2 and C3 checks. No app result had been compared before this change (the
  app refused).
- **A2 (beats-R 1).** metafor's default `predict()` on an `rma.mv(struct = "UN")` fit returns no prediction interval
  at all (pi.lb is NA) unless the outcome is named with `tau2.levels`. The oracle now also records
  `predict(res, newmods = diag(p), tau2.levels = outcomes)`, the PI a metafor user can obtain; it is z-based.
  Affects beats-R claim 1 only.
- **A3 (R1 standard errors).** metamisc::riley reports SEs from the inverse of the numerical Hessian of its REML
  criterion over (beta, psi, rhoT) jointly; the app (like rma.mv and mvmeta) reports the GLS variance
  (sum A_i' V_i^-1 A_i)^-1 at the estimate. Checked on the node (R 4.6.0, metamisc 0.4.0, dat.berkey1998): the GLS
  SE at metamisc's own estimates is 0.05809 / 0.08650, equal to the inverse of the beta-only block of metamisc's
  Hessian and to the app (0.05810 / 0.08650), while metamisc prints 0.05944 / 0.08672. The 4 R1 SE checks are
  therefore classed "specification ambiguity" and reported, not counted as app defects. metamisc's log-likelihood
  uses (n - 2) log(2 pi) with n the number of studies instead of (N - 2) log(2 pi) with N the number of
  observations, so its log-likelihood is not compared.
- **A4 (mvmeta log-likelihood).** mvmeta's REML log-likelihood uses a different constant from metafor's (C1 REML:
  -29.355 vs -26.236 at the same estimate); the mvmeta log-likelihood is compared for ML only, where the constants
  agree. Affects the mvmeta denominator.
- **A5 (edge cases).** E3 is scored as a designed refusal (1 check) and E4's correlation between outcomes 1 and 3
  as "not identified" plus a PSD check (2 checks) rather than by parity; E1, E2 and the identified parts of E4 are
  scored by parity with metafor. On E1 and E2 metafor and mvmeta converged to the same boundary optimum as the app,
  so beats-R claim 4 is NOT made for E1/E2; it is made only for E4, where metafor returns a between-study covariance
  with a negative eigenvalue and mvmeta errors.
- **A6 (not done).** The profile-likelihood CI for between-study correlations (optional in the task) is not
  implemented; no claim.
- **A7 (profile-likelihood CIs for between-study SDs and correlations; added after the PR #797 validation, before
  any profile comparison).** A6 recorded that profile CIs were not done; this amendment pre-registers them. It adds
  checks and does not change any earlier check.
  - *Quantity.* For each of C1-C6 and each method (REML, ML), and for E1, E2, E4 (REML): the 95% profile-likelihood
    CI of each between-study SD tau_j and of each identified between-study correlation rho_jl. A bound is the value
    x at which the profile deviance 2 (l(hat) - max l | parameter = x) equals qchisq(0.95, 1) = 3.841 (i.e. the
    (restricted) log-likelihood drops by 3.841 / 2 = 1.921), with every other variance/correlation parameter
    re-optimised at each x (mu is profiled out by GLS as in the fit). REML profiles use the restricted likelihood,
    ML profiles the ML likelihood, each from a fit by the same method. The CI is reported for tau_j (metafor's
    tau2 bounds are square-rooted; they are monotone so this is the same interval).
  - *References.* (a) Primary: metafor 5.2.1 `confint(rma.mv(..., struct = "UN"), tau2 = j)` and
    `confint(..., rho = m)` on the node desktop-iljmsi3 (R 4.6.0), with `control = list(tol = 1e-10)` (the default
    uniroot tolerance .Machine$double.eps^0.25 = 1.2e-4 is coarser than the tolerance below). metafor profiles over
    its own (tau2, rho) parameterisation without a joint positive-semi-definite constraint on G. (b) Secondary,
    independent: a profile written directly in R in `tests/oracle-profile.R` (own restricted / ML likelihood, the
    target parameter fixed by a constrained Cholesky parameterisation that keeps G positive semi-definite, the
    other parameters re-optimised by `optim` from two starts, bounds by `uniroot` with tol 1e-10). It is scored as a
    second, separately reported denominator. Both are written to `tests/fixtures/oracle-profile.json` with versions.
  - *Corpus.* The datasets already in `tests/fixtures/oracle.json` (C1-C6; E1, E2, E4), read from that file so the
    data are identical.
  - *Which correlations are scored.* Only pairs identified by the Section 4 rule. For a not-identified pair the app
    must give no CI and a reason; that is one design check per such pair (E4 o1-o3, and any other pair the rule
    marks), not a parity check.
  - *Tolerances.* tau_j bound: abs diff <= 1e-4 x max(tau_j(R), sqrt(median S_i,jj)). rho_jl bound: abs diff <= 1e-3
    (correlation profiles are flat, so a deviance error of 1e-6 moves a bound much more than for tau).
  - *Boundary handling.* If the profile deviance at the parameter limit (tau = 0; rho = -1 or +1) is below 3.841,
    that bound is a boundary: the app reports it as "boundary" (the limit is shown, flagged), not as a root. A
    reference bound equal to the limit (metafor sets ci.lb = 0 for tau2 and -1/+1 for rho in that case) is scored as
    a pass only if the app reports a boundary there, and vice versa. A metafor upper bound marked ">" (search range
    exhausted) is not a number; it is recorded and scored against the independent reference only.
  - *Failure classes* (Section 5 applies). In addition, when the app and a reference disagree on a bound, the
    independent R profile deviance is evaluated at both bounds; the one whose deviance is within 0.01 of 3.841 is
    taken as correct. App wrong -> app defect; reference wrong -> R limitation; both or neither -> specification
    ambiguity.
  - *Planted defects* (`tests/planted-defects-profile.test.cjs`, each must fail at least one profile check):
    P1 cut-off 1.96 instead of 3.841 on the deviance scale; P2 nuisance parameters held at the full-model estimate
    instead of re-optimised; P3 ML profile used for a REML fit (REML label); P4 cut-off 3.841 applied to the
    log-likelihood instead of the deviance (7.68 on the deviance scale).
  - *Beats-R candidates* (claimed only with a passing `tests/beats-r-profile-*.test.cjs`): (1) a not-identified
    correlation (E4 o1-o3) gets no interval and a reason where metafor returns one, claimed only if the fixture
    shows metafor returning numbers; (2) a bound where metafor's search fails, warns, or returns a value whose
    independent profile deviance is not within 0.01 of 3.841 while the app's is, claimed only if the fixture shows
    it; (3) boundaries flagged as boundaries where metafor returns the limit as an unflagged number, claimed only
    if the fixture shows an unflagged limit. Nothing else is claimed.
- **A8 (15 Dec 2026, post hoc, wider R checks).** Further R references under `hub/shared/tests/unit/`, run in
  R 4.5.1 (metafor 4.8.0, mvmeta 1.0.3).
  (1) `multivariate-outcomes-profile-r-validation.R`: for each fixed value of a between-study SD or correlation the
  exact criterion is minimised over all other between-study parameters through a constrained Cholesky factor from
  many starts (BFGS on the exact gradient), and each bound is the exact root of deviance = qchisq(0.95, 1). 18
  datasets (mvmeta hsls, berkey98, hyp, p53; 14 simulated with 2 to 4 outcomes), REML and ML. The app agrees on 350
  of 350 checks: 171 roots to 4e-11 and 173 boundary flags, all the same.
  (2) `multivariate-outcomes-r-validation.R` (added on the PR #797 branch): exact-gradient optimum certified by the
  Kuhn-Tucker conditions of the positive-semi-definite cone, 31 datasets x REML / ML; the app agrees on 2518 of 2518
  checks (log-likelihood 5e-13). mvmeta reached the same optimum in all 62 fits; metafor `rma.mv(struct = "UN")`
  stopped more than 1e-4 below it in 23 of 62 fits and never exceeded it.
  (3) `multivariate-outcomes-riley-r-validation.R` (same branch): our own R implementation of the Riley model for
  p >= 2; 11 interior datasets, 140 of 140 checks.
  No app fault was found.
