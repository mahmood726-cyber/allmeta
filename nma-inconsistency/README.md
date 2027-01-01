# NMA Inconsistency

Node-splitting inconsistency tests for network meta-analysis. Detects local inconsistency between direct and indirect evidence for each comparison.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/nma-inconsistency/

## Multi-arm studies

A study ID whose rows span more than two treatments is a multi-arm study. The page analyses it the way netmeta does:

- **Input.** Every one of the k(k−1)/2 pairwise contrasts must be present (each once, either orientation), with effect = first-named minus second-named treatment.
- **Refused, with a message naming the study, exactly when netmeta 3.6-1 refuses** (`chkmultiarm()`): an omitted or duplicated contrast; effects whose least-squares projection residual |TE − B ginv(B) TE| exceeds `tol.multiarm = 0.001` (absolute, on the effect scale); a negative arm variance implied by the SEs (ginv(|B|) var(TE)). Like netmeta with its default `tol.multiarm.se = NULL`, SEs that are not exactly one set of arm variances are accepted. A two-treatment study ID repeated on several rows is still refused.
- **Consistency model, Q and τ²** follow netmeta's graph-theoretical fit (Rücker 2012): `multiarm()` weights for each multi-arm study, all contrasts in one weighted least-squares fit, netmeta's DerSimonian-Laird formula (Q − df)/tr((I − H)(BB′∘E/2)W); Paule-Mandel solves the same Q(τ²) = df. For exactly consistent contrasts this equals GLS with the within-study covariance Var = var(arm j) + var(arm 1) + τ², Cov = var(arm 1) + τ²/2.
- **Proportion of direct evidence and the design-by-treatment test** follow netmeta's aggregate model (`nma_krahn()`): each study's contrasts against its first treatment, covariance (v₁ᵢ + v₁ⱼ − vᵢⱼ)/2 + τ²/2. When contrasts are only consistent to within the tolerance, netmeta's two models differ slightly and the page uses each where netmeta does. The "first treatment" is taken in code-unit order; netmeta uses R's locale collation, which can differ for case, punctuation and Unicode labels, and only matters for inconsistent input.
- **Node-splitting** follows `netsplit(method = "Back-calculation")`: direct = inverse-variance pool of every contrast of the pair (two-arm and multi-arm rows, SE² + τ²), P = Var(network)/Var(direct), indirect = (network − P·direct)/(1 − P), SE = SE(network)/√(1 − P). A comparison whose direct proportion is within √ε of 1 has no indirect estimate and is not split. This is `netsplit(..., tol.direct = 0)`, which the downloaded R script also uses; netmeta's default (`tol.direct = 0.0005`) is stricter and reports a comparison whose direct proportion is above 0.9995 as direct evidence only, so default `netsplit()` shows no indirect estimate or test on such a row where the page shows one (checked in netmeta 3.4-0: direct proportion 0.99988, page and `tol.direct = 0` split it, default `netsplit()` does not). With multi-arm studies the back-calculated indirect estimate can draw on the same multi-arm study as the direct one.
- **Design-by-treatment** follows `decomp.design`: a design is a study's full treatment set; Q between designs = Q(consistency) − Q(one set of contrasts per design) at τ² = 0 (FE, `Q.decomp`) or the model τ² (DL/PM, `Q.inc.random.preset`), on Σ(arms − 1 per design) − (treatments − 1) df.
- **Leave-one-out** removes a whole study (all its contrasts).
- Networks without a multi-arm study run the unchanged two-arm code; their pinned replay is byte-identical.

**Validation.** `validate/multiarm-oracle.R` (R 4.6.0, netmeta 3.6-1, metafor 5.2-1) fits thirteen networks — a synthetic network with two 3-arm studies of one design, a further 3-arm and a 4-arm study; netmeta's `smokingcessation` and `Woods2010` via `pairwise()`; `Senn2013`; the five corpus inputs the page used to refuse (Baker2009 OR/RR, Franchini2012 MD/SMD, dietaryfat IRR); and four tolerance cases (the synthetic network rounded to 3 decimals, which netmeta accepts, and to 2 decimals, smokingcessation rounded to 2 decimals and a planted +0.01, which it refuses) — under FE, DL and PM and writes `validate/multiarm-oracle.json`. `node nma-inconsistency/tests/multiarm-parity.mjs` drives the page on all 39 dataset × model cases (30 fits netmeta accepts, 9 it refuses, which the page must also refuse) and requires every estimate, SE, τ², Q, df, node-split quantity and global Q/df/p to agree to **1e-6 absolute** (observed maximum ≈4e-11, including the rounded network; the tolerance is looser than the two-arm 1e-9 only because these references are new and computed on a different netmeta version from the archived P16 set). `tests/multiarm-negative.mjs` checks netmeta's acceptance boundary (a 3-arm contrast moved by 0.0029 is accepted, by 0.0031 refused), that planted defects are refused, and that the comparator fails on a 1e-3 data change and on the old independent-contrast treatment. The netmeta PM reference is checked against metafor's `.QE.func` on two-arm data before use. The generated R script (`Download R script`) uses `netmeta` directly for multi-arm networks; its Paule-Mandel step calls netmeta internals (`prepare`, `nma_ruecker`), whose signatures may change between netmeta versions. The reference machine runs netmeta 3.7-0; the multi-arm oracle has not yet been regenerated there.

