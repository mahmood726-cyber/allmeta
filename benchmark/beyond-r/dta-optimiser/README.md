# DTA optimiser benchmark (R mada vs the page's bivariate engine)

Question: does R `mada::reitsma` ever stop short of the REML optimum, and does the page's engine do better?

Method: 206 datasets (6 real mada example sets + 200 seeded simulated, k=4-10, sparse/extreme cells).
Oracle = base-R multi-start (34 starts) Nelder-Mead + BFGS on the REML profile likelihood.
"Worse" = oracle REML log-lik exceeds the fit by > 1e-4. Run: `node run.cjs` then `node analyse.cjs` (Chromium + WebR).

Result (see RESULTS.md, results.json):
- R errors 0, R non-convergence flags 0.
- R stops short of the optimum in 10 of 200 simulated datasets, 0 of 6 real ones. Largest gap 0.028 REML log-lik units.
  Effect on pooled logit sensitivity / FPR at most 0.002 / 0.004.
- The page engine is a port of mada/mvmeta and matches R in all 206 (|diff| < 1e-6), so it stops short in the same 10.
  **No claim that the page beats R is supported by this benchmark.** The finding is a reproducible small R weakness that the page inherits by design.
- Not changed: the engine, to keep exact mada parity. A polishing option would be a separate decision.
- Limits: simulated data; oracle shares one likelihood function with all candidates; Chromium/WebR only.
