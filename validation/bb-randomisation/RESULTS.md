# Beta-binomial meta-analysis respecting randomisation (shared/bb-randomisation.js)

Method: Mathes T, Schulz M, Kuss O. arXiv:2606.27971 (2026, **CC BY 4.0**, so its small Table 4 is in the tests). Implemented from the paper's likelihood (its Table 1); the authors' SAS code was not used.

**R status:** the model is a fixed-effects negative-binomial panel regression (each study = one panel of four counts); the paper says econometric packages (SAS COUNTREG, R `plm`, Stata `xtnbreg`) fit it. Searched for a meta-analysis package wrapping it: none found (not an exhaustive CRAN search). So: R can fit it with the right data layout; this adds a ready meta-analysis function (zero cells need no correction).

## Reproduction (Table 4, two simulated meta-analyses)
| Item | Paper | Here |
|---|---|---|
| Different sizes, respecting model, log OR | -0.2877 | -0.2877 (likelihood flat as beta grows; `atBoundary` is set) |
| Heterogeneity example, ignoring model, log OR | -0.7100 | -0.7100 |
| Different sizes, ignoring model | 4.04e14 (does not converge) | -0.2448 (finite; b0 capped at 18) |
| Heterogeneity example, respecting model | 7.5e13 (does not converge) | -0.2422 (finite) |

The last two rows differ. In the third, the likelihood is flat as beta grows and the boundary flag is set: treat the estimate as "not identified". In the fourth, the flag is not set: the likelihood has an ordinary maximum at b0 = 5.55 (log-likelihood -22.0085; a grid over b0, b1 and the log odds ratio finds nothing higher, and it falls to -22.358 as beta grows), so the paper's software appears to have stopped without reaching it.

## Unequal arms: do not use the respecting model
It conditions on nT + nC only, so the split between the arms is treated as data. Five studies with exactly 2% risk in both arms (200 to 1,000 controls):

| Treated : control | Odds ratio, respecting model |
|---|---|
| 1.2 : 1 | 1.19 |
| 1.5 : 1 | 1.31 |
| 2 : 1 | 1.38 |
| 3 : 1 | 1.46 |

The ignoring model gives 1.00 at 2 : 1. The result carries `unequalArms: true` when any study's arms differ by more than 10%.

## Not done / limits
- Only the model, not the paper's simulation study (bias, coverage, power) and not its CABG example (numbers are in a figure).
- Profile-likelihood interval only (no Wald). It is slow: about 15 s for the 7-study example (pure JavaScript, repeated constrained fits); `ci: false` skips it.
- Does not say the respecting model is better; the paper itself finds the ignoring model better at high heterogeneity.
