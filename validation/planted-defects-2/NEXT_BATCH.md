# Remaining mapped scope

The six selected pages are listed in README.md. The four B4 pages are explicitly excluded, not queued: bucher, nma-global-inconsistency, bayesian-nma and transitivity. This is a map of the other repository validation series/manuscript entrypoints, not a claim that every page already has a suitable offline Node suite.

| Remaining analysis page / panel | Repository mapping evidence | Why deferred |
|---|---|---|
| living-meta | `series-b10-b12/PROTOCOL.md`, `RESULTS.md` | Six-page batch limit; larger inline engine |
| grade-sof (integrity-panel calculations) | `series-b10-b12/mutate.mjs`, `RESULTS.md` | Six-page batch limit; useful next numerical candidate |
| gsdesign, tsa, HTA | `b7/README.md` | B7 group-sequential, trial-sequential and cost-effectiveness pages; next numerical batch |
| benefit-risk | `b7/README.md` supplementary comparison | Supplementary numerical page, outside the six selected engines |
| pubbias-tests: clustered selection; binary-asymmetry prototype | `clustered-selection/simulate.cjs`, `binary-asymmetry/RESULTS.md` | Distinct likelihood/bootstrap engine; binary-null experiment is a negative-result validation prototype, not claimed as a shipped page feature |
| copas: worst-case bound | `copas-worstcase/simulate.cjs`, `PROTOCOL.md` | Separate shared/copas-core.js engine |
| rare-events-glmm: Copas-Heckman and Bartlett profile intervals | `copas-heckman-rare/RESULTS.md`, `plsbc-cmel/RESULTS.md` | Two separate numerical panel engines |
| dta-glmm: Copas t selection | `dta-copas-t/RESULTS.md` | Separate likelihood/quadrature engine |
| exact-rare-events: optimal exact interval | `exact-optimal/RESULTS.md` | Separate exact distribution engine |
| p-curve: harmonic mean p-value | `hmp/RESULTS.md` | Separate p-value engine |
| effect-size-converter: lnM | `lnm/RESULTS.md` | Separate effect-size transformation |
| meta-regression: prediction and location-scale likelihood-ratio/bootstrap panels | `metareg-prediction/PROTOCOL.md`, `location-scale-lrt/RESULTS.md`, `location-scale-bootstrap/RESULTS.md` | Separate fitted-model and simulation paths |
| multiplicative-nma: model choice | `multiplicative-nma-choice/RESULTS.md` | Separate network model; not one of the four excluded B4 pages |
| multivariate-ma: few-study intervals and endpoint translation | `multivariate-few-studies/simulate.cjs`, `translate-endpoints/RESULTS.md` | Separate REML and interval calculations |
| nma: Kenward-Roger and prediction intervals | `nma-kenward-roger/RESULTS.md`, `nma-prediction/RESULTS.md` | Separate network panels; not the excluded global-inconsistency page |
| rve-meta: cluster wild bootstrap | `rve-wild-bootstrap/analyse.cjs` | Separate resampling engine |
| surrogate-validation: calibrated R2 interval | `surrogate-r2-interval/simulate.cjs` | Separate calibrated likelihood calculation |
| B12 missing-results selection/bound engine | `b12-orb-missing/RESULTS.md`, `shared/orb-selection.js` | Separate likelihood engine; no HTML script attachment was found, so a page name is not inferred |
| screen: stopping-rule and screening model | `b9-stop-screening/RESULTS.md`, `screen/PROTOCOL.md` | Numerical stopping-rule engine plus model workflow |
| living-rob-pool: update forecast dependency | `b11-update-forecast/RESULTS.md` | Page included here, but `shared/living-forecast.js` was not mutated; separate dependency coverage remains |
| citation-dedup, rob | `dedup/PROTOCOL.md`, `rob/RESULTS.md` | Matching/classification workflows need their own mutation contracts |
| cinema, evidenceos | `series-b10-b12/PROTOCOL.md`, `RESULTS.md` | Judgement/counting and registry workflows rather than the selected numeric engines |
| rob2, robins-i, robins-e, quadas-2, cerqual, prisma-checklist, prisma-nma, rob-traffic-light, prisma-flow, thematic-synthesis | `series-b10-b12/b12-conformance.cjs` | Instrument/rule/visual conformance; do not pretend an arithmetic mutation batch validates them |
| Pairwiseai, IPD-Meta-Pro, dosehtml, nma-dose-response-app, Truthcert1, HTA | Their `e156-submission/paper.md` and/or `paper/F1000_*.md` manuscripts | Large bundled artifacts require narrowing to named numerical engines; HTA is already prioritised above |
| B1 interactive rosiglitazone article; truth-recovery-bench dose-response | `paper-interactive/b1-rosiglitazone/README.md`, `truth-recovery-bench/dose_response/paper/manuscript.md` | Separate article/benchmark entrypoints; select the backing engine and offline contract before mutating |

Data-entry warnings (`data-entry-warnings/RESULTS.md`) and what-changed support (`what-changed/README.md`) are cross-page input/reporting contracts, not additional analysis engines. Evidence-board, focus-studio and kanban-lab manuscripts describe workflow apps rather than numerical analysis pages; they were not substituted for numerical targets.
