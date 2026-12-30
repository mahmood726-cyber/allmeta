# Planted defects, batch 4

Offline tests-only campaign following batches [3](../planted-defects-3/README.md) and [2](../planted-defects-2/README.md). Twenty curated single-site edits per selected page, frozen before that page's first measured execution. Full source lines, replacements, source-level rationales and LF-normalized SHA-256 hashes are in [mutants.json](mutants.json). Production source, existing tests, previous batches and `.gitignore` remain unchanged. No network, install, commit, push or release.

## Selected computing scopes

| Page | Script-tag evidence | Mutated scope |
|---|---|---|
| HTA | `HTA/index.html:4619` -> `HTA/src/engine/partitioned_survival.js` | Partitioned survival: occupancy, cost/QALY integration, discounting, waning, comparative outputs and extrapolation |
| pubbias-tests | `pubbias-tests/index.html:1647` -> `pubbias-tests/clustered-selection.js` | Clustered selection likelihood, sandwich uncertainty, directional transformation and two-stage bootstrap |
| rare-events-glmm | `rare-events-glmm/index.html:395-396` -> `profile-bartlett.js`, `copas-heckman.js` | Ten edits in each named panel: exact conditional likelihood, selection, publication counts and Bartlett intervals |
| dta-glmm | `dta-glmm/index.html:70` -> `dta-glmm/copas-t.js` | Copas-t selection statistic, likelihood, SROC transformations, input boundaries and summaries |
| exact-rare-events | `exact-rare-events/index.html:233` -> `shared/exact-optimal.js` | Conditional support/convolution, cache tilting, mid-p/strict intervals and p-values |
| p-curve | `p-curve/index.html:1238` -> `p-curve/hmp.js` | HMP, exact and Landau tails, arbitrary-dependence correction, comparison methods and boundaries |

These are the first six preferred rows in batch 3's NEXT_BATCH.md. The binary-asymmetry experiment is a separate prototype and is not included under the clustered-selection page label. No complete-page or transitive-dependency coverage is claimed. HKSJ and prediction-interval estimators are outside these sites; their repository conventions remain floored HKSJ `max(1,Q/(k-1))` and PI `t_(k-1)`.

The supplied local batch-4 branch starts at `754b7d3ce` (full commit pinned in the manifest), containing batch 3's `f9cf4892d`. Local git history was inspected without fetching or changing branches. Remote PR state was not checked because this task is offline.

## Reproduce

Run from the repository root, **one command at a time**:

```sh
node validation/planted-defects-4/mutate.mjs all before
node validation/planted-defects-4/mutate.mjs all after
node validation/planted-defects-4/compare-survivors.mjs
node validation/planted-defects-4/verify.mjs
node validation/planted-defects-4/summarize.mjs
```

Replace `all` with a page ID for a single scope. Every Node test file runs in a fresh synchronous child, with test concurrency one. Original baselines run the full recorded scope; mutants stop at the first complete failing TAP file. Added tests run first in the after phase, and each initial survivor gets an added-only proof and passing original baseline. Scratch source substitution intercepts CommonJS loads and synchronous file reads; it never writes a production file. Syntax errors, missing source-load traces, incomplete TAP, skipped tests, signals and timeouts abort rather than count as kills. Runs checkpoint completed results with matching source/site/test fingerprints. Completed runs remove checkpoints. Full TAP and load traces stay in `.codex-scratch/fxD4/runs/`.

Existing test discovery searched filenames, exported APIs and VM loaders. The clustered-selection Node suite is in `hub/shared/tests/pubbias-clustered-selection.node.cjs`; the Bartlett suite is in `rare-events-glmm/tests/`. HTA's separate Jest suites are outside this Node-only scope. `hta-frontier-partsurv-r-validation.test.mjs` tests a different engine, `frontierMeta.js`, and is not included. DTA's self-mutation demonstration is excluded by an explicit name filter; its numerical tests remain in scope. Short existing cases in the expensive DTA/Copas files are tried first on mutants, with separate passing original baselines; the remaining suite follows if they pass. See [RUN_NOTES.md](RUN_NOTES.md).

## Hardcode disclosure

| Item | Static/dynamic | Meaning |
|---|---|---|
| Pages, sites, suites | Static, reviewed | Curated before measured runs, not selected by kill outcome |
| New test inputs | Static artificial fixtures | Mathematical and boundary examples, never study findings |
| Archived reference fixtures | Static local files | Existing tests read these unchanged; R is not rerun |
| Baselines, kills, fingerprints, proof failures | Dynamic | Actual sequential Node executions |
| Equivalence/cosmetic classification | Reviewed interpretation | Source reasoning plus bounded differential evidence |

This is not browser E2E, full-repository validation, a new R run, an Overmind certification or a release.
