# ROC/AUC surrogate validation and AUC-based STE (no R package found)

Method: Zhu, Yu, Xiao. An alternative method to validate surrogate endpoints in oncology. BMC Med Res Methodol 2026, doi:10.1186/s12874-026-02846-9 (open access; full text read). Code `shared/surrogate-roc.js` (library only, no page yet). Implemented independently from the paper's description. The authors say their code is on GitHub (not read). The R package Surrogate (used by the paper only for R-squared CIs) has no AUC-based STE; no other implementation was found.

## What is checked
Unit tests (`hub/shared/tests/unit/surrogate-roc.test.mjs`, 6 pass): AUC and DeLong variance against hand calculations, ties, Youden cut-off, orientation, missing values dropped, reproducible split validation.

## Not yet checked: the paper's numbers
The paper's Table S2 (87 trials) was not available in this session, so the headline results are NOT reproduced yet:
| target (paper) | value |
|---|---|
| AUC, log-HR PFS vs OS significance (n=79) | 0.84 (0.75 to 0.93) |
| AUC, log-OR ORR (n=75) | 0.71 (0.59 to 0.83) |
| AUC-based STE, HR PFS | 0.80 (Table 4 shows 0.795 midpoints in subgroups) |
| sensitivity / specificity / accuracy, HR PFS | 88.9% / 72.7% / 79.5% |
Run `node validation/surrogate-roc/check-table-s2.cjs table_s2.csv --y <col> --d <col>` (pass `--negate` for hazard-ratio columns after taking 1 - HR or the negative log HR) when the data is in.

## Caveats stated in the paper itself
No simulation with known truth; AUC ignores effect size; not for imbalanced data; the "better than linear regression STE" result is on one cancer area. Orientation matters: an HR must be turned into a benefit scale before use.
