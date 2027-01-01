# Multi-level MA

Three-level random-effects meta-analysis for clustered or dependent effect sizes (e.g., multiple outcomes per study).

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/multilevel-ma/

## Leave-one-study-out influence and orchard plot (`influence-engine.js`, `influence-panel.js`)

Panel `#alm-infl`: the REML three-level model is refitted without each study (variance components re-estimated).
Cook's distance and DFBETAS equal `metafor::cooks.distance(res, cluster = study)` and `dfbetas(res, cluster = study)`
to 1e-5 relative on `dat.konstantopoulos2011` and `dat.assink2016` (metafor 4.8-0, webR);
`hub/shared/tests/unit/multilevel-influence.test.mjs`. Intercept-only model.
When leaving a study out leaves one effect in every other study, the two variances cannot be separated and DFBETAS is
withheld (metafor prints a value that depends on its starting point); the estimate and Cook's distance are still given. The orchard plot draws every effect,
the pooled estimate with its 95% CI and the normal-quantile 95% prediction interval.
