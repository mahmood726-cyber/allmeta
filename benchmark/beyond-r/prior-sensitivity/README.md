# Live prior sensitivity (B6): what was checked

Engine: `shared/prior-sensitivity.js` (no MCMC: the effect is integrated out exactly, tau by 20-point Gauss-Legendre in log tau; the 95% CrI is the exact 2.5%/97.5% quantile of the resulting mixture of normals). Panel: `bma-tau-priors/prior-panel.js` ("Live prior sensitivity", sliders for the tau prior family and scale and for the effect prior, a sensitivity curve and tipping points).

## Reference
`reference.R` (base R only: `integrate()` and `uniroot()`, shares no code with the engine) was run in real WebR 0.5.5 (metafor 4.8-0 only to build the BCG effects) by `run-webr.cjs`; output frozen in `reference.json`.
- 32 cases = 4 datasets (5-study demo, 6 heterogeneous studies, 2 studies, BCG 13 trials log RR) x 4 tau priors (half-Cauchy 0.5 and 0.1, half-normal 1, uniform(0, 2)) x 2 effect priors (flat, N(0, 1)). Posterior mean, SD, 2.5% and 97.5% limits: largest absolute difference **5.7e-10**. Where the SD does not exist (k = 2, flat effect prior, half-Cauchy tau) both report none (2 of 32 cases).
- Tipping points (prior scale at which the CrI stops excluding 0, 5-study weak example): half-Cauchy 0.26787596 vs R `uniroot` 0.2678759563; half-normal 0.31399447 vs 0.3139944673.
- Cross-check against the page's own engine (`shared/bma-tau.js`, flat effect prior): mean and SD agree to 1e-7.
- Speed: one posterior in about 25 ms (13 studies), so a slider can refit on every input event; 60-point tipping search about 0.45 s.

## Not checked (stated plainly)
- **bayesmeta is not in the repo's WebR bundle**, so the planned count of datasets where bayesmeta's reported mode/summary differs from the exact result was **not run**. The reference is independent base-R integration of the same model, not bayesmeta. No "R package is wrong" claim is made here.
- Tipping points were compared with R for one dataset (two priors) only; the other tipping points below are engine output.
- Only the priors listed (half-Cauchy, half-normal, uniform on tau; flat or normal on the effect) and the normal-normal model: no binomial or Poisson likelihoods.

## What it shows (engine output, flat effect prior, prior scale 0.5 and where the conclusion flips)
| data | half-Cauchy | half-normal | uniform |
|---|---|---|---|
| 6 heterogeneous studies | excludes 0; flips to "includes 0" at scale 0.674 | flips at 0.769 | flips at 1.06 |
| 2 studies | includes 0 at 0.5; excludes 0 only below scale 0.0562 | below 0.154 | below 0.256 |
| 5 weak studies | includes 0 at 0.5; excludes 0 only below scale 0.268 | below 0.314 | below 0.443 |
| BCG 13 trials, demo 5 studies | no tipping in the range scanned | none | none |
With few studies, whether the interval excludes 0 depends on the prior scale; with 13 BCG trials it does not. R users must re-run a script per prior value to see this; the page shows it with a slider.
