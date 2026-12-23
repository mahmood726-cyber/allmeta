# JAGS / OpenMx reference fixtures from pc2 (22 Dec 2026)

Reference outputs for methods that need native R toolchains and cannot run in the cloud. The metaSEM files are what the draft page [`masem/`](../../masem/README.md) is checked against (copies in `masem/tests/`). No allmeta page exists yet for time-course network meta-analysis (MBNMAtime), so `mbnmatime_ref` is an oracle for a future page, not a validation of one.

| File | Package versions | What it holds |
|---|---|---|
| `mbnmatime_ref.R` / `.json` | MBNMAtime 0.2.6, rjags 5.6, JAGS 5.0.3, R 4.6.0 | `osteopain` network (29 treatment-dose nodes), linear time-course (`tpoly(degree=1, pool.1="rel", method.1="common")`), 3 chains x 20000, 5000 burn-in, seed 36. Posterior mean/sd/quantiles/Rhat/n.eff of each `d.1[]` and `sd`. Max Rhat 1.0035, min n.eff 660. |
| `metasem_ref.R` / `.json` | metaSEM and OpenMx (versions in the json), R 4.6.0 | Fixed-effects TSSEM on `Digman97` (k = 14 correlation matrices): stage 1 pooled correlations, stage 2 two-factor model (Alpha = A,C,ES; Beta = E,I), estimates, SEs, chi-square 65.45 on 4 df. OpenMx status code 0 at both stages. |
| `metasem_missing_ref.R` / `.json` | metaSEM (version in the json) | The same fixed-effects model with variables masked as missing: E and I in studies 3 and 7, ES in study 5. Stage 1 chi-square 1278.96 on 112 df. |
| `metasem_rem_ref.R` / `.json` | metaSEM (version in the json) | Random-effects stage 1 (`RE.type="Diag"`, `acov="weighted"`) on the full data: pooled correlations, tau-squared, study 1 sampling covariance `V1`; stage 2 chi-square 7.820. |
| `metasem_rem_missing_ref.R` / `.json` | not recorded in the json | Random-effects stage 1 with the same variables masked; stage 2 chi-square 6.357. |

Setup notes: JAGS 5.0.3 (Rtools45 build) works with R 4.6.0. OpenMx and metaSEM compile from CRAN source with Rtools45 on PATH (`C:\rtools45\x86_64-w64-mingw32.static.posix\bin;C:\rtools45\usr\bin`); HSROC was removed from CRAN and installs from the archive (2.1.9) after `MCMCpack`.
