# Changelog

All notable changes to allmeta are documented here. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); the project
uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html) from
v1.0.0 onward.

The `Unreleased` section accumulates work between tags. On each release
the section is renamed to that version and dated, and a fresh
`Unreleased` section is started.

## [Unreleased]

### Added
- RVE: `shared/numerics/LICENSES-rve-eigen.md` reproduces the licences of the
  LAPACK and BLAS code compiled into `shared/rve-eigen.js`. The generated
  bundle's header carries the same notices.
- RVE: rendered-browser test `hub/shared/tests/rve-meta-wasm-render.spec.mjs`
  fits R-referenced fixtures with multi-row clusters through the page.

### Changed
- Registry survival: the Guyot step is written from the equations of the 2012
  paper. When two at-risk times fall before the same curve point, it no longer
  loses events or takes seconds. Other tables give the same patients.
- Copas: the page shows which point of the selection model it reports, says when the
  result depends on the starting values, and exports an R script. In most cases
  the script gives the page's result again, and it says when it does not. It also prints
  metasens's own result. No estimate is changed.
- IPD-Meta-Pro: the "Editorial Review" help tab, which showed an invented journal
  review with scores, is now "Methods and references". No calculation is changed.
- Eleven invented reviews, written in the name of journal editors or users, are deleted.
  Files that quoted them now say that no journal took part.
- HTA: four methods in `frontierMeta.js` that returned fixed numbers (joint model,
  multi-state, landmark, pseudo-observations) are removed, and covariate-adjusted
  RMST is refused. No page used them.
- Dose-response: `shared/dose-response.js` no longer contains code from mixmeta
  (GPL-3 or later), which could not be combined with dosresmeta (GPL-2 only).
  The REML, ML and moment fits follow mvmeta 1.0.3 and the starting values are
  written from Goldstein (1986, 1989). All 724 stored dosresmeta fits still agree.
- RVE (rve-meta): `shared/rve-eigen.js` now contains LAPACK compiled from its
  BSD-licensed source instead of webR's GPL-3 build, which could not be combined
  with the GPL-2 code in `shared/rve.js`. Results agree with the earlier build to
  5e-15, and the file is 0.3 MB instead of 2.6 MB.
- RVE (rve-meta): the engine reproduces R robumeta 2.1 / clubSandwich 0.7.0 at
  1e-9 on the reference platform, R 4.6.0 on Windows x64 with LC_COLLATE=C.
  Clusters follow R's `as.factor()` order (bytewise C-locale order for text
  labels, numeric order for numeric IDs); `sum()`/`mean()` emulate Windows R's
  long double; CR2 adjustment matrices use R's own LAPACK (DSYEVR/DGEEV)
  through WebAssembly. Results can differ from R in the last digits on other
  platforms or under a non-C collation.
- RVE (rve-meta): a cluster column whose labels are all numbers is now read as
  numeric, as R's `read.csv` does: `007` and `7` are one study, and studies are
  ordered 1, 2, 10. The exported R script keeps such a column numeric. A
  numeric-looking column with an `Inf`, `NaN` or `NA` label is refused.
  Two numeric IDs are one study exactly when R's `as.character()` prints them
  alike, so long IDs keep R's partition: `1000000000000006` and
  `1000000000000008` are two studies, while `1000000000000004` and
  `1000000000000005` are one (`"1e+15"`), as in R. A column of `T`/`F`/`TRUE`/
  `FALSE` labels is read as logical, as `read.csv` does (`T` and `TRUE` are one
  study). The cluster count in the too-few-clusters message is the fitted one.
- RVE (rve-meta): CR2 needs WebAssembly. The page compiles the LAPACK backend
  asynchronously at load and waits for it; if WebAssembly is unavailable or
  blocked, CR2 fits fail with "RVE: CR2 requires WebAssembly (blocked or
  unavailable)" instead of returning a result.
- RVE: designs whose CR2 adjustment matrix has complex eigenvalues are refused
  with R's message ("invalid comparison with complex values"), as robumeta
  does. In the 16,270-configuration validation corpus this affects 7
  configurations: 2 that previously returned a result
  (`dat.moura2021::001::species.id::publication.year`), and 5 that were
  already refused with "m<=p" and now report R's complex-eigen refusal.

### Fixed
- The rare-events GLMM one-click example "Eltrombopag (Stijnen 2010)" was
  unsourced and has been replaced. Stijnen, Hamza & Ozdemir 2010 (Stat Med
  29:3046-3067) analyse the Niel-Weise catheter data, not eltrombopag; the seven
  rows named trials published after 2010, one of them a single-arm extension with
  no placebo arm. The example is now metadat `dat.nissen2007` (Nissen & Wolski
  2007, rosiglitazone and myocardial infarction, 42 trials), row for row, under
  the key `nissen2007`. Its tests now check against `metafor::rma.glmm` (R 4.6.0,
  metafor 5.2.1; `hub/shared/tests/fixtures/hero-nissen2007-reference.R`) and no
  longer against values taken from the app itself. Any number that v1.8.0 or an
  earlier release showed for the old example was computed from these unsourced rows.

