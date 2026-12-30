# IA2 / ICCOMRA for log odds ratios

Implemented from Yang, Shi, Xu, Zhu and Tong, *An absolute measure of
heterogeneity for lnOR in meta-analysis*, arXiv:2609.19211v1, dated 16 September
2026 in the supplied text. The supplied 32-page text was read in full, including
references and appendices. No network was used. Study labels, years and data
below were checked against this supplied source, not original trial reports.

**Checked on 16 cases against an independent base-R 4.6.0 re-computation:**
eight input datasets, each with PM and DL. These are one published binary
example, one explicitly specified continuous-to-lnOR sensitivity reconstruction
of that same example, and six deterministic synthetic datasets. They are not
16 independent published examples. No Cochrane data were used.

**Existing software status:** existing software possible, not checked here.
The requested Tong group page (math.hkbu.edu.hk/~tongt) could not be checked
under the no-network constraint. This is an arithmetic/implementation check,
not a comparison with author software, an accuracy ranking, or a coverage study.

## What was built

`shared/ia2-heterogeneity-lnor.js` exposes pure numerical functions through
CommonJS and the browser global `AlmIA2LnOR`, without DOM/network access:

- `fromTau2(tau2)`: ICCOMRA or its plug-in estimate, `tau2 / (tau2 + pi^2/3)`,
  returned as a fraction. `tau2` must be nonnegative and on the lnOR scale.
- `estimate(yi, vi, {method: 'PM'})`: returns `k, method, tau2, ia2, Q,
  QRandom, mu`; `vi` are sampling variances, not standard errors. Uses the
  existing canonical `ma-core.js` PM solver; `'DL'` is the only alternative.
  PM solves generalized Q(tau2) = k-1, with tau2 = 0 when Q(0) <= k-1.
- `fromCounts(studies)`: natural-log odds ratios and reciprocal-cell variances
  from `{eventsT,nT,eventsC,nC}`. All four cells must be positive. Zero cells
  are refused explicitly because the paper supplies no correction rule.
- `fromSmd(smd, variances)`: scales supplied SMDs by pi/sqrt(3) and their
  variances by pi^2/3. It does not select a Hedges-g convention.

Estimation refuses k < 2, malformed/mismatched/sparse arrays, nonfinite values,
nonpositive variances, unsupported options, impossible counts and numerical
overflow with clear errors. Inputs are not mutated; PM convergence is checked.
The population measure is independent of study sample size; the finite-sample
estimate can change with sampling precision. It is not generic I-squared for
RR/HR, raw odds ratios, correlations or arbitrary outcome scales.

No page wiring, pooled-effect confidence intervals, prediction intervals,
HKSJ inference, logit or Fisher-z transform is exported. Thus no un-floored
HKSJ, wrong-df prediction interval or boundary logit/Fisher computation is
introduced. The test harness computes normal/Wald intervals only to compare
the paper's Figure 5. Those are not new library inference outputs.

## Readability of the supplied extraction

The literal glyphs in equations (9)-(13), (15), the Appendix A display and
(S1)-(S2) cannot all be read: pi, tau, square roots, distribution symbols and
fraction placement are damaged. In particular, (12)-(13) show a denominator
ending in `2/3`; copying this as the number two would be wrong. The unit-variance
logistic model in Proposition 1 determines the standard-logistic variance
pi^2/3. Independently, the printed mappings 0.3 -> 0.084 and 3 -> 0.477 in
section 4.1, and 0.088 -> 0.026 in section 4.3 agree with that constant and
contradict 2/3. The pi/sqrt(3) conversion is likewise determined by that model
and corroborated by the SMD/converted-lnOR pairs. This is a mathematically
determined reading supported by the prose and numbers, not a literal claim
that the missing glyphs were visible.

No attempt was made to guess the unreadable Appendix B approximation displays
or implement their simulation. Equation (15) is not transcribed as an
independent shortcut: DL uses readable (14) through the existing core, then the
plug-in transform. The precise Hedges-g and sampling-variance convention for
section 4.3 is not specified in the text, so the continuous reconstruction is
explicitly a sensitivity calculation below. No PDF or author code was available
for resolving these limitations offline.

## Published Table 1 inputs

All values below are transcribed into `table1.csv` and asserted in the tests.
Each arm cell is N / mean reduction (SD) / responders. All five rows match the
supplied Table 1, including the study labels and years.

