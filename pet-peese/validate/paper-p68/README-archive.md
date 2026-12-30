# P68 validation archive: the allmeta pet-peese page against R (metafor 5.2.1, stats::lm)

- `PREREG.md` - protocol, committed first (122916e) before any input or result; amendments H1, H2, H2b in section 10.
- `app/` - the page and the shared files it loads, byte-identical to allmeta 8eaf160a blobs (`tests/check_app_blobs.sh`);
  pet-peese/index.html = blob 18ee8596, the bytes served by GitHub Pages on 1 Dec 2026.
- `R/gen_inputs.R` (seeded inputs), `R/reference.R` (R reference), `harness/run_page.cjs` (Chrome, reads only),
  `R/score.R` (checks), `R/validate.R` (driver and gate), `R/paper_values.R` (every number in the paper).
- `expected/` - input hashes, planted defects, frozen counts and paper values. `results/` - captures, checks, logs.

Run (from this folder): `Rscript --vanilla R/validate.R --summarise` (no browser) or, with node, Chrome and
`PLAYWRIGHT_CORE=<path to playwright-core>`, `Rscript --vanilla R/validate.R --all` (everything from nothing, about 20 min).
Exit status 0 = GATE PASS. Licence: MIT for the archive code; `app/` is allmeta (MIT).
