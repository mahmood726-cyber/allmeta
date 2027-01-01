# Assumption sliders: validation and scope

The offline page is `assumption-sliders/index.html`; the hub registers it in `hub/projects.js` exactly like other recent pages. It uses local scripts only and works over `file://` as well as a local HTTP server. No package installation, CDN, WebR download or external request is needed.

## Reused maths

| Control | Existing engine | Existing evidence | This page's scope |
|---|---|---|---|
| Input | shared/analyse-my-data.js | hub/shared/tests/unit/analyse-my-data*.test.mjs | Its parser, detector, validation and effect conversion; no parallel parser |
| Tau² method, interval, omission | shared/ma-core.js | Analyse-my-data R fixtures and core tests | REML, DL, PM, ML, HE, HS, SJ; Wald, HK, floored HK; omission fits |
| Prior scale | shared/prior-sensitivity.js | benchmark/beyond-r/prior-sensitivity/reference.R and reference.json | Half-normal tau prior, flat effect prior, 95% CrI |
| Rho / multiple outcomes | shared/rve.js, stats-qt.js, rve-eigen.js | hub/shared/tests/unit/rve-rho-tipping.test.mjs and its R fixtures | Intercept-only CORR/CR2, rho 0–1; explicit cluster IDs and comparable effect scales |
| Publication selection | shared/pubbias-sensitivity.js | hub/shared/tests/unit/hta-mathur-vanderweele-r.test.mjs | Fixed-effect selection-ratio model, normal CI, positive or negative favoured direction |
| RoB adjustment | shared/living-rob-pool.js | living-rob-pool-r-validation and sensitivity-r-validation fixtures | PM tau², rating-dependent weight discount, sandwich SE for the selected weights; explicitly a heuristic |
| Missing outcome | shared/missing-outcome.js | missing-outcome-ma/validate | IMOR, each arm varied separately with the other fixed at 1; standard zero-cell convention |
| Event changes | shared/fragility.js | fragility-r-validation fixtures; benchmark/beyond-r/fragility-exact | Existing greedy OR/DL/Wald path, not a proven global minimum |
| Zero-cell correction | Analyse-my-data's existing _escalcBinary | Existing binary escalc tests; new metafor correction grid | Pre-add selected correction to all four cells of zero-cell studies, then call the existing effect conversion |
| Methods text | shared/methods-panel.js, methods-text.js | Shared panel contracts | Echo the active card's settings and result; no refitting |

No requested **category** lacked tested maths. Copas and ORB likelihood alternatives exist but are not exposed here: selection-ratio and IMOR models cover those respective categories. Other tau-prior families, negative rho, joint combinations of incompatible models, a proven globally minimal fragility count, and separate multivariate outcome coefficients are outside this page's scope. These are scope limits, not claims that the repository lacks their maths. Missing raw counts, missingness counts, RoB ratings or cluster IDs disable the corresponding controls rather than being fabricated.

Repeated cluster IDs disable all independent-row curves. With k=2, omission controls are disabled because a single study would remain. Nonpositive SEs, invalid rows, unrecognised ratings and unrepresentable variances are refused. IMOR rejects floored HK because that shared engine does not implement it. An engine refusal during a search is an incomplete search, never evidence of no tipping.

## Numerical contract

The finder checks three decisions on the analysis scale (null 0): sign of the pooled estimate; whether its interval contains 0; and sign of estimate minus the user's clinical threshold. The Bayesian card uses a credible interval and does not call CrI exclusion statistical significance.

Continuous controls scan 256 equal-width cells, independently bracket estimate, lower interval bound, upper bound and clinical-threshold crossings, then refine each bracket to relative numerical tolerance. Results are displayed with six significant digits. Method and interval choices are categorical, not interpolated. Each method and interval choice is compared with the chosen reference setting, and every omission with the full-data pool. The most influential study maximises absolute change in the pooled estimate, with input-order tie-breaking. The event slider enumerates the existing greedy path up to its first significance flip.

**Finite-grid limitation:** this is a numerical tipping finder, not a proof that every mathematical crossing has been found. Two crossings inside one grid cell, or a tangency without a sign change, can be missed. The UI reports the allowed range and scan resolution and says “no tipping point found”, not that no crossing is mathematically possible. A constant result at the null does not produce a fabricated list of tipping points. Discrete choices are fully enumerated.

## Evidence files

