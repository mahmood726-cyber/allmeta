# Planted defects, batch 2

Offline tests-only campaign on six computing engines. No production source or existing test is edited. The four B4 pages (Bucher, global inconsistency, Bayesian NMA ranking, transitivity) are excluded; their test files are unchanged.

## Selection and paper mapping

| Series | Analysis page | Computing file | Reason selected |
|---|---|---|---|
| B10, network II | `nmi/index.html` | `shared/nmi.js` | Interpolation, covariance reconstruction, network contrasts and quantiles; offline unit tests |
| B10, network II | `multi-outcome-nma/index.html` | `shared/multi-outcome-nma.js` | Generalized DL, covariance matrices and GLS; offline unit tests |
| B10, network II | `cross-network/index.html` | `shared/cross-network-synthesis.js` | RCT anchor, stream bias and external bias priors; offline unit tests |
| B11, living evidence | `living-rob-pool/index.html` | `shared/living-rob-pool.js` | Time eligibility, bias weighting, intervals and sequential overlay; offline unit tests |
| B11, living evidence | `everything-model/index.html` | `shared/everything-model.js` | Joint model likelihood, score, random effects and intervals; offline unit tests |
| B11, living evidence | `cross-design/index.html` | `shared/cross-design.js` | Naive, power-prior and design-bias estimators; offline unit tests |

Mapping sources: [B10 page list](../b10-limits/README.md), [B10/B11 protocol](../series-b10-b12/PROTOCOL.md), [B11 page mapping](../series-b10-b12/rerun-2026-12-26/README.md), [B11 limitations](../b11-limits/RESULTS.md). Each page's script tag was checked against its shared engine. This batch revisits six non-B4 engines with curated computational edits; it does not claim six previously untested engines. Historical runs and counts remain unchanged.

Method references read: [historical mutator](../series-b10-b12/mutate.mjs), its [protocol](../series-b10-b12/PROTOCOL.md) and [results](../series-b10-b12/RESULTS.md), the [B4 rerun README](../series-b10-b12/rerun-2026-12-28/README.md), and the local draft branch's `b4-missed-*` tests. There is no top-level README in `series-b10-b12`; PROTOCOL.md and its rerun READMEs document the method.

## Run

Requires Node only; no install, network, browser or R execution. Existing archived R fixtures are read locally.

```sh
node validation/planted-defects-2/mutate.mjs all before
node validation/planted-defects-2/mutate.mjs all after
node validation/planted-defects-2/compare-survivors.mjs
node validation/planted-defects-2/verify.mjs
node validation/planted-defects-2/summarize.mjs
```

Replace `all` with a page ID to run one page. `before` uses the frozen list of existing Node unit tests in `mutants.json`; older Python coverage is recorded separately in [python-kills.json](python-kills.json), following the batch 3 repair. `after` adds that page's `planted-defects-2-<page>.test.mjs`, when present, plus any explicit `addedTests` entry in its manifest. The multi-outcome NMA cancellation regression is a separate supplemental file so its existing test stays unchanged. The test lists were found by searching existing unit tests for the engine filename (including page-VM loading); historical mutation-tool tests are excluded. The original Node runner does not execute the Python recount.

Thirty explicit single-site edits per page were fixed before execution. Each entry records the full source line, unique expression and replacement. These are curated arithmetic, sign, constant, quantile and boundary changes, not a random sample or an exhaustive score. The historical Babel dependency is not installed here, so this runner needs no parser dependency: exact reviewed expressions are matched and Node's VM parser checks the resulting source. No malformed mutant is counted as killed.

The runner verifies source hashes, file availability and a green original baseline before publishing a page's results. A preload redirects only the target engine's CommonJS compilation and synchronous source reads (including page VM loaders) to scratch bytes. A load trace is mandatory. Every test process is fresh. Production files are never written, even temporarily. Exit 1 with complete TAP means killed; timeouts, signals, missing loads, malformed TAP and baseline failures abort rather than count as kills. Raw TAP and traces stay in `.codex-scratch/fxR/runs/`; portable source/test fingerprints, failure names and measured outcomes are in `results/`.

For each initial survivor with added tests, the runner also runs those tests alone on the mutant, and records their passing original baseline. Thus `proof.killed: true` demonstrates a specific gap closure independently of the old suite. Numerical equivalence comparisons inspect every output field, with a 1e-6 scaled numerical tolerance and separate reporting of iteration/convergence diagnostics. A passing finite battery is supporting evidence, not proof for arbitrary inputs. Per-survivor explanations and limitations are in RESULTS.md.

## Older Python tests: counts-only recount, 2026-12-29

