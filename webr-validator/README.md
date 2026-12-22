# WebR Validator

Validates R meta-analysis code against metafor reference output inside the browser using WebR. Reports numerical parity results.

For pasted R output, all seven core quantities and any prediction interval computed by the browser must be finite and agree to report **Match**. The parser accepts bare assignments, indexed R character-vector output (for example, `[1] "se=0.2"`), named-vector rows consisting of quoted values, and character-matrix rows with indices (`[1,] "se=0.2"`) or unquoted row names (`check "se=0.2"`). Echoed assignments such as `> fmt <- "se=%.10f"` are ignored before decoding quoted values. Remaining quoted value rows take precedence over console-prompt filtering, including matrix rows named `>65 years` or `+ treatment`, so their conflicting assignments cannot silently disappear. Other prompt-prefixed lines and quoted templates within complete command calls are ignored. R's printed control-character, quote and backslash escapes are decoded once within each element, so `[1] "se=0.2\n"` is read as `se=0.2`. Each element is checked separately: `[1] "tau2=" "0 warnings"` is an empty assignment, not `tau2=0`. Every assignment to a compared quantity in those results is checked, including repeated values and assignments after escaped newlines: conflicting or malformed values and NA/NaN/Inf in a compared quantity prevent a match. Numerically equal finite repeats, including `0` and `-0`, are accepted; prediction intervals the selected model does not compute are marked as not compared.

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
