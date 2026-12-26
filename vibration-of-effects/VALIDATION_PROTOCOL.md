# Vibration of effects (VoE) for pairwise meta-analysis: pre-registered validation protocol

Written and committed before any comparison run. The commit that adds this file is the pre-registration.
Later changes go in the "Amendments" section at the end (A1, A2, ...), never by editing the text above it.

## 1. Method and sources (both fetched and read on 4 Dec 2026)

- Patel CJ, Burford B, Ioannidis JPA. Assessment of vibration of effects due to model specification can demonstrate
  the instability of observational associations. J Clin Epidemiol 2015;68:1046-1058 (PMC4555355).
  Text definitions used here: RHR = "the ratio of the 99th percentile and 1st percentile HR"; RP = "the difference
  between the 99th and 1st percentile of -log10(pvalue)"; Janus effect = estimates on both sides of the null, operationally
  99th percentile > 1 and 1st percentile < 1. VoE plot: effect (x) against -log10 p (y), with the 1st, 50th and 99th
  percentiles of both marked and a p = 0.05 reference line.
- The authors' R code, github.com/chiragjp/voe, commit c6430fc21b345e97434051e02e6faaf771973948,
  `R/post_process.R::summary_vibration`. It computes the percentiles with R's default `quantile()` (type 7) on the
  analysis-scale estimate and back-transforms, RHR = HR_99 / HR_01, and
  `rPvalue = -log10(p_01) + log10(p_99)` where p_01 and p_99 are type-7 quantiles **of the p-values** (not of -log10 p).
  Because type-7 interpolation does not commute with -log10, the code's RP and the text's RP differ slightly in general.
  This is a **specification ambiguity in the source**. The app reports both: `RP` (code definition, primary, because it is
  executable and is the authors' own implementation) and `RP_text` (text definition). The voe repository's licence is
  "Other / NOASSERTION", so its code is not copied into this repository; the oracle downloads the pinned file at run time
  and records its sha256.
- Palpacuer C, et al. Vibration of effects from diverse inclusion/exclusion criteria and analytical choices: 9216
  different ways to perform an indirect comparison meta-analysis. BMC Med 2019;17:174 (PMC6747755). Meta-analysis
  application: inclusion/exclusion criteria as factors ("all studies" vs "exclude studies with X"), plus fixed vs random
  effects; Janus effect = "an ES which is in the opposite direction between the 1st and 99th percentiles"; shares of
  significant results split by the sign of the estimate. The paper does not state a minimum number of studies per
  meta-analysis nor the tau2 estimator.

## 2. What the app computes (the specification under test)

Specification grid = Cartesian product of:
- each inclusion factor (study-level tag column) with levels `all`, `exclude v1[,v2...]` (drop rows whose tag equals
  one of the values; rows with a missing tag are kept) or `only v1[,v2...]` (keep only rows whose tag equals one of the
  values; rows with a missing tag are dropped);
- binary data only: effect measure in {OR, RR} (log scale), and continuity correction in {0.5, 0.25, 0.1, drop}. A
  numeric correction is added to all four cells of studies with at least one zero cell only (metafor `to="only0"`,
  `drop00=FALSE`); `drop` removes studies with any zero cell. If no study in the dataset has a zero cell, the
  correction factor is removed from the grid (its levels would be identical) and the page says so;
- the analysis model, nested: `FE` (Wald only, no tau2 estimator) plus `RE x tau2 estimator x CI method`, with
  tau2 estimators from {REML, PM, DL, ML, SJ, HE} and CI methods `wald` (z), `hksj` (Hartung-Knapp-Sidik-Jonkman,
  t with k-1 df, no floor; metafor `test="knha"`), `hksj-floor` (q = max(1, q); metafor `test="adhoc"`). FE is listed
  once rather than once per tau2 estimator x CI method, so that FE is not up-weighted by the size of the RE sub-grid.

Per specification: k used, pooled estimate (analysis scale), SE, 95% CI, tau2, p (two-sided; z for wald and FE,
t(k-1) for hksj and hksj-floor). Pooling uses the audited `shared/ma-core.js`.

Refusal (per specification, stated reason; counted in the specification total, left out of the percentages, which use fitted
specifications only): k < kMin (default 2), an invalid variance, or a non-finite estimate or zero SE (e.g. HKSJ with identical estimates).
Grid above the enumeration limit (default 20000 specifications): refused unless the user chooses sampling, which draws
a fixed number of distinct specifications with a seeded PRNG (seed stated on the page).

VoE metrics over the fitted specifications (n_fit), percentiles = R type-7 quantiles on the analysis scale:
P1, P50, P99 of the estimate (back-transformed for ratio measures); ROR/RHR = exp(P99 - P1) for ratio measures, range
P99 - P1 for difference measures; RP (code) and RP_text as above; Janus = P1 < null < P99 (strict); share with
p < 0.05; share with estimate below / above / exactly at the null; per factor level: n specs, n fitted, median and
P1/P99 of the estimate, share significant, share below the null.

Caution displayed on the page and README: the specifications re-use the same studies, so they are not independent;
their estimates must never be pooled as if they were (spec-collapse / P64 lesson: inverse-variance pooling of
specifications shrinks the interval by about sqrt(number of near-identical specifications)). VoE metrics are
descriptive.

## 3. Reference

- R 4.6.0 with metafor 5.2.1 and metadat (version recorded) on desktop-iljmsi3. `tests/oracle.R` is **our own
  independent reimplementation** of the published definitions: it enumerates the same specification grid with
  `escalc()` and `rma()` and computes the metrics with `quantile(type=7)`. No CRAN package implements VoE for
  meta-analysis that we know of.
- The authors' `summary_vibration()` (pinned commit above) is applied in the oracle to the oracle's own specification
  table (columns estimate, pvalue, factor_level) as a second reference for P1/P50/P99, RHR/ROR and RP (code).
- Naive-loop behaviour recorded for the beats-R checks: plain `rma()` on each subset with no k guard, with warnings
  and errors captured.

## 4. Corpus

Open datasets from metadat:
- C1 `dat.bcg` (binary, 13 trials). Factors: alloc {all, only random, exclude systematic}; era {all, exclude pre1950}
  (derived tag: year < 1950); latitude {all, exclude low} (derived tag: ablat < 30). Measure {OR, RR}; no zero cells,
  so no correction factor. tau2 {REML, PM, DL, SJ}; CI {wald, hksj, hksj-floor}; model {FE, RE}. 312 specifications.
- C2 `dat.egger2001` (magnesium, binary, 16 trials, one zero cell). Factors: size {all, exclude large} (derived tag:
  n1i + n2i >= 1000); era {all, exclude pre1990} (year < 1990). Measure {OR, RR}; correction {0.5, 0.25, 0.1, drop};
  tau2 {REML, PM, DL}; CI {wald, hksj-floor}; model {FE, RE}. 224 specifications.
- C3 `dat.hackshaw1998` (log OR given, 37 studies). Factors: design {all, only case-control, only cohort}; country
  {all, exclude USA}; era {all, exclude pre1985} (year < 1985). tau2 {REML, PM, ML, HE}; CI {wald, hksj, hksj-floor};
  model {FE, RE}. 156 specifications.
- C4 `dat.bangertdrowns2004` (SMD given, difference scale, 48 studies, missing tags). Factors: feedback {all, only 1};
  pers {all, exclude 0}; imag {all, only 1}. tau2 {REML, PM}; CI {wald, hksj-floor}; model {FE, RE}. 40 specifications.

Synthetic cases (in the fixture file, generated deterministically):
- S1 Janus: log-scale data where one subgroup favours treatment and the other harm, so P1 < 0 < P99.
- S2 small: a factor level that leaves k = 1 and one that leaves k = 0; these specifications must be refused.
- S3 floor: near-identical estimates (Q < k-1) so that hksj and hksj-floor differ.

## 5. Quantities compared and tolerances

Per specification: refusal status (exact agreement), k (exact), estimate, SE, CI bounds (absolute 1e-6), tau2
(absolute 1e-6 or relative 1e-5, whichever is larger), -log10 p (absolute 1e-6). Per case: P1, P50, P99, ROR or
range, RP, RP_text, share significant, shares below/above null (absolute 1e-6), Janus (exact), n_fit (exact), and
each per-level median and share (absolute 1e-6). Authors' `summary_vibration()`: P1/P50/P99 (back-transformed),
RHR/ROR and RP (relative 1e-6).

Pass counts are reported as n_pass / n_checks with the denominator enumerated (cases, specifications, fitted,
refused, checks per kind).

## 6. Failure classes

- App defect: the app disagrees with the oracle where the oracle follows the stated definition.
- R limitation: R errors, fails to converge or returns a value that an independent check shows is wrong.
- Specification ambiguity: the source (paper vs code) or the method admits two readings; both are reported.

## 7. Planted defects (tests/planted-defects.test.cjs)

Mutations applied to the engine source in memory; each must make the fixture comparison fail:
- D1 HKSJ p-value with df = k instead of k-1.
- D2 HKSJ p-value with the normal instead of the t distribution.
- D3 percentiles by nearest rank (type 1) instead of type 7.
- D4 continuity correction added to every study instead of only to studies with a zero cell.
- D5 `exclude` level also drops rows with a missing tag.
- D6 HKSJ floor not applied for hksj-floor.

## 8. What counts as "beats R"

A claim is made only with a `tests/beats-r-*.test.cjs` that shows it against the committed fixture. Pre-registered
candidates (each reported as shown or not shown):
- B1 per-specification refusal at k = 1: a naive `rma()` loop returns a "random-effects" estimate and p-value for a
  single study; the app refuses that specification with a reason (counted in the specification total, not in the percentages).
- B2 if any specification makes `rma()` error or fail to converge while the app returns an estimate confirmed by an
  independent check (profile likelihood via `optimize()`), that is a beats-R item; otherwise reported as not shown.
- B3 both RP definitions reported, with the code definition matching the authors' `summary_vibration()`; the authors'
  code reports only one. (Reports something R does not.)
Not claimed: the HKSJ floor (metafor has it as `test="adhoc"`; this is parity).

## Amendments

- A1 (4 Dec 2026, after the first oracle run). The first run used `rma()` with default control. 536 of 749 fitted
  specifications agreed on every per-specification check (5308 / 6025 checks); every disagreeing specification was a REML, ML or PM fit, with tau2 differing by up to 4.6e-3 (relative),
  which pushed estimates, SEs and -log10 p past 1e-6. Root cause: metafor's default convergence settings. PM uses
  `uniroot(tol = .Machine$double.eps^0.25)` (about 1.2e-4) and REML/ML use Fisher scoring with `threshold = 1e-5`.
  Independent check on dat.bcg (OR, all 13 trials, PM): the default fit gives tau2 = 0.341176212155, which leaves the PM
  estimating equation (generalised Q - (k-1)) at 7.5e-4. `uniroot(tol = 1e-15)` gives 0.341205102178, and so does
  `control = list(tol = 1e-12)`; the app gives 0.3412051021778679. The oracle's reference fit now uses
  `control = list(tol = 1e-12, threshold = 1e-12, maxiter = 1000)`. The default-control fit is still recorded for each
  specification (`naive`). Affects the per-specification estimate, se, ci, tau2 and -log10 p checks, and through them
  the metrics. Tolerances unchanged.
- A2 (4 Dec 2026, added after seeing the A1 result, so post hoc rather than pre-registered). New beats-R candidate
  B4: with default control, metafor's REML/ML/PM tau2 is off the root of its own estimating equation by more than the
  1e-6 / 1e-5 relative tolerance in some specifications, while the app solves the equation to machine precision.
  Shown by evaluating the estimating equations (PM: generalised Q = k - 1; REML/ML: score = 0) directly in the test,
  which does not depend on either implementation.
- A3 (4 Dec 2026). B2 (R errors or non-convergence) was not observed: with either control setting, `rma()` returned
  a fit for every specification with k >= 2 in the corpus (0 r_error). B2 is reported as not shown.
- A4 (15 Dec 2026, post hoc, wider R check). `hub/shared/tests/unit/vibration-of-effects-r-validation.R` runs the same
  R definition on 14 new seeded cases (6 of 2x2 tables, 8 of effects with variances; 4161 specifications, 2807 fitted,
  1354 refused) with all six tau2 estimators and all three CI methods, fitted in standardised units. The page agrees
  with R on every one of 26956 checks (estimate and SE to 2e-13 in SE units, CI bounds 1.6e-9, tau2 4e-13). Two
  metafor limitations were seen and are recorded in the fixture rather than scored against the page: with tight
  control `rma()` REML / ML stopped at a lower likelihood than the exact optimum in 6 specifications (in one case at
  tau2 = 0 where the restricted likelihood is 0.05 higher at tau2 = 0.0011, the page's value), and `rma(method =
  "PM")` did not converge in 36. For those the reference tau2 is the exact optimum / exact root, passed to
  `rma(tau2 = .)`. No page fault was found.
