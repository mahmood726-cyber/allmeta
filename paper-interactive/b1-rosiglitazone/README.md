# Paper B1, rosiglitazone use case: interactive version

`index.html` is one self-contained file: the use-case text of Paper B1 (as dictated; `paper-text.json`), the 42
rosiglitazone trials (`dat.nissen2007`, myocardial infarction), and the calculations. It loads nothing from the
internet (the Content-Security-Policy allows no network) and works offline. A reader can leave out trials, edit counts,
change the continuity correction of the inverse-variance method, and see the Peto, inverse-variance and beta-binomial
results change beside the text. The page also writes an R script for the current settings.

Starting numbers equal the paper: Peto 1.43 (1.03 to 1.98), inverse variance 1.26 (0.93 to 1.72), beta-binomial 1.33
(0.78 to 2.26, Wald). The status line says so, and says when a setting has been changed.

No new statistics: the code is copied from `mh-peto/index.html` (Peto, inverse variance; the only changes are that the
continuity correction is a parameter and the code is cut down to odds ratios; the formula is the same) and `shared/beta-binomial-ma.js` (unchanged). Both are MIT, copyright Mahmood Ahmad;
the notice is in the file footer. No GPL component is included.

Rebuild after changing `template.html` or the engine: `node paper-interactive/b1-rosiglitazone/build.mjs`.

## Check of changed settings against R (`validate/`)
13 scenarios: leave out trials 41 and 42 (together and alone), leave out the four double-zero trials, correction 0.1, 0.01
and 1, an edited count, the first 10 trials, every fourth trial, two edited zero cells. R 4.5 (webR) with metafor 4.8-0 and numDeriv:
`rma.peto(drop00 = TRUE)`, and `rma(method = "EE")` on `escalc(add, to = "only0")`; for the beta-binomial the independent
base-R likelihood maximiser of `beta-binomial-ma/tests/oracle.R` (aod and glmmTMB are not in the webR bundle).
`python3 -I validate/compare.py` prints the comparison: Peto and inverse variance agree to 3e-10 (relative); the
beta-binomial odds ratio to 1e-7 and its Wald limits to 1.3e-5; all numbers agree at the two decimals the page shows. The
reference's Wald standard error uses the Hessian of the full likelihood in (b0, b1, log rho), by Richardson extrapolation
(numDeriv). An earlier version used a cruder step for rho and differed in one scenario (every fourth trial, rho about
4e-5): it gave an upper limit of 3.504 against the page's 3.507; the finer Hessian gives 3.507, so the page was right.
To rerun: `node validate/make-scenarios.cjs` (needs Playwright), then run `validate/rcheck.R` in R with metafor.

## Limits
The file runs our own code, so it makes checking easier but does not prove the numbers; the comparison with R does. The
text on the left shows the paper's numbers and does not change.
