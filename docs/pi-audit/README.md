# Prediction-interval audit (INVENTORY item 22)

Functional audit of the 95% prediction interval (PI) on every Ahmadmeta app folder that fits a
univariate random-effects (RE) pooled estimate, at base commit `2161cd4b`. It replaces a crude text
scan ("25 of 67 pooling pages contain PI text") with runs of each page's own code from node.

- Protocol (pre-registered, commit `9566f804`, amendments A1-A4): `VALIDATION_PROTOCOL.md`
- Target: `mu +/- qt(0.975, k-1) * sqrt(tau2 + SE^2)`, undefined for k < 2 (Cochrane Handbook v6.5)
- Reference: `oracle.R` -> `fixtures/reference.json` (R 4.6.0, metafor 5.2.1, metadat 1.6.0)
- Harness: `harness.cjs` (dependency-free DOM stub + `vm`), adapters `audit.cjs`,
  `adapters-a1.cjs`, `adapters-a2.cjs`, `adapters-h.cjs`; runner `run-audit.cjs`
- Regression test: `node --test docs/pi-audit/pi-audit.test.cjs`

## How a folder is classified
Each adapter drives the page's own code (a hook, a button listener, or the page's pooling function)
on five fixtures: k = 1; k = 2; k = 10 with tau2 > 0; k = 10 with tau2 = 0; `dat.bcg` (k = 13).
Pages that take counts get the dat.bcg 2x2 tables (or its vaccinated arms for proportions). From
the page's own mu, SE and tau2 the implied quantile `q = (hi - lo) / (2 sqrt(tau2 + SE^2))` is
compared with qt(.975, k-1), qnorm(.975) and qt(.975, k-2) (relative tolerance 1e-6), so the class
does not depend on the tau2 estimator. Where the page's estimator is DL, REML or PM, its mu, tau2
and PI are also compared with metafor (all agree within 1e-6; most within 1e-12).

## Population (127 app folders at 2161cd4b)

| Kind | n | In scope |
|---|---|---|
| A1 univariate RE pooled mean, primary | 18 | yes |
| A2 univariate RE pooled mean beside a diagnostic / adjustment | 6 | yes |
| H monolith app with its own RE engine | 5 | yes |
| B fixed-effect only | 2 | no |
| C meta-regression | 4 | no |
| D Bayesian | 5 | no |
| E multivariate / multilevel / dose-response | 6 | no |
| F network meta-analysis | 13 | no |
| G DTA bivariate | 2 | no |
| I RE fit internal, pooled mean not displayed (amendment A2) | 2 | no |
| W wrapper (reads pooled bus or runs R) | 6 | no |
| N no RE fit | 58 | no |
| **Total** | **127** | **29** |

## Result (29 in scope)

| Class | n / 29 | Folders |
|---|---|---|
| PI correct, t with k-1 df (`T_K1`) | **13** | heterogeneity, workbench, correlation-ma, rmst-ma, forest-plot, cumulative-subgroup, review-project, proportion-ma (k2Missing), multiplicative-ma (opt-in), rare-events-glmm (opt-in), HTA (k2Missing), Truthcert1, IPD-Meta-Pro |
| PI with k-2 df (`T_K2`) | **1** | Pairwiseai |
| PI with z (`Z`) | 0 | |
| PI with another quantile or variance (`OTHER`) | 0 | |
| PI missing (RE fit observed, no PI returned) (`MISSING`) | **15** | A1: cross-design, cross-network, inspect-sr, living-rob-pool, personalised-te, quantile-ma, registry-pubbias, webr-validator; A2: copas, fragility, influence, limit-ma, pubbias-tests, spec-collapse; H: living-meta |
| PI shown for k < 2 (flag) | 0 | every page refused k = 1 or returned no PI |
| Not callable from node | 0 | |

Flags: **opt-in** = the PI appears only when an option that is off by default is switched on
(multiplicative-ma: "Q-test p-value, H² and prediction interval"; rare-events-glmm: optional P30
panel "Prediction interval"), so in the default view 11 of 29 show a PI. **k2Missing** = PI from
k = 3 only (proportion-ma, HTA), by design.

Notes on the T_K1 folders: forest-plot uses the HKSJ SE (floored) inside the PI, as
`predict(rma(..., test = "adhoc"))` does; the others use the plain model SE.

