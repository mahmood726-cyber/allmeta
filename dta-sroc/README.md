# DTA-SROC Diagnostic Test Accuracy

Interactive diagnostic test accuracy app. Paste 2×2 study-level cell counts (TP, FP, FN, TN); the app computes pooled sensitivity and specificity, fits a Moses SROC curve, detects threshold effects via Spearman correlation, and applies continuity correction only when a zero cell is present.

## Tests

```
cd dta-sroc
pytest tests/ -q
```

R-parity test (`tests/test_against_mada.py`) validates Moses OLS α and β against mada `reitsma()`. Note: mada parameterises on logit(FPR); the app converts correctly.

## Univariate pooling of DOR and likelihood ratios

The panel "Pooled diagnostic odds ratio and likelihood ratios" (`uni-panel.js`) is the analysis of `mada::madauni()`: DerSimonian-Laird or Mantel-Haenszel pooling of the diagnostic odds ratio, LR+ and LR-, with mada's continuity-correction rules. Its numbers are checked against metafor (`rma(method = "DL")` with `confint()`, and `rma.mh()`) on 348 cases; where mada 0.5.12 prints something else (Q and I² from random-effects weights, a τ² interval that adds the estimate twice, Mantel-Haenszel variances with slips) the panel shows the standard value and quotes mada's. Reference: `validate/madauni-reference.R` and `.json`; test: `hub/shared/tests/unit/dta-madauni-r.test.mjs`.