| Study | Fluoxetine | Placebo |
|---|---|---|
| Almeida (2005) | 7 / 9.14 (4.02) / 4 | 9 / 8.14 (4.54) / 6 |
| Atkinson (2014) | 113 / 23.7 (11.27) / 71 | 103 / 24.3 (11.27) / 64 |
| Emslie (1997) | 48 / 20.1 (13.19) / 27 | 48 / 10.5 (14.84) / 16 |
| Emslie (2014) | 112 / 22.6 (13.44) / 68 | 117 / 21.6 (13.74) / 70 |
| Weihs (2018) | 110 / 24.8 (12.27) / 86 | 112 / 23.1 (12.49) / 70 |

## Printed numerical checks

Matching means rounding to the printed precision, not increasing tolerances
until an example agrees. Section 4.3's repeated numbers are listed once.

| Quantity / printed input | Printed result | Re-computation | Outcome |
|---|---:|---:|---|
| Binary PM tau2, five Table 1 studies | 0.088 | 0.0879065136193133 | Match |
| Binary IA2 | 0.026 | 0.0260249788093976 | Match |
| Plug-in tau2 = 0.088 | IA2 = 0.026 | 0.0260519 approximately | Match |
| Plug-in tau2 = 0.138 | IA2 = 0.040 | 0.0402583 approximately | Match |
| Printed SMD tau2 = 0.042 and 0.0421, scaled to lnOR | IA2 = 0.040 | tau2/(1+tau2) | Both match |
| SMD sensitivity PM tau2 | 0.042; later 0.0421 | 0.0421269573034358 | Both match |
| SMD sensitivity IA2 | 0.040 | 0.0404240164868604 | Match |
| Converted-lnOR sensitivity PM tau2 | 0.138 | 0.138592134402164 | **Does not match: rounds to 0.139** |
| Converted-lnOR sensitivity IA2 | 0.040 | 0.0404240164868604 | Match |
| Section 4.1 population tau2 = 0.3 | ICCOMRA = 0.084 | 0.083568529212546 | Match |
| Section 4.1 population tau2 = 3 | ICCOMRA = 0.477 | 0.476957534916865 | Match |

The rounded 0.138 plug-in check does not establish that Table 1 reproduces
0.138. These are separate checks. Likewise, plugging in the printed SMD tau2
does not establish which Hedges-g estimator the authors used.

All Figure 5 point estimates and CI endpoints tested are shown below as
printed. Binary rows use Table 1 counts directly. Continuous columns use the
disclosed sensitivity convention: pooled SD, exact gamma-ratio Hedges correction
`J = Gamma(df/2)/(sqrt(df/2)*Gamma((df-1)/2))`, `df = nT+nC-2`,
`g = J*(meanT-meanC)/SDpooled`, and
`var(g) = 1/nT + 1/nC + g^2/(2*(nT+nC))`. This convention is not attributed
to the paper. All study and pooled limits here use a normal 0.975 quantile.

| Figure 5 row | lnOR: estimate (95% CI) | clnOR: estimate (95% CI) | SMD: estimate (95% CI) |
|---|---|---|---|
| Almeida (2005) | -0.41 (-2.45, 1.63) | 0.40 (-1.40, 2.19) | 0.22 (-0.77, 1.21) |
| Atkinson (2014) | 0.03 (-0.52, 0.58) | -0.10 (-0.58, 0.39) | -0.05 (-0.32, 0.21) |
| Emslie (1997) | 0.94 (0.12, 1.77) | 1.23 (**0.18**, 1.98) | 0.68 (0.27, 1.09) |
| Emslie (2014) | 0.04 (-0.49, 0.57) | 0.13 (-0.34, 0.60) | 0.07 (-0.19, 0.33) |
| Weihs (2018) | 0.77 (0.17, 1.36) | 0.25 (-0.23, 0.73) | 0.14 (-0.13, 0.40) |
| Overall | 0.35 (-0.06, 0.77) | 0.31 (-0.13, 0.76) | 0.17 (-0.07, 0.42) |

All 18 binary numbers match. Of the 36 continuous/converted sensitivity
numbers, 35 match. Emslie (1997)'s printed converted lower limit **0.18**
recomputes as **0.48**. The test explicitly records that discrepancy; it does
not treat the printed limit as reproduced or claim its cause is known.