The historical figures remain **180 planted, 156 killed before by recorded Node tests, 171 killed after, 15 Node gaps closed, 4 equivalent, 5 cosmetic, and 10 added Node test cases**. The older Python tests caught **0 additional defects**, so the combined before count remains **156** and the real-gap count remains **15**. A gap counts a distinct planted defect, not a new test case: the 10 added Node cases cover those 15 gaps. [RESULTS.md](RESULTS.md) now separates the old Node figures, additional Python catches, and real gaps in the existing offline tests.

Source-name and page-name searches found the six engine-specific Python test files, `tests/test_achana2014_citation.py`, and the two relevant BCG cases in `tests/test_real_data_calibration.py`. The engine tests invoke Node `require`; the citation tests read source directly with `Path.read_text` and `git grep`. Other matches inspect catalogues, README text, unrelated implementations, or static HTML without reading/evaluating these shared engines. The complete selections and discovery rationale are in [python-verification.json](results/python-verification.json).

All **24 initial Node survivors** were checked, including the nine equivalent/cosmetic cases. **73 original tests passed before planting and again after restoration; 29 serial mutant pytest invocations completed 221 passing test executions, with no skips or kills.** Each invocation used `PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 python -m pytest -q -p no:cacheprovider <selection>`, one test file/selection at a time. Scratch adapters reused the exact-site mutation block from this batch's `mutate.mjs`, its syntax checks and unchanged `redirect.cjs`; the same canonical source-hash check as `verify.mjs` was supplemented with raw-byte hashes. Temporary on-disk planting let the Python source readers observe the mutation too. Every invocation restored the saved original bytes in `finally`; all six sources retain their original raw SHA-256 hashes. Test-file hashes and Node source-load traces are recorded. No production changes, test edits, new tests or new mutants remain.

Two existing cross-design browser cases in `webr-validator/tests/test_refused_input_handoff.py` could not be validated offline: the refusal baseline failed on unchanged source because the configured `playwright-core` directory is not a loadable Node package (`MODULE_NOT_FOUND`); the valid-input case shares that harness. A scratch-only guard blocked external requests and fixed the local server to `127.0.0.1:8000`; failure occurred before browser startup. No dependency was installed. These cases are excluded, not passes or kills, so the real-gap claim is limited to the runnable offline scope. Full test IDs and the excluded-attempt record are retained in the verification JSON.

All engines with initial survivors still match their archived hashes. Cross-network has no initial survivors and changed after the archived campaign; its current Python baselines pass, but its historical Node counts were preserved without rerunning or claiming to revalidate them. The old final Node verification and raw Node archives remain unchanged. Scratch adapters, pytest logs and load traces stay in `.codex-scratch/fxD5/`; the portable verification record is retained beside the old archives. `node validation/planted-defects-2/summarize.mjs` rebuilds the combined report from those records.

## Review after the dominant-weight arithmetic merge

On 2026-12-28, all 30 sites in each of cross-design and multi-outcome NMA were re-reviewed after main incorporated draft #2282. Each entry records its retained, relocated, adapted or replaced meaning; page metadata retains the previous source hash and explains renewal. Removed trace expressions were replaced with defects in the positive-sum arithmetic, and one redundant SE/CI edit per page was exchanged for a dominant-weight regression. Four sites per page now target the changed arithmetic. Source hashes were renewed only after review and exact-site/syntax checks; test hashes are captured by fresh executions, with all existing tests unchanged.

The renewed campaign uses the same frozen `before` test lists: cross-design kills 29 before and 30 after, with 0 equivalent / 0 cosmetic survivors; multi-outcome NMA kills 26 before and 28 after, with 2 equivalent / 0 cosmetic survivors. The archived pre-merge counts were respectively 30/30 and 27/28; the revised mutant selections are not identical experiments. Each new cancellation regression closes one gap. Multi-outcome NMA's previously added CI test accounts for its other before-to-after kill (27 are killed with that existing addition, before the new cancellation test). Other pages' counts are unchanged; see [RESULTS.md](RESULTS.md) for the six-page table and individual failure proofs.

## Hardcode disclosure

| Item | Static/dynamic | Meaning |
|---|---|---|
| Pages, test-file lists, mutation expressions | Static, reviewed | Explicit scope frozen before execution; no selection by kill outcome |
| New analytic examples and normal quantiles | Static mathematical test inputs | Artificial unit-test fixtures, never reported as study data |
| Existing R fixtures | Static archived references | Reused unchanged; R was not rerun |
| Differential probe matrices | Dynamic, seeded | Reproducible artificial numerical probes, not empirical research findings |
| Baselines, kills, proof failures, fingerprints | Dynamic | Recorded from actual Node executions |
| Python selection and offline exclusions | Static source inspection | Exact engine readers and browser dependency limits recorded separately |
| Python outcomes, test hashes and source restoration | Dynamic | Measured serial pytest runs; original pass required, byte hashes checked after every planting |
| Survivor classification | Reviewed interpretation | Reason stated for each; no automatic assumption that every missed boundary is equivalent |
