# R coverage report bundle

The 2026-12-29 renewal is documented in [RENEWAL.md](RENEWAL.md), including
every changed disposition, old/new counts, exact R errors and local reproductions.
It records execution commit `c32b31b98` and source-equivalent main `e9fe806d9` in
R 4.6.0. The artifact's original reports retain stale first-round counts; the
renewed reports here must be paired with that artifact's `raw/` and manifest.
The five retained first-round candidate groups are historical findings, with
repair notes; the new raw ledger has zero candidate-labelled records. This is
a re-run report, not a numerical-correctness certification.

The public page `checked-against-r/index.html` is rebuilt from these files by
`python validation/r-coverage/build_public_page.py`; a unit test fails when it is not.

The round-two candidates D06 (dose-response-ma) and D08 (multilevel-ma), repaired in
#2336, and D07 (gosh) and D09 (prediction-interval-ma), repaired in #2297, no longer
occur in the re-run, so their sections are gone from DIFFERENCES.md. Their old text is
in that file at commit `e9fe806d9`. Later notes below still use those numbers.

Use the script commands below as written. Direct `python -I verify.py` currently
omits the sibling-module import directory and fails with `ModuleNotFoundError`;
this packaging issue is separate from report verification. An isolated invocation
can explicitly add only this known script directory before executing it:

```text
python -I -c "import pathlib,runpy,sys; p=pathlib.Path('validation/r-coverage/verify.py').resolve(); sys.path.insert(0,str(p.parent)); sys.argv=[str(p)]+sys.argv[1:]; runpy.run_path(str(p),run_name='__main__')" --reports
```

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

Focused follow-up (29 Dec 2026): `node --test hub/shared/tests/unit/dose-response-sparse-one-stage-r.test.mjs`
checks sparse one-stage fixed-effect four-knot splines on 3 synthetic cases against R 4.6.0,
`dosresmeta` 2.2.0 + `Hmisc` 5.3.0 (independent covariance; coefficient, vcov, log-likelihood,
prediction and prediction SE absolute tolerance 1e-6). All agree; each study alone is underdetermined
and both engines refuse two-stage fitting. Reference/generator: `dose-response-ma/validate/sparse-one-stage-spline.{json,R}`.
Deliberately adding 0.01 to a returned coefficient (`node hub/shared/tests/unit/dose-response-sparse-one-stage-r.test.mjs --mutate`) fails all 3 checks.
This adds a narrow spline/one-stage check to the historical audit limits; it does not resolve D06 or cover random effects/FP.

Follow-up (2026-12-29): compiled `pimeta::pima(method="boot", B=6000, parallel=FALSE, sampling="table", nodes=400)` checked on 3 explicit synthetic cases against R 4.6.0 / pimeta 1.1.4, at scaled tolerance 1e-6 (maximum observed 2.66e-15). This adds native bootstrap evidence beyond the historical deterministic audit and R-port fixtures; it does not reclassify D09 or cover all bootstrap settings. Reference: `prediction-interval-ma/validate/pimeta-bootstrap-native.R` and `.json`; run `node --test --test-concurrency=1 hub/shared/tests/unit/pima-bootstrap-native.test.mjs`. Negative control `PIMA_BOOTSTRAP_PERTURB=1` shifts one upper endpoint by 0.01 and fails.

Follow-up (2026-12-29): `multilevel-ma` singleton-cluster ridge. Checked on 3 synthetic cases against R 4.6.0 / metafor 5.2.1: `rma.uni(method="REML", test="z")` estimates the total; `rma.mv(random=~1|cluster/id, method="REML", test="z", sigma2=allocation)` evaluates between-only, within-only and equal allocations. The real `shared/multilevel-reml.js` agrees on total variance, mean, SE and log-likelihood at absolute tolerance 1e-6. Individual variance splits remain nonidentifiable; this does not extend coverage to other methods or resolve every audit limit. Reference/generator: `multilevel-ma/validate/singleton-ridge.{json,R}`; run `node --test --test-concurrency=1 hub/shared/tests/unit/multilevel-ma-singleton-ridge.test.mjs`. Deliberately omitting within variance fails 2 cases; the unchanged engine passes all 3.

