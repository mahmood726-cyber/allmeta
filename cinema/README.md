# CINeMA

Confidence in Network Meta-Analysis (CINeMA) framework for rating certainty of NMA evidence across six domains.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/cinema/

## Optional: compute the statistical domains from your network data (B10)

Paste study contrasts (`treatment A, treatment B, effect A−B, SE, study ID`; log scale for ratio measures), set a range of equivalence, and press **Compute and fill the three domains**. Imprecision, heterogeneity and incoherence are filled per comparison, each with its reasoning text in the rationale box; every cell stays editable (an edit removes the "computed" tag). The other three domains are left "unclear" for you.

Implementation: `shared/cinema-auto.js` (rules) on top of `shared/cinema-nma-engine.js`, a generated verbatim slice of the existing netmeta-validated engine in `nma-inconsistency/index.html` (regenerate with `node validation/b10-cinema-auto/build-engine.cjs`; a test fails on drift). There is no second NMA engine.

**The rules were checked against the primary papers: Nikolakopoulou et al., PLoS Med 2020;17:e1003082 (doi 10.1371/journal.pmed.1003082) and Papakonstantinou et al., Campbell Systematic Reviews 2020;16:e1080 (doi 10.1002/cl2.1080, sections 4.4-4.6, Tables 4-5). Quotations and verdicts are in `validation/b10-cinema-auto/RULE_VERIFICATION.md`. No concordance with the CINeMA web app output has been tested.** The range of equivalence must contain the no-effect value (0, or 1 on the ratio scale).

- Imprecision: the 95% CI entirely inside the range of equivalence → no concerns; otherwise the number of boundaries of the interval between the null effect and the clinically important value favouring the *other* intervention that the CI crosses: 0 → no, 1 → some, 2 → major. An estimate of exactly 0 uses the worse orientation.
- Heterogeneity: crossings of the 95% prediction interval minus crossings of the CI (Table 4): 0 → no, 1 → some, 2 → major.
- Incoherence: both direct and indirect evidence: SIDE p > 0.10 → no; otherwise the number of the three areas (below / inside / above the range) in which the direct and indirect CIs agree (Table 5): 3 → no, 2 → some, 0–1 → major. Only direct or only indirect evidence: global design-by-treatment p < 0.05 → major, 0.05–0.10 → some, > 0.10 → no; no closed loop (test not estimable) → major.
- Conventions the papers do not specify (listed in `AlmCinemaAuto.UNVERIFIED`): PI = est ± t(df = studies − 2)·√(se² + τ²) with τ² by REML by default (CINeMA's df and τ² estimator are not stated; it uses netmeta); ties at interval ends; the reading of "common areas" in Table 5; asymmetric ranges are not mirrored for the reverse orientation.

Evidence and the exact steps to compare with the web app: `validation/b10-cinema-auto/RESULTS.md`. Tests: `node --test tests/b10_cinema_auto.test.cjs`, `python -m pytest cinema/tests`.
