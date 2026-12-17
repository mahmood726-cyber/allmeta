# Proportion MA

Meta-analysis of single proportions using logit, Freeman-Tukey double-arcsine, and raw proportions, with back-transformation to the probability scale where needed.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Semicolon- and tab-delimited CSV imports are rejected in the upload widget, including when metadata headers contain commas, while preserving the current input, analysis and Undo history. The precision note uses adaptive decimal places near 100%; the results table still uses one decimal and JSON/CSV retain full precision. Study square edges are clipped to the selected plot range. Label sizing still uses a character-count heuristic, so unusually wide labels can be clipped.

The [E2E matrix](../hub/shared/tests/proportion-ma-e2e.spec.mjs) covers three transforms (logit, Freeman-Tukey, raw) × five estimators (PM, DL, REML, ML, FE): 15 combinations. It compares rounded display strings with the recorded R references; it does not establish agreement at 1e-9. The historical reference environment is recorded in that spec and is not revalidated by the display checks. Undo is covered; there is no Redo control or test.

Thousands-separated counts are not reliably refused by the textarea parser: `3, 12,500, Smith` is interpreted as `3/12`, with label `500` and an extra-field warning. The E2E test records this existing misreading; it does not establish safe rejection. Enter counts without thousands separators.

Clipped pooled confidence limits are marked with arrows in the forest plot and its exports. Clear all empties the analysis input and CSV paste box, updates the URL to an explicit empty input, and removes the saved draft. Subsequent autosave may save the empty inputs and current settings, but not the cleared study data. Undo retains its separate in-page analysis snapshot. Each Run analysis and each change of transformation or estimator is one Undo step back to the inputs of the run before it.

Live: https://mahmood726-cyber.github.io/allmeta/proportion-ma/

Binomial-normal GLMM pooling is available in the separate extras section, alongside the existing transformed-scale analysis. See [the GLMM protocol and validation scope](validate/README-plus.md) for live R fitting, explicit refusals, JSON export and the two validation tiers. The browser/native comparison retains documented cross-build failures; see the validation scope for the exact exceptions contract.
