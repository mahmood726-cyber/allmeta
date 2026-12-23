# Cross-design synthesis with a bias limit: protocol

Fixed before any result was seen.

## Method

Study j estimates `theta + D_j` with variance `v_j` (reported variance plus `tau^2`, where tau is a between-study SD fixed in advance). The user states limits: `|D_j| <= B_rct` for trials (default 0) and `|D_j| <= B_obs` for observational studies. Nothing else is assumed about the biases: no distribution, no common sign.

The estimate gives the observational pool a share s and the trial pool a share 1 - s, with inverse-variance weights inside each design. Its largest possible bias is `M = (1 - s) B_rct + s B_obs`, its standard error is `se`, and its 95% interval has half-length `se * q(M / se)`, where `q(m)` is the 95% quantile of `|N(m, 1)|`. The share s is chosen to make this half-length as small as possible. That choice uses the variances and the limits, never the effects, so the interval keeps its coverage.

The critical value and the bounded-bias model are those of bias-aware meta-analysis (Zou and Ding, arXiv 2610.32183v2). They keep fixed-effect weights and one limit for all studies. Limits by design, and weights chosen from the limits, are our extension.

Model check: Cochran's Q is noncentral chi-squared with a noncentrality no larger than its maximum over the allowed biases. p is the upper tail at that maximum. A small p means the data contradict the stated limits.

## Simulation

True effect 0 (all methods shift with the effect). Each review: 5 trials with SE uniform on 0.15 to 0.30 and 5 observational studies with SE uniform on 0.05 to 0.15, normal effects. 10,000 reviews per scenario. Limit used by the method: B_obs = 0.2, B_rct = 0.

| | Observational bias | True tau | tau given to the method | Seed |
|---|---|---|---|---|
| A | none | 0 | 0 | 8201 |
| B | all +0.1 | 0 | 0 | 8202 |
| C | all +0.2 (at the limit) | 0 | 0 | 8203 |
| D | each +0.2 or -0.2 at random | 0 | 0 | 8204 |
| E | all +0.3 (limit broken) | 0 | 0 | 8205 |
| F | all +0.2 | 0.1 | 0.1 | 8206 |
| G | none | 0.1 | 0.1 | 8207 |
| H | all +0.2 | 0.2 (above the value given) | 0.1 | 8208 |

Methods compared: trials only (REML, Wald; REML, Hartung-Knapp with the variance factor floored at 1; and inverse variance with the same tau as the method), naive REML pool of all studies, power prior with alpha 0.5, design-bias with a normal prior of mean 0 and SD 0.2/1.96, bias limit with inverse-variance weights (the published weighting), bias limit with chosen weights.

Reported: bias, RMSE, coverage of a 95% interval, mean interval length, and how often the model check rejects the limits at 5%. Monte Carlo standard error of a coverage near 95%: 0.22 points.

Second table: mean length relative to trials only (same tau) for B_obs = 0.05, 0.1, 0.2, 0.4 and 0.8, study variances as in scenario A, seed 8209, 2,000 reviews. No effects are needed.

## Changes

None yet.
