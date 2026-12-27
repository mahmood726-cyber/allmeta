# Exact meta-analysis of rare events (exact-rare-events)

Exact combination of 2x2 tables with rare events, as method `exact1` of the R package **gmeta** 2.3-1
(Yang, Cheng, Xie, Qian; method of Liu, Liu, Xie 2014, JASA 109:1450-65). Engine: `shared/gmeta-exact.js`
(`AlmGmetaExact`), a line-by-line port of `gmeta.exact.indiv`, `gmeta.exact.combine` and `.Estimates`.

- No continuity correction and no large-sample approximation: each study's confidence distribution for the odds ratio is the
  mid-p value of Fisher's noncentral hypergeometric distribution; studies with no events are handled.
- Combination on the normal-quantile scale with empirical-Bayes weights; common odds ratio (median of the combined
  distribution), interval and p-value for odds ratio 1; the mixed-beta "adjusted" version.
- R's own stopping rules are reproduced: `optim` Nelder-Mead (nmmin), `uniroot(tol = 0.001)` for every quantile, the fixed
  integration grids of `.Integrate`, R's saddle-point `dbinom`/`dbeta`.
- Input: header row `study,x,n,y,m` (events and size, treatment then control). Output: tables, CSV, R script (gmeta call), JSON.

## Checked against R

`validate/gmeta-reference.R` runs the real gmeta R code (`cran/gmeta`) in webR on 6 data sets at 90% and 95%. BiasedUrn
(compiled C++, not in webR) is replaced by exact enumeration of Fisher's noncentral hypergeometric distribution; BiasedUrn itself
stops its tail sums at precision 1e-7. `hub/shared/tests/unit/exact-rare-events-gmeta.test.mjs` compares with
`validate/gmeta-reference.json`; scaled differences abs(page - R)/max(1, abs(R)):

| quantity | worst difference |
|---|---|
| combined median, interval, p-value, study intervals | 6e-8 (1e-13 on five of six sets) |
| weights, odds-ratio estimate, adjusted median, interval and p-value | 4.3e-5 on two flat-likelihood sets, 1e-13 elsewhere |

On the two flat-likelihood sets R's Nelder-Mead stops at a point that differs from the page's after 1e-16 differences in the
likelihood evaluations; both stop by R's rule.

## Optimal exact interval (opt-in panel)

`optimal-panel.js` with `shared/exact-optimal.js` gives the exact conditional interval for one common odds ratio or rate ratio from the
sum of the treatment events (Cunen & Hjort 2026, arXiv 2602.18087), with the mid-p convention and in a strict version. In 36 simulated
scenarios it was narrower than exact1 (up to 17% with very rare events) with similar coverage, and about level with Mantel-Haenszel.
It assumes the same ratio in every study. Checks and limits: `validation/exact-optimal/RESULTS.md`.

## Limits

- R fails with one study (its code drops the matrix dimension); so does the page.
- The adjusted version is not available when one arm has no events in any study (as in R).
- Method `exact2` (Tian et al. 2009, risk difference) is not implemented.
- The interval limits are exact only to uniroot's tolerance of 0.001 on the odds-ratio scale (R's rule). For odds ratios below about 0.01 this can put a limit at the end of the search bracket (a power of ten), several times off. The page keeps R's values for parity and, when any value differs by more than 1%, also shows the same confidence distribution solved to full precision (`converged` in the engine result).

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** standalone (no `ma-studies` bus integration).
- **Purpose:** Exact odds ratio for rare events, zero cells without correction (gmeta exact1).

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
