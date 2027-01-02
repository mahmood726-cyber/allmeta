# Cumulative + Subgroup MA

Cumulative meta-analysis ordered by year, sample size, or quality, combined with subgroup analysis explorer for effect-modifier investigation.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/cumulative-subgroup/

Input and diagnostic safeguards:

- Decimal-comma patterns separated by comma plus whitespace (including whitespace before the separator and non-breaking spaces), tabs or semicolons produce line-specific warnings, including scientific notation. These notes accompany results and R exports. The positional reading is retained; correct the decimals to points before using the analysis.
- Import JSON requires `_schema: "cumulative-subgroup-v1"`, a string `data` field, and `view` equal to `cumulative` or `subgroup`. Invalid files leave the current data, view, title and undo history unchanged.
- ML/REML likelihood diagnostics run from two studies onward. Scores use centered effects and a scale-relative roundoff tolerance. The boundary is counted only when its score is nonpositive and the first positive grid point with a score distinguishable from roundoff has negative score, excluding stationary boundary minima. Detected multiple maxima are flagged in the panel, counted in CSV `lik_maxima`, and accompanied by R restart code; the panel and R wording use “multiple maxima” when any flagged step has more than two. Detection uses a finite log-grid scan, not a guarantee of finding every possible maximum.

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Evidence accumulation timeline + subgroup pool.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