### The one wrong PI
`Pairwiseai/app.js` `predictionInterval_Standard(theta, se, tau2, k, alpha, dfMethod = "k-2")`:
the default is `df = max(1, k - 2)` (IntHout 2016, superseded by Cochrane v6.5's k - 1), and
`computeEstimatorEnsemblePI` passes `"k-2"` explicitly. On dat.bcg (REML) each limit lies about 0.013
further out than the t_{k-1} PI on the log scale (0.011 on the k = 10 fixture); at k = 2 the floor
`max(1, k - 2)` gives df = 1, which happens to equal k - 1. `Truthcert1/app.min.js`, the later build of the same app, has
already been corrected to k - 1 (and refuses k < 2). By signature grep at 2161cd4b the `"k-2"` default is
also in `Pairwiseai/app.min.js`, `TruthCert-PairwisePro-v1.0-{dist,min}.html`,
`e156-submission/assets/{Main screen,TruthCert-PairwisePro-v1.0-bundle,-dist,-min}.html` and six
`_archive`/backup copies; `Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html` already has `"k-1"`.
`-optimized.html` and `pairwise-pro-v2_2_evalue (5).html` define the function in another format
and were not checked. Only `app.js` was run.

## Shared engine layer
| Engine call | Class |
|---|---|
| `AlmMaCore.pool(yi, vi)` (default) | MISSING (PI is opt-in) |
| `AlmMaCore.pool(yi, vi, { pi: true })` | T_K1 |
| `AlmMaCore.predictionInterval(fit)` | T_K1 |
| `AlmCrossDesign.fitAll(...).naive` | MISSING |
| `AlmCrossNetwork.fit(...)` | MISSING |
| `AlmQuantileMA.analyze(...)` | MISSING |
| `AlmRegistryPubbias.assess(...)` | MISSING |

`shared/ma-core.js` is already correct; most MISSING pages call `AlmMaCore.pool` without
`{ pi: true }` or pool with a local inverse-variance routine.

## Planted defects (detected / planted: 5 / 5)
P1 `_qt` -> `_qnorm` in `predictionInterval` (-> Z); P2 default df k-1 -> k-2 (-> T_K2);
P3 k < 2 guard removed (-> PI shown for k = 1); P4 tau2 dropped from the predictive variance
(-> OTHER); P5 heterogeneity page's t quantile replaced by 1.959964 (-> Z).

## Out-of-scope folders that show a PI (observed in code, not classified)
meta-regression (t with k - 2 = k - p at x-bar, correct for one moderator); transportability
(meta-regression, Knapp-Hartung t_{k-2}); multilevel-ma (t_{J-1}, total tau2, HKSJ SE);
multivariate-ma (t, k - 1); nma (netmeta-style PI, shown only with >= 2 heterogeneity df);
mapriors (its R-check panel computes a **z-based** "frequentist predictive interval" of the REML
pool to match a default `predict()`; the MAP prior itself is Bayesian); dta-sroc and hsroc
(prediction regions); bayesian-mcmc (posterior predictive).

## After the fixes (branch `new/pi-fixes`)

The follow-ups below were fixed on `new/pi-fixes`; `pi-audit.test.cjs` now expects the new classes
and keeps the 2161cd4b class of each fixed folder as `was:`. Classifier, fixtures and planted defects
are unchanged (amendments A5-A8 in `VALIDATION_PROTOCOL.md` cover adapter inputs, the k of a
trim-and-fill fit, one R tolerance and the by-default check). Denominator 29 in-scope folders.

| Class | 2161cd4b | new/pi-fixes |
|---|---|---|
| PI correct, t with k-1 df (`T_K1`) | 13 | **29** |
| PI with k-2 df (`T_K2`) | 1 | 0 |
| PI missing (`MISSING`) | 15 | 0 |
| PI with z or another quantile | 0 | 0 |
| PI shown for k < 2 | 0 | 0 |
| PI only behind an option that is off by default (opt-in) | 2 | 0 |

`k2Missing` (PI from k = 3 only, by design) still applies to proportion-ma and HTA. Out-of-scope
folders gosh and mh-peto (kind I) are unchanged (MISSING; their RE pooled mean is not displayed).
Shared engines: `quantile-ma-v1 analyze()`, `registry-pubbias-v1 assess()`, `cross-design
fitAll().naive` and `cross-network-synthesis fit()` now return the t(k-1) PI (`ma-core` unchanged).
Where a page uses the HKSJ SE (spec-collapse's HKSJ specifications), the PI uses that SE, as
forest-plot does. pubbias-tests shows the PI of its trim-and-fill fit, on k + k0 studies as
`trimfill()` refits them (matches metafor 5.2.1 to 1e-10 on F3-F5). personalised-te's overall
pool is a pool of G subgroups, so its PI (for a new subgroup) uses t with G - 1 df.

Still open: the mapriors R-check panel's z-based "frequentist predictive interval" (needs a t
quantile on the page and a matching R line; not a one-place change); cumulative-subgroup's cumulative
view (each step's PI is computed and compared with metafor in the corpus replay, but none is displayed:
its summary cards and page text are a frozen R-replay contract, so showing one needs a contract change;
the subgroup view shows the overall PI); the Pairwise Pro copies
under `Pairwiseai/e156-submission/` and `Pairwiseai/_archive/` (submission record / archives, not
edited, although `Pairwiseai/index.html` links the e156-submission pages).

## Follow-ups as recorded at 2161cd4b (fixed on new/pi-fixes except as listed above)
No engine was changed: the only wrong PI (Pairwiseai) is in an app bundle with many inlined copies,
not a shared engine (protocol section 7).
1. Pairwiseai: change the `predictionInterval_Standard` default to `"k-1"` and the ensemble call,
   in `app.js` and every inlined bundle; Truthcert1's build shows the fix.
2. Add `{ pi: true }` (or `AlmMaCore.predictionInterval`) and a PI row to: inspect-sr,
   quantile-ma, registry-pubbias, webr-validator (also compare against `predict()` in its R run),
   copas (unadjusted RE row), spec-collapse (per specification), fragility (pooled row).
3. Local pooling routines without a PI: cross-design and cross-network (engine `_ivPool`),
   living-rob-pool (`poolOverTime`), personalised-te (`fit().overall`), influence and limit-ma
   (inline pool), pubbias-tests (trim-and-fill estimate), living-meta (`LMA.metaAnalysis`).
4. Consider showing the PI by default on multiplicative-ma and rare-events-glmm.
5. cumulative-subgroup: the cumulative view's running series has no PI (the overall estimate does).

## Limitations
- Pages are run in a DOM stub, not a browser; what is classified is the value the page computes
  and passes to its display, not the rendered text. Monoliths (HTA, Pairwiseai, Truthcert1) are
  driven through their engine functions in the order their analysis routine calls them.
- Input translations: correlation-ma gets r = tanh(yi), n = 1/vi + 3; count pages get dat.bcg
  tables, so their R comparison is limited to estimator-matched continuous fixtures.
- The regression test needs the audited folders on disk (full checkout, or `PI_AUDIT_ROOT`
  pointing at an extracted tree); missing folders are skipped and reported as skipped.