---

## [1.8.0] — 2026-10-20

### Fixed
- E-value input validation distinguishes malformed number text from omitted
  confidence limits, rejects incomplete or inconsistent intervals, and clears
  stale results on refusal. Missing uncertainty no longer implies a null-crossing CI.
- Cross-design power-prior pooling at alpha=0 now estimates heterogeneity from
  RCTs alone. Observational-only input at alpha=0 displays a non-estimable result
  without crashing the plot or leaving stale export state. Earlier alpha=0
  results with mixed designs should be rerun; positive-alpha behavior is unchanged.
- Cumulative + subgroup: in the cumulative plot the per-step study labels no
  longer overlap the effect-axis tick numbers and axis title. The labels moved
  to a one-row-per-step key below the chart, the step axis is numbered, and the
  axis title sits left of the widest tick number; the chart frame and every
  plotted mark are unchanged. Layout only: no number changes. The Validate
  replay's plot text/position contract was re-pinned to the new layout and still
  runs 609,398 checks with 6 refusals. Above 300 steps the key lists the first
  300 and one row naming the rest, so PNG/PDF export keeps working at large k.
- Cumulative + subgroup page usability: the pooled-result cards and notes sit at
  the top of the Preview panel (inside the first 1366 x 900 viewport); "Load
  example" is the first control under "Studies"; no horizontal scroll at 390 px;
  the "allmeta" badge no longer covers the title; an axis tick that rounds to
  zero prints "0.00", never "-0.00". No number changes; the Validate template
  text pin was re-derived for the moved nodes (texts and labels identical).

### Added
- Merged pull requests in this release (merge order): #150, #149, #151, #133, #158, #159, #161, #162, #163,
  #164, #165 (papers 2-10); #166, #171, #167, #170, #146, #172, #160, #157, #152, #168 and the shared-tests
  limit-ma log fix (papers 11-19); already on main since v1.7.0: #143, #148, #153, #154 and the proportion-ma GLMM.
  Full CI on the exact release tree: PR #199 (candidate 4, 42a94da), 12/12 checks green.

### Fixed
- REML in the shared univariate pooling core now checks competing positive
  likelihood modes as well as the zero boundary, using adaptive score bounds.
  Corrects Pairwise70 CD006536 (τ² 0 → 0.0449546737), narrow interior peaks missed
  by a fixed grid, and failures under extreme changes of units. Fresh R/metafor
  references, adversarial regressions and impact scope are recorded in
  `docs/reml-global-validation.md`.

---

## [1.7.0] — 2026-10-18

New features for `limit-ma` and `gosh`, each in a separate "extras" section with its own Validate-in-R panel. The
original computation and each paper's validation replay are unchanged (`limit-ma` 55,524 of 55,525 with the one
documented status mismatch; `gosh` 876,760 of 876,760).