Follow-up (2026-12-29): `nma-inconsistency` FE node splitting checked on 4 synthetic independent two-arm networks against R 4.6.0 / netmeta 3.6.1 (meta 8.5.0): `netmeta(common=TRUE, random=FALSE)` then `netsplit(method="Back-calculation", tol.direct=0, common=TRUE, random=FALSE)`. [Node check](../../hub/shared/tests/unit/nma-inconsistency-netsplit-followup.test.mjs), [R generator](../../nma-inconsistency/validate/netsplit-followup-reference.R), and [fresh reference](../../nma-inconsistency/validate/netsplit-followup-reference.json) cover signed direct/indirect/difference estimates and SEs, z, p, and exact split membership, including weak indirect evidence and an unsplittable bridge. All 96 numeric comparisons agree at absolute tolerance 1e-6 (largest error 9.82e-9); a test-only indirect-sign reversal fails all 4 cases. Run `node --test --test-concurrency=1 hub/shared/tests/unit/nma-inconsistency-netsplit-followup.test.mjs`; regenerate from the repository root with `Rscript --vanilla nma-inconsistency/validate/netsplit-followup-reference.R`. This does not extend the check to random effects, multi-arm studies, global Q, or plus extensions; the recorded dominant-weight DL candidate is not reclassified.

Follow-up (2026-12-29): `rare-events-glmm` CM.EL negative log likelihood checked on 3 explicit synthetic one-event datasets (18 fixed-parameter evaluations) against R 4.6.0, metafor 5.2.1 `metafor:::.dnchg`, with BiasedUrn 2.0.12 and jsonlite 2.0.0. The check covers two flat variance ridges, unequal arm allocation, and off-ridge variance integration at absolute tolerance 1e-6; it makes no claim about unique fitted variance, SEs, or general optimizer agreement. [R generator](../../rare-events-glmm/tests/cmel-one-event-oracle.R), [reference](../../rare-events-glmm/tests/fixtures/cmel-one-event-oracle.json), and [Node check](../../hub/shared/tests/unit/rare-events-glmm-cmel-one-event-r.test.mjs). Run `node --test --test-concurrency=1 hub/shared/tests/unit/rare-events-glmm-cmel-one-event-r.test.mjs`; setting `RARE_CMEL_PERTURB_NLL=1` deliberately adds 0.01 to one returned likelihood and makes the check fail without editing the engine.

Follow-up (2026-12-29): HTA correlated-normal PSA mixing was checked on 4 synthetic cases against R 4.6.0 (base 4.6.0; jsonlite 2.0.0 for JSON). [R generator](../../hub/shared/tests/unit/hta-correlated-normal-reference.R), [reference](../../hub/shared/tests/unit/hta-correlated-normal-reference.json), and [Node check](../../hub/shared/tests/unit/hta-correlated-normal-r.test.mjs) compare the page-loaded `CorrelatedPSAEngine.correlatedNormal` with `chol(correlation, pivot = FALSE)` followed by `z %*% U` and column-wise SD/mean scaling, at absolute tolerance `1e-6`. Identity, negative, mixed three-variable and strong positive correlations agree. Explicit normal inputs isolate deterministic mixing; this does not check RNG quality, non-normal copulas, matrix repair or a full PSA run. The opt-in `HTA_CORRELATED_NORMAL_NEGATIVE_CONTROL=1` check omits one correlation contribution in a returned value and fails (`2` versus R `-1`); the unchanged engine passes. Executed 2026-12-30; the follow-up date identifies the audit being extended. Run `node --test --test-concurrency=1 hub/shared/tests/unit/hta-correlated-normal-r.test.mjs` from the repository root.

Follow-up (2026-12-29): `sequential-ma` two-sided LINEAR non-binding futility was checked on 3 synthetic two-look cases against R 4.6.0 (stats 4.6.0; jsonlite 2.0.0 for serialization), using independent `stats::integrate()` conditional-normal probabilities and `stats::uniroot()` at absolute tolerance 1e-6. The [R generator](../../hub/shared/tests/unit/sequential-ma-linear-futility.R), [saved reference](../../hub/shared/tests/unit/sequential-ma-linear-futility.json), and [real-engine Node test](../../hub/shared/tests/unit/sequential-ma-linear-futility.test.mjs) cover information inflation, early-negative-bound suppression, futility boundaries and the corresponding stop decisions. A negative control replacing information inflation with 1 fails; the unmodified engine agrees. References were computed locally on 2026-12-30. This supplements the existing OBF/Pocock futility checks, whose R generator skips LINEAR beta spending; it does not check other schedules, binding futility or the full page workflow.