## Independent R check

`reference.R` runs in base R only and imports the published/synthetic CSVs.
Its PM uses `uniroot` with a variance-based bracket (Brent-style solver),
independently of JavaScript's canonical doubling/bisection solver. DL uses its
closed-form moment equation. No JavaScript result is supplied to R.

The 16 cases compare tau2, IA2, Q and pooled lnOR at absolute tolerance 1e-10;
the tiny-scale tau2 cases additionally use 1e-18. They all pass. The five binary
study effects and sampling variances are also compared directly with R.
The eight datasets are: Table 1 binary, Table 1 converted sensitivity, equal
two-study, identical effects, below-Q-threshold, unequal precision, large spread
and tiny scale. The fixed R output is retained in `reference.csv`,
`reference-inputs.csv` and `study-reference.csv` so normal unit tests need no R
installation or network. Reproduction regenerates these files from inputs.

Runtime checked: R 4.6.0 (2026-04-24 ucrt), Node v24.15.0, Python 3.13.13.
R emitted LC_* locale startup warnings but finished successfully with finite
numeric output. No external R packages were loaded.

## Fail-first evidence and serial checks

Before the first green unit run, the real library constant was temporarily
changed from `Math.PI * Math.PI / 3` to `2 / 3`. The same unit suite, filtered
to `paper printed binary`, failed: **1 test, 0 passed, 1 failed**, with
`0.116 !== 0.026`, exit 1. The original bytes were restored in a `finally`
block. The log is retained in the requested local scratch notes. This catches
the specific extraction-driven denominator error rather than merely an import
or missing-file failure.

All commands were run one at a time:

| Check | Result |
|---|---|
| `Rscript --vanilla validation/ia2-heterogeneity-lnor/reference.R` | PASS; 16 reference cases generated |
| `node --test --test-concurrency=1 --test-reporter=tap hub/shared/tests/unit/ia2-heterogeneity-lnor.test.mjs` | **32 passed, 0 failed** |
| `python tests/lint_repo.py` | Cannot run: file absent in this checkout |
| `python -X utf8 scripts/lint_repo.py` (actual repository lint location) | **PASS, 329 shipped assets**, 0 allowlisted; 1 accepted baseline and 1 non-gating consolidation note |
| `python -X utf8 -m pytest -q -p no:cacheprovider tests/test_readme_mojibake.py tests/test_gen_app_readmes_preserve.py tests/test_hub_groups.py tests/test_hub_sw.py` | **31 passed**; includes README-listed-count/hub contract |

Requested `shared/poisson-tte.js`, its unit test and RESULTS, and
`shared/ce-meta.js` were absent from this checkout and main's tree; local search
under the review workspace found no copies. Readable local patterns used were
`metareg-prediction.js` and its unit test, `validation/fiducial-few-study/RESULTS.md`,
and `ma-core.js`. No unrelated code was imported or rewritten to fill the gap.

## Hardcode disclosure and limits

| Material | Static / dynamic | Purpose |
|---|---|---|
| Table 1 and printed expected numbers | Static, source-backed | Explicit published test fixtures only |
| Six synthetic datasets | Static, labelled synthetic | Deterministic numerical/edge-case checks |
| R reference CSVs | Computed, then stored | Reproducible independent comparator |
| pi^2/3 and pi/sqrt(3) | Mathematical constants | Latent logistic model, not fitted data |
| Runtime estimates | Dynamic from supplied arrays | No hardcoded study effects/results in library |

No simulations, bias/coverage claims, author-code comparison, REML estimator
exposure, IA2 confidence interval, clinical grading API, sparse/zero-cell method,
or general lnRR extension was attempted. A finite-precision result may round to
one for enormous tau2. The continuous reconstruction's variance convention is
not identified by the paper; its discrepancies remain unresolved. Table 2,
simulation distributions/boxplots and Appendix B's approximation numbers were
not numerical targets of this implementation. No original trial identifiers or
source records outside the supplied paper were fetched. No E2E browser test was
needed because no page changed; the browser library export is covered in a VM.

This work does not change project/submission status and makes no release claim.
No commit, push, page integration, .gitignore edit or registry/workbook edit was
performed. Scratch notes are local only.
