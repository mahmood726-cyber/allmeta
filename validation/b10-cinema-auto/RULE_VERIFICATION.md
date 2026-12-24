# CINeMA rule verification (B10)

Date 2026-12-23. Sources read as full text through PubMed Central (the PubMed MCP full-text tool; Europe PMC REST was blocked by a Cloudflare challenge in this environment, and journal/PMC web hosts are not allowed):

- **[N20]** Nikolakopoulou A, Higgins JPT, Papakonstantinou T, et al. CINeMA: An approach for assessing confidence in the results of a network meta-analysis. *PLoS Med* 2020;17(4):e1003082. doi 10.1371/journal.pmed.1003082 (PMC7122720). Sections "Imprecision", "Heterogeneity", "Incoherence".
- **[P20]** Papakonstantinou T, Nikolakopoulou A, Higgins JPT, Egger M, Salanti G. CINeMA: Software for semiautomated assessment of the confidence in the results of network meta-analysis. *Campbell Systematic Reviews* 2020;16(1):e1080. doi 10.1002/cl2.1080 (PMC8356302). Sections 4.4-4.6, Tables 4 and 5.

**Citation correction.** The code and README cited "Papakonstantinou et al., F1000Research 2020;9:829". That reference does not exist as cited: Crossref/OpenAlex/PubMed give the software paper as Campbell Syst Rev 2020;16:e1080 (OpenAlex W3011743134). It has been replaced everywhere in this branch.

**Not readable as text:** Fig 3 of [N20] and Fig 4 of [P20] (the scenario drawings). Rules that depend on them are verified through the text, Tables 4-5 and every printed worked example (all reproduced in `tests/b10_cinema_auto.test.cjs`), and are labelled *inferred* below.

Verdicts: **verified** (text states it and the code now matches), **contradicted** (the first implementation differed; fixed), **not found** (the papers do not state it; kept as a documented convention in `AlmCinemaAuto.UNVERIFIED`).

| # | Rule | Verdict |
|---|---|---|
| 1 | Imprecision is not a zone count; depends on crossing the null line and the opposite clinically important value | **contradicted → fixed** |
| 2 | Imprecision: CI entirely inside the range of equivalence → no concerns | verified (was also in old code) |
| 3 | Heterogeneity = difference in crossings (Table 4), not extra zones | **contradicted → fixed** |
| 4 | Prediction interval formula est ± t_df √(τ² + se²) | verified (formula); df: **not found** |
| 5 | τ² estimator | **not found** |
| 6 | Tie handling at range limits | **not found** |
| 7 | SIDE p > 0.10 → no concerns | verified |
| 8 | SIDE p ≤ 0.10: rating by direct/indirect CI positions (Table 5), not by p cut-offs 0.10/0.01 | **contradicted → fixed** (reading of "common areas" inferred) |
| 9 | Only direct or only indirect evidence → global design-by-treatment test, cut-offs 0.10 / 0.05 | **contradicted (0.01 → 0.05) → fixed** |
| 10 | No closed loop → Major concerns (not "not assessable") | **contradicted → fixed** |
| 11 | Asymmetric ranges | verified (supported); reverse-orientation mirroring: **not found** |
| 12 | 95% Wald CIs for the NMA effect | verified |
| 13 | No-effect value must lie within the range | verified (added input check) |
| 14 | Estimate exactly 0 | **not found** (convention: worse orientation) |

## Quoted evidence

### 1-2. Imprecision
[N20]: "A rating of 'major concerns' is assigned to a treatment effect if the 95% confidence interval extends beyond the area of equivalence on the opposite side of the no effect line as the point estimate, so that the estimated treatment effect is compatible with clinically important effects in both directions (imprecision scenario 1 in Fig 3). A rating of 'some concerns' is assigned if the confidence interval extends into but not beyond the area of equivalence on the opposite side of the no effect line (imprecision scenario 2 in Fig 3). There are 'no concerns' if the confidence interval is entirely on one side of the no effect line (imprecision scenario 3 in Fig 3), or if it is entirely within the area of equivalence (imprecision scenario 4)."

[P20] 4.4: "If the confidence interval crosses the line of no-effect and extends to values that favor the opposite intervention to that favored by the point estimate, 'Major concerns' is assigned. If only the null effect is included in the confidence intervals (and potentially also the clinically important value that favors the same intervention as the point estimate), 'Some concerns' is assigned. Finally, 'No concerns' is assigned to confidence intervals that only include the clinically important value that favors the same intervention as the point estimate. If the confidence interval lies entirely between the two clinically important values, 'No concerns' is assigned."

Worked examples reproduced: [N20] statins (range 0.95-1.05): rosuvastatin vs pravastatin 1.09-1.82 no; simvastatin vs pravastatin 0.84-1.42 major; placebo vs simvastatin crosses into (0.95, 1) some. [P20] 4.4.1: 1.12-1.57 with 0.83/1.2 → "No concerns".

**Contradiction:** the first code counted zones (1/2/3 → no/some/major). A CI such as [0.05, 0.5] (estimate 0.275, range ±0.2) touches the equivalence zone but stays on the estimate's side of the null, so the papers give "no concerns"; the zone count gave "some". Also, the first code ignored the point estimate's side. Fixed: crossings of [0, opposite limit].

### 3-4. Heterogeneity and the prediction interval
[N20]: "Heterogeneity is important if a prediction interval includes values that lead to a different conclusion than an assessment based on the confidence interval."

