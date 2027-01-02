# B3 residual validation against R (lane res-b3, 23 Dec 2026)

Closes the "still unvalidated" list of the B3 use case. R 4.6.0, metafor 5.2.1, meta 8.5.0, metasens 1.5.3, puniform 0.2.8, metadat 1.6.0 (`r_versions.txt`).
Page side: the pages' own engines, run headlessly in Chromium (playwright) from a local static server on a fresh checkout of main (d9eead9c9), same inputs as the R side. Nothing is read from stored fixtures or from the earlier page runs.

Run order (from this folder, repo root served with `python -m http.server 8771`):
`Rscript 00_data.R`, `01`, `03`, `06`..`10` (R sides), `python 02_...py`, `04_...py`, `05_page_runs.py` (page sides), `python 11_compare.py`, `python -m pytest .`.

| Claim | R | Page vs R | Files |
|---|---|---|---|
| Peters and Harbord tests, 2x2 data (BCG k 13; Yusuf 1985 tables 6 and 9, k 18 and 20 after double-zero rows are dropped) | `meta::metabias` (method.bias Peters, Harbord), metabin OR inverse variance | 12 of 12 agree, max difference 1e-11 | 00, 01, 02 |
| Copas sensitivity-table rows (7 rows of the orthogonal line, 8 numbers each) | `metasens::copas` ngrid 20 REML | 55 of 56 agree (max 1e-6 tolerance met); ONE DISAGREES, see below | 03, 04 |
| Copas gamma0 x gamma1 grid, 400 profile-ML estimates of the effect | `metasens::copas` TE.contour | 400 of 400 agree, max difference 2e-11 | 03, 04 |
| PET and PEESE with each study left out (37 deletions + full set) | `lm` weighted, `metafor::rma` FE | 228 of 228 agree, max 6e-16. The PET-PEESE page has NO leave-one-out panel (page text searched); the page engine was re-run on each 36-study set | 05, 09 |
| limit-ma leave-one-out (page's own button) | `metagen` DL + `metasens::limitmeta` beta0, each study dropped | 228 of 228 agree, max 6e-16 | 05, 10 |
| registry-pubbias (3 cases: the page example; Hackshaw 1998 with the 5 largest-SE studies as "ghosts"; BCG log RR with 3 ghosts) | `metafor::rma` PM, z CI; PI with t on k-1 df; Egger as `lm(y/se ~ 1/se)` | 57 of 57 agree, max 1.5e-9 when R's PM is run to tol 1e-12. At metafor's default PM convergence the differences reach 2e-4 (an R setting, not a page difference) | 05, 06 |
| p-curve bin percentages (3 input sets) | independent R (`cut`, `table`) | 15 of 15 agree (14.29, 28.57, 42.86, 0, 14.29 for the B3 seven) | 05, 07 |
| p-curve tests, same 3 sets | published formulas written in R (no package) | 33 of 33 agree, max 4e-14 | 05, 07 |
| p-uniform, same 3 sets | `puniform` method P | 15 of 15 within 5e-4; max difference 2.9e-4 (puniform's own optimiser tolerance) | 05, 07 |
| LFK index (Hackshaw 37, BCG log RR 13, Hackshaw first 12) | `metasens::lfkindex`, and an independent R re-implementation of the published recipe (labelled so; it is the same formula, so it is a coding check, not independent evidence) | 6 of 6 agree, max 1.5e-9. Page 2.2244378 = metasens 2.2244378 | 05, 08 |

## Finding (page and R disagree; not tuned)
Copas, Hackshaw 1998, REML, ngrid 20: on the orthogonal-line row with publication probability 0.9296 the page gives p for residual selection bias 0.05607, `metasens::copas` gives 0.06414 (difference 0.0081). All other 55 numbers of the seven rows, including the effect, SE, CI, rho, tau, and unpublished count of this row, agree to 1e-6 or better. The consequence: at the 0.1 level (sign.rsb) neither value changes the selection of the adjusted row (row 3 is chosen by both), but the page's table would show 0.056 where R shows 0.064. Probable cause, NOT tested here: the page's header text in its exported R script says the page uses a second start for the stage-5 residual-bias fit, which can lower these p-values; the page's p being lower than R's fits that. Root cause not confirmed.

## Not validated, and why
- Page text fault (unchanged): the pubbias-tests main table row label "experimental, not validated against metafor".
- p-curve skew and flatness have no CRAN package: the R side is the published formulas written in R (agreement of two codings).
- The input sets for registry-pubbias cases 2 and 3 are real published data with an arbitrary "ghost" split, so they validate the engine, not any registry claim.

`11_comparison.csv` holds all 1,000+ rows (claim, R source, page value, R value, |diff|, tolerance, agree). `test_b3_residual.py` is the gate (denominator per group, only the known row may disagree, and a check that a disagreement is representable).