- `fixtures.json`: explicitly artificial inputs; no clinical identifiers or findings. The rho sign-change fixture is reused from the existing rho tipping unit test. HK uses the documented +0.1 effect offset. Clinical thresholds are recorded per control to exercise real transitions.
- `reference.R` → `r-grid.json`: independent local R/metafor fits, 1,025 global grid values for each continuous control available in metafor and every categorical option. Every transition bracket is refined by five **brute-force 101-point grids**, not by the production finder. Both full coarse grids and final brackets are retained. PM's `tol` and likelihood iteration `threshold` are explicitly 1e-12; default PM root tolerance is insufficient for this comparison.
- `grid.cjs`, `validate.cjs` → `node-grid.json`, `results.json`: 1,025-point same-engine Node grids plus five 101-point bracket refinements for prior, rho and IMOR, and enumeration of the greedy event path. This is engine-consistency evidence, not an independent statistical implementation. Prior and rho engines already have independent R fixtures listed above.
- `results.json`: 12 tipping comparisons at six significant digits, all R grid pooled estimates and interval endpoints checked within 1e-6, and measured per-update timings. Both positive and negative favoured selection directions are also tested by symmetry in the unit suite.
- `browser-results.json`: portable browser test and fit-plus-DOM timing summary; machine-specific raw traces stay in `.codex-scratch/fxX/`.

Timing evidence uses deterministic artificial datasets at k=2 and k=50, including 50-row clustered and binary inputs. Thirty warmed calls per Node timing series; browser timing includes the fit, result DOM and methods-panel refresh. Greedy-path preparation and all-point searches are separate operations, not advertised as sub-100-ms operations. Timings are observations on the recorded machine, not a universal hardware guarantee.

### Recorded run

- **42/42 unit and saved-reference tests passed**, including the twelve tipping adapters, k=2, identical effects, a zero cell, huge/tiny variances, dominant weight, invalid input, cancellation, numerical underflow and stale/unsupported assumptions.
- **20/20 browser tests passed**: ten contracts at each of 1280×900 and 390×844, including direct `file://` loading, CSV upload, hub navigation, methods text, input refusal, search/cancellation and live rendering.
- **12/12 grid comparisons passed; 19 transitions**, with six-significant-digit equality. Seven controls have independent R/metafor grids; five use the finer same-engine Node oracle. Every control's fixture now exercises at least one actual transition.
- Node: **17 timing series × 30 warmed updates**, maximum **25.66 ms**; 50-row greedy-path preparation **10.07 ms**, measured separately. Browser: **140 warmed fit + DOM updates**, maximum **8.60 ms**. See the JSON artifacts for individual samples, CPU/runtime and precise values.
- Local asset resolution, JS syntax, UTF-8-without-BOM and `git diff --check` passed. No shared statistical implementation was changed.

## Reproduce offline from repository root

```powershell
Rscript validation/assumption-sliders/reference.R
node validation/assumption-sliders/validate.cjs
node --test assumption-sliders/tests/*.test.cjs
$env:ALM_PORT='8129'
$env:ALM_BASE_URL='http://127.0.0.1:8129'
node hub/shared/tests/node_modules/@playwright/test/cli.js test --config hub/shared/tests/assumption-sliders.config.mjs
node validation/assumption-sliders/browser-summary.cjs
```

The R command must finish before the Node comparison runs. Local R needs metafor and jsonlite; the browser spec needs the repository's local Playwright dependencies. The requested temporary node_modules junction is setup-only and must be removed after testing, without deleting its target. This sandbox requires launching the runner from the repository root to write artifacts. If Windows teardown cannot terminate its Python server, terminate only that run's verified Python process/port; do not kill browsers globally.

## Static versus dynamic disclosure

| Item | Static or dynamic |
|---|---|
| Slider bounds, 95% intervals, seven tau methods, three interval choices, scan sizes | Static configuration, stated in the UI and code |
| Artificial examples | Static software fixtures, explicitly labelled |
| RoB date anchor | Static internal epoch used only to invoke the existing snapshot engine with current ratings; not a study publication or rating date |
| Effects, tau², estimates, intervals, verdicts and tipping points | Dynamic shared-engine output from input data |
| Validation numbers and timings | Generated by the included scripts; retained with input provenance |

The page adds one place to inspect sensitivity and tipping points. It makes no “beats R” claim. No remote deployment, release certification or portfolio status promotion is part of this change.
