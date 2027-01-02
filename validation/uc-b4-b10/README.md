# R validation for use-case papers B4 and B10 (network meta-analysis)

Run 2026-12-23 on Windows, R 4.6.0, netmeta 3.6.1, metafor 5.2.1, meta 8.5.0, poth 0.3.0, ebal 0.2.1 (installed from CRAN for this run).
Every `*_check.R` prints page value, R value, absolute difference and a verdict; the captured output is the `*.out.txt` next to it.
"Page value" means the app's own engine run headlessly (`*_page.cjs` / `.mjs`, same inputs as the use-case text) or, for the `exported_*.R` scripts, the full-precision numbers the page itself embedded in its downloaded R script.
Run each script from this folder: `Rscript <file>`; the node helpers from the repo root's `validation/uc-b4-b10` folder (`node <file>`).

## B4

| Claim | R reference | Page | R | Agree |
|---|---|---|---|---|
| POTH 0.669 (poth page), P-scores at full precision | poth 0.3.0 `poth::poth()` (`poth_check.R`) | 0.6692100156919449 | 0.6692100156919450 | yes, 1.1e-16 |
| POTH on the percent input as typed | poth 0.3.0 | 0.6693551999999999 | 0.6693551999999998 | yes, 1.1e-16 |
| Same, page's exported replay script (`exported_poth.R`) | poth 0.3.0 | 0.6693552 | printed POTH 0.669 | yes |
| Component page, 42 quantities (3 components x common/random x est, SE, CI, p; Q, df, tau2, I2, Q.standard, Q.diff, k m n d c) | netmeta 3.6.1 `discomb(inactive=)` (`cnma_check.R`) | engine `component-nma/cnma-multiarm.js` | discomb | 42/42, max 2.8e-14 |
| Printed call `discomb(..., inactive = "a")` on capital-letter data | netmeta 3.6.1 | n/a | runs, identical to inactive = "A" (difference 0) | page-fault note in the draft is not borne out here |
| Network meta-regression page, 57 quantities | netmeta 3.6.1 `netmetareg` (`exported_nma_meta_reg.R`) | page's embedded values | netmetareg | MATCH 57/57 |
| Transported NMA page: 6 weights, ESS, tau2, 12 league cells, 6 SEs, 6 P-scores (source and transported) | ebal 0.2.1 `ebalance` + netmeta 3.6.1 `netmeta`/`netrank`, tau2 by the repo's Paule-Mandel root (`transported_nma_check.R`) | engine `shared/transported-nma-v1.js` | packages | 39/39 |
| Same page, exported script | independent R (base R + metafor), not a package | page's embedded values | | MATCH 28/28 |
| Transportability page, 12 quantities | metafor 5.2.1 `rma(method="PM", mods=~x)` + `predict`, Knapp-Hartung when its scale factor is at least 1 (`transportability_check.R`) | engine `shared/transportability-v1.js` | metafor | 12/12, max 3e-13 |
| Same page, exported script | metafor with the interval written out | page's embedded values | | MATCH 14/14 |
| Network page: tau2 0.5989, I2 88.6%, Q 202.62 on 23, ORs and prediction intervals for B, C, D, p, P-scores (26 values at displayed digits) | netmeta 3.6.1 (`nma_netmeta_check.R`) | values displayed in the draft | netmeta | 26/26 |
| Design-by-treatment test, fixed: Q 15.22, 7 df, p 0.033 | `decomp.design` | 15.22, 0.033 | 15.2203, 0.03328 | yes |
| Design-by-treatment test, random DL: Q 4.91, p 0.671 | `decomp.design(tau.preset = tau)` | 4.91, 0.671 | 4.9071, 0.6713 | yes (see note) |
| Node-split p, six comparisons, fixed and DL | `netsplit` | 0.242 0.503 0.344 0.058 0.800 0.332 / 0.891 0.989 0.276 0.434 0.754 0.772 | same to three decimals | yes |
| Node-splitting page, exported self-verifying script (DL) | netmeta 3.6.1 + metafor | page's embedded values | | 53/53 |

Note: netmeta's default `decomp.design(nm)` re-estimates tau inside the full design-by-treatment model and gives Q 4.66, p 0.701 for this network. The page's 4.91 equals `Q.inc.random.preset` with tau preset to the DL value. The text should say which.
Note: the exported node-splitting and meta-regression scripts target netmeta 3.7-0 and warned on 3.6.1; they still matched.

## B10

| Claim | R reference | Page | R | Agree |
|---|---|---|---|---|
| Global inconsistency page: Q 97.09 on 19, tau2 0.1063, I2 80.4, design Q 74.64 on 13, dQ 22.45 on 6, p 0.001 | netmeta 3.6.1 `decomp.design` (`senn_check.R`) | displayed values | netmeta | agree at displayed digits, and equal the stored 4.5.1 / 3.4-0 values to 4.3e-14 |
| Ranking page: ten P-scores (page label SUCRA), six effects vs placebo with SE and CI | netmeta 3.6.1 `netrank` / `netmeta` | displayed values | netmeta | 48/48 together with the rows above and below |
| Bucher page, metformin vs rosiglitazone through placebo: -0.004, SE 0.094, CI -0.188 to 0.180, p 0.966, link counts 4 and 6 | metafor 5.2.1 `rma(method="FE")` per link | displayed values | metafor | agree |
| Multi-outcome page, Linde response and remission: 2 tau2, covariance, 16 effects, 16 SEs | independent R implementation, not a package (repo reference construction), GLS also by `metafor::rma.mv` (`mo_check.R`) | engine `shared/multi-outcome-nma.js` | R | 35/35, max 1.3e-15 |
| NMI page, case B1: three effects and SEs, common and random, tau2, Q | metafor `rma(mods=~x)` + `predict`, then netmeta (`nmi_check.R`) | engine `shared/nmi.js` | R | 15/15, max 3.9e-14 |
| Cross-network page, case C8: anchor, PI, offsets, bias variances, synthesis | independent R implementation from metafor pieces, not a package (`cross_check.R`) | engine `shared/cross-network-synthesis.js` | R | 11/11, max 5e-15 |
| Transitivity page, example: three CVs, four standardised differences | independent base R, not a package (`transitivity_check.R`) | page code, Load example + Run | R | 7/7, difference 0 |
| CINeMA page | none: a rating tally, no statistic, no R counterpart | | | not validated against R |

## Not validated here
See the two `*_UPDATED.md` files.
