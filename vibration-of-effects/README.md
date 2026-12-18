# Vibration of effects (VoE) for pairwise meta-analysis

How far does the pooled result move when reasonable analysts make different decisions? The page enumerates every
combination of study-inclusion criteria and analytic choices, pools each with the audited `shared/ma-core.js`, and
reports the VoE metrics of the published method.

## Method and sources

- Patel CJ, Burford B, Ioannidis JPA. Assessment of vibration of effects due to model specification can demonstrate the
  instability of observational associations. *J Clin Epidemiol* 2015;68:1046-1058. Defines the VoE framework: the
  distribution of estimates and p-values over all specifications; RHR (for meta-analysis: ROR) = 99th / 1st percentile
  of the ratio estimate; RP = range of -log10 p between the 1st and 99th percentiles; Janus effect = 1st and 99th
  percentiles on opposite sides of the null; VoE plot of estimate against -log10 p.
- The authors' R code, github.com/chiragjp/voe (`R/post_process.R::summary_vibration`, commit c6430fc). Percentiles are
  R `quantile()` type 7. RP is computed from percentiles **of p**, while the paper's text says percentiles **of -log10 p**.
  These differ slightly; the page reports both (`RP` = code, `RP (text)`).
- Palpacuer C, et al. Vibration of effects from diverse inclusion/exclusion criteria and analytical choices: 9216
  different ways to perform an indirect comparison meta-analysis. *BMC Med* 2019;17:174. Meta-analysis application:
  inclusion/exclusion criteria ("all" vs "exclude studies with X") and fixed vs random effects as factors.

## What it does

- Factors: inclusion criteria from study-level tag columns (`column: all | exclude v | only v`); for 2x2 data the
  effect measure (OR, RR, log scale) and the continuity correction (0.5, 0.25, 0.1 added only to studies with a zero
  cell, or dropping those studies; the factor is removed when no study has a zero cell); fixed effect; random effects
  with tau2 estimator (REML, PM, DL, ML, SJ, HE) and CI method (Wald z; HKSJ with t(k-1), with or without the q >= 1 floor).
- Fixed effect enters the grid once, not once per tau2 estimator x CI method, so it is not up-weighted.
- Each specification with fewer than the minimum number of studies (default 2) is refused with its reason and stays listed
  in the count; the percentages are of the fitted ones. Grids above the enumeration limit (default 20,000) are refused unless you choose sampling, which
  draws distinct specifications with a stated seed (xoshiro128**).
- A header that names the same column twice is refused (a repeated tag column would otherwise be read from the last
  one, a repeated yi / ai column from the first).
- Reports: percentiles (1st, 50th, 99th), ROR (or range for differences), RP (code and text), Janus effect, share with
  p < alpha, shares below/above no effect, per-factor contributions (level medians and spread), the VoE plot,
  a CSV of every specification and a "Verify in R" script built from `voe-oracle-core.R`.

**The specifications are not independent.** They re-use the same studies. Never pool or average them as if they were
separate studies (see `spec-collapse`, P64: inverse-variance pooling of specifications shrinks the interval by about
the square root of the number of near-identical specifications). The metrics are descriptive.

## What it does not do

- No indirect comparison or network meta-analysis (Palpacuer's application was an indirect comparison; this page is
  pairwise only).
- No risk difference or other non-log-scale measures from 2x2 data (a 99th/1st percentile ratio is not defined for them);
  differences can be analysed from `yi, vi` input on the difference scale, where the range replaces the ratio.
- No per-k (number of adjusters) trend plots from Patel et al., which belong to regression-model vibration.
- Not a test: the share of significant specifications is not a p-value and has no sampling distribution here.

## Validation

See `VALIDATION_PROTOCOL.md` (pre-registered; amendments A1-A3). Node tests: `node --test "vibration-of-effects/tests/*.test.cjs"`.

- Parity: 6025 / 6025 checks against R 4.6.0 / metafor 5.2.1 (7 cases, 791 specifications: 749 fitted, 42 refused),
  including the authors' `summary_vibration()` on the oracle's specification table.
- Planted defects: 6 / 6 detected.
- Beats R (each with a test): `tests/beats-r-k1-refusal.test.cjs`, `tests/beats-r-tau2-convergence.test.cjs`,
  `tests/beats-r-rp-definitions.test.cjs`. Not better than R: the HKSJ floor (metafor has `test = "adhoc"`).

## Regenerating the oracle

On a machine with R, metafor, metadat and jsonlite (and internet access, to fetch the authors' pinned
`post_process.R`):

```
cd vibration-of-effects/tests
Rscript --vanilla oracle.R fixtures/oracle.json
```

`oracle.R` sources `../voe-oracle-core.R`, our own reimplementation of the published definitions with `escalc()` and
`rma()`; it is not the authors' code. R and package versions, the voe commit and the sha256 of the downloaded file are
written into the JSON.
