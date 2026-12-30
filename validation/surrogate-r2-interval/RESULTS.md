# Interval for the trial-level R2 with few trials: calibrated versus Surrogate and metafor

**Verdict: beats `Surrogate::TrialLevelMA`'s printed interval on coverage. Against metafor's profile interval: less over-coverage, but no
practical gain is claimed.** By the letter of the rule in `PREREG.md` it also beats the profile interval, but the first clause is met by 31
scenarios against 30, which is noise, and the widths are nearly the same.

Page: surrogate-validation, "Interval for few trials" in the bivariate panel (six-column trials). The page already gave the profile interval, with
the warning that small-sample coverage is not guaranteed. The new interval compares the restricted likelihood-ratio statistic of each correlation
with its own simulated distribution under the fitted model instead of chi-square(1), a parametric-bootstrap test inverted into an interval.
This is a standard construction, not a published surrogate method.

Versions: R 4.6.0, metafor 5.2.1, Surrogate 3.4.6 (CRAN, December 2026), Node.

## Agreement with R on 24 data sets of 5 to 20 trials (`reference.R`, test `r2-calibrated.test.cjs`)
Likelihood-ratio statistics at four correlations equal `rma.mv(..., struct = "UN", rho = )` within 1e-3. The formula used for
Surrogate in the simulation equals `TrialLevelMA` to 1e-9.

## Coverage (`simulate.cjs coverage`, 1,000 repetitions x 32 scenarios, MCSE of one coverage 0.007)

| | calibrated (page, 99 datasets per test) | profile (metafor `confint`) | Surrogate `TrialLevelMA` |
|---|---|---|---|
| mean distance from 0.95 | **0.0112** | 0.0230 | 0.1061 |
| scenarios with coverage of at least 0.93 | 31 of 32 | 30 of 32 | 7 of 32 |
| mean coverage | 0.950 | 0.968 | 0.850 |
| lowest / highest coverage | 0.926 / 0.983 | 0.927 / 0.999 | 0.331 / 0.988 |
| mean coverage with 5 / 8 / 12 / 20 trials | 0.953 / 0.952 / 0.950 / 0.947 | 0.977 / 0.970 / 0.965 / 0.958 | 0.852 / 0.872 / 0.868 / 0.810 |

Differences in mean distance: 0.0118 (MCSE 0.0013) against the profile, 0.0949 (0.0021) against Surrogate.

Surrogate's interval does not improve with more trials (0.331 with 20 small trials and a true R2 of 0.9). It describes the R2 of the
*observed* effects, which sampling error pulls down, while the question here is the R2 of the true effects. It is not a coding error in the package.

## Width of the R2 interval (`simulate.cjs width`, median of 100 repetitions, correlation grid 0.05)

| trials, true R2 | calibrated | profile | Surrogate |
|---|---|---|---|
| 8, 0.3 | 0.90 | 1.00 | 0.89 |
| 8, 0.9 | 0.84 | 0.84 | 0.71 |
| 20, 0.3 | 0.64 | 0.65 | 0.61 |
| 20, 0.9 | 0.44 | 0.44 | 0.48 |

With 8 trials an honest interval covers most of the range from 0 to 1. That is the practical message: so few trials cannot validate a surrogate.

## Limits
- Normal true effects, known standard errors, within-trial correlation 0.5 and known. In practice that correlation is often guessed.
- Coverage was simulated with 99 datasets per test; the page uses 399. The interval ends move a little with that number.
- Coverage counts whether the true correlation is accepted, which can only understate the coverage of the R2 interval.
- It takes from some seconds to about a minute in the browser.

## Wording for the paper
"For the trial-level R2 the page offers an interval calibrated by simulation from the fitted bivariate model. In 32 simulated scenarios with 5 to 20
trials its mean coverage was 95.0% (range 92.6% to 98.3%), against 85.0% (33.1% to 98.8%) for the interval printed by Surrogate 3.4.6, which
targets the observed rather than the true effects, and 96.8% for the profile interval of metafor. Its width was close to that of the profile
interval; with 8 trials both covered most of the possible range."
