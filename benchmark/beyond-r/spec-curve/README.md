# Full specification curve: proof against R

`run-webr.cjs` enumerates every specification of `AlmMultiverse.enumerateFull` on four datasets
(BCG risk ratio, BCG odds ratio, Yusuf 1985 beta-blockers odds ratio with zero cells, and a small effect/SE example with one outlier;
a risk-of-bias label on every 4th study and a sample size on each), recomputes each one in real R
(WebR, R 4.5.1, metafor 4.8-0) and writes `reference.json`. `hub/shared/tests/unit/spec-curve.test.mjs` compares the browser engine with it.

Result at commit time: 910/917 specifications within 1e-6. The 7 others are trim-and-fill with Paule-Mandel or REML and differ by
1e-6 to 1.4e-5 (the browser engine stops the tau-squared iteration at a looser tolerance than metafor run with threshold 1e-10).
The unit test therefore uses 1e-6 for everything else and 5e-5 for trim-and-fill, and also requires the number of filled studies to match exactly.

Definitions replicated in R: `rma(method=, test="z"|"knha")`, `trimfill(estimator="L0")` for FE/DL/PM/REML,
PET = `rma(yi, vi, mods=~sqrt(vi), method="FE")` intercept, PEESE the same with `~vi`. Not included: selection models.
Re-run with `node benchmark/beyond-r/spec-curve/run-webr.cjs` (needs Playwright and network access to the WebR CDN).
