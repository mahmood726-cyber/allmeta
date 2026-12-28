# Synthetic common-effect R parity

From the repository root, run:

```sh
node --test mh-peto/tests/mh-peto-r-parity.test.mjs
```

On Node 24 in a sandbox that blocks child processes, add `--test-isolation=none`.
The suite runs the page's actual engine and shared fragility code in a VM. Its
404 tests cover ten synthetic cases across OR, RR and RD: pooled inference,
heterogeneity, association tests, rare-event conventions, study intervals,
leave-one-out results and flags, and the separate DL fragility baseline. All
numerical comparisons use absolute tolerance 1e-6 and distinguish null from zero.
Seven in-memory mutations check that the assertions detect numerical regressions.
The optional random-effects and person-time panels have separate existing suites.

Regenerate the reference with installed R packages metafor, meta and jsonlite:

```sh
Rscript mh-peto/tests/r/mh-peto-edge-reference.R
```

The generator writes `r/mh-peto-edge-reference.json` with package versions and
input/script hashes. Only the synthetic counts in `r/mh-peto-edge-input.json`
are used; no external datasets are loaded. The provenance tests normalize CRLF
when checking the saved hashes so the fixture also works on Windows checkouts.

This ports draft #449 to current main. The original oracle used `rma.peto()$k`
for heterogeneity counts, which includes uninformative retained rows. R actually
uses `k.yi - 1` for Q's degrees of freedom. The regenerated oracle uses `k.yi`,
and all count checks now execute as ordinary assertions. Only those twelve k/df
reference fields differ from the draft's numerical results; no inference values
or tolerances changed. Focused tests cover all 25 full/omitted Peto fits, including
three non-estimable fits, and reject a mutation that uses total-row degrees of freedom.

The published validation archive and production page remain unchanged. This local
suite is run explicitly with the command above; the existing shared-unit workflow
does not discover tests in this folder.
