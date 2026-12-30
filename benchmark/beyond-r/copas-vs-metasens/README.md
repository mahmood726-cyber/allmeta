# Copas selection model: allmeta page engine vs R `metasens::copas`

Question asked: on the 21 data sets in `copas-fix-21-cases-with-R.json`, where does `metasens::copas` fail or stop at a worse optimum, and is the page better?

**Short answer: the page is only better at stage 5 (the four-parameter fit), where it already had a second start (#1191). At stage 4 (the three-parameter fit) it is a faithful copy of metasens and shares its 17 short stops. Adding extra starts at stage 4 fixes 16 of the 17 but changes no headline adjusted estimate or p-value on the 21 cases, so I did not change the page.**

## Method
- `page-run.cjs`: runs `shared/copas-core.js` (the engine of the page) on each case with the HTA page's settings (metafor REML start, ngrid 20, sign_rsb 0.1, level 0.95). Output: `page-results.json` (171 points on the orthogonal lines; sim06, sim08 and sim10 have only 1 point each).
- `oracle-body.R` / `gen-r.cjs` / `webr-run.cjs`: in the repo's own WebR bundle (R 4.5.1, metasens 1.5-3, meta 8.3-0, metafor 4.8-0) run `metasens::copas(metagen(y, se))` for every case, recording errors, warnings and convergence codes, then at every gamma point of the line run an independent oracle: 15 (three-parameter) or 36 (four-parameter) L-BFGS-B starts spread over rho, tau and beta, each polished with Nelder-Mead, using metasens's own objective (`metasens:::copas.loglik.without.beta` / `.with.beta`). A fit is "short" when its negative log-likelihood is more than 1e-6 above the oracle minimum.
- `oracle-raw.tsv` is the raw output; `results.json` the per-case summary.

## Results (171 points, 21 cases)
| | metasens | page |
|---|---|---|
| errors | 0 of 21 cases | n/a (0 refused) |
| warnings | 9 of 21 cases (NaNs produced, etc.) | n/a |
| L-BFGS-B convergence code not 0 | 1 point (hta_unit, code 52) | |
| stage 4 (3-param) short of the optimum | 17 points in 8 cases | 17 points in 8 cases (identical, a port) |
| stage 5 (4-param) short of the optimum | 32 points in 9 cases | 26 points in 6 cases |
| cases with any short point | 12 of 21 | 9 of 21 |
| largest gap in negative log-likelihood | 2.0 (sim03) | 1.7 (sim03) |

Headline outputs (adjusted estimate, residual selection-bias p) are the same in the page and metasens for all cases to the printed digits, except sim07 where the p differs in the 5th digit (0.38097 vs 0.38094). egger2001 and hta_unit give no adjusted estimate in either.

Short stops that change a displayed number (the slope-point estimates, `TE.slope`) exist in both. Whether those intermediate numbers are "wrong" depends on the question: they are not the maximum likelihood estimate, but they are what R shows.

## The fix I tried and did not ship
`stage4-multistart.patch` adds three more starts per point at stage 4 (previous point's solution, mirrored rho, half-size start) and keeps the best. It reaches the oracle optimum at 16 of the 17 points (the last stays 1 point short) and improves stage-4 likelihood by up to 0.85 (sim07). But:
1. No adjusted estimate or p-value changes on the 21 cases (checked, see above), so the user-visible gain is nil here.
2. It breaks R-parity tests that pin the page to metasens: `copas-cases` small_k_10 and small_k_negated_10 (TE.slope at one point differs 136% from R, because the page would now sit at a better optimum than R), `copas-stage5-starts` and `copas-reference-disclosure` (the stage-5 second start is no longer needed on hta_unit).
Making the page disagree with R on a displayed slope estimate is a product decision for Mahmood, not something to slip in. `oracle-stage4-bad-points.json` holds the data, oracle minima and page values for the 8 affected cases, enough to write the test once the decision is made.

## Not verified
- The oracle is a multi-start search, not a proof of the global optimum; a lower value than metasens's is a real feasible point, a "no gap" is not a proof.
- Only 21 cases; real-world frequency of short stops is unknown.
- The fixture's own R run (R 4.5.1 / meta 8.5) and this WebR run (meta 8.3) may differ slightly in the REML start; the page was run with its own start.