### Added
- **limit-ma** (#131): a comparison table and forest plot of bias-adjusted estimates - random effects (DL), limit
  meta-analysis, trim-and-fill (labelled a sensitivity analysis), PET, PEESE, conditional PET-PEESE and the
  three-parameter selection model (ML); a combined funnel plot with switchable layers; Egger, Peters, Q.small and
  Q.resid tests with p-values and a low-power caveat; interpretation text computed from the results. Its own validation
  corpus: 169 configurations, 16,097 checks against metafor 5.2-1, meta 8.5-0 and metasens 1.5-3. The existing
  selection-model code used by `pubbias-tests` is unchanged; the new fitting path is used only by these extras.
- **gosh** (#132): highlighting of the subsets that include chosen studies, a sortable per-study table comparing
  subsets with and without each study (no p-values), and a choice of y-axis (I², H², Q, DL τ², τ). Its own validation
  corpus: 75 input configurations, 150 FE/DL cases, 1,153,536 checks against metafor 5.2-1 `gosh`.
- **Validate-the-extras panels** check the numbers, text, labels, table structure, on-screen geometry and painted style
  of the new plots against a clean same-browser reference render. Axis labels are checked only where the scale is fixed
  by values already validated against R, and fail when more than half a tick step from their position; other axes are
  reported "not checked". The panels do not prove pixels and do not resist CSS injected into the page; a Windows Edge
  pixel test in CI covers the new plots.

---

## [1.6.1] — 2026-10-17

### Added
- **Validate in R** for `cumulative-subgroup` (#129): a live check that runs self-hosted `metafor` (4.8-0) in webR on the
  current data, and an offline replay of a declared, SHA-256-pinned corpus (1,816 configurations, 609,398 checks; 6
  documented refusals) through the page's own code, comparing every displayed number, label, control, status message
  and the page's static text. Adapter, tests and documentation only; the numerical engine is unchanged.

The `cumulative-subgroup` fixes (#124: R-export parity, CSV quoting, axis limits, refusals) shipped in 1.6.0.

---

## [1.6.0] — 2026-10-17

Figure export and a visible Run analysis step across the 13 papered apps; no computation changed.

### Added
- **Plot export** (#126) in `dose-response-ma`, `dta-sroc`, `nma`, `heterogeneity`, `pubbias-tests`,
  `multilevel-ma`, `meta-regression`, `proportion-ma`, `mh-peto`, `influence`, `limit-ma` and `gosh`: a plot selector
  (one plot or all) and export as PNG, SVG, PDF, or TIFF at 300 or 600 dpi (RGB, LZW-compressed), via the shared
  `hub/shared/plot-export.js`; the download status reports the exact number of files written, and zero on failure.
- **Run analysis** button, visible in each of these 12 apps, with a shared analysis lifecycle
  (`hub/shared/analysis-lifecycle.js`): editing inputs shows a "results out of date" notice until the analysis is run
  again; a completed run shows "Analysis updated". Apps that already re-ran on edit still do so. `screen` has no plots;
  it gains the same out-of-date and updated notices on its existing Train & rank button.

### Fixed
- **cumulative-subgroup** (#124): the R export now reproduces the page's analysis (separate Paule–Mandel fit per
  subgroup plus a fixed-effect between-subgroup Q) instead of a common-τ² moderator model; quoted CSV fields are parsed
  correctly and R string literals are escaped; subgroup names such as `__proto__` no longer fail; effect-axis limits
  are applied in both plots; the chart receipt no longer names DerSimonian–Laird.

### Verification
- No numerical function changed: every named numerical function in the 13 apps matches its pre-change SHA-256, and
  each app's offline Validate-in-R replay gives the same check count and result before and after the change
  (for example `gosh` 876,760 of 876,760; `heterogeneity` 131,781; `mh-peto` 68,461; `proportion-ma` 298,116).

---

## [1.5.0] — 2026-10-16

GOSH plot corrected to agree with `metafor::gosh`, with the faults that validation found fixed, and a one-click
**Validate in R** panel added.

### Added
- **Validate in R** for `gosh` (#121): a live check that runs self-hosted `metafor` (4.8-0) in webR on the current data and
  compares every subset estimate, I², Q (and τ² for DL) the page computes, matched by exact subset membership, plus counts,
  medians and quartiles, at 1e-9 relative; and an offline replay of a declared, SHA-256-pinned subset of the paper's corpus
  (89 effect configurations × FE/DL = 178 model runs, 876,760 checks) through the page's own code, comparing every displayed
  number, label, control, status message and the page's static text, in accepted and refused states. Adapter, tests and
  documentation only; the GOSH numerical engine is unchanged.

### Fixed
- **gosh** (#119): every non-empty subset (2^k − 1) is now enumerated, including single-study subsets, as `metafor::gosh`
  does (previously singletons were skipped, e.g. 26 rather than 31 subsets for five studies); the sampling text no longer
  claims to match metafor's defaults, the default draw count shown equals the number drawn, and invalid draw counts are
  refused visibly; refused inputs now clear the plot, medians and notices, so a stale plot is no longer left on screen after
  a refusal; X-axis (and Y-axis) limits are handled in data space — explicit limits are honoured, points outside the range
  are omitted with a visible count, and bounds are overflow-safe. Validated against `metafor::gosh` on every metadat dataset
  with effects and variances (222 effect configurations × FE/DL): 12,813,556 of 12,813,556 checks. Tests that asserted the
  old, incorrect values were replaced with values re-derived from `metafor` 5.2-1.

---

## [1.4.0] — 2026-10-15

Limit meta-analysis validated against the R package metasens, with the faults that validation found corrected and a one-click
**Validate in R** panel added; scientific-integrity fixes for the effect-size converter, forest plot and heterogeneity apps.

### Added
- **Validate in R** for `limit-ma` (#117): a live check that runs `meta::metagen` (DL) and `metasens::limitmeta(beta0)` in the
  self-hosted webR on the current data, and an offline replay of the paper's corpus through the page's own code against the
  hash-pinned R reference (55,524/55,525; the single documented exception is metasens' internal REML refit not converging for
  `dat.hartmannboyce2018`, shown as a failure, not a pass). Vendors the metasens 1.5-3 webR binary (SHA-256 pinned).

### Fixed
- **limit-ma** (#115): the funnel regression curve is drawn as βᵣ + αᵣ√(SE² + τ²) (it was a straight line); axis overrides respect
  the SE minimum and clip in data space (points outside the range are omitted with a visible count; invalid ranges keep the fitted
  results); undefined diagnostics (G² when the regression total sum of squares is zero) are exported as `null` instead of discarding
  a valid fit; stale results are cleared on refusal; unsupported log-axis toggles are disabled with a visible explanation; the header
  citation names *Biostatistics*. No estimator formula changed; validated on 169 configurations from 113 metadat datasets
  (44,772 → 55,524 of 55,525 checks).
- **effect-size converter** (#111): exact Hedges' g and SMD conversions, valid SMD from t/F, rejected bad SEs, R-parity CSV ingestion
  and persisted estimator state, with frozen metafor regression gates.
- **forest** (#112, #114): consistent modified Hartung–Knapp reproduction and I²; CSV studies are validated atomically, so a partly
  invalid file no longer silently excludes studies.
- **heterogeneity** (#113): strict imports, explicit I² conventions and diagnostic/display integrity.

---

## [1.3.0] — 2026-10-13

Validation against R for five more apps validated in F1000Research Software Tool Articles (publication bias,
three-level, proportions, Mantel–Haenszel/Peto, influence diagnostics), with the faults those validations found
corrected. Every app with a published validation now has the one-click **Validate in R** panel (see
`VALIDATION-BUTTONS.md`).

### Added
- **Validate in R** for `pubbias-tests` (#106), `multilevel-ma` (#103), `proportion-ma` (#107), `mh-peto` (#105) and
  `influence` (#109): a live check that runs metafor (and meta for Peters/Harbord) in the self-hosted webR on the
  current data, and an offline replay of each paper's corpus through the page's own code against hash-pinned R
  references (2,107/2,113 with six documented exceptions; 528/528; 298,116/298,116; 68,461/68,461 plus 106 tail checks;
  164,802/164,802).

### Changed
- `shared/alm-validate.js`: a live result is bound to the input revision it was computed for; editing or refitting
  marks it out of date, and a late result is refused (#103). Adds an exact comparison kind (#106).
- Corpus replays no longer write URL state or browser history (`hub/shared/url-state.js` `withoutWrites`) (#103).
- `shared/diagnostic-plots.js`: `baujat()` takes an optional estimator; the default (DerSimonian–Laird) is unchanged (#108).
- `shared/fragility.js` returns `null`, not `NaN`, for an uncomputed fragility index; the fragility page shows "n/a" (#105).

### Fixed
- **proportion-ma** (#104): the Freeman–Tukey back-transformation now clamps outside its finite-n domain as
  `metafor::transf.ipft.hm` does (prediction limits were wrong by up to 0.33); Clopper–Pearson intervals agree with
  `qbeta` to 1e-9.
- **mh-peto** (#105): Mantel–Haenszel risk-difference standard error now uses the Greenland–Robins variance (it was wrong
  in every configuration); p-values are computed from the upper tail directly (they were 0 for |z| ≥ 8); zero-cell study
  risk ratios use corrected totals; the export no longer labels Peto as Mantel–Haenszel when the latter is undefined;
  stale results are cleared when fewer than two studies remain.
- **influence** (#108): DFFITS includes √hat (it was wrong for every study); influential-study flags follow
  `metafor::influence()`'s rule; the Baujat plot uses the page's REML model.
- Plot rendering and saved-session fixes: NMA Pro saved-session plots (#93), cross-app plots and demo canvas conflicts
  (#96), IPD and R plot rendering (#97), IPD fitted plot/export intervals (#98), IPD ranking, survival zoom and Bayesian
  diagnostics (#99).

---

## [1.2.2] — 2026-10-11

One-click validation against R for the five apps validated in the F1000Research Software Tool Articles
(Screen, dose-response, DTA SROC, NMA, heterogeneity) (#91). See `VALIDATION-BUTTONS.md`.

### Added
- **Validate this analysis in R** (live): runs the reference R package on the user's current data in the browser
  (webR 0.5.5, R 4.5.1) and shows app vs R, difference, tolerance and PASS/FAIL, with the R, webR and package
  versions (and the paper's version where it differs): metafor 4.8-0 (heterogeneity; paper 5.2-1), dosresmeta
  2.2.0, mada 0.5.12, netmeta 3.4-0 (NMA; paper 3.7-0). Screen has no R oracle (its comparator, ASReview, is
  Python); its button says so and links to the reproducible repository.
- **Re-run full validation** (corpus): replays each paper's published corpus through the app's own code against
  the stored reference values (SHA-256 pinned; refused on mismatch), offline, reproducing the paper's count:
  heterogeneity 131,781; dose-response 724 combinations; DTA 855; NMA 410; Screen 29 comparisons over 190
  simulations. Links to the GitHub Actions run and Codespaces for full R re-execution.
- 32 webR package binaries vendored in `r-shiny/shinylive/webr/repo/` with SHA-256 pins, installed only from the
  page's own origin (no unpinned CDN).

### Changed
- `shared/webr-runner.js`: generic `runR`; pinned same-origin package repository; the unpinned
  `webr.r-wasm.org/latest` fallback is removed.

---

## [1.2.1] — 2026-10-10

Release containing the app versions validated in four further F1000Research Software Tool Articles,
so that each can cite one versioned archive. Each validated commit below is an ancestor of this release.

### Validated against reference software (full metadat corpora, the page's own code in headless Chrome)
- **Heterogeneity** (τ² estimators, Q, I², Q-profile intervals, HKSJ and prediction intervals, leave-one-out,
  Baujat): parity with metafor 5.2-1 on every model without moderators in the metadat 1.6-0 help-page examples
  (88 meta-analyses, 49 datasets, all eight τ² estimators) (#82; validated at `7cb5975`)
  ([heterogeneity-reproducible](https://github.com/mahmood726-cyber/heterogeneity-reproducible)).
- **Three-level meta-analysis**: exact I² decomposition; method-of-moments results labelled as such; the
  REML engine agrees with `rma.mv` in 44/44 configurations (#85; validated at `e735558`).
- **Small-study effect tests**: Begg exact test and ties, Peters/Harbord on raw counts, trim-and-fill by
  metafor's Fisher scoring; step-function selection model labelled experimental (#88; validated at `3dcc679`).
- **Meta-regression**: exported R script uses `test = "adhoc"` (the floored Knapp-Hartung test the page
  computes), precise t quantile, centred sums, exact permutation ties; location-scale labelled
  experimental (#89; validated at `e47acf1`).

### Fixed
- heterogeneity: exact t quantile from the shared core (the page's own bisection was off in the 7th significant
  digit); Baujat influence from the leave-one-out refit, as `metafor::baujat()`; the τ² used and its estimator
  shown for every estimator; μ and τ no longer uppercased to "M" and "T"; p-values below 0.001 shown as
  "p<0.001"; plain-language note for the DerSimonian–Laird rule below 10 studies; the export includes the
  prediction interval and the estimator (#82).
- ma-core: REML and ML τ² polished to machine precision on the likelihood score instead of stopping at an
  absolute change of 10⁻¹² (#82).
- Built-in BCG dataset (shared by several apps): four variances and one year corrected to match
  `metadat::dat.bcg` (#82).
- Rare-events GLMM: removed unsupported claims of agreement with metafor `rma.glmm`, refuse non-finite
  fits, count zero-event studies correctly (#86); test for an all-zero treatment arm (#87).

### Added
- metafor parity test for the heterogeneity app (`hub/shared/tests/heterogeneity-metafor-parity.spec.mjs`) (#82).

---

## [1.2.0] — 2026-10-07

Release that contains the four app versions validated in F1000Research Software Tool Articles, so that
the articles can cite one versioned archive. Each validated commit below is an ancestor of this release;
each has its own reproducibility repository (Docker, CI on Linux, Windows, macOS and Docker, Codespaces).

### Validated against reference software
- **Screen** (title–abstract screening with active learning): benchmark against ASReview 2.2 on 19
  labelled datasets; validated at commit `421ba13`
  ([screen-reproducible](https://github.com/mahmood726-cyber/screen-reproducible)).
- **Dose-response meta-analysis**: parity with dosresmeta 2.2.0 on its 16 usable multi-study binary
  datasets (#76; validated at `0f8b86d`)
  ([dose-response-ma-reproducible](https://github.com/mahmood726-cyber/dose-response-ma-reproducible)).
- **DTA SROC** (bivariate diagnostic accuracy): parity with mada 0.5.12 on its six datasets
  (#77; validated at `76d3e9d`) ([dta-sroc-reproducible](https://github.com/mahmood726-cyber/dta-sroc-reproducible)).
- **NMA**: parity with netmeta 3.7-0 on its 13 datasets (#78, #79; validated at `6e753c6`)
  ([nma-reproducible](https://github.com/mahmood726-cyber/nma-reproducible)).

### Added
- New apps: benefit-risk (#20), transitivity (#21), registry-survival (#22, #26, #27), search-completeness
  (#23), surrogate-validation (#24), registry-pubbias (#25), umbrella-overlap (#29), quantile-ma (#30),
  Benford screen (#31), population-transported NMA (#32), transportability (#18), Reverse-Bayes (#62),
  network meta-interpolation and distributional meta-regression (#66, experimental), exact group-sequential
  boundaries (#67), piecewise-exponential non-PH survival NMA (#69).
- Review-project studio and end-to-end shell (#5, #7–#11, #34–#46, #49–#55); offline PDF ingestion and
  extraction (#14, #47, #48); MAIF v1.0 interchange adapter (#68).

### Fixed
- Statistical-correctness and hardening passes (#4, #56, #61, #63, #70–#72); offline compliance, no external
  CDN or font references (#58–#60); two apps broken in-browser (#74); SSRF guard order (#75).
- Accessibility: aria-labels of six dta-sroc and nma controls match their visible labels (#80).

---

## [1.1.1] — 2026-06-07

Documentation release: consolidate the platform's existing validation evidence
into one citable dossier. No code or app changes.

### Added
- **`VALIDATION.md`** — verification & validation dossier that assembles the
  already-CI-gated evidence into one place: the R/Stata parity ledger (44 specs +
  19 Python engines = 63 tests, 41 R oracles, 1e-6 tolerance) with its honest
  6-app uncovered disclosure; the spec-collapse robustness falsification across
  473 Cochrane meta-analyses (55% false robustness, metafor-gated); the
  HMAC-signed Evidence Integrity Observatory bundle (54.97% FE-Wald headline,
  tamper-detection tested); and a comparative axis against published LLM
  data-extraction accuracy (numerical tuples ~49–75% / near-zero). Documents the
  54.97-vs-55.0 FE-Wald-vs-RE convention difference and states boundaries
  (parity != inferential correctness; INSPECT-SR/ROB-ME are judgement scaffolds,
  not numerically validated; single-maintainer, not third-party audited).
  Cross-linked from `BENCHMARK.md`.

---

## [1.1.0] — 2026-06-07

The integrity-and-enforcement release: make verifiable truth the product, not
app count. Eight new method apps grounded in named 2024–26 papers, four CI gates
that keep the platform's claims honest, and an end-to-end signed review pipeline.

### Added — integrity & trustworthiness apps

- **E-value** (`/evalue/`) and **Fragility index** (`/fragility/`) — thin apps
  over the R-verified shared modules (sensitivity to unmeasured confounding;
  event-count fragility).
- **INSPECT-SR trustworthiness appraiser** (`/inspect-sr/`) — faithful
  Wilkinson 2025: 21 checks across 4 domains plus an MA-level "would the
  conclusion survive" re-pool via `ma-core`.
- **Spec-collapse multiverse MA** (`/spec-collapse/`) — naive-concordance,
  naive IV-RE-collapse, and weighted-likelihood t-mixture aggregators over a
  36-spec grid; cross-language parity with the Python `spec-collapse-atlas`
  engine to 1e-6.
- **Reporting-bias / ROB-ME cockpit** (`/reporting-bias/`) — registry
  linkage-rate denominator, outcome-switching diff, and Egger-as-input feeding
  an 8-question ROB-ME missing-evidence judgement.
- **POTH — precision of treatment hierarchy** (`/poth/`) — Wigle 2025; flags
  non-informative SUCRA hierarchies (POTH < 0.5).
- **UWLS / multiplicative-heterogeneity MA** (`/multiplicative-ma/`) —
  Stanley & Doucouliagos 2015; inflates within-study variances by φ = Q/(k−1)
  instead of adding τ². Recommended as the primary estimator for observational
  syntheses.
- **Multiplicative-heterogeneity NMA** (`/multiplicative-nma/`) — the network
  generalisation of UWLS: fixed-effect contrast-based NMA with SEs inflated by
  √φ, plus an additive-vs-multiplicative AIC verdict.
- **Signed, tamper-evident review pipeline** (`/review-project/`) — a 9-stage
  SHA-256 provenance chain (HMAC sign/verify; verification locates the first
  tampered stage) that composes the integrity apps end-to-end.

### Added — enforcement gates (CI, fail-closed)

- **Single-source meta-math lint** — inventories inline τ²/I² reimplementations
  that risk drifting from the audited `shared/ma-core.js`.
- **TruthCert-on-export** — HMAC-signed, verifiable receipts on every SVG/PNG/
  PDF/JSON export across the numerical apps, bound to the current results (not a
  stale bus).
- **DOI-grounding gate** — every citation claimed in `shared/citation.js` is
  Crossref-resolved into a committed offline cache with a title-overlap check;
  caught and fixed two wrong DOIs.
- **Honest parity-coverage ledger** — generated from the actual parity specs;
  explicitly discloses which numerical apps are *not* yet R-covered.
- **Claim/code drift sweep** — catalog↔filesystem bijection (with reachability
  and a documented-pilot exempt list), README/manifest declared-count
  consistency, and parity-ledger freshness.

### Added — shared engines (oracle-verified)

- `shared/truthcert-export.js`, `shared/egger.js` (vs R `lm`),
  `shared/spec-collapse.js` (vs Python), `shared/poth.js` (closed-form),
  `shared/uwls.js` (vs R `lm`), `shared/multiplicative-nma.js` (vs an
  independent WLS oracle / `netmeta`), `shared/review-bundle.js`.

### Fixed

- Export signing previously bound the stale study bus, yielding receipts that
  did not describe the displayed result; now binds the current results only and
  warns on fail-open.
- Multi-persona review fixes: Atal-2019 page range corrected (Crossref); E-value
  guard restricted to ratio measures; fragility study-label XSS escaped;
  reporting-bias radio `:has()` fallback; INSPECT-SR "unset" excluded from the
  no-concern pool.
- Root `favicon.ico` silences the per-page `/favicon.ico` 404 console error
  site-wide on the dev/test server (one file, no per-app edits).

### Changed

- Catalog grew to 106 entries (100 repository-hosted, 6 external).
- **Inline meta-math scope** — every `P1-inline-meta-math` site was resolved.
  proportion-ma's τ² (DerSimonian-Laird / Paule-Mandel) now delegates to the
  audited `shared/ma-core.js` single source (verified bit-identical, 1e-7).
  Five legitimate divergences (gosh's DL-equivalent Q-based I² in a 2ᵏ subset
  hot loop, Truthcert1's Python repro-code string, workbench/heterogeneity's
  intentional Higgins-Thompson I² convention, cumulative-subgroup's
  between-subgroup I²) and the self-contained IPD-Meta-Pro engine (10+ sites,
  inline DL/PM verified == ma-core) are documented exemptions, not debt. The
  accepted-baseline list is now empty.

---

## [1.0.0] — 2026-06-02

First archived release. Establishes the reproducibility audit trail
(producedBy + seed + report bundle + diff), the protocol-publishing
flow, and PRISMA-P / PROSPERO-aligned tooling.

### Added — discovery & publishing

- **Method finder** (`/finder/`) — 2-3 question wizard routes 80+ apps
  down to the 1-3 that fit the user's data shape, with method-paper
  rationales for each recommendation.
- **Snapshot diff** (`/diff/`) — semantic diff of two analysis JSON
  exports; surfaces provenance (sha, version, seed) separately from
  numerical-field drift; study identity by label so re-ordering is
  not flagged.
- **Protocols** (`/protocols/`) — pre-register a systematic-review or
  meta-analysis protocol and immediately publish it as a URL. The
  whole protocol travels in the URL fragment (gzip + base64url);
  PRISMA-P 2015 completeness gauge; exports to self-contained HTML,
  Markdown, JSON.
- **Hub full-text search expansion** — indexes `shared/app-flow.js`
  blurbs and `shared/citation.js` author/title text so queries like
  "GLMM", "Hedges", "Stijnen" find the right app.

### Added — reproducibility

- **`shared/build-info.js`** — single-source `AlmBuildInfo` (app,
  version, sha, shortSha, builtAt, url) regenerated by
  `scripts/regen_build_info.py`. Wired into 38 ma-studies-using apps.
- **TruthCert `producedBy` field** — embedded in the SIGNED HMAC
  payload of every receipt so tampering with provenance invalidates
  the MAC. Backward-compatible with pre-2026-05-25 receipts.
- **`shared/seed-badge.js`** — deterministic FNV-1a seed derivation,
  copy-to-clipboard badge, JSON-export embedder. Surfaced in
  nma-pro-v2 Results tab.
- **`shared/report-bundle.js`** — single self-contained HTML report
  containing inputs, results, inlined plot SVG, citations, R script,
  and AlmBuildInfo provenance. Forest-plot reference integration.
- **`shared/snapshot-diff.js`** — see Discovery section above.
- **`tests/test_release_consistency.py`** — asserts CITATION.cff,
  build-info.js, and citation.js versions stay in sync.

### Added — methodology (frontier methods over the past 6 months)

- **Cross-network bias-corrected synthesis** (`/cross-network/`) — NMA
  + IPD + observational under unified bias model (Welton/Cooper/Ades/Lu
  /Sutton 2009; Efthimiou GetReal 2017).
- **Everything model** (`/everything-model/`) — joint Bayesian
  hierarchical decomposition of outcome × time × RoB; variational EM.
- **Sequential MA with α-spending** (`/sequential-ma/`) — adaptive-
  design TSA with O'Brien-Fleming / Pocock / linear boundaries
  (Lan-DeMets 1983; Wetterslev 2008).
- **Personalised treatment effect** (`/personalised-te/`) — empirical-
  Bayes subgroup shrinkage following the PATH statement (Kent 2020).
- **Full unconditional rare-events GLMM** (`/rare-events-glmm/`) —
  Stijnen 2010 CM.AL + UM.FS without continuity correction.
- **Multi-outcome NMA** (`/multi-outcome-nma/`) — Achana 2014
  Kronecker covariance structure.
- **BMA across τ² priors** (`/bma-tau-priors/`) — Friede 2017 Bayesian
  model averaging.
- **RVE meta-regression** (`/rve-meta/`) — Hedges-Tipton-Johnson 2010
  + Tipton 2015 small-sample correction.
- **Cross-design synthesis** (`/cross-design/`) — Welton 2008 +
  Ibrahim-Chen 2000 power prior.
- **Living risk-of-bias pool** (`/living-rob-pool/`) — Elliott 2017.
- **NMA meta-regression with covariate interactions**
  (`/nma-meta-reg/`).
- **Bivariate (K-variate) random-effects MA**
  (`/multi-outcome-ma/`) — Riley 2007.

### Added — cross-app moat

- **`ma-studies-v1`** — single localStorage envelope for pairwise
  effect rows. 40 apps wired; eliminates re-typing.
- **`ma-comparisons-v1`** — NMA-shape sibling bus (arms grouped by
  studyId). nma-pro-v2 and 8 other apps wired.
- **`AlmFlow.attachContinueBar`** — inline "Continue with…" pill row
  in 32 apps; deep-links to downstream tools via `?fromBus=1`.
- **`AlmHero.attachHero`** — "Try with: ▾" canonical dataset
  dropdown in 20 apps.
- **`shared/canonical-datasets.js`** — 6 published benchmarks
  (Stijnen eltrombopag, BCG vaccine, Hasselblad smoking,
  thrombolytics, sequential demo, subgroup demo).
- **`shared/citation.js`** — Vancouver + BibTeX citations for every
  frontier method, accessible via 📑 Cite-as button in 25 apps.
- **`shared/autosave.js`** — debounced localStorage autosave in 40
  form-heavy apps; restore-on-load toast.

### Added — Bayesian / WebR

- **Bayesian NMA** (`/bayesian-nma/`) with prior-sensitivity panel.
- **WebR live R reruns** (`/webr-validator/`) — Shinylive R session
  in-browser for independent verification.
- **Verify-in-R deep-link** from 15 numerical apps.
- **R-parity proven against `metafor`, `meta`, `netmeta`, `mada`,
  `metasens`** — 239 hub-shared specs at ~1e-6 tolerance.

### Added — PWA + accessibility

- **PWA manifest + service worker + install prompt** — hub
  installable as standalone app.
- **Windows High Contrast / `forced-colors: active`** mode portfolio-
  wide (`shared/forced-colors.css`).
- **`aria-label` sweep** across ~100 app HTML files.

### Fixed — UX regressions

- **nma-pro-v8 broken-tab UX (2026-05-25)** — 8 tabs (Bayesian,
  PubBias, MetaReg, CNMA, C-STREAM, Cumulative, DoseResponse,
  Advanced) showed confusing "Run X after the main analysis" grey
  placeholders that made the app look hung. Replaced with prominent
  ▶ CTA buttons; cheap analyses (PubBias, Cumulative) now auto-run
  silently after main analysis so the tabs are populated by default.
- **TruthCert `_canonicalize` deep-sort** — earlier impl used
  `JSON.stringify(payload, sortedKeys)` which silently dropped
  per-study fields from the signed message. Fixed to a recursive
  deep-sorter; tamper-detection now actually works.
- **Workbench codemod corruption** — old codemods used first-match
  `</body>` replace which destroyed the workbench `buildReport()` JS
  template literal containing `"</body></html>"`. All codemods now
  anchor on `rfind("</body>")` with explanatory comments.
- **Cross-platform encoding** — `subprocess.run(text=True)` defaults
  to cp1252 on Windows and mangles UTF-8 stdout from node; standard
  on all test runners now uses `encoding="utf-8", errors="replace"`.

### Added — release hygiene

- **`RELEASING.md`** — step-by-step Zenodo + GitHub Release workflow.
- **`scripts/regen_build_info.py`** — single source of truth for
  version + git SHA + ISO timestamp.
- **Per-app READMEs** (`scripts/gen_app_readmes.py`) — 39 apps with
  templated "when to use", method papers, canonical-dataset worked
  examples, and reproducibility notes. Idempotent regeneration via
  `<!-- ALM-AUTO-README-BEGIN -->` markers.

### Tests

- 248 root pytest cases (Python via node subprocess for the JS
  modules).
- 19+ Playwright end-to-end specs covering hub search, method finder,
  nma-pro-v2 sanity, report bundle export, snapshot diff, protocols.
- Per-app sanity specs in 22 `<app>/tests/sanity.spec.mjs` files.

---

## Pre-1.0 history

Versions before 1.0 were untagged on `main`. The project began as a
collection of single-file HTML apps for systematic review and meta-
analysis tasks, grew to 80+ apps with R-parity-checked engines and
inter-app data buses, and is being archived at v1.0.0 with Zenodo +
JOSS for citation and peer review.

[Unreleased]: https://github.com/mahmood726-cyber/allmeta/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/mahmood726-cyber/allmeta/releases/tag/v1.0.0
