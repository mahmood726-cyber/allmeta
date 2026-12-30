# R-validation audit, 27 Dec 2026

Brings `AUDIT_REFRESH_2026-12-23.md` up to date with main fb2f572a7. That file read the evidence without running it, and four R references have joined main since (#1840, #1841, #1842, #1845).

## Counts

| | 23 Dec | 27 Dec |
|---|---|---|
| validated (full) | 84 | **86** |
| partial | 6 | **5** |
| none | 1 | **0** |
| no numerical output | 51 | 51 (not audited again) |
| total pages | 142 | 142 |

"Full" and "partial" are defined as on 23 December. The 33 pages of that audit were checked again. The other 109 pages were not: their class is still the one of the table of 15 December.

## What was run

On fb2f572a7, Linux, Node 22, on 27 December:

- The 100 `node --test` files under `hub/shared/tests/unit/` that hold a page to stored R output (every `*-r-validation*.test.mjs`, the `p15-r5` files for rve-meta, and the two analyse-my-data files): 1,001 tests pass, none fails, one is skipped (in registry-pubbias).
- For the references kept elsewhere (km-reconstructor, robma A11 and R1, the bivariate model of surrogate-validation, nma-pro-v2 netcontrib, dose-response fractional polynomials): 298 `node --test` tests pass, none fails.
- `pytest` for evidenceos, sequential-ma, meta-regression, bayesian-mcmc, robma, nma-pro-v2 and Pairwiseai: 239 pass, none fails, 29 are skipped because they start R or a browser of their own.

So every page counted as newly full on 23 December has a comparison with stored R output that was run and passes. **R itself was not run on 27 December**: the stored R output was compared, not made again.

The row left open on 23 December for evidenceos is settled: `evidenceos/tests/r-validation.json` is the stored output and `evidenceos/tests/test_r_validation.py` compares it.

## Pages whose class changed

| Page | 23 Dec | 27 Dec | Why |
|---|---|---|---|
| analyse-my-data | partial | **full** | `unit/analyse-my-data-r-validation.*`: metafor 4.8, 212 data sets over the five pairwise types (#1840) |
| mapriors | partial | **full** | `audit/rref-pc2/mapriors/`: RBesT 1.12.2 gMAP on 85 settings, and a third, 256-bit computation of the effective sample size where RBesT and the page differ (#1845). RBesT's own value is off there, by up to 27%. Ten rows at the edge of the definition are a difference of definition, not of accuracy |
| citation-dedup | none | **partial** | `audit/rref-pc2/citation-dedup/`: ASySD 0.4.7 on its five labelled sets (#1845). A comparison of two methods, not a match: ASySD has the higher F1 on four of the five. The page has changed since that run |

## Pages that stay partial

| Page | What has an R reference | What has none |
|---|---|---|
| robma | the ensemble without publication-bias models: RoBMA 5.0.0, 377 of 378 values within 4 Monte Carlo standard errors, with a floor on the tolerance (281 without it) | the ensemble with publication-bias models: the page does not fit it and gives an R script for it |
| Pairwiseai | pooling, risk ratios and differences with zero cells, Mantel-Haenszel, bias tests, prediction interval (metafor) | influence analysis, multilevel models, selection models |
| nma-pro-v2 | random-effects estimates, P-scores, contributions (netmeta) | POTH, net heat, Bayesian ranking |
| nma-dose-response-app | log-linear slopes: dosresmeta (44 of 48; the other four differ because the page dropped sparse placebo arms) and MBNMAdose | the other dose-response shapes in a network, and the page's own newer methods |
| citation-dedup | see above | |

## Still true from 23 December

`parity/parity-ledger.js` is built from the browser and Python tests only. It does not list the comparisons under `hub/shared/tests/unit/`, so its list of pages "without a packaged R oracle" must not be quoted as the state of validation.
