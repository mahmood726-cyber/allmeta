# Prediction-interval audit: validation protocol (pre-registered)

Item 22 of `docs/new-methods-16-25/INVENTORY.md` (orchestrator worktree): a crude text scan found
prediction-interval (PI) text on 25 of 67 "pooling" pages. This audit replaces that scan with a
functional one. The commit that adds this file is the pre-registration; later changes go in
"Amendments" (A1, A2, ...) with the reason and the checks they affect. The original text below is
not edited after that commit.

Base commit audited: `2161cd4b` (origin/main at the time of the brief).

## 1. Target quantity

The 95% prediction interval for the true effect in a new study after a univariate random-effects
fit (Higgins, Thompson & Spiegelhalter 2009; Cochrane Handbook v6.5 section 10.10.4.3):

    mu +/- qt(0.975, k - 1) * sqrt(tau2 + SE(mu)^2)

undefined for k < 2. `SE(mu)` is the standard error the page reports for the pooled mean (the plain
inverse-variance SE, or the HKSJ SE when the page uses HKSJ; both are accepted, see 4.3).
Tell-tale of a z-based PI: when tau2 = 0 it equals the z confidence interval exactly.

## 2. Population (enumerated at 2161cd4b)

Unit: an **app folder** = a top-level folder of the repo tree at 2161cd4b that contains
`index.html` (`git ls-tree -r --name-only 2161cd4b`, paths matching `^[^/]+/index\.html$`):
**127 folders**. Nested copies (`*/Submission/`, `*/e156-submission/`, `*/backup_*/`, archives) are
not app folders and are excluded; non-app top-level folders (`shared`, `hub`, `tests`, `docs`,
`r-shiny`, `benchmark`, ...) have no `index.html` of their own at top level or are infrastructure,
and are excluded. `shared/*.js` engines are audited as the layer the pages call (section 5), not
as units.

Signals used to sort the 127 (from `git grep` against 2161cd4b and the extracted pages): tau2 /
REML / DerSimonian / Paule-Mandel mentions in `index.html`; `<script src>` references to shared
engines that estimate tau2; engine call sites (`AlmMaCore.pool(`, `AlmX.fit(` etc.); the page's
description meta.

## 3. Kinds of item (listed before any count)

| Kind | Definition | In scope? |
|---|---|---|
| A1 | Page fits a univariate random-effects model and shows the pooled RE mean as a primary result | **yes** |
| A2 | Page fits a univariate RE model as a component and shows the pooled RE mean beside a diagnostic, adjustment or sensitivity result | **yes** (reported separately) |
| H | Monolith / legacy app in the folder (engine in a separate HTML or JS bundle) that fits univariate RE | **yes** (attempted; may end NOT_CALLABLE) |
| B | Fixed-/common-effect only (MH, Peto, FE + trim-and-fill, FE PET-PEESE): no tau2, PI not defined | no |
| C | Meta-regression: PI at a covariate value uses residual df k - p, not k - 1 | no (observations recorded, not classified) |
| D | Bayesian: posterior predictive distribution, its own convention | no |
| E | Multivariate / multilevel / hierarchical / two-stage dose-response: own df convention | no |
| F | Network meta-analysis (netmeta-style PIs, own df) | no |
| G | DTA bivariate: prediction *regions* | no |
| W | Wrapper: reads pooled results produced elsewhere (results bus) or runs R (webR, local R) | no |
| N | No random-effects fit (checklists, extractors, calculators that take tau2 or a pooled effect as an input, sequential boundaries, screening, search, RoB tools) | no |
| X | Test fixtures / synthetic controls | none exist as app folders; the audit's own fixtures (section 4.1) are controls and never enter a page count |

Assignment at pre-registration (rule above; reassignment only by amendment after the functional
probe shows the page does or does not fit RE):

- **A1 (18)**: correlation-ma, cross-design, cross-network, cumulative-subgroup, forest-plot,
  heterogeneity, inspect-sr, living-rob-pool, multiplicative-ma, personalised-te, proportion-ma,
  quantile-ma, rare-events-glmm, registry-pubbias, review-project, rmst-ma, webr-validator, workbench
- **A2 (8)**: copas, fragility, gosh, influence, limit-ma, mh-peto, pubbias-tests, spec-collapse
- **H (7)**: HTA, IPD-Meta-Pro, Pairwiseai, Truthcert1, dosehtml, living-meta, nma-dose-response-app
- **B (2)**: funnel-plot, pet-peese
- **C (4)**: gosh-metareg, meta-regression, rve-meta, transportability
- **D (5)**: bayesian-ma, bayesian-mcmc, bma-tau-priors, mapriors, robma
- **E (5)**: dose-response-ma, everything-model, multi-outcome-ma, multilevel-ma, multivariate-ma
- **F (12)**: bayesian-nma, component-nma, multi-outcome-nma, multiplicative-nma, nma,
  nma-global-inconsistency, nma-inconsistency, nma-meta-reg, nma-pro-v2, nma-survival-nph, nmi,
  transported-nma
