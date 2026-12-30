# R coverage report bundle

The committed files contain reviewed reports, a compact ledger, provenance, code,
synthetic fixture specifications and a raw manifest. Raw executions are artifacts,
not repository content. Raw-only references in the reports are plain paths marked
“regenerated, not committed”.

From the repository root, with Python, Node and local Git history available:

```text
python validation/r-coverage/verify.py
python validation/r-coverage/verify.py --full --raw-dir <raw-bundle>
```

The default (also `--reports`) emits **PASS_REPORTS_ONLY** and the exact list of
skipped raw checks. It validates counts, classifications, links, manifest structure,
fixture hashes, source provenance and deterministic report rendering. It never
certifies raw executions. `--full` requires `evidence.json` and `runs/*.json|*.jsonl`
under the bundle root, checks the complete file set, byte sizes and SHA256 hashes,
and performs the original recorded-execution checks before emitting **PASS**.
Without `--raw-dir`, full mode expects raw files beside these reports. Unpack a
workflow artifact before verifying it; use the matching report snapshot and manifest.
`--report-dir` selects an alternate report snapshot without changing the repository
whose Git history and fixture code are checked. The workflow artifact has `reports/`
and `raw/` directories; verify it from this repository with
`verify.py --full --report-dir <artifact>/reports --raw-dir <artifact>/raw --manifest <artifact>/raw/raw-manifest.json`.

The committed `raw-manifest.json` identifies the historical raw bundle. New execution
logs include timings and environment data, so regeneration is not promised to have
identical bytes. The full runner writes a separate per-run manifest; it never
refreshes the historical manifest implicitly:

```text
python validation/r-coverage/run_all.py --full --rscript Rscript --output-dir <empty-output-directory>
python validation/r-coverage/verify.py --full --raw-dir <output-directory> --manifest <output-directory>/raw-manifest.json
```

Full regeneration requires installed Playwright/Chromium, NumPy, SciPy, psutil and
the R packages listed in the workflow. It runs the browser round, formula checks,
and the second engine round using synthetic inputs. No runner installs packages
or accesses the network. The workflow installs dependencies before running them,
then runs full verification and uploads raw outputs even on failure. Regenerated
first-round sources and dispositions must still match the reviewed historical
reports; drift fails verification and requires an explicit report review. This is
not an automatic replacement of historical findings with current-main results.

`build_report.py` and `round2_report.render()` use only committed small inputs and
write only their specified report directory. Verification renders twice in a
temporary directory and compares bytes (line endings aside). `round2_report.summarize()` needs raw
engine/R outputs; invoke it through `run_all.py --summarize-only --raw-dir <bundle>`
(round-two files live in `<bundle>/round2/`). Partial `--pages` runs cannot claim a
full regeneration.

`inventory.json` and `source-catalog.json` use lossless `columns`/`rows` JSON tables.
`artifacts.read_table(path)` restores the original list of objects. No evidence
fields or records were removed. `inventory.py` writes the compact format. Its
optional `--output-dir` keeps regenerated evidence away from committed files.
The fixture recipe in `runs/fixtures.cjs` expands the repeated synthetic inputs;
full verification checks them against the recorded `runs/inputs.json`.

Full mode's working-tree guard remains strict; reports mode lists unrelated edits
without treating them as report defects. In an already dirty checkout, an explicit
`--worktree-baseline <json>` may identify pre-existing unrelated files as a
path-to-SHA256 object. Every such file must still have exactly those bytes. The
baseline is local scratch, not part of the evidence bundle. Source provenance is
checked against commits reachable in local Git history, including another branch
when a report is copied onto a branch that does not descend from its audit commit.

## Later checks of single pages

These were written by hand after the two rounds. They are not part of the generated reports: DIFFERENCES.md is rebuilt from the ledger and must not be edited.

Follow-up (2026-12-29): `node --test gosh/tests/hsk-nine-r.test.cjs` checks the page-loaded `gosh/estimators.js` HSk enumeration on three synthetic nine-study cases against R 4.6.0 / metafor 5.2.1 `gosh(rma(..., method="HSk"), subsets=511, parallel="no")`. All 1,533 subset fits (1,398 with k>=3) agree for estimate/QE/I2/H2/tau2 at absolute 1e-6; membership/order/counts are exact. Reference and generator: `hub/shared/tests/fixtures/gosh-hsk-nine-reference.{json,R}`. This extends the prior HSk k<=8 corpus scope, not clustering coverage or the D07 DL finding. `GOSH_HSK_PLANT=1` deliberately perturbs one higher-order tau2 and must fail.

Follow-up (2026-12-29): `nma-inconsistency` FE node splitting checked on 4 synthetic independent two-arm networks against R 4.6.0 / netmeta 3.6.1 (meta 8.5.0): `netmeta(common=TRUE, random=FALSE)` then `netsplit(method="Back-calculation", tol.direct=0, common=TRUE, random=FALSE)`. [Node check](../../hub/shared/tests/unit/nma-inconsistency-netsplit-followup.test.mjs), [R generator](../../nma-inconsistency/validate/netsplit-followup-reference.R), and [fresh reference](../../nma-inconsistency/validate/netsplit-followup-reference.json) cover signed direct/indirect/difference estimates and SEs, z, p, and exact split membership, including weak indirect evidence and an unsplittable bridge. All 96 numeric comparisons agree at absolute tolerance 1e-6 (largest error 9.82e-9); a test-only indirect-sign reversal fails all 4 cases. Run `node --test --test-concurrency=1 hub/shared/tests/unit/nma-inconsistency-netsplit-followup.test.mjs`; regenerate from the repository root with `Rscript --vanilla nma-inconsistency/validate/netsplit-followup-reference.R`. This does not extend the check to random effects, multi-arm studies, global Q, or plus extensions; the recorded dominant-weight DL candidate is not reclassified.

| Component | Static input | Derived / checked |
|---|---|---|
| Reports | Reviewed first-round prose and baseline | Combined tables from the compact ledger |
| Fixtures | Explicit synthetic values and repetition recipe | Original input equality and per-case hashes |
| Manifest | Recorded file identities | Exact sizes and SHA256 of raw bytes |
| Provenance | Recorded audit commits and source hashes | Local Git objects and source bytes |
| Tables | Complete original rows and columns | Lossless decoding; no invented research values |
