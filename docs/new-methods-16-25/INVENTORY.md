# Methods 16–25: inventory of allmeta coverage (4 Dec 2026)

Read-only survey of `F:\allmeta` (branch `harden/allmeta-engine-guards`, base main `2161cd4b`) and the packs in
`f1000_upload\dictation`. Bundle assignment per `submission_2026-10-23\RESTRUCTURE_PLAN_2026-12-02.md` (approved 2 Dec);
paper numbers and validation headlines from `RESTRUCTURE_2026-12-02\inventory.csv`.

| # | Method | App? | Folder | Paper | Validated against (headline) | Bundle | Coverage and gap |
|---|---|---|---|---|---|---|---|
| 16 | Vibration of effects | Partial (different method) | `spec-collapse` | P64 | R simulation oracle; page 31,262/31,262 | F | 36-spec multiverse (3 tau2 estimators x 2 CI x 3 outlier rules x trim-and-fill) with a weighted-likelihood summary. Not the published VoE method (Patel, Burford & Ioannidis 2015; Palpacuer et al. 2019 for meta-analysis): no RHR/RP, no Janus effect, no inclusion-criteria vibration. |
| 17 | Robust Bayesian MA | Partial | `robma` (`shared/robma.js`) | P56 | R integrate(); RoBMA 4.0.0 script acceptance only; 755/757 pre-reg | B6 | Only the 4 effect x heterogeneity models. Publication-bias components (weight functions, PET-PEESE) are not in the browser: the page exports a RoBMA R script. |
| 18 | Bayesian multilevel MA | Missing | — | (P07 frequentist rma.mv 528/528, B2; P47 2-level bayesmeta, B6) | — | — | `multilevel-ma` is REML only; `bayesian-mcmc` is a 2-level Gibbs sampler. No Bayesian 3-level model. |
| 19 | Beta-binomial (rare events) | Missing | (`rare-events-glmm` has UM.FS, CM.EL, CM.AL; UM.RS R-only) | P30 | rma.glmm 4,391/4,467 (76 residual failures) | B1 | No beta-binomial model anywhere in allmeta. |
| 20 | Refined TSA | Partial | `tsa`, `sequential-ma`, `powerma` | P46 | RTSA 0.2.2 / ldbounds 2.0.2: 2,299/2,329 | B7 | Per P46: no tau2-based (heterogeneity-adjusted) information size, no binding futility, TSA-adjusted CI not checked; pages spend alpha in total where RTSA spends per side. |
| 21 | Multivariate MA | Partial | `multivariate-ma` (P18), `multi-outcome-ma` (no paper) | P18 | mvmeta 1.0.3 / metafor: 18,682/18,682 | B2 | Bivariate only (2 outcomes). No p > 2 correlated outcomes; only `multi-outcome-ma` accepts a missing outcome. |
| 22 | Prediction intervals | Not everywhere | 25 of 67 pooling pages contain PI text (crude scan of `*/index.html`) | P44 (F), P40 (B2) are analyses, not app coverage | — | — | Crude text scan: engines may compute a PI that the page text does not name (e.g. `rare-events-glmm` has a t(k-1) PI in its optional panel). Needs a per-page functional audit. |
| 23 | GLMM, sparse binary | Exists | `rare-events-glmm` | P30 | rma.glmm (see above) | B1 | Binomial-normal GLMMs covered; 76 residual failures; no beta-binomial. |
| 24 | Competing risks | IPD only, unvalidated | `IPD-Meta-Pro` (CIF, Fine-Gray sHR, Gray test) | P60 does not check it | — | B5 | No aggregate-data CIF synthesis. |
| 25 | Recurrent events | IPD only, unvalidated | `IPD-Meta-Pro` (`RecurrentEventsMA`, `FrailtyMA`) | P60 does not check it | — | B5 | No aggregate-data rate-ratio synthesis (negative-binomial / Poisson-gamma). |

No open PR covered any of the ten (checked `gh pr list --state open`, 4 Dec).

## Pooling pages with no PI text (crude scan; to be audited functionally)
bma-tau-priors, bucher, component-nma, copas, cross-design, cross-network, diff, dose-response-ma, dta-sroc, everything-model,
evidenceos, fragility, funnel-plot, gosh-metareg, grade-sof, hsroc, influence, inspect-sr, limit-ma, living-rob-pool,
local-install, mh-peto, multi-outcome-ma, multi-outcome-nma, multiplicative-ma, multiplicative-nma, nma-meta-reg, paper,
personalised-te, pubbias-tests, quantile-ma, rare-events-glmm, rct-extractor, registry-pubbias, rve-meta, screen,
sequential-ma, spec-collapse, synthesis-journal, transported-nma, tsa, webr-validator.
Several of these are not random-effects pooling pages (e.g. tsa, fragility, screen) and need no PI; the scan's
"pooling" flag is a keyword match, not a classification.

## Reference packages available (4 Dec)
| Node | R | Packages present |
|---|---|---|
| pc2 (orchestrator) | 4.6.0 | metafor 5.0.1, metadat 1.6.0, glmmTMB 1.1.14, cmprsk 2.2.12, lme4 2.0.1, survival 3.8.6 |
| desktop-iljmsi3 | 4.6.0 | metafor 5.2.1, metadat 1.6.0, mvmeta 1.0.3, lme4 2.0.6 |
| baseimage | 4.5.2 | metafor 4.8.0, metadat 1.4.0, brms 2.23.0, rstan 2.32.7, glmmTMB 1.1.14, cmprsk 2.2.12, lme4 1.1.38 |
Missing everywhere: RTSA, RoBMA (needs system JAGS), aod, frailtypack, bayesmeta.
