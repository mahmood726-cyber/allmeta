# ROC/AUC surrogate validation and AUC-based STE

Method: Zhu, Yu, Xiao. An alternative method to validate surrogate endpoints in oncology. BMC Med Res Methodol 2026, doi:10.1186/s12874-026-02846-9 (open access; full text read). Code `shared/surrogate-roc.js` (library only, no page yet). Implemented independently from the paper's description. The authors say their code is on GitHub (not read). The R package Surrogate (used by the paper only for R-squared CIs) has no AUC-based STE. The parts are available in R (pROC: `roc()`, `ci.auc()`, `coords()` with the Youden rule), so AUC, its interval and the cut-off can be compared with R; that has not been done yet.

## What is checked
Unit tests (`hub/shared/tests/unit/surrogate-roc.test.mjs`, 6 pass): AUC and DeLong variance against hand calculations, ties, Youden cut-off, orientation, missing values dropped, reproducible split validation.

## Paper numbers reproduced from Table S2 (87 trials, extracted from the supplement PDF by regular expression; on 29 December 2026 all numbers, sample sizes and endpoints of the 87 rows were compared with a second, separate reading of the PDF, with no difference; it gives the paper's n of 79 and 75 for the PFS hazard ratio and the ORR odds ratio). The table is not in this repository because the paper is CC BY-NC-ND 4.0
`node check-table-s2.cjs zhu2026_surrogate_table_S2.csv --y PFS_HR --negate --d OS_significant` etc. (hazard ratio negated so larger = more benefit; the odds ratio as is; AUC is unchanged by taking logs).
| quantity | paper | ours |
|---|---|---|
| AUC, HR PFS (n=79) | 0.84 (0.75 to 0.93) | 0.845 (0.756 to 0.933) |
| AUC, OR for ORR (n=75) | 0.71 (0.59 to 0.83) | 0.709 (0.590 to 0.827) |
| AUC, difference in PFS (n=78 in paper, 79 here) | 0.73 (0.61 to 0.85) | 0.733 (0.619 to 0.848) |
| AUC, difference in ORR (n=82 in paper, 83 here) | 0.74 (0.62 to 0.84 in Table 3, 0.63 to 0.85 in Table 2) | 0.740 (0.632 to 0.848) |
| Youden STE, HR PFS | 0.80 | 0.795 (midpoint rule) |
| STE, OR for ORR | 1.27 | 1.25 on all trials; median over the splits 1.275 |
| STE, difference in PFS / ORR | 0.65 / 0.09 | 0.65 / 0.095 (midpoint rule) |
| in-sample sensitivity / specificity, HR PFS | 91% / 75% (text) | 91.2% / 75.6% |
| split validation (1000 splits), HR PFS: sensitivity / specificity / accuracy | 88.9 (60.2 to 100) / 72.7 (52.0 to 86.4) / 79.5 (66.7 to 87.2)% | 90.0 (65.0 to 100) / 72.0 (50.0 to 86.4) / 79.5 (69.2 to 87.2)% |
| split validation, OR for ORR | 81.3 (31.3 to 100) / 52.9 (29.3 to 85.7) / 62.2 (51.4 to 73.0)% | 82.4 (33.3 to 100) / 52.4 (25.0 to 86.4) / 62.2 (51.4 to 73.0)% |
The AUCs and Youden cut-offs match to the printed precision, with DeLong limits. Split-validation results are medians over the splits with their 2.5 and 97.5 percentiles, and agree with the paper up to its unseeded random splits. The paper does not say that it reports medians; its values are single fractions (13/16, 16/18, 23/37), and the means do not fit (73 to 74% for the ORR sensitivity, not 81.3%). The one-trial differences in n (78 vs 79, 82 vs 83) are a trial the paper dropped or a data-extraction difference; not resolved.

## Caveats stated in the paper itself
No simulation with known truth; AUC ignores effect size; not for imbalanced data; the "better than linear regression STE" result is on one cancer area. Orientation matters: an HR must be turned into a benefit scale before use.