- **G (2)**: dta-sroc, hsroc
- **W (6)**: grade-sof, local-install, paper, synthesis-journal, webr-pilot, webr-studio
- **N (rest)**: every other folder of the 127 (computed by the test as 127 minus the lists above,
  and printed by name).

In-scope denominator at pre-registration: A1 + A2 + H = **33** folders.

## 4. Measurement (functional, not text search)

### 4.1 Fixtures (controls; synthetic except F5)
- F1 k=1: yi 0.30, vi 0.04 (PI must be absent)
- F2 k=2: yi (0.10, 0.62), vi (0.040, 0.055)
- F3 k=10, tau2 > 0: yi (-0.20, 0.05, 0.31, 0.48, 0.12, 0.75, -0.05, 0.40, 0.22, 0.90),
  vi (0.030, 0.045, 0.020, 0.060, 0.025, 0.080, 0.035, 0.050, 0.040, 0.070)
- F4 k=10, tau2 = 0: yi (0.20, 0.22, 0.18, 0.25, 0.21, 0.19, 0.23, 0.20, 0.24, 0.17),
  vi (0.040, 0.050, 0.030, 0.060, 0.045, 0.035, 0.050, 0.040, 0.055, 0.030)
- F5 k=13: `metadat::dat.bcg`, log risk ratio via `escalc(measure="RR")`
Pages that need another input format (2x2 counts, r and n, proportions, RMST differences) get the
nearest faithful translation, stated per page; if none exists the page is run on its own built-in
example and the classification uses the page's own mu, SE and tau2 (4.3 is estimator-free).

### 4.2 Reference
`docs/pi-audit/oracle.R` (R 4.6.0, metafor 5.0.1, metadat on pc2) writes
`docs/pi-audit/fixtures/reference.json`: for DL, REML and PM, mu, se, tau2 and the three candidate
PIs (t_{k-1}, z, t_{k-2}), plus `predict(rma(..., test="t"))` as an independent check of the
t_{k-1} formula, and the quantiles qnorm(.975), qt(.975, 1..12). A default `rma()` `predict()` is
z-based, so it is recorded only as the z candidate, never as the target.

### 4.3 Classification of one (page, fixture) run
From the page's own output take mu, SE, tau2, PI lower/upper. Implied quantile
`q = (hi - lo) / (2 * sqrt(tau2 + SE^2))`, tried with the plain SE and, if the page reports one,
the HKSJ SE. Classes:
- `T_K1`: q = qt(.975, k-1) (relative tolerance 1e-6)
- `Z`: q = qnorm(.975)
- `T_K2`: q = qt(.975, k-2) (k >= 3)
- `MISSING`: k >= 2 and no finite PI in the output
- `SHOWN_K_LT_2`: k = 1 and a finite PI is returned (flag, combined with the k >= 2 class)
- `OTHER`: a finite PI whose q matches none of the above
- `NOT_CALLABLE`: the pooling path cannot be executed from node; the reason is recorded
Folder class = the worst class over F2-F5 (`OTHER` > `Z` > `T_K2` > `MISSING` > `T_K1`), plus the
`SHOWN_K_LT_2` flag from F1. Where the page's tau2 estimator is DL, REML or PM, its PI is also
compared with the matching reference (abs tolerance 1e-6) and the agreement is reported; this is
secondary and does not change the class.

### 4.4 Execution
`docs/pi-audit/pi-audit.test.cjs` (node --test): loads each in-scope page's classic scripts
(inline and `src`) in a `vm` context with a `linkedom` DOM, then calls the page's pooling function
or exposed hook through a per-folder adapter written in the test file. Engines in `shared/` are also
called directly (section 5). A run that throws is NOT_CALLABLE with the error text. Node processes
are run one at a time.

## 5. Engine layer
Every `shared/*.js` engine (vendor excluded) that estimates tau2 and returns a univariate pooled
mean is called from node on F1-F5 and classified with 4.3. This explains page results; it is not
the page count.

## 6. Planted defects (must all be detected)
Applied in memory to copies of source; the test asserts the classifier reports the planted class:
1. `shared/ma-core.js` `predictionInterval`: `_qt(1 - alpha / 2, df)` -> `_qnorm(1 - alpha / 2)` => `Z`
2. same function: default df `fit.k - 1` -> `fit.k - 2` => `T_K2`
3. same function: guard `df >= 1` removed and df floored at 1 => `SHOWN_K_LT_2` on F1
4. same function: `tau2` dropped from the predictive variance => `OTHER`
5. one inline page PI (heterogeneity `piT`): the t quantile replaced by 1.959964 => `Z`
Report detected / planted.

