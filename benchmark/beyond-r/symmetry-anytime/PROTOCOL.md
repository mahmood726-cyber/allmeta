# Anytime-valid check that needs no heterogeneity value: protocol

Fixed before any simulation result was seen.

## Method

Study i, in date order, reports `y_i` with standard error `se_i`. Null for a value theta: given the past, `y_i - theta` is distributed symmetrically about 0. This holds for any between-study SD, known or not, changing or not, and for any wrong standard error, provided effects vary symmetrically around their mean.

For a symmetric null and an alternative with density q, `2 q(z) / (q(z) + q(-z))` is the log-optimal e-value (Larsson, Ramdas and Ruf, The numeraire e-variable, arXiv 2402.18810v4, section 5.4; see also Vovk and Wang, arXiv 2208.08925). With q normal, mean m and variance `s_i^2 = se_i^2 + w^2`, it is `2 / (1 + exp(-2 m (y_i - theta) / s_i^2))`. The running product, averaged over 40 fixed values of m (20 half-normal quantiles with scale g, both signs), is a nonnegative martingale under the null, so the chance that it ever reaches 20 is at most 5% (Ville). Values of theta not rejected form the confidence sequence; its hull is reported.

`w` and `g` are tuning values. They change power, never the 5% guarantee. Defaults, chosen by reasoning before any run: w = 0.3, g = 0.4 (log ratio or SMD).

Built-in limit: the product after k studies is at most 2^(k-1), so there can be no finding before the 6th study.

## Simulation

20 studies per review, SE uniform on 0.1 to 0.5, tested after every study from the 2nd. 10,000 reviews per row (alpha-spending: the first 1,000, because its boundary is slow to compute).

| Rows | True mean | True tau | Effects | Seeds |
|---|---|---|---|---|
| Null | 0 | 0, 0.25, 0.5, 0.75, 1.5 | normal | 9101 to 9105 |
| Null, symmetry broken | 0 | 0.5 | exponential, centred, SD 0.5 | 9106 |
| Power | 0.3 and 0.6 | 0.25 | normal | 9107, 9108 |
| Power | 0.6 | 0.5 | normal | 9109 |

Rules: repeated REML with Wald and with Hartung-Knapp (variance factor floored at 1); O'Brien-Fleming alpha-spending on the REML z statistic with the information fraction taken as studies so far out of 20 (page engine); normal-mixture anytime-valid with a heterogeneity ceiling of 0.5 (PR #1262 formula, planned 10 studies); this method. Reported: share of reviews with any alert, and mean study number at the first alert.

Monte Carlo standard error near 5%: 0.22 points with 10,000 reviews, 0.69 with 1,000.

The method is judged on the null rows by whether the rate is at or below 5% at every tau, and on the power rows by the comparison with the ceiling rule, the only other rule here with an anytime guarantee.

## Changes

None yet.
