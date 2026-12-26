# Conditional power of a meta-analysis (B7, beyond-R candidate)

**Question:** given the trials already in a meta-analysis, how likely is the pooled result to be (or stay) significant after m more trials, if the true effect is theta and between-trial heterogeneity is tau2?

**R:** I found no function for this. `help.search` over metafor, meta, bayesmeta (nothing); rpact `getConditionalPower` and gsDesign `gsCP`/`condPower` are for one trial's interim look, not for adding trials to a random-effects meta-analysis. (Search of installed help only; I did not search CRAN-wide.)

**Method:** Roloff, Higgins & Sutton, Stat Med 2013 (doi 10.1002/sim.5469), closed form with tau2 known: Z_final = (S_old + S_new)/sqrt(W_old + W_new), S_new ~ N(theta*W_new, W_new), weights 1/(v + tau2). Implemented in `shared/ma-conditional-power.js` (no code read or ported). I have not re-read the full paper text for this PR; the model above is derived from the random-effects model and checked by simulation below.

## What was checked (`r-reference.R` -> `r-reference.json`, `run.cjs` -> `results.json`)
Real datasets from R's `metadat` (bcg, hackshaw1998, raudenbush1985, a 12-study slice of bangertdrowns2004, molloy2014). theta = **half** the observed REML pooled effect (a planning effect, not the winner's-curse estimate), new trials have the median within-trial variance. Monte Carlo: simulate the new trials from the random-effects model, **re-fit `metafor::rma()` (REML) after they arrive**, count significant results (1500 draws, MC SE about 0.013).

1. **Engine vs R closed form:** same number to 4e-16 on all 10 rows.
2. **Closed form vs refit Wald:** within 0.025 on the rows where power is not saturated (raudenbush, 3 trials: 0.191 vs 0.205; 1 trial: 0.073 vs 0.048, about 2 MC SE). The closed form holds tau2 fixed; the refit re-estimates it.
3. **Fixed-effect overstates random-effects power** where there is heterogeneity and power is not saturated: raudenbush, 3 new trials, FE 0.233 vs RE 0.191 (+0.042); 1 new trial 0.088 vs 0.073.
4. **HKSJ caveat (a negative for the closed form):** if the updated meta-analysis will be analysed with REML + Knapp-Hartung (the recommended small-k analysis), the refit power is far lower than the closed form: raudenbush, 3 new trials, 0.015 vs 0.191. The closed form answers "Wald analysis, tau2 known"; it must not be quoted as the power of a HKSJ analysis.

## Honest limits
- Four of five datasets are saturated (power 1.000 or 0.000-0.07), so the informative rows are few (raudenbush, bangertdrowns). This shows the engine is right; it does not show the method changes many decisions.
- tau2 known and fixed; no HKSJ; theta must be supplied by the user.
- R can of course do the same by simulation (the Monte Carlo above); the page gives it in closed form instantly and refuses nonsense input. That is a convenience and a missing-function gap, not an accuracy win over R.
