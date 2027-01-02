A3 repeated-study-label regression fixtures

`a3-repeated.csv` is the header and first eight effect rows of the supplied `repeated.csv` reproduction (three distinct study labels). It is a small source extract, not a copy of the Zenodo deposit. The optional full reproduction has 112 effects and 31 distinct labels; keep that CSV outside the repository and set `A3_REPRO_CSV` to its local filename to exercise it.

`a3-unmodified-values.json` records the quick fit and default plan outputs captured from unmodified main `68a5af631b0e41f31bc5bb8b4717d8a28ea3696a` before the fix. The regression was run red on that code: numeric invariance passed, count wording failed for both inputs. The golden numbers are regression oracles, not new research results or an independent R validation.

`a3-extra-unmodified-values.json` covers the same eight rows with unique labels, and an optional-analysis case with artificial region/year columns. Unique-label words and outputs were captured before the fix. The region/year case was captured from the same main revision's original shared modules read with `git show`, without stashing or switching the worktree. Region/year values are test metadata only.

Numeric hashes include each numeric leaf's path and exact IEEE-754 bytes. R hashes omit comment-only lines; default CSV hashes cover the complete file. Optional-analysis CSV hashes cover every data row byte (only the count column heading changes from Studies to Effects). Tests never regenerate these oracles.

Run from the repository root:

    node --test hub/shared/tests/unit/a3-study-count.test.mjs

Run `a3-study-count.spec.mjs` using the existing Playwright setup in `hub/shared/tests`. Both tests always use the small fixture and also use the full table when `A3_REPRO_CSV` is set. The full-data test asserts the supplied 112/31 shape and the unchanged displayed pooled effect 0.564 (0.451 to 0.678).

For #2732 the `small` and `unique` entries were renewed on purpose: the quick interval now uses a Hartung-Knapp variance factor of at least 1, so only its limits, the R script and the methods sentence changed. With `knhaFloor: false` the old hashes come back exactly. The `reproduction` entry was not renewed, because its data file is not in the repository.