## Chart export checks

`hub/shared/tests/nma-inconsistency-e2e.spec.mjs` checks the forest, network and leave-one-out delta-Q SVGs, then decodes all nine corresponding PNG/JPG/PDF downloads. Pillow decodes the raster files; PyMuPDF renders each PDF page. The SVG downloads and decoded PNG/JPG/PDF dimensions and foreground pixels are compared with a reference captured independently from the displayed chart DOM and computed styles. Dimensions must match exactly; mean absolute channel error over the union of foreground pixels must be at most 12 (on a 0–255 scale), both globally and in every nonempty 32×32-pixel tile, including partial edge tiles (JPEG uses a local limit of 16, and both images are first brought to the colour resolution a JPEG stores, one colour value per 2×2 pixels, with brightness still compared pixel by pixel; compared per pixel, the half-colour edge that every 4:2:0 JPEG has scored up to 24.8 on a tile holding a one-pixel sliver of a mark at device scale factor 2, which is what failed in the WebKit project and is reproducible in Chromium at that scale). Local comparisons prevent distant unchanged content from diluting a displaced mark; the tolerance allows rasterization differences, JPEG loss and PDF resampling, and is not a claim of pixel identity. The downloaded SVG is checked as an artifact, never used as the reference. Reference padding (12 SVG units) and raster scale (2x, with device-pixel ratio for PNG/JPG) are fixed export-format conventions; chart geometry, labels and styles come from the live page. This requires Python with Pillow and PyMuPDF (`PYTHON` can select the executable); missing decoders fail the check.

`node --test hub/shared/tests/unit/nma-chart-downloads.test.mjs` runs the chart E2E callback in local Chromium with external requests blocked, and verifies that replacing each of the nine downloads with a signature-only file makes it fail. Export-only corruption controls remove every network edge, collapse forest estimates and confidence intervals to x=120, or move only the first forest estimate rectangle to x=116.5 with its confidence interval unchanged. The displayed chart stays intact; the check must reject each corrupted format and the same corruption applied across all four formats. `python -m pytest nma-inconsistency/tests -q -p no:cacheprovider` includes decoder controls for blank images, unrelated content, wrong dimensions and a single moved mark among many unchanged rows. Export coverage is these three charts in SVG/PNG/JPG/PDF; it does not imply successful live-webR validation or verification in every browser engine.

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Network MA
- **Data shape:** contrast rows: A, B, effect, SE, optional study ID. Two-arm studies are one row each; a multi-arm study is entered as all of its pairwise contrasts under one study ID.
- **Purpose:** Node-splitting + design-by-treatment Q.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- This page exports its numerical result state as JSON, CSV and Markdown. Record the source checkout commit separately; the shared `build-info.js` identity is not attached to this page’s result exports.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->

## Impact of single studies and pairwise meta-analyses panel

Below the main area, an optional panel (`net-impact.js`) gives two further views of the contrasts entered:

- **Impact of each study on each network estimate**, as `netmeta::netimpact`: 1 - (SE with the study / SE without it)^2,
  with the study "removed" by setting its standard errors to 1000 x the largest SE and the heterogeneity held at the
  value of the model chosen on the page (tau = 0 for the fixed-effect model).
- **Pairwise meta-analysis of every direct comparison**, as `netmeta::netpairwise` (meta::metagen with one subgroup per
  comparison): common effect, random effects with tau-squared per comparison (DerSimonian-Laird; REML or ML when that
  model is chosen on the page), Q, I-squared with its interval.

R code and a CSV download are offered. Pairwise comparisons use first minus second in JavaScript UTF-16 code-unit
order. The R download embeds that treatment order to orient both common and random estimates, including supplementary
Unicode labels, and removes netpairwise's original comparison row names. It disables treatment-label abbreviation
for the `netpairwise()` call so matching uses full names even when `settings.meta(nchar.trts = 4)` is active.
The panel sits below `<main>` and does not change the results, the exported
state or the page text that the validation replay pins. Checked against netmeta 3.4-0 and meta 8.3-0: see
`validate/README-netimpact.md`, which also records a fault in netmeta's own `netimpact()` numbers.
