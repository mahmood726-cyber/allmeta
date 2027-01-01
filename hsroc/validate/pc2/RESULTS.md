# hsroc vs HSROC 2.1.9 and mada on pc2 (23 Dec 2026)

Oracles: R 4.6.0, HSROC 2.1.9 (CRAN archive, Rutter-Gatsonis Gibbs sampler; one chain, 50000 iterations, 10000 burn-in, 40000 kept, point estimate = mean, `set.seed(36)`; default priors) and mada 0.5.12 `reitsma` (REML, defaults).
Data: `tests/fixtures/hsroc-tiny.csv` (k = 7) and mada `AuditC` (k = 14). Files: `hsroc_ref.R`, `hsroc_summary.json`, `mada_ref.R`, `mada_ref.json`, `auditc.json`, `compare.js`, `compare_out.txt`.
Note: HSROC 2.1.9 is a pure Gibbs sampler (it does not call JAGS) and writes its chain files into the working directory.

| Data | page REML Se / Sp | mada REML Se / Sp | page ML Se / Sp | HSROC mean Se [95% CrI] / Sp [95% CrI] |
|---|---|---|---|---|
| tiny, k = 7 | 0.80660 / 0.86976 | identical (diff < 1e-13) | 0.8058 / 0.8689 | 0.790 [0.643, 0.924] / 0.862 [0.772, 0.939] |
| AuditC, k = 14 | 0.89088 / 0.77966 | identical (diff < 3e-12) | 0.8886 / 0.7794 | 0.895 [0.817, 0.966] / 0.778 [0.711, 0.841] |

* The page's REML fit reproduces mada to machine precision on both sets, including AuditC's zero cells (mada's default correction "all").
* The page's ML pooled Se and Sp fall inside HSROC's 95% credible intervals on both sets and within 0.016 of the posterior means. The models differ (bivariate normal on logit Se and FPR vs HSROC's accuracy and threshold parameters), so agreement to about 0.01 to 0.02 is what is expected, not equality.
* HSROC's beta posterior sits against its prior bound (-0.75) on both sets (95% lower limit -0.749998 and -0.749951), so the shape parameter is prior-limited with the default `prior_beta`. Nothing was changed on the page for this.
* Single chain, no Rhat. The Monte Carlo errors reported by HSROC are below 0.001 on Se and Sp overall.

New offline test: `hsroc/tests/pc2_hsroc_mada.test.js` (planted 0.2 logit shift must be caught).
