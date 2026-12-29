# ROC/AUC surrogate validation and AUC-based STE (no R package found)

Method: Zhu, Yu, Xiao. An alternative method to validate surrogate endpoints in oncology. BMC Med Res Methodol 2026, doi:10.1186/s12874-026-02846-9 (open access; full text read). Code `shared/surrogate-roc.js` (library only, no page yet). Implemented independently from the paper's description. The authors say their code is on GitHub (not read). The R package Surrogate (used by the paper only for R-squared CIs) has no AUC-based STE; no other implementation was found.

## What is checked
Unit tests (`hub/shared/tests/unit/surrogate-roc.test.mjs`, 6 pass): AUC and DeLong variance against hand calculations, ties, Youden cut-off, orientation, missing values dropped, reproducible split validation.

## Paper numbers reproduced from Table S2 (87 trials, `zhu2026_surrogate_table_S2.csv`, extracted from the supplement PDF by regular expression and not checked cell by cell; it gives the paper's n of 79 and 75 for PFS and ORR)
`node check-table-s2.cjs zhu2026_surrogate_table_S2.csv --y PFS_HR --negate --d OS_significant` etc. (hazard ratio negated so larger = more benefit; the odds ratio as is; AUC is unchanged by taking logs).
| quantity | paper | ours |
|---|---|---|
| AUC, HR PFS (n=79) | 0.84 (0.75 to 0.93) | 0.845 (0.756 to 0.933) |
| AUC, OR for ORR (n=75) | 0.71 (0.59 to 0.83) | 0.709 (0.590 to 0.827) |
| AUC, difference in PFS (n=78 in paper, 79 here) | 0.73 (0.61 to 0.85) | 0.733 (0.619 to 0.848) |
| AUC, difference in ORR (n=82 in paper, 83 here) | 0.74 (0.62 to 0.84 in Table 3, 0.63 to 0.85 in Table 2) | 0.740 (0.632 to 0.848) |
| Youden STE, HR PFS | 0.80 | 0.795 (midpoint rule) |
| STE, OR for ORR | 1.27 | 1.25 |
| STE, difference in PFS / ORR | 0.65 / 0.09 | 0.65 / 0.095 |
| in-sample sensitivity / specificity, HR PFS | 91% / 75% (text) | 91.2% / 75.6% |
| split validation (1000 splits), HR PFS: sensitivity / specificity / accuracy | 88.9 / 72.7 / 79.5% | 86.8 / 72.1 / 78.4% |
| split validation, OR for ORR | 81.3 / 52.9 / 62.2% | 73.0 / 56.0 / 63.2% |
The AUCs and Youden cut-offs match to the printed precision, with DeLong limits. Split-validation results are close but not identical (random splits, unseeded in the paper; and the paper's ORR sensitivity is 8 points above ours). The one-trial differences in n (78 vs 79, 82 vs 83) are a trial the paper dropped or a data-extraction difference; not resolved.

## Caveats stated in the paper itself
No simulation with known truth; AUC ignores effect size; not for imbalanced data; the "better than linear regression STE" result is on one cancer area. Orientation matters: an HR must be turned into a benefit scale before use.