Follow-up (2026-12-29): `bma-tau-priors` mixture weights and 95% quantiles checked on three new synthetic cases against R 4.6.0 (stats 4.6.0; jsonlite 2.0.0 for serialization), using direct-tau `stats::integrate`, `stats::pnorm` and `stats::uniroot`. The existing saved full-engine reference already checks these quantities for its datasets, beyond the historical triage limit. [R generator](../../bma-tau-priors/validate/mixture-followup.R), [fresh reference](../../bma-tau-priors/validate/mixture-followup.json), and [Node check](../../hub/shared/tests/unit/bma-tau-mixture-followup.test.mjs): 24 comparisons agree within absolute tolerance 1e-6 (maximum difference 1.31e-11). Run `Rscript --vanilla bma-tau-priors/validate/mixture-followup.R` then `node --test --test-concurrency=1 hub/shared/tests/unit/bma-tau-mixture-followup.test.mjs` from the repository root. Fail-first: `node hub/shared/tests/unit/bma-tau-mixture-followup.test.mjs --fail-first` changes posterior weights to equal weights only in memory and fails all three cases; the unmutated engine passes. This is a small extension of saved-reference coverage, not a claim about other inputs or the prior-sensitivity panel.

Follow-up (2026-12-29): `node --test --test-concurrency=1 hub/shared/tests/unit/everything-model-extreme-scale-r.test.mjs` checked the page-loaded `shared/everything-model.js` on three synthetic one-outcome/one-period, independent-study ML cases at effect scale 1e75 against R 4.6.0 / metafor 5.2.1. R uses `metafor::rma.uni(yi=yi/scale, vi=vi/scale/scale, method="ML", test="z", control=list(threshold=1e-12, maxiter=10000))`; this equivalent change of units avoids the raw extreme-scale oracle failure recorded in round two. Mean, SE, tau2, Wald CI endpoints and log-likelihood agree at absolute 1e-6 in reference units (divide effect outputs by scale, tau2 by scale twice; add n*log(scale) to log-likelihood). Generator and saved output: `hub/shared/tests/unit/everything-model-extreme-scale-reference.{R,json}`. `EVERYTHING_EXTREME_PLANT=1` substitutes a REML denominator for one ML tau2 and fails. This does not check extreme offsets or the full joint model, and does not establish raw-scale R convergence.

Follow-up (2026-12-29): `node --test --test-concurrency=1 hub/shared/tests/unit/cross-network-bias-ci-r.test.mjs` checks the page-loaded `shared/cross-network-synthesis.js` external-bias synthesis and its normal 95% CI on four explicit synthetic cases against R 4.6.0 / metafor 5.2.1 `metafor::rma.mv(yi = adjusted_y, V = V, method = "FE", test = "z", level = 95)`. The full covariance matrix includes shared bias uncertainty; DL anchor/stream variances are plug-in estimates. All 36 numeric comparisons agree at absolute 1e-6. This adds direct R CI endpoints to the existing 80-case bias-prior estimate/SE check, which the triage limitation did not reflect; it does not establish full network or Bayesian coverage. Generator/reference: `hub/shared/tests/unit/cross-network-bias-ci-reference.{R,json}` (jsonlite 2.0.0 writes the JSON). `CROSS_NETWORK_BIAS_CI_PLANT=1` substitutes a wrong 90% critical value in one lower limit and fails the same check.

Follow-up (2026-12-29): `node --test --test-concurrency=1 hub/shared/tests/unit/cross-design-genq-multistudy.test.mjs` checks the page-loaded `shared/cross-design.js` power-prior fit on four synthetic dominant-weight cases with k=3..5 against R 4.6.0 / metafor 5.2.1. This extends H009's exact k=2 reference: `rma.uni(yi=y, vi=v, method="GENQ", weights=a/v)` supplies tau2, then `rma.uni(yi=y, vi=(v+tau2)/a, method="FE", test="z")` supplies the mean, SE and both confidence limits. All five fields agree at absolute 1e-6 in forward and reverse row order (40 comparisons). Generator and saved reference: `hub/shared/tests/unit/cross-design-genq-multistudy-reference.{R,json}`. `CROSS_DESIGN_GENQ_PLANT=1` sets the first returned tau2 to zero and must fail. These cases do not establish agreement at H009's more extreme variance ratios or for every cross-design method.

Follow-up (2026-12-30): `node --test hub/shared/tests/unit/multi-outcome-ma-singletons-r.test.mjs` checks the page's K=3 REML fit (`shared/multi-outcome-ma.js`, `fitKvariate`) on three synthetic nine-study sets where one study reports a single outcome (each outcome in turn) against R 4.6.0 / metafor 5.2.1 `rma.mv(struct="UN", method="REML")`, fitted with BFGS (reltol 1e-14) and then with nlm (gradtol and steptol 1e-10) from that answer. Pooled means, SEs, both covariance matrices and the normal CIs agree at absolute tolerance 1e-6. The second step matters: BFGS alone stops about 1.6e-6 short of the REML maximum on these inputs. Planting a defect (discarding single-outcome studies) fails all three by about 0.09.

