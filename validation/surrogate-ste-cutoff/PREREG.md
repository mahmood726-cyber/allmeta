# Plan, written before the full run

Question: with few trials, which cut-off on the surrogate effect best separates future trials that will show a
statistically significant final-outcome benefit (D = 1) from those that will not?

Methods
- ROC: largest nonparametric Youden index (Zhu et al. 2026), as in R `pROC::coords(roc, "best")`. When several
  cut-offs tie, their results are averaged (neutral to the method).
- Model: root of P(D = 1 | y) = prevalence from the random-effects meta-regression (this page). No cut-off when the slope
  is not positive; that repetition scores as "never predict benefit" (Youden 0).
- Normal: binormal Youden cut-off, as in R `cutpointr::oc_youden_normal` (second comparator, secondary).
- Limit: 95% prediction-limit threshold. Different aim (few false approvals); shown, never scored as winning or losing.

Data: estimated effects of k trials; events per trial log-normal (median 350 or 120, SD of log 0.5, minimum 30);
SE(final) = 2/sqrt(events), SE(surrogate) = 2/sqrt(1.4 events), within-trial correlation 0.5. True effects (larger =
better): surrogate mean 0.27 SD 0.22, final mean 0.17 SD 0.15 (close to the spread of the log HRs in Zhu et al.).
- Main (32): R2 of the true effects 0.2, 0.45, 0.7, 0.9; k = 10, 20, 40, 80; median events 350, 120; bivariate normal.
- Model wrong (10): median events 350, k = 20, 40: (h1) t3 residuals, (h2) no effect below a surrogate effect of 0.2 and
  slope 0.8 above it, residual SD 0.07, (h3) skewed (centred exponential) residuals, (h4) residual SD growing with the
  surrogate effect, (h5) two clusters of surrogate effects. h1, h3, h4, h5 use the R2 = 0.45 slope and residual variance.

Truth: each cut-off is applied to 400,000 new trials of the same scenario.
Primary: mean Youden index in new trials, Model minus ROC, paired over 2,000 repetitions (seeded). Repetitions in which all
trials have the same D are left out for every method and counted (the ROC method does not exist there).
Verdict rule: "beats pROC" only if the difference averaged over the 32 main scenarios exceeds 2 MCSE, it is above
2 MCSE in at least 80% of them, and it is significantly worse (below -2 MCSE) in none; the model-wrong scenarios are
reported next to it with the same rule and any loss is named in the claim. Otherwise "not better".
Secondary: accuracy; RMSE of the cut-off around the best one; claimed minus true Youden; sensitivity, specificity and the
share of predicted benefits that turn out D = 0, for all methods.
