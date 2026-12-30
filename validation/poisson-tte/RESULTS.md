# Poisson approximation for aggregate time-to-event meta-analysis (shared/poisson-tte.js)

Method: White, Turner, Riley, Fisher. Res Synth Methods 2026, doi:10.1017/rsm.2026.10139 (CC BY 4.0). Implemented from the paper's text only; the authors' Stata code (UCL/metafish, GPL-3.0) was not read. **No R package found** (pc2 search: Stata only), but base R fits the same model once the pseudo-data are made: `glm(d ~ treat + study + offset(log(p)), poisson, weights = w)`. On four made-up studies, one with a zero arm, it gives the same estimate and SE to nine decimals, unweighted and weighted (second check, R 4.5.1).

## Reproduction of printed numbers (all in the paper, tests in `hub/shared/tests/unit/poisson-tte.test.mjs`)
| Item | Paper | This library |
|---|---|---|
| Table 2, Poisson common effect | -0.357 (-0.662 to -0.051) | -0.357 (-0.662 to -0.051) |
| Table 2, Normal approximation | -0.292 (-0.610 to +0.026) | -0.292 (-0.610 to +0.026) |
| Table 6, Normal (25 silos) | -0.271, SE 0.132 | -0.272, SE 0.132 |
| Table 6, Poisson unweighted | -0.319, SE 0.127 | -0.319, SE 0.127 |
| Table 6, Poisson weighted | -0.314, SE 0.129 | -0.315, SE 0.129 |
(Differences of 0.001 come from the paper's inputs being rounded to three decimals.) Table 6 one-stage rows (-0.342, -0.364) need the patient data and are not reproduced.

## Scope and limits
- Common-effect model only. The paper's random-effects Poisson (ML, study-centred treatment) is NOT implemented.
- With no event in one arm over all studies there is no estimate and the function refuses.
- Single-zero studies use supplied person-time; double-zero studies are dropped (as the paper). Not tested against the paper (no printed example).
- The paper's own simulations (bias towards the null / allocation ratio) were not re-run. The claim that matters here is only that the printed worked examples are reproduced; do not say "more accurate than R".
- The exact normal-approximation bias is real on the paper's examples, but is small unless estimates are very spread out (H diagnostic, `hDiagnostic`).
