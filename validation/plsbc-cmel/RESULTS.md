# Few studies: Bartlett-corrected profile-likelihood interval for the exact conditional odds-ratio model

Page: `rare-events-glmm`, panel "Few studies: profile-likelihood interval with Bartlett correction". Engine: `rare-events-glmm/profile-bartlett.js`.

## Verdict
By the rules fixed before the run, the interval with the **published** factor **beats** `metafor::rma.glmm` UM.FS (z and t intervals), the
uncorrected profile likelihood and REML + Hartung-Knapp **on coverage**: it never undercovers in 18 scenarios. It is **not better** than a
t interval around the exact conditional fit (CM.EL; the difference in lowest coverage is 1.9 MCSE, 2 were required).
**The price is width.** It is wider than REML + Hartung-Knapp in 16 of 18 scenarios and overcovers with 3 studies (0.979 to 1.000 in 5 of
those 6 scenarios). Hartung-Knapp is closer to 95% on average (mean distance 0.016 against 0.029); its shortfalls are with rare events
(down to 0.884). The second-order factor undercovers in 1 scenario and does not beat the t intervals.

## Method
- Hanada K, Sugimoto T, Biometrics 2026 (doi 10.1093/biomtc/ujag148; read as arXiv 2508.08758): the likelihood-ratio statistic for one
  overall effect is divided by 1 + 2C, C = S3 / (S1 S2), Sr = sum of w^r, w = 1 / (sigma2 + tau2), tau2 re-estimated at each tested value.
- Michael H 2026 (arXiv 2606.14837): C should also contain - S2 / (4 S1^2), lost through a misprint in a 1993 paper. The panel shows both.
- **Our step, not in either paper**: they treat unconditional GLMMs. Given its margins a 2x2 table is a one-parameter exponential family in
  the log odds ratio, so the theory applies to CM.EL; we take sigma2 = 1 / Var(count | margins) at the tested value. It is finite with a
  zero cell, so nothing is added to the counts.

### Which factor is right?
Michael's algebra is right for many studies. With few studies the published factor came out at least as well calibrated in
the check below: the mean of the statistic lies above the second-order divisor in all 6 cases, so the missing term happens to help. Normal-normal model, 400,000 simulated data sets, tau2 estimated: mean of the statistic, the two divisors,
and coverage of the interval with each.

| k | variances | mean of T | published | second-order | coverage published | coverage second-order | uncorrected |
|---|---|---|---|---|---|---|---|
| 5 | equal | 1.406 | 1.400 | 1.300 | 0.950 | 0.941 | 0.902 |
| 5 | unequal | 1.495 | 1.443 | 1.338 | 0.947 | 0.937 | 0.886 |
| 8 | equal | 1.224 | 1.250 | 1.188 | 0.952 | 0.946 | 0.923 |
| 8 | unequal | 1.287 | 1.273 | 1.208 | 0.948 | 0.942 | 0.915 |
| 10 | equal | 1.170 | 1.200 | 1.150 | 0.953 | 0.948 | 0.930 |
| 10 | unequal | 1.222 | 1.218 | 1.165 | 0.949 | 0.944 | 0.923 |

(These six rows come from a separate throw-away script and are not part of the verdict.)

## R software, checked 2026-12-23
- **metafor** 5.2.1 (installed and current on CRAN): `rma.glmm` gives Wald and t intervals and tests of heterogeneity; it has no
  profile-likelihood or Bartlett interval for the overall effect.
