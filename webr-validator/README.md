# WebR Validator

Validates R meta-analysis code against metafor reference output inside the browser using WebR. Reports numerical parity results.

For pasted R output, all seven core quantities and any prediction interval computed by the browser must be finite and agree to report **Match**. The parser ignores echoed R commands and quoted format strings, and checks every actual result assignment, including repeated values: malformed values and NA/NaN/Inf in a compared quantity prevent a match. Identical finite repeats are accepted; prediction intervals the selected model does not compute are marked as not compared.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/webr-validator/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** R / WASM
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Independent R metafor cross-check.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the allmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
