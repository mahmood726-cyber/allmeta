# B11: "Will the next trial change this meta-analysis?" (23 Dec 2026)

New: `shared/living-forecast.js` (UMD, node-testable), surfaced in `living-rob-pool/` next to the bias-sensitivity table and the sequential overlay
through `AlmLivingRoB.updateForecast` (small additions to `shared/living-rob-pool.js` and the page). Tests: `tests/b11_living_forecast.test.cjs`
(14 tests, all pass; the file failed first, before the module existed). Regenerate the simulation with `node validation/b11-update-forecast/run.cjs`
(10,000 replications per cell, seed 2026, about 30 s; `results.json` and `tables.md` are its output).
R was not run (none in this environment). I am not aware of an equivalent in metafor; this is unverified (no search was made).
The sequential-analysis work (PR #1262) is neither used nor changed beyond calling `AlmSequentialMA._pnorm` for the normal CDF.

## The formulas (derived from the model, not copied from a paper)

Model: y_i = mu + u_i + e_i, u_i ~ N(0, tau2), e_i ~ N(0, v_i); tau2 known; flat prior on mu. Current pool mu_hat, se, W = 1/se^2.

1. Predictive law of a new trial with variance v: theta ~ N(mu, tau2), y = theta + e, so **y | data ~ N(mu_hat, se^2 + tau2 + v)**.
2. Updated random-effects pool with tau2 held fixed, w = 1/(v + tau2): **mu' = (W mu_hat + w y)/(W + w), se'^2 = 1/(W + w)** (an exact identity; tested against `AlmMaCore.pool` with tau2 fixed, 1e-12).
3. Significance, |mu' - m0|/se' >= c, c = z_{1-alpha/2}, holds iff y >= y_above = m0 + (c sqrt(W+w) - W(mu_hat - m0))/w or y <= y_below = m0 + (-c sqrt(W+w) - W(mu_hat - m0))/w. So
   **P(updated pool significant) = 1 - Phi((y_above - mu_hat)/sd) + Phi((y_below - mu_hat)/sd), sd^2 = se^2 + tau2 + v.**
4. Threshold T: mu' < T iff y < y_cross = T + (T - mu_hat) W / w. The **flip contour** is y_cross as a function of v; its distance from mu_hat is |T - mu_hat|(1 + W(v + tau2)), so a more precise new trial needs a less extreme effect.
5. **Trials to flip:** m identical trials each observing y_a: mu_m = (W mu_hat + m w y_a)/(W + m w); m* is the first m at which the decision differs (integer scan, cap 1000, reported as "no flip" if none). y_a is an assumption the user supplies (default: the null value, or the estimate mirrored about the threshold).
   "Average-sized" = the median of the existing study variances.

## Proofs

**(1) Closed form against a second way (tau2 = 0, and tau2 > 0 fixed).** The second way has no closed form: it integrates the predictive density (midpoint rule, 240,000 cells over mu_hat +/- 12 sd) over the set of new effects for which an actual `AlmMaCore.pool` re-fit on k + 1 studies is significant. Agreement within 2e-4 for new-trial variances 0.01, 0.04, 0.2 at tau2 = 0, and for (tau2, v) = (0.03, 0.04), (0.1, 0.01). The threshold probability agrees to 2e-5 with direct integration, and y_cross puts mu' on T to 1e-12; minimal m verified by re-evaluating m explicit trials.

**(2) Seeded Monte Carlo** (`validation/b11-update-forecast/mc.cjs`). Each replication simulates k trials (v_i = 0.04 x a fixed pattern of 8 factors), fits, forecasts P(significant after one new trial), then simulates the new trial and **re-fits all k + 1 trials** (Wald z, 1.96). Grid: k in {3, 5, 10, 20} x tau2 in {0, 0.02, 0.1} x new-trial size (multiple of the typical trial's information) in {0.5, 1, 4} x estimator {tau2 known, DL, REML}. The statistic is the mean of (indicator - forecast probability) with its paired MC standard error (diff and MCSE below). Three ways of choosing the true effect, because they answer different questions:

| truth | what it is | tau2 known: max abs diff / cells beyond 3 MCSE (of 36) | DL | REML |
|---|---|---|---|---|
| posterior | mu drawn from N(mu_hat, se^2) after the first fit: exactly the model the formula assumes | 0.0059 / 0 | 0.0166 / 5 | 0.0191 / 5 |
| flat | mu0 ~ Uniform(-1.5, 1.5) per replication (wide flat prior) | 0.0036 / 0 | 0.0093 / 3 | 0.0096 / 4 |
| **fixed (mu0 = 0.2)** | a frequentist simulation at one true effect | **0.109 / 28** | 0.105 / 28 | 0.104 / 26 |

- With tau2 known, the formula reproduces the simulated frequency within Monte Carlo error under the model it assumes (posterior and flat truths; 72 cells, none beyond 3 MCSE, max |z| 2.3). That checks the predictive law, the update identity and the significance region with an independent re-pool.
- With tau2 estimated (and re-estimated at the update) the formula is off by at most 0.019 (posterior) and 0.010 (flat): small, but beyond MC error in 3 to 5 of 36 cells (max |z| 5.7). Ignoring tau2 uncertainty and re-estimation is a real, small approximation error.
- **At one fixed true effect the forecast is NOT calibrated to within MC error** (28 of 36 cells beyond 3 MCSE; gaps up to 0.11). Reason: the forecast is a flat-prior posterior-predictive probability; at a given true mu0 the data-dependent mu_hat and the new effect are not independent, and the forecast does not know mu0. The error is signed by where mu0 is relative to the decision boundary: it over-predicts significance when the truth is at or near null (k = 5, tau2 = 0.02, new trial of equal size: predicted 0.113 vs actual 0.067 at mu0 = 0; 0.228 vs 0.188 at mu0 = 0.1) and under-predicts when the truth is clearly non-null (0.782 vs 0.818 at mu0 = 0.3). Averaged over the whole grid the signed gap is about 0 (mean diff 0.0001 to 0.0017), so the forecast is right on average over a flat prior, wrong in a known direction for any single truth. The largest gaps are at small k (3 to 5) with a new trial 4 times as informative as a typical one (0.093 and 0.104 at tau2 = 0, mu0 = 0.2); at k = 20 the gap is at most 0.012. Full tables: `tables.md`.
- So the plug-in/posterior-predictive probability should be read as "given what we have seen, how likely is the update to be significant", not as a frequentist power at an unknown truth. It is not a bound on either.

**(3) Worked example (an example, not validation).** BCG vaccine (Berkey 1995, `shared/canonical-datasets.js`), 13 trials ordered by year; the last, TPT Madras (1980; log RR 0.012, v 0.004, a precise null trial), is held out. REML pool of the other 12: mu_hat = -0.795 (RR 0.45), se 0.180, tau2 0.273. Predicted P(updated pool significant) = 1.000 (already significant; P(flip) < 1e-14), 35 trials like it each showing log RR 0 would be needed to remove significance. What happened: updated pool -0.715 (RR 0.49), z = -3.97, still significant. The held-out effect sat at the 93rd percentile of its predictive law (z = +1.45). Threshold forecasts for "does the updated RR cross X?" (P(flip) predicted vs. what happened): RR 0.40: 1.8% (no); 0.45: 47% (no); 0.50: 4.0% (no); 0.55: 0.04% (no); 0.60 and 0.70: about 0 (no). Every flip prediction below 50% and none flipped; one trial, thresholds chosen after the fact, so this is an illustration of the output, not evidence of accuracy.

**(4) Page smoke** (Chromium via Playwright, in the same test file; the tests skip, not pass, if no browser): the forecast section renders a probability, a six-row flip contour, a labelled SVG plot and the trials-to-flip line at 1280 px and 390 px; all new inputs have accessible names; recomputing in threshold mode works; no page errors; `scrollWidth <= clientWidth` at 390 px. The page overflowed at 390 px before this change (grid column minimum width and wide tables); a minimal CSS fix (`.panel{min-width:0}`, tables scroll inside the panel below 640 px) was needed and is included. Existing living-rob-pool tests: `tests/test_living_rob_pool.py` 8 passed; `hub/shared/tests/unit/living-rob-pool-{dates,parser,r-validation,sensitivity}.test.mjs` 33, 21, 6, 9 passed (the page now skips the forecast section if its module is not loaded, which those VM tests rely on).

## Limits (state these)
1. Plug-in: mu_hat, se and tau2 are treated as known; tau2 is held fixed when the new trial enters (the page's pooling would re-estimate it). Small effect with tau2 estimated (<= 0.02 in the grid) but not zero; likely larger for k < 3 or very heterogeneous sets (not simulated).
2. Not calibrated at a fixed truth (above); it is a posterior-predictive probability under a flat prior on mu, not a power calculation.
3. Wald (normal) intervals and normal new-trial effects; no Hartung-Knapp. Not a two-stage or multi-trial predictive (trials-to-flip uses an assumed common effect, not a probability).
4. On the page, the snapshot may down-weight studies by RoB; the new trial is added with its ordinary random-effects weight, so the update is approximate there (the result says so).
5. Variance of the new trial: the page takes a multiple of the typical (median) existing variance or a given SE; converting a sample size to a variance needs the outcome's per-participant variance (`n` + `unitVar` in the API), which the page does not ask for.
6. Simulation design: one fixed variance pattern (vTyp 0.04), mu0 = 0.2, normal effects, continuous-outcome scale; binary-outcome sampling error (variance depending on the effect) was not simulated.
7. Literature: the idea follows Sutton, Cooper and Jones 2007 and Roloff, Higgins and Sutton 2013; the citations were written from memory and must be verified before use in the paper.

## Paper wording (draft)
> For a living meta-analysis the page forecasts the effect of one anticipated trial. With the between-study variance treated as known and a flat prior on the pooled effect, a new trial's observed effect is normal with mean equal to the current estimate and variance SE^2 + tau^2 + v, and the updated random-effects estimate is an exact precision-weighted average; the probability that the updated pool is significant (or crosses a stated threshold), the smallest new effect that flips the decision for each trial precision, and the number of average-sized trials needed to flip it follow in closed form. Against re-pooling by simulation the probability agreed within Monte Carlo error when the model's assumptions held (tau^2 known; 72 grid cells), differed by at most 0.02 when tau^2 was estimated by DL or REML and re-estimated at the update, and, because it is a posterior-predictive rather than a frequentist probability, differed by up to 0.11 from the empirical frequency at a single fixed true effect, over-stating significance near the null. We are not aware of an equivalent in metafor (not checked against R).
