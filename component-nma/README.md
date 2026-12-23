# Component NMA

Component network meta-analysis for multi-component interventions. Decomposes treatment effects into additive component contributions.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/component-nma/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Network MA
- **Data shape:** independent two-arm contrasts: component labels for A and B, effect, and SE. Multi-arm bus imports are refused; pasted rows carry no study identifier.
- **Purpose:** Additive component model.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the allmeta release and the relevant method paper(s).

## Reproducibility

- Results export as JSON, CSV, Markdown, and Methods+Results reports. This page does not attach build metadata or a signed receipt.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.

<!-- ALM-AUTO-README-END -->

## Statistical scope

An additive random-effects model (default) or common-effect model is fitted
with a generalized DL moment estimator (or a preset tau) and normal intervals
at a chosen level (default 95%). Only the whole label `control` denotes an
empty intervention; `+` splits other labels into lowercase components. The
component contrast design must have full column rank, even for disconnected
treatment networks. Optional z statistics and two-sided p-values, the p-value of the additive Q
and I-squared with its interval follow netmeta::discomb (common, level.ma,
tau.preset). The standard (full-interaction) NMA Q with its df and p, the
additivity test (Q difference, df, p) and the network counts k, m, n, d, c, s
follow netmeta::discomb; the standard Q and the test are reported only for a
connected treatment network (netmeta gives NA otherwise). Optional requested
combinations and comparisons follow netmeta::netcomplex and
netmeta::netcomparison under the selected model and level; component names must
match exactly (ignoring case), and requests R would return as 0 with SE 0
(no active component, identical sides) are refused. Q, its residual df, tau-squared, tau, I-squared and the test columns
are exposed in data exports. With zero residual df, Q is 0 and its p-value and
I-squared are null (heterogeneity is not estimable). Without a preset, tau and
tau2 are then null and the intervals use sampling variances; with a preset tau,
tau is the preset value and tau2 its square, as in netmeta, and the
random-effects weights use it. Failed inputs clear tables, plot and export
state and reset the table headers to their defaults. JSON/CSV/Markdown and prose reports are generic results exports;
this page does not supply a signed receipt or build-identity field.

## Multi-arm studies panel

An optional panel below the main results takes study-labelled contrasts (`study | treat1 | treat2 | TE | seTE`, all
k(k-1)/2 contrasts of a k-arm study; the header line with the study column is required, and without it the rows are
read as on the main panel, one two-arm study per row, with a warning) and fits the additive model as `netmeta::discomb` / `netcomb` do, with
netmeta's multi-arm reduced weights and its multi-arm generalized DL tau-squared. Common and random components,
implied treatment effects, Q, tau-squared, I-squared, the standard-NMA Q and additivity test and the network counts are
shown, with the R call and a CSV download. Inconsistent multi-arm effects (tol 0.001) and negative implied arm
variances are refused, as `netmeta()` refuses them. The main panel and its exports are unchanged. Checked against
netmeta 3.4 on Linde2016, Linde2015 and the page fixtures (`hub/shared/tests/unit/cnma-multiarm.test.mjs`).

## Beyond netmeta (tested)

- The additive-Q and additivity-test p-values are computed as upper tails, so strong evidence is reported as a small
  positive p (2.4e-21 in the unit test) where netmeta's `1 - pchisq()` returns exactly 0.
- Requested combinations and comparisons are checked: a request with no active component, two identical sides, a repeated
  component or an abbreviated name gets a specific message, where netmeta returns 0 with SE 0 and z NaN, silently counts
  the repeat once, or silently matches the prefix (evidence: `hub/shared/tests/unit/p19-batch2-r-advantage.out`).

## Interaction between components panel

Below the multi-arm panel, an optional panel adds interaction terms to the additive model, as netmeta does with
`createC(C, comb.ia = "a+b")` followed by `discomb(..., C.matrix = C)` / `netcomb(net, C.matrix = C)`. One interaction
per line, components separated by `+`; the C matrix gets one more column per interaction, 1 for the treatments that
contain all its components. The panel reads the contrasts and the inactive component of the multi-arm panel and the
page's model, confidence level and preset tau, and shows the component and interaction effects, every treatment's
effect with and without the interaction, the heterogeneity statistics and the test of the interaction terms (Q of the
additive model minus Q of the interaction model at common-effect weights, chi-squared on the number of interactions),
with R code and a CSV download. An interaction no treatment contains, one that cannot be told apart from an existing
term and a model that is not identifiable are refused by name (netmeta warns and drops the term, or reports NA).
Checked against netmeta 3.4-0: see `validate/README-interactions.md`.

## Evidence contributions panel

"Where does each component effect come from?" shows how much each comparison and each study contributes to one
component (or interaction) effect, from the contrasts of the multi-arm panel and the model chosen at the top, with the
pseudo-paths behind it, a CSV download and an R script. The method is the shortest-path decomposition for component
networks (Yang et al. 2026, doi:10.1186/s12874-026-02766-8), completed with paths of any length so that the shares sum
to 100%. `netmeta::netcontrib()` accepts ordinary networks only; on those the results are the same. The choice between
equally short paths is not unique, so the range over 50 random orders is shown. Checks and limits:
`validation/cnma-contributions/RESULTS.md`.