Follow-up (2026-12-29): `node --test --test-concurrency=1 hub/shared/tests/unit/nma-dose-response-app-rcs-curve-r.test.mjs` checks the page-loaded `app.js` main RCS curve fit on 3 synthetic cases against R 4.6.0 / Hmisc 5.3.0 `rcspline.eval(dose, knots=knots, inclx=TRUE, norm=0)` plus `stats::lm.wfit(x=X, y=value, w=weight)` (prepend an intercept for a free baseline). Coefficients, weighted SSE and predictions agree at absolute 1e-6, including three/four knots, fixed/free baselines and extrapolation beyond the final knot. Reference/generator: `nma-dose-response-app/tests/fixtures/rcs-curve-reference.{json,R}`; JSON serialization uses jsonlite 2.0.0. `NMA_RCS_PERTURB=1` adds 0.01 to one returned coefficient and fails. This checks the per-treatment spline fitter only; joint network fitting, random effects, uncertainty intervals, automatic model selection and ancillary tools remain outside this check.

Follow-up (2026-12-29): `exact-rare-events` mixed-beta adjusted median, 95% CI endpoints and two-sided p-value checked on 3 synthetic single-zero cases against native R 4.6.0 / gmeta 2.3.1 / BiasedUrn 2.0.12 (jsonlite 2.0.0 for serialization). All 12 comparisons agree at absolute tolerance 1e-6. The [R generator](../../exact-rare-events/validate/single-zero-native.R) uses `gmeta::gmeta(cbind(x,n,y,m), gmi.type="2x2", method="exact1", gmo.xgrid=seq(-4,4,by=0.05), ci.level=0.95, report.error=FALSE)` and writes the [reference](../../exact-rare-events/validate/single-zero-native.json). Run `node --test --test-concurrency=1 hub/shared/tests/unit/exact-rare-events-single-zero-native.test.mjs` for the [real-engine check](../../hub/shared/tests/unit/exact-rare-events-single-zero-native.test.mjs). Setting `EXACT_SINGLE_ZERO_PLANT=1` substitutes the unadjusted median and fails all 3 cases. References were computed locally on 2026-12-30; CI reads the saved output. This adds native-package evidence beyond the existing enumeration-backed reference and round-two unadjusted-median check; it does not resolve the historical adjusted single-zero discrepancy on other inputs or cover flat-likelihood and extreme-count cases.

Follow-up (2026-12-29): `nma-global-inconsistency` multi-arm boundary checked on 3 synthetic cases against R 4.6.0 / netmeta 3.6.1 (meta 8.5.0; jsonlite 2.0.0 writes JSON). `netmeta::netmeta(TE=d$te, seTE=d$se, treat1=d$t1, treat2=d$t2, studlab=d$study, sm="MD", common=TRUE, random=FALSE, reference.group="A")` followed by `netmeta::decomp.design(nm)$Q.decomp` returns multi-arm results, whereas the page explicitly refuses those designs: a documented difference, not multi-arm numerical agreement. The same contrast values explicitly treated as independent two-arm trials agree on effects, total/within/between Q, df and between-design p (22 numeric comparisons at absolute 1e-6, maximum error 4.00e-15). The [Node check](../../hub/shared/tests/unit/nma-global-inconsistency-multiarm-boundary.test.mjs) also checks that refusal clears previous results. [R generator](../../nma-global-inconsistency/tests/fixtures/multiarm-boundary-reference.R) and [saved reference](../../nma-global-inconsistency/tests/fixtures/multiarm-boundary-reference.json) use only inputs written in the test. Run `node --test --test-concurrency=1 hub/shared/tests/unit/nma-global-inconsistency-multiarm-boundary.test.mjs`; `NGI_MULTIARM_PERTURB=1` adds 0.01 to one returned Q and fails. This checks the supported-input boundary; multi-arm estimation remains unsupported on this page.

| Component | Static input | Derived / checked |
|---|---|---|
| Reports | Reviewed first-round prose and baseline | Combined tables from the compact ledger |
| Fixtures | Explicit synthetic values and repetition recipe | Original input equality and per-case hashes |
| Manifest | Recorded file identities | Exact sizes and SHA256 of raw bytes |
| Provenance | Recorded audit commits and source hashes | Local Git objects and source bytes |
| Tables | Complete original rows and columns | Lossless decoding; no invented research values |