[P20] 4.5: "It is calculated as μ̂ + t_df^a √(τ² + se(μ̂)²) where μ̂ is the NMA treatment effect, se(μ̂) its standard error and t_df^a the 100(1−a/2)% percentile of the t distribution with df degrees of freedom. We judge the agreement of conclusions based on confidence and prediction intervals in relation to the null effect and the clinically important effect on the opposite direction to the point estimate." Table 4: rows = "Number of crossings of the interval formed by the null effect and the clinically important value that favors the opposite intervention as the point estimate" for the CI (0/1/2) against the PI (0/1/2): CI 0: PI 0 No, PI 1 Some, PI 2 Major; CI 1: PI 1 No, PI 2 Some; CI 2: PI 2 No (cells with fewer PI than CI crossings are NA).

Worked examples reproduced: [P20] 4.5.1 beta blockers vs placebo CI 1.05-1.46, PI 0.90-1.70, range 0.83-1.2 → Some. [N20] statins: rosuvastatin vs pravastatin (CI no concerns, PI crosses both 0.95 and 1) → Major; simvastatin vs pravastatin (CI already crosses both) → unchanged (none); placebo vs simvastatin → Some.

**Contradiction:** zone differences differ from crossing differences whenever the null line matters (e.g. CI 0.3-0.5, PI 0.1-0.6 gave "some" by zones, crossings give "none"). Fixed (crossing definition inferred from the Table 4 header and the examples).

**df: not found.** The papers give the formula with "df" but do not state its value; code keeps df = studies − 2 (a convention). **τ²: not found.** [P20]: "it calls netmeta in R to estimate all relative effects from the network and a common heterogeneity parameter"; the estimator is not named, and "The estimated value of common between-study variance τ² ... does not affect automated judgments" (only the PI). Code keeps REML default, user-selectable.

### 7-10. Incoherence
[N20]: "As a general rule, there are 'no concerns' if the p-value is greater than 0.10, independent of the position of the 95% confidence intervals with respect to the range of equivalence, because the evidence for incoherence is weak (p > 0.10)."

[N20]: "In this situation, CINeMA considers that there are 'major concerns' if the p-value of the global design-by-treatment interaction test is <0.05, 'some concerns' if it is between 0.05 and 0.10, and 'no concerns' if it is >0.10. There are also 'major concerns' if the design-by-treatment interaction test statistic cannot be computed due to the absence of closed loops in the network." Scenarios: 1 both CIs below the range → no concerns; 2 indirect straddles, direct entirely below → some; 3 CIs "share only the area below 0.8" and the indirect also lies within and above the range → major.

[P20] 4.6 rules: "(1) Effect estimates based on both direct and indirect evidence and with a p value from SIDE greater than 0.10 are assigned 'No concerns.' (2) ... with a p value from SIDE <0.10, areas a, b, and c are defined ... (below, within, and above the clinically important effects). The confidence intervals for the direct and indirect evidence are then compared with these areas and incoherence judged according to Table 5. (3) Effect estimates based only on direct evidence or indirect evidence are assigned a judgment determined by the p value of the design-by-treatment interaction test: if the p value is <0.05 then 'Major concerns,' if between 0.05 and 0.10 then 'Some concerns,' otherwise 'No concerns.' If the design-by-treatment interaction test is not estimable (because the network does not have any closed loop of evidence) then 'Major concerns' are assigned to all comparisons." Table 5: Common areas 0 → Major, 1 → Major, 2 → Some, 3 → No. Worked example 4.6.1 (case 5): direct 0.68-1.03, indirect 0.49-0.75, range 0.83-1.2: "'Some concerns' ... Confidence intervals of both direct and indirect treatment effects extend below the clinically important effects zone, only the direct effect's confidence interval lies within the (0.83-1.2) interval and none extend above 1.2".

**Contradictions:** (a) the first code applied p cut-offs 0.10 / 0.01 to the SIDE test with no use of the CIs; the papers use p > 0.10 only as a gate and then the CI areas. (b) global cut-off 0.01 → 0.05. (c) "no closed loop" was "not assessable"; the papers say Major. All fixed.

**Inference flagged:** Table 5's "Common areas" read literally (areas occupied by both CIs) gives 1 for the worked example (area a only) and for N20 scenario 1, yet the text rates them Some and No. Reading it as "number of the 3 areas in which the CIs agree (both in or both out)" reproduces the worked example (agree on a and c → 2 → Some), N20 scenario 1 (3 → No), scenario 2 (2 → Some) and scenario 3 (1 → Major). Fig 4c would settle it. Boundary p = 0.10 exactly: the text says "greater than 0.10" for no concerns and "<0.10" for the table; code treats p = 0.10 as ≤ 0.10 (table / "between 0.05 and 0.10").

### 6, 11, 14. Ties and asymmetric ranges
[N20]: "The range of equivalence can be symmetrical ... or asymmetrical (when clinically important differences vary by direction of effect). For simplicity, we will assume symmetrical ranges of equivalence." [P20] Fig 4 legend: "Judgments are the same for cases symmetrical to those illustrated." So asymmetric ranges are supported by the framework; the rules use the opposite limit for the estimate's direction, which the code now does. How the web app mirrors a range for the reverse comparison is not stated. Neither paper states how an interval end exactly on a limit, or an estimate exactly 0 ("the observed point estimate favors one of the two interventions unless it is exactly on the no-effect line", [P20] 4.4), is handled; kept as documented conventions.

## What changed in the code
`shared/cinema-auto.js`: imprecision and heterogeneity now use crossings of [0, opposite limit]; SIDE incoherence uses p > 0.10 then area agreement of the direct and indirect 95% CIs; global cut-offs 0.10 / 0.05; no closed loop → major; the range must contain 0; `UNVERIFIED` shortened to the not-found items. Tests were rewritten first (6 failing before the change, 13 passing after).
