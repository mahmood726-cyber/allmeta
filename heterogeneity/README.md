# Heterogeneity Explorer

Interactive heterogeneity decomposition app for pairwise meta-analysis. Paste study-level effect sizes and standard errors; the app computes Q, I², τ², prediction interval, and renders a Baujat influence plot. Supports DerSimonian-Laird, REML, and Paule-Mandel estimators.

## Tests

```
cd heterogeneity
pytest tests/ -q
```

R-parity test (`tests/test_against_metafor.py`) validates Q, I², τ², and HKSJ CI against metafor.

### Browser export coverage and PR #1013 scope

`hub/shared/tests/heterogeneity-e2e.spec.mjs` contains 22 browser tests. The plot
download test checks SVG study labels/count and analysis metadata, plus these
decoded pixel comparisons against the live plot:

| Format | Width (mm) | Resolution (dpi) |
| --- | --- | --- |
| PNG | 170 | 300 |
| PNG | 170 | 600 |
| PNG | 85 | 300 |
| TIFF | 85 | 300 |
| PDF | 85 | 300 |

This is not the full format × width × resolution matrix. PNG at 85 mm/600 dpi
and TIFF/PDF at 85 mm/600 dpi, 170 mm/300 dpi, and 170 mm/600 dpi are not covered
by that test. SVG is vector output; the test does not exercise width/resolution
combinations for SVG. A test being present does not establish that it passed in
every browser or in remote CI.

The reviewed head `4c2f62a4e75712e6bf2cb5755f4ed830eeb3ead8` changes eleven files,
including shared test infrastructure and workflows. It is not limited to three
app files. Shared changes include `hub/shared/tests/plot-export-reader.mjs`,
`hub/shared/tests/plot-export-pillow.py`, and
`hub/shared/tests/requirements-plot-content.txt`; workflow changes include
`.github/workflows/b3-three-browsers.yml`,
`.github/workflows/heterogeneity-integrity.yml`, and
`.github/workflows/unwired-tests.yml`. Subsequent review fixes add to that scope.

Tab-delimited numeric fields are validated intact. Commas in either numeric
field block the analysis, including Unicode-minus decimal-comma input; users
must confirm the intended magnitude and enter decimal points without grouping
separators. Unicode minus signs in numbers must be replaced with ASCII `-`.

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** I², τ², Q, prediction interval.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->

The main prediction interval uses the displayed floored HKSJ standard error with t(k-1), and is undefined for k < 2. DLIT and SJIT use a stopping tolerance of 1e-10 * max(vi), with 100 iterations and no PM fallback. R comparisons require matching control; metafor prediction defaults to z unless knha is requested.
