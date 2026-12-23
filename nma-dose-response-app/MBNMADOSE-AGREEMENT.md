# nma-dose-response-app: page vs R after the #1245 consolidation

Companion to `MBNMADOSE-VALIDATION.md` (PR #1408), which measured the page on `main` and found two disagreements with R.
On the #1245 code (reference arm has no FP column; joint least-squares with the Emax / ED50 profiled) both are gone,
so this change is tests and fixtures only: no page source is touched.

R 4.6.0, independent base-R fits (`tests/mbnmadose-indep.R`); MBNMAdose 0.5.1 fixtures from #1408 for the 13-row example.
Run: `node --test nma-dose-response-app/tests/mbnmadose-agreement.test.cjs` (needs the #1245 page code).

| Quantity (contrast vs placebo at every observed dose) | main (before) | #1245 code (after) |
|---|---|---|
| FP, page powers, f(0)=0: max abs diff to R, sample13 / sim1 / sim2 | 0.048 / 0.066 / 0.175 | 8.9e-16 / 8.9e-16 / 5.6e-16 |
| FP vs MBNMAdose dfpoly, sample13 | 0.047 (0.9 posterior SD) | within 4 MCSE + 0.01 SD (test passes) |
| Emax page SSE vs R optimum, sample13 | 1.554 vs 0.0750 | 0.074968 vs 0.074968 |
| Emax, sim1 | 31.193 vs 29.638 | 29.637686 vs 29.637686 |
| Emax, sim2 | 32.441 vs 30.915 (R, same ED50 bounds) | 30.914884 vs 30.914884 |
| Emax max abs contrast diff, sample13 / sim1 / sim2 | up to 0.18 | 2.0e-8 / 1.4e-8 / <1e-8 |

Remaining difference, stated not tuned: on sim2 the unbounded R optimum has SSE 30.8611, below the page's 30.9149, because
R puts DrugB's ED50 at 75.96 while the page limits ED50 to 5 x the highest dose (DrugB: 5 x 8 = 40, and it sits there).
With R given the same bounds the two agree to 7 digits; contrasts differ from the unbounded optimum by up to 0.014.
Not covered by any R reference: AICc power selection, Hill, spline, tau2, the other methods (as in #1408).
`tests/fixtures/agreement-run-on-main-before-b4.txt` and `...-on-b4-consolidated.txt` are the captured test runs.

Note: `tests/mbnmadose-r-validation.test.cjs` in #1408 asserts the old disagreements and will fail on the #1245 code;
it is not part of this change and should be retired or inverted when #1408 and #1245 are both merged.
