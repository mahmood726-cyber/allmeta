# CINeMA

Confidence in Network Meta-Analysis (CINeMA) framework for rating certainty of NMA evidence across six domains.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/cinema/

## Optional: compute the statistical domains from your network data (B10)

Paste study contrasts (`treatment A, treatment B, effect A−B, SE, study ID`; log scale for ratio measures), set a range of equivalence, and press **Compute and fill the three domains**. Imprecision, heterogeneity and incoherence are filled per comparison, each with its reasoning text in the rationale box; every cell stays editable (an edit removes the "computed" tag). The other three domains are left "unclear" for you.

Implementation: `shared/cinema-auto.js` (rules) on top of `shared/cinema-nma-engine.js`, a generated verbatim slice of the existing netmeta-validated engine in `nma-inconsistency/index.html` (regenerate with `node validation/b10-cinema-auto/build-engine.cjs`; a test fails on drift). There is no second NMA engine.

**These rules are implemented as the author understands them from Nikolakopoulou 2020 (PLoS Med) and Papakonstantinou 2020 (F1000Res). The development environment could not browse, so the exact thresholds were not checked against the CINeMA manual, and no concordance with the CINeMA web app is claimed.** Please check each point below against the manual:

- Imprecision: zones (below / inside / above the range of equivalence) reached by the NMA 95% CI: 1 → no, 2 → some, 3 → major.
- Heterogeneity: zones reached by the 95% prediction interval beyond those of the CI: 0 → no, 1 → some, 2 → major.
- Incoherence: node-splitting (SIDE) p-value where direct and indirect evidence exist, otherwise the global design-by-treatment p-value; p > 0.10 → no, 0.01 ≤ p ≤ 0.10 → some, p < 0.01 → major; no closed loop → not assessable.
- Other unverified conventions: closed equivalence range (an interval ending exactly on a limit is inside); PI = est ± t(df = studies − 2)·√(se² + τ²), PI = CI when τ² = 0, τ² by REML by default; asymmetric ranges are not mirrored for the reverse orientation.

Evidence and the exact steps to compare with the web app: `validation/b10-cinema-auto/RESULTS.md`. Tests: `node --test tests/b10_cinema_auto.test.cjs`, `python -m pytest cinema/tests`.
