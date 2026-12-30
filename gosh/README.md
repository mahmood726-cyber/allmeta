# GOSH Plot

Graphical display of study heterogeneity (GOSH) — visualises all-subset pooled estimates to detect influential studies and heterogeneous subsets.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/gosh/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Robustness of pooled effect to subset choice.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->

## Undo and clearing inputs

Undo after Run restores the previous study text, pooling model, draw count and enumeration mode, then recomputes
the analysis, including completed manually requested exact enumeration. Undo after CSV import restores the inputs
that the import replaced, including edits that had not been run. Temporary summary captures and published-corpus
replay do not change the inputs saved for Undo.
Clear all empties the study box and main results and invalidates dependent panels, including optional sampling;
run those panels again after restoring or entering studies.

## Study inclusion extras

Refresh the separate extras panel to highlight subsets with or without a study, sort per-study mean/median estimate and mean I2 comparisons, and choose I2/H2/Q or DL tau2/tau for the highlight axis. These are descriptive summaries of overlapping subsets; no p-values are calculated. The original plot and summary remain separate.

The second R-validation panel checks the extras against its own pinned corpus and supports live webR and offline replay. See [extras validation and reproduction](validate/plus/README.md) for scope, sampling conventions and refusals.

## Subset summary, downloads and marginal histograms

The full subset summary panel prints the six statistics of every subset quantity as `print()` of a `metafor::gosh()`
result (text rounded as R's `formatC`), with per-subset result and membership CSV downloads whose exact size is shown
on each button. The marginal histograms panel bins the same subset fits exactly as R `hist()` (as `plot.gosh.rma`
`xhist`, `yhist`, `breaks`, `hh`): blank or "Sturges" breaks are R's `pretty()` breaks, one number is a suggested cell
count, two or more numbers are the breakpoints, separately for the estimate and I². Breakpoints that leave values out
are refused with the number below and above and the range to cover. The JSON snapshot and the R script reproduce the
bins; the R script stops if any bin count differs. For more than 15 studies both panels use the page's random draws,
which are not metafor's.
