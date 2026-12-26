# Multimodel inference panel: check against R

Panel: `#alm-mmi` on the meta-regression page (`multimodel.js`, `multimodel-panel.js`).
It fits a mixed-effects meta-regression for every subset of the moderators (2^p models, p up to 10), ranks them by
AICc, AIC or BIC, and reports Akaike weights, the sum of weights of each moderator and model-averaged coefficients
(full and conditional average; revised or Buckland standard error; normal intervals).

## What was run in R

`multimodel-reference.R` (R 4.5.1 in webR) writes `multimodel-reference.json`.

| Package | Run | Not run |
|---|---|---|
| metafor 4.8-0 | `rma()` for every subset (ML and REML, `control = list(threshold = 1e-12 * max(1, var(yi)), stepadj = 0.5, maxiter = 10000)`), `fitstats()`, the helper `metafor:::.MuMIn` | |
| MuMIn 1.48.19 | `dredge()`, `get.models()`, `model.sel()` (AICc, AIC, BIC), `model.avg()` with `revised.var = TRUE` and `FALSE`, `summary()`, `confint()`, `sw()`. The package is pure R and was sourced from the CRAN source, not installed. | |
| glmulti 1.0.9 | `coef.glmulti()` (Buckland and Johnson variance), the function text from the CRAN source applied to a hand-built `glmulti` object holding the same rma fits, with `getfit` for rma as in the metafor write-up | `glmulti()` itself: its model search needs Java (rJava), which webR does not have |
| base R | exact optimum of every fit (Newton steps on the analytic score of tau2), then weights and averages from the published formulas | |

Data: 18 sets, 3 to 8 moderators, 9 to 160 studies: dat.bangertdrowns2004 (the example of the metafor write-up),
dat.bcg, dat.raudenbush1985, dat.mcdaniel1994, dat.curtis1998, dat.konstantopoulos2011, dat.linde2005, dat.bornmann2007
and 10 seeded simulations (no heterogeneity, correlated moderators, units 1000 times larger and smaller, no effect,
nine studies). 1,440 model fits (720 ML, 720 REML); 108 rankings (18 sets x 2 estimators x 3 criteria).

## Result

Largest difference, page against R:

| Quantity | against the exact optimum | against the packages |
|---|---|---|
| tau2 (relative) | 3.8e-10 | metafor 2.4e-9; 2.1e-5 on the small-unit set |
| coefficients (relative to the larger of value and SE) | 1.1e-10 | metafor 1.4e-10; 3.1e-6 on the small-unit set |
| log-likelihood (absolute) | 3.4e-11 | metafor 5.4e-10 |
| AICc, AIC, BIC (absolute) | | metafor `fitstats()` 1.1e-9 |
| Akaike weights (absolute) | 1.6e-12 | MuMIn 4.0e-11 |
| sum of weights (absolute) | 1.4e-12 | MuMIn 5.8e-11, glmulti 5.8e-11 |
| averaged estimate | 7.9e-11 | MuMIn 1.6e-6 (small-unit set; 9.1e-11 elsewhere), glmulti 9.6e-7 |
| averaged SE (relative) | 1.3e-10 | MuMIn 3.7e-6 (small-unit set; 1.1e-10 elsewhere), glmulti variance 5.6e-6 |

The MuMIn columns leave out REML with AICc (see below).

## What R does differently, on record

1. **REML and AICc.** `MuMIn::AICc()` uses the number of studies k as the sample size; metafor's `fitstats()` uses
   k - p under REML. The two AICc values differ in all 720 REML fits, so `dredge(rank = "AICc")` on a REML fit ranks
   by a different number than metafor prints. The page follows metafor, and warns that REML likelihoods of models with
   different moderators are not comparable in the first place. For ML the two agree.
2. **AICc with too few studies.** With nine studies and three moderators under REML the largest model has
   n - df - 1 = -1. Both metafor and MuMIn return a finite AICc there. The page refuses and says how many studies are needed.
3. **`coefTable()` after `model.avg(revised.var = FALSE)`** still returns the revised standard errors (the method passes
   `TRUE` to the averaging routine); `summary()` returns the Buckland ones. The reference reads `summary()`.
4. **Small units.** metafor stops Fisher scoring on an absolute change of tau2. With effects of size 0.001 (tau2 about
   5e-8) its tau2 is 2e-5 (relative) from the optimum even with the tight control above; the weights still agree to 4e-11.
5. glmulti's default variance is the Buckland formula and MuMIn's the revised one; the same data therefore give
   different standard errors in the two packages. The panel offers both and names them.

No fault was found in the weights, sums of weights or averages of either package for ML fits.

## Not covered

- Interactions between moderators and marginality rules (glmulti `level = 2`), moderators forced into every model
  (`dredge(fixed = )`), and categorical moderators with more than two levels handled as one term: each 0/1 column is
  switched on and off on its own.
- glmulti's genetic-algorithm search (the panel always fits every subset, at most 1,024 models).
- Knapp-Hartung (t) inference inside the candidate models, MuMIn's "adjusted SE", and model-averaged predictions.
- Location-scale and multilevel models.
