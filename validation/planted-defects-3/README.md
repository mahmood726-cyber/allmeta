# Planted defects, batch 3

Offline tests-only campaign following [batch 2](../planted-defects-2/README.md). Twenty curated single-site edits on each of the first five pages and 25 on Copas were selected before those pages' measured mutation-suite executions. All 125 have a source-level review rationale, full line context, and an LF-normalized SHA-256 in [mutants.json](mutants.json). No production file, existing test, batch 2 artifact, or `.gitignore` is edited. No network, installation, commit, push, or release is part of this experiment.

## Page and computing-file mapping

| Selected page | Script attachment and computing file | Exact scope |
|---|---|---|
| grade-sof | `grade-sof/index.html:132` -> `shared/integrity-panel-v1.js` | Numerical-input forwarding, p-value thresholds, null/SE handling, verdict aggregation. Statistical estimators are delegated to the page's shared dependencies; this is not a mutation score for those dependencies. |
| gsdesign | `gsdesign/index.html:57` -> `shared/gsdesign.js` | Alpha spending, crossing probabilities, information scaling, conditional power and deterministic trial replay/simulation. |
| tsa | `tsa/index.html:86` -> `shared/sequential-ma.js` | Sequential boundaries, sidedness, stopping decisions, cumulative information and Z. The page's separate inline RIS/pooling calculations are not mutated. |
| benefit-risk | `benefit-risk/index.html:52` -> `shared/benefit-risk-v1.js` | Partial values, normalized weights, uncertainty propagation, ranking, SD and EVPI. |
| living-meta | `living-meta/index.html` redirects to `living-meta/living-meta-complete.html`; its inline script contains `LMA.calculateQ`, pooling and effect-size functions | Q, DL, single-study handling, t_(k-1) PI forwarding, SMD/OR/RR/RD and Fisher z. External script tags load `shared/ma-core.js`; that dependency remains unchanged. |
| copas | `copas/index.html:79` -> `shared/copas-core.js`; lines 84-86 attach orbbound and worst-case panels | Twenty shared-core distribution, regression, interval and pooling sites, plus five sites in the actual bound engine `copas/copas-worstcase.js`: publication fraction, precision weights, corrected-variance floor, selected variance and tipping equality. Both computing files are pinned and substituted separately. |

These are the first five preferred candidates and the allowed Copas choice from [batch 2's remaining scope](../planted-defects-2/NEXT_BATCH.md). No claim of complete page or transitive dependency coverage is made. The complete Copas likelihood optimizer is outside the selected arithmetic and bound-formula scope. Final existing-test lists and any name filters are recorded in the manifest; historical mutation-tool tests are excluded. The Copas list was expanded during source review to include existing common-effect parity cases, and its entire before phase was rerun as documented in RUN_NOTES.md. Existing archived R fixtures are read locally, never regenerated.

Checkout at selection: `e119962d4173ce37d698b9081c738cfa7267096e`, equal to the local `origin/main` reference. The supplied branch is `claude/project-thread-p2bqz2-planted-defects-3`; local `main` is older. No fetch or branch change was made.

## Reproduce

From the repository root, run these commands **one at a time**:

```sh
node validation/planted-defects-3/mutate.mjs all before
node validation/planted-defects-3/mutate.mjs all after
node validation/planted-defects-3/compare-survivors.mjs
node validation/planted-defects-3/verify.mjs
node validation/planted-defects-3/summarize.mjs
```

`all` can be replaced with one page ID. `before` uses only the recorded existing-test list, which holds Node tests; older Python tests catch four more grade-sof defects ([python-kills.json](python-kills.json)); `after` also uses the new `hub/shared/tests/unit/planted-defects-3-<page>.test.mjs`, when present, trying additions first. Node files and top-level tests run serially. Every test file runs in a fresh process. Mutants stop at the first failing file; original baselines run all selected files. The runner records the exact test list and hashes, complete TAP hashes, failure names, and original-source hashes. Full per-run TAP and source-load traces stay in `.codex-scratch/fxD3/runs/`. Execution-order changes and interrupted, unpublished runs are disclosed in [RUN_NOTES.md](RUN_NOTES.md).

The preload redirects CommonJS compilation and synchronous source reads to scratch bytes. It never writes production source, even temporarily. HTML mutations are parsed as individual inline scripts, matching the existing page-VM loading contract. Exact unique sites, source hashes, syntax, source loads, complete TAP and successful original baselines are required; execution errors, timeouts and missing loads abort rather than count as kills. Added tests also run alone on each initial survivor, with an original-source baseline, to prove each claimed gap closure independently of existing tests.

Two execution extensions preserve this evidence standard: interrupted experiments checkpoint only completed results with matching source/site/test fingerprints; and TSA M10 first runs an existing RTSA test by name to avoid unrelated slow scenarios after a failure. Its filtered original baseline must pass and mutant TAP must be complete with zero skips. The full selected suite remains the fallback if that case passes. The before-run raw-TAP recovery and all timeout exclusions are documented in RUN_NOTES.md. Completed runs remove checkpoints, so fresh reruns execute the tests again.

Copas additionally selects the two `commonEffect matches metagen` cases from `copas/tests/copas-cases.test.mjs` by name, in both phases and final verification. The rest of that larger selection-model parity file is outside this campaign. These are existing arithmetic tests, not additions; complete TAP with zero skips is required. This prevents a restricted initial suite from inflating the count of newly closed gaps.

Every initial survivor requires review against the real code and its callers. Equivalent and cosmetic mutants remain survivors, never kills. Finite differential evidence is supporting evidence within its stated domain, not a universal equivalence proof. Classifications and evidence are recorded in RESULTS.md. Prediction intervals use the repository's t_(k-1) convention. The unchanged multiverse dependency uses floored HKSJ (`max(1,Q/(k-1))`); this campaign does not replace it with unfloored HKSJ.

## Hardcode disclosure

| Item | Static/dynamic | Meaning |
|---|---|---|
| Pages and mutations | Static, reviewed | Sites selected before each page's measured execution; no mutation selection by kill outcome |
| Existing test lists | Static, reviewed | Final lists and filters in manifest; Copas scope expanded after source review, then its before phase rerun |
| New mathematical fixtures | Static | Artificial test inputs, never study findings |
| Threshold dependency double | Static contract fixture | Isolates exact p=0.10 from numerical tail evaluation; no claimed statistical validation |
| Existing R fixtures | Static archived references | Read unchanged; R not rerun |
| Baselines, kills, fingerprints and proof failures | Dynamic | Actual sequential Node executions |
| Survivor classification | Reviewed interpretation | Source rationale plus behavioral evidence |

This is not browser E2E, full-repository validation, an Overmind certification or a release.