## 7. Fix policy
No engine is changed in this PR unless the fix is a one-line t/df correction in a shared engine
whose own tests pass before and after. Everything else is listed as a follow-up with the folder,
the engine call site, and the class.

## 8. Reporting
Table: n per class / n in scope, every folder named, with the call path used. Out-of-scope
folders listed by kind with their count, so the 127 add up. Observations on C/D/E/F/G folders that
show a PI (df or quantile) are reported as notes, not classified.

## Amendments

**A1 (reference).** The R on pc2 reports metafor **5.2.1** (not 5.0.1 as written in 4.2); the
version is recorded in `fixtures/reference.json`. At first run the REML and PM references differed
from every page by up to 3e-4 on F2 because metafor's default convergence threshold stops near
1e-5; `oracle.R` now fits with `control = list(threshold = 1e-12, maxiter = 10000, tol = 1e-12)`.
Affects only the secondary R comparison (4.3), never the class.

**A2 (kinds, after the functional probe).** (a) `dosehtml` (Dose Response Pro) is a dose-response
app: H -> E. (b) `nma-dose-response-app` (NMA Dose Response Studio) is a network dose-response app:
H -> F. (c) `gosh` and `mh-peto` fit a univariate RE model but never display its pooled mean (gosh
shows the distribution of subset estimates; mh-peto uses a DL model only inside its fragility
index): A2 -> new kind **I** (RE fit internal, pooled mean not displayed), out of scope. Their
functional runs are still recorded in the test. In-scope denominator: 33 -> **29**
(A1 18, A2 6, H 5). The 127 still add up: N stays 58.

**A3 (class rule).** A page that returns the t_{k-1} PI on every k >= 3 fixture but withholds it at
k = 2 is classed `T_K1` with the flag `k2Missing` (a conservative display choice, not a wrong
interval); without this rule `MISSING` on F2 alone would outrank it. Affects proportion-ma and HTA.

**A4 (reporting).** A PI that exists only behind an option that is off by default is classed by
that option's output and flagged `opt-in` in the table (multiplicative-ma, rare-events-glmm).


### Amendments made when the PIs were fixed (branch `new/pi-fixes`, after the audit)

These change no class rule in 4.3, no fixture and no planted defect; planted detection stays 5 / 5.
The classes recorded at 2161cd4b are kept in `pi-audit.test.cjs` as `was:`.

**A5 (adapter input, personalised-te).** The page's "overall pooled effect" is a random-effects pool
of the G subgroup estimates, so its PI uses t with G - 1 df. With the original input (two subgroups
alternating) a correct PI would be classed against the fixture's k and read `OTHER`. The input is now
one study per subgroup (G = k), under which the overall pool is the fixture's PM pool and is compared
with R (`method: 'PM'`). At 2161cd4b the page returned no PI under either input.

**A6 (k of the fit, pubbias-tests).** The pooled estimate on that page is the trim-and-fill fit on
k + k0 studies (observed + imputed), as `metafor::trimfill` refits it. An adapter may now report
`kFit`, the number of studies in the fit whose PI is shown; the run is classified against that k
(only if kFit >= the fixture's k). pubbias-tests sets kFit = k + the page's own displayed `tf_k0`
and refuses the run if the engine's count differs. `oracle.R` now records qt(.975, 1..20) (was
1..12; k + k0 reaches 14), regenerated with the same R 4.6.0 / metafor 5.2.1: every fixture value
is byte-identical, only the new quantiles and the `generated` stamp differ. Checked separately
against `trimfill(rma(yi, vi, method = "REML"))` with the PI computed as
`b +/- qt(.975, k - 1) * sqrt(tau2 + se^2)` on F3, F4, F5: agreement to 1e-10.

**A7 (R tolerance, copas).** copas's unadjusted REML pool stops where metafor's default Fisher
scoring stops (metasens starts its optimiser from that point), so its tau2 differs from the
tight-convergence reference by up to 4e-7 and its PI by up to 2e-6. Its secondary PI comparison
with R uses 1e-5 (adapter field `rPiTol`); the mu / tau2 comparison stays at 1e-6.

**A8 (A4 revisited).** multiplicative-ma and rare-events-glmm now show the PI by default. Their
adapters report `piByDefault` from the page's own state (multiplicative-ma: the `re-details` box's
default read from the page markup, which the DOM stub does not parse, and the `details` option the
page passes to its R check; rare-events-glmm: the PI card in the main summary, which must equal the
optional panel's PI to 1e-9), and the test asserts it for those two folders.