- **metaGLMM** 1.0.0 (CRAN, September 2026, by the method's authors) **does** have both factors (`confint_SBC`) for unconditional binomial
  models, so the method itself is not new to R. It has no ready-made exact conditional (hypergeometric-normal) model. One three-study fit
  with its three intervals took about 2 minutes on this PC, so it was not simulated.
- **barthgn** (GitHub, not CRAN) has likelihood-ratio intervals for the hypergeometric-normal model with a different, moment-based Bartlett
  correction and a bootstrap one. It was not run here, so nothing is claimed against it.
- Draft PR #1433 adds the published factor to the pooling of single proportions (`proportion-ma`). This work is the two-arm odds ratio on
  another page, with the exact conditional model, both factors, complete separation, and a check against R.

## Design, fixed before the full run
18 scenarios: k = 3, 5, 10; tau2 = 0, 0.25, 1; control risk uniform on 0.005-0.03 or 0.05-0.2; odds ratio 0.7; equal arms of 50 to 500; 1000
data sets each, widths on the first 200. Compared on data sets that are not completely separated, have at least 2 informative studies and
where every method gives an interval. A scenario undercovers when coverage is below 0.95 - 3 MCSE = 0.929. "Beats X" needs fewer
undercovering scenarios than X and a lowest coverage higher by more than 2 MCSE of the difference; if X does not undercover either, a
narrower median width in most scenarios; otherwise "not better". The published factor was named the primary version.

A first run was stopped and discarded: adaptive Gauss-Hermite quadrature with 128 nodes failed far from the estimate when tau was large (wrong
by tens to hundreds of log units), which bent some limits. The panel's own downloadable R script exposed it. The integration was replaced by a trapezoid rule, a test
against brute-force integration was added, and the whole design was run again unchanged.

## Results
Each cell: coverage / median width of the 95% interval for the log odds ratio.

18 of 18 scenarios; undercoverage limit 0.929; left out: 12 data sets with < 2 informative studies, 17 completely separated, 11 where a Wald method gave no interval; statistic/interval disagreements 0

| k | tau² | control risk | plsbc_published | plsbc_corrected | pl | reml_hksj | umfs_t | umfs_z | cmel_t | cmel_z |
|---|---|---|---|---|---|---|---|---|---|---|
| 3 | 0 | 0.005-0.03 | 1.000 / 5.00 | 1.000 / 4.14 | 0.981 / 2.42 | 0.944 / 2.90 | 1.000 / 3.90 | 0.960 / 1.77 | 1.000 / 3.93 | 0.963 / 1.78 |
| 3 | 0 | 0.05-0.2 | 1.000 / 1.35 | 1.000 / 1.20 | 0.975 / 0.79 | 0.949 / 1.19 | 1.000 / 1.45 | 0.954 / 0.66 | 1.000 / 1.45 | 0.954 / 0.66 |
| 3 | 0.25 | 0.005-0.03 | 0.997 / 5.28 | 0.994 / 4.37 | 0.947 / 2.58 | 0.917 / 3.19 | 0.998 / 4.11 | 0.899 / 1.82 | 0.998 / 4.11 | 0.906 / 1.82 |
| 3 | 0.25 | 0.05-0.2 | 0.979 / 2.34 | 0.969 / 2.06 | 0.894 / 1.38 | 0.942 / 2.50 | 0.983 / 2.11 | 0.780 / 0.96 | 0.984 / 2.13 | 0.783 / 0.97 |
| 3 | 1 | 0.005-0.03 | 0.994 / 8.05 | 0.988 / 6.66 | 0.906 / 3.73 | 0.918 / 4.94 | 0.987 / 4.95 | 0.811 / 2.21 | 0.989 / 5.46 | 0.822 / 2.36 |
| 3 | 1 | 0.05-0.2 | 0.947 / 4.33 | 0.931 / 3.83 | 0.831 / 2.55 | 0.932 / 4.62 | 0.932 / 3.70 | 0.747 / 1.69 | 0.937 / 3.87 | 0.752 / 1.76 |
| 5 | 0 | 0.005-0.03 | 0.996 / 2.19 | 0.995 / 2.04 | 0.984 / 1.57 | 0.958 / 1.51 | 0.999 / 1.94 | 0.971 / 1.35 | 0.999 / 1.94 | 0.973 / 1.36 |
| 5 | 0 | 0.05-0.2 | 0.999 / 0.76 | 0.995 / 0.72 | 0.975 / 0.58 | 0.946 / 0.63 | 0.995 / 0.72 | 0.949 / 0.51 | 0.995 / 0.72 | 0.950 / 0.51 |
| 5 | 0.25 | 0.005-0.03 | 0.991 / 2.58 | 0.990 / 2.42 | 0.960 / 1.84 | 0.957 / 1.81 | 0.990 / 2.01 | 0.919 / 1.39 | 0.990 / 2.07 | 0.924 / 1.43 |
| 5 | 0.25 | 0.05-0.2 | 0.968 / 1.45 | 0.960 / 1.37 | 0.916 / 1.11 | 0.943 / 1.39 | 0.942 / 1.25 | 0.868 / 0.88 | 0.943 / 1.27 | 0.870 / 0.89 |
| 5 | 1 | 0.005-0.03 | 0.967 / 3.98 | 0.959 / 3.72 | 0.919 / 2.91 | 0.929 / 2.58 | 0.949 / 2.80 | 0.843 / 1.92 | 0.956 / 3.14 | 0.856 / 2.17 |
| 5 | 1 | 0.05-0.2 | 0.936 / 2.45 | 0.925 / 2.31 | 0.879 / 1.89 | 0.931 / 2.38 | 0.909 / 2.09 | 0.824 / 1.48 | 0.913 / 2.18 | 0.829 / 1.54 |
| 10 | 0 | 0.005-0.03 | 0.992 / 1.22 | 0.990 / 1.18 | 0.976 / 1.03 | 0.962 / 0.91 | 0.992 / 1.09 | 0.969 / 0.94 | 0.993 / 1.10 | 0.970 / 0.95 |
| 10 | 0 | 0.05-0.2 | 0.985 / 0.45 | 0.981 / 0.43 | 0.963 / 0.39 | 0.947 / 0.40 | 0.982 / 0.42 | 0.952 / 0.36 | 0.982 / 0.42 | 0.953 / 0.36 |
| 10 | 0.25 | 0.005-0.03 | 0.968 / 1.45 | 0.965 / 1.41 | 0.947 / 1.26 | 0.922 / 1.09 | 0.954 / 1.23 | 0.923 / 1.07 | 0.955 / 1.29 | 0.932 / 1.11 |
| 10 | 0.25 | 0.05-0.2 | 0.957 / 0.89 | 0.954 / 0.86 | 0.930 / 0.79 | 0.943 / 0.85 | 0.934 / 0.80 | 0.899 / 0.69 | 0.935 / 0.82 | 0.903 / 0.71 |
| 10 | 1 | 0.005-0.03 | 0.951 / 2.25 | 0.946 / 2.18 | 0.924 / 1.96 | 0.884 / 1.59 | 0.906 / 1.71 | 0.865 / 1.48 | 0.919 / 1.93 | 0.882 / 1.67 |
| 10 | 1 | 0.05-0.2 | 0.953 / 1.49 | 0.947 / 1.45 | 0.931 / 1.33 | 0.951 / 1.42 | 0.935 / 1.35 | 0.896 / 1.17 | 0.940 / 1.39 | 0.900 / 1.20 |

| method | scenarios undercovering | lowest coverage (MCSE) | mean abs(coverage - 0.95) |
|---|---|---|---|
| plsbc_published | 0 / 18 | 0.936 (0.008) | 0.029 |
| plsbc_corrected | 1 / 18 | 0.925 (0.008) | 0.027 |
| pl | 7 / 18 | 0.831 (0.012) | 0.033 |
| reml_hksj | 5 / 18 | 0.884 (0.010) | 0.016 |
| umfs_t | 2 / 18 | 0.906 (0.009) | 0.032 |
| umfs_z | 12 / 18 | 0.747 (0.014) | 0.066 |
| cmel_t | 2 / 18 | 0.913 (0.009) | 0.031 |
| cmel_z | 11 / 18 | 0.752 (0.014) | 0.061 |

plsbc_published vs pl: beats (coverage); undercovers in 0 vs 7, lowest coverage differs by 7.4 MCSE, narrower in 0 of 18
plsbc_published vs reml_hksj: beats (coverage); undercovers in 0 vs 5, lowest coverage differs by 4.1 MCSE, narrower in 2 of 18
plsbc_published vs umfs_t: beats (coverage); undercovers in 0 vs 2, lowest coverage differs by 2.5 MCSE, narrower in 1 of 18
plsbc_published vs umfs_z: beats (coverage); undercovers in 0 vs 12, lowest coverage differs by 12.0 MCSE, narrower in 0 of 18
plsbc_published vs cmel_t: not better; undercovers in 0 vs 2, lowest coverage differs by 1.9 MCSE, narrower in 1 of 18
plsbc_published vs cmel_z: beats (coverage); undercovers in 0 vs 11, lowest coverage differs by 11.7 MCSE, narrower in 0 of 18
plsbc_corrected vs pl: beats (coverage); undercovers in 1 vs 7, lowest coverage differs by 6.5 MCSE, narrower in 0 of 18
plsbc_corrected vs reml_hksj: beats (coverage); undercovers in 1 vs 5, lowest coverage differs by 3.1 MCSE, narrower in 4 of 18
plsbc_corrected vs umfs_t: not better; undercovers in 1 vs 2, lowest coverage differs by 1.5 MCSE, narrower in 2 of 18
plsbc_corrected vs umfs_z: beats (coverage); undercovers in 1 vs 12, lowest coverage differs by 11.1 MCSE, narrower in 0 of 18
plsbc_corrected vs cmel_t: not better; undercovers in 1 vs 2, lowest coverage differs by 1.0 MCSE, narrower in 3 of 18
plsbc_corrected vs cmel_z: beats (coverage); undercovers in 1 vs 11, lowest coverage differs by 10.8 MCSE, narrower in 0 of 18

## Check against R
The simulation uses this repository's fits. On the first 100 data sets of every scenario they were compared with R itself:

```
# R 4.6.0 metafor 5.2.1 lme4 2.0.1 
1800 data sets. rma.glmm UM.FS: no fit in 2, message or warning in 241; this engine: no fit in 2.
log OR and SE, page engine vs rma.glmm: median difference 2.0e-6, 95% within 1.9e-4, largest 1.4e-1; above 0.01 in 3.
t interval covers the true value in both or in neither: 1654 of 1654 (all studies informative). REML + Hartung-Knapp limits, largest difference from metafor::rma: 8.7e-5 in 1800.
  k10_t1_r0.005 49: page 0.432 (0.598), R 0.420 (0.608)
  k10_t1_r0.005 89: page -0.374 (0.492), R -0.388 (0.502)
  k3_t1_r0.005 79: page -1.498 (0.497), R -1.431 (0.637)
```

The panel's limits equal those of the separate base-R script (other integration rule, `optimize`, `uniroot`) to the 4 decimals it prints on 4
data sets: the page example, a heterogeneous one, one with 3 studies and one with complete separation (12 intervals). They are the reference values of
`rare-events-glmm/tests/profile-bartlett.test.cjs`.

## Limits
- One data-generating model: normal log odds ratios, equal allocation, odds ratio 0.7. Coverage at k = 4 and 6 to 9 was not simulated.
- The CM.EL fits were not repeated in R for the simulation (75 to 170 s per fit on this PC); the page's CM.EL engine is pinned to metafor elsewhere.
- With 3 studies the interval can be too wide to be useful (median width 4 to 8 on the log scale with rare events) and sometimes has no finite limit.
- The shared page engine still uses the quadrature that failed here. It agrees with the new integral near its own estimate, which is where it is used.
- Checked in Chromium only.

## Wording for the paper
"In 18 simulated scenarios with 3 to 10 studies, a Bartlett-corrected profile-likelihood interval for the exact conditional model kept
coverage at or above 0.936, whereas the default interval of metafor's rma.glmm fell to 0.747 and REML with the Hartung-Knapp adjustment to
0.884. The gain in coverage came with wider intervals, and with three studies the interval was often conservative. An R package by the method's
authors offers the same correction for unconditional models; the exact conditional version is our extension."

## Reproduce
`node sim.cjs run` · `node sim.cjs export` · `Rscript r-check.R` · `node r-compare.cjs` · `node summarise.cjs`
