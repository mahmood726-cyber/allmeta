# Multi-level MA

Three-level random-effects meta-analysis for clustered or dependent effect sizes (e.g., multiple outcomes per study).

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/multilevel-ma/

## Tests of each level (ML and REML)

The "Tests of each level" panel (`levels-engine.js`, `levels-ui.js`) fits the three-level model by REML and by ML, refits it with each variance component fixed at zero, and reports the likelihood-ratio test of each level (as `anova.rma`, with the 50:50 boundary-mixture p beside it), logLik/AIC/BIC/AICc (as `fitstats`), level-specific I² (Cheung 2014), Q_E, and z and t (`dfs = "contain"`) inference for the pooled effect. Reference values: `tests/fixtures/b2_levels_reference.R` (metafor `rma.mv`); test: `hub/shared/tests/unit/b2-multilevel-levels.test.mjs`.
