# DTA optimiser benchmark (R mada vs the page's bivariate engine)

Question: does R `mada::reitsma` ever stop short of the REML optimum, and does the page's engine do better?

Method: 206 datasets (6 real mada example sets + 200 seeded simulated, k=4-10, sparse/extreme cells).
Oracle = base-R multi-start (34 starts) Nelder-Mead + BFGS on the REML profile likelihood.
"Worse" = oracle REML log-lik exceeds the fit by > 1e-4. Run: `node run.cjs` then `node analyse.cjs` (Chromium + WebR).

Result (see RESULTS.md, results.json):
- R errors 0, R non-convergence flags 0.
- R stops short of the optimum in 10 of 200 simulated datasets, 0 of 6 real ones. Largest gap 0.028 REML log-lik units.
  Effect on pooled logit sensitivity / FPR at most 0.042 / 0.007 (sim1196: logit sensitivity 2.142 at R's stopping point, 2.184 at the optimum).
- The page engine is a port of mada/mvmeta and matches R in all 206 (|diff| < 1e-6), so it stops short in the same 10.
  **No claim that the page beats R is supported by this benchmark.** The finding is a reproducible small R weakness that the page inherits by design.
- In most datasets the REML optimum is on the edge of the parameter space: the between-study covariance matrix is singular in 153 of 206,
  because a variance is zero (26) or the between-study correlation is +1 or -1 (127). None of the 6 real datasets is among them. Counts by fit:

  | fit | a variance at zero (< 1e-6) | singular: a variance at zero, or correlation within 1e-3 of +1 or -1 |
  |---|---|---|
  | oracle (`zeroVarianceOptimum`, `singularOptimum`; stored to 6 decimals) | 26 | 153 |
  | R `mada` fit (stored to 6 decimals) | 33 | 158 |
  | page engine, default (full precision) | 33 | 159 |
  | page engine, polished (full precision) | 26 | 154 |

  The 1e-3 tolerance allows for the 6-decimal rounding of the stored covariances; that rounding is also why the stored and full-precision counts differ by one.
  These rows replace `boundaryOptimum` (111), which was wrong: it tested the covariance as if it were a variance, so it counted every negative covariance.
- Not changed: the engine, to keep exact mada parity. A polishing option would be a separate decision.
- Limits: simulated data; oracle shares one likelihood function with all candidates; Chromium/WebR only.

## Opt-in polish (added 23 Dec)

`AlmDTABivariate.fit(rows, {method:'reml', polish:true})`, and the "Optimiser" select on the dta-sroc page, restart the optimiser from nine extra starting points and keep the highest likelihood. **Off by default**, so the default stays an exact port of `mada::reitsma`. When on, the result carries `polish: {logLikBefore, logLikAfter, gain}` and the page notes the gain. Tests: `hub/shared/tests/unit/dta-polish.test.mjs` (fail-first; on the 10 datasets where mada stops short the gain equals the measured gap to 2e-6; on the other 196 datasets polish never lowers the likelihood and never gains more than 1e-4) and `dta-sroc-polish.spec.mjs`. Not yet on hsroc or the plus panel.
