# Remaining pages and panels after batch 4

Batch 4 covers the six preferred pages only in the computing scopes recorded in README.md: HTA partitioned survival, pubbias-tests clustered selection, both rare-events panels, DTA Copas-t, exact optimal intervals and p-curve HMP. Removing these scopes does not establish complete page or dependency coverage.

The next preferred numerical candidates are effect-size-converter (lnM) and meta-regression (prediction and location-scale panels). The four B4 exclusions remain bucher, nma-global-inconsistency, bayesian-nma and transitivity. Batch 2 and batch 3 scopes are not repeated.

| Remaining analysis page / panel | Repository mapping evidence | Why deferred |
|---|---|---|
| effect-size-converter: lnM | `lnm/RESULTS.md` | Separate effect-size transformation |
| meta-regression: prediction and location-scale likelihood-ratio/bootstrap panels | `metareg-prediction/PROTOCOL.md`, `location-scale-lrt/RESULTS.md`, `location-scale-bootstrap/RESULTS.md` | Separate fitted-model and simulation paths |
| multiplicative-nma: model choice | `multiplicative-nma-choice/RESULTS.md` | Separate network model; not one of the four excluded B4 pages |
| multivariate-ma: few-study intervals and endpoint translation | `multivariate-few-studies/simulate.cjs`, `translate-endpoints/RESULTS.md` | Separate REML and interval calculations |
| nma: Kenward-Roger and prediction intervals | `nma-kenward-roger/RESULTS.md`, `nma-prediction/RESULTS.md` | Separate network panels; not the excluded global-inconsistency page |
| rve-meta: cluster wild bootstrap | `rve-wild-bootstrap/analyse.cjs` | Separate resampling engine |
| surrogate-validation: calibrated R2 interval | `surrogate-r2-interval/simulate.cjs` | Separate calibrated likelihood calculation |
| B12 missing-results selection/bound engine | `b12-orb-missing/RESULTS.md`, `shared/orb-selection.js` | Separate likelihood engine; no HTML script attachment was found, so a page name is not inferred |
| screen: stopping-rule and screening model | `b9-stop-screening/RESULTS.md`, `screen/PROTOCOL.md` | Numerical stopping-rule engine plus model workflow |
| living-rob-pool: update forecast dependency | `b11-update-forecast/RESULTS.md` | Page included in batch 2, but `shared/living-forecast.js` was not mutated; separate dependency coverage remains |
| citation-dedup, rob | `dedup/PROTOCOL.md`, `rob/RESULTS.md` | Matching/classification workflows need their own mutation contracts |
| cinema, evidenceos | `series-b10-b12/PROTOCOL.md`, `RESULTS.md` | Judgement/counting and registry workflows rather than the selected numeric engines |
| rob2, robins-i, robins-e, quadas-2, cerqual, prisma-checklist, prisma-nma, rob-traffic-light, prisma-flow, thematic-synthesis | `series-b10-b12/b12-conformance.cjs` | Instrument/rule/visual conformance; do not pretend an arithmetic mutation batch validates them |
| Pairwiseai, IPD-Meta-Pro, dosehtml, nma-dose-response-app, Truthcert1, HTA | Their `e156-submission/paper.md` and/or `paper/F1000_*.md` manuscripts | Large bundled artifacts require narrowing to named numerical engines; HTA partitioned survival is covered in batch 4; other HTA engines remain |
| B1 interactive rosiglitazone article; truth-recovery-bench dose-response | `paper-interactive/b1-rosiglitazone/README.md`, `truth-recovery-bench/dose_response/paper/manuscript.md` | Separate article/benchmark entrypoints; select the backing engine and offline contract before mutating |
| pubbias-tests: binary-asymmetry prototype | `binary-asymmetry/RESULTS.md` | Separate negative-result experiment, not a claimed shipped feature; clustered selection alone was selected |

Other dependencies and panels of the six selected pages remain outside the named engine scopes. Data-entry warnings and what-changed support are cross-page contracts. Evidence-board, focus-studio and kanban-lab are workflow applications, not substituted numerical targets.
