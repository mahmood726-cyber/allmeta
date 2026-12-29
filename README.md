# Ahmadmeta

[![Pages](https://github.com/mahmood726-cyber/allmeta/actions/workflows/pages.yml/badge.svg)](https://github.com/mahmood726-cyber/allmeta/actions/workflows/pages.yml)
[![shared-tests](https://github.com/mahmood726-cyber/allmeta/actions/workflows/shared-tests.yml/badge.svg)](https://github.com/mahmood726-cyber/allmeta/actions/workflows/shared-tests.yml)
[![Playwright](https://github.com/mahmood726-cyber/allmeta/actions/workflows/playwright.yml/badge.svg)](https://github.com/mahmood726-cyber/allmeta/actions/workflows/playwright.yml)
[![License: MIT with exceptions (see NOTICE)](https://img.shields.io/badge/License-MIT%20with%20exceptions-blue.svg)](#licence)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.20516880.svg)](https://doi.org/10.5281/zenodo.20516880)

**Ahmadmeta** (formerly AllMeta) is the statistical analysis engine of the **Ahmad Meta-analysis System (AMS)**. PSX is its paper-based search, screening and extraction workflow. The existing `/allmeta/` URLs, repository slug, saved-project identifiers and historical citations are retained.

Open, browser-only tools for evidence synthesis.

Analyse my data includes [a what-if tool checked against R](analyse-my-data/README.md) for fixed tau-squared, fixed step-function selection strength, and MCID thresholds, with a live forest and tipping search using conditional Wald intervals. Not built: rho for dependent effects; baseline risk.

**Live:** https://mahmood726-cyber.github.io/allmeta/

A catalog of research tools for systematic review, meta-analysis, trial design, diagnostic test accuracy, risk-of-bias assessment, GRADE, PRISMA, TSA, and clinical decision support. Each app is self-contained HTML + JS + CSS. No backend. Data stays on your device.

## Run it locally

```bash
git clone https://github.com/mahmood726-cyber/allmeta
cd allmeta
python -m http.server 8080
```

Open http://localhost:8080.

## What's inside

The hub lists 144 catalog entries — 138 repository-hosted browser apps (including the R/Shinylive pilot exports from the legacy Shiny portfolio) and 6 externally hosted apps.

The hub page shows 134 of them under 10 groups (`hub/groups.js`), with *Analyse my data* as the front door. Seven retired standalone pages (focus-studio, kanban-lab, evidence-board, Pairwiseai, Truthcert1, nma-pro-v2, dosehtml) and the three legacy Shinylive exports are not listed; their folders and URLs still work.

[Checked against R](checked-against-r/) is an offline snapshot of the recorded comparisons, candidate differences and coverage gaps for every page in `validation/r-coverage`. Regenerate its embedded data with `python validation/r-coverage/build_public_page.py`; `--check` verifies freshness. Missing dates, exact inputs and per-tool agreement totals remain explicitly unrecorded.

## Cross-tool study bus — `ma-studies-v1`

Extract once, pool everywhere. Apps share study-level effect rows through a
single `localStorage` envelope so the user never re-types data. See
[`shared/ma-studies-v1.md`](shared/ma-studies-v1.md) for the formal spec and
[`shared/ma-studies-v1.js`](shared/ma-studies-v1.js) for the canonical helper.

## Accessibility

- Skip-link + `prefers-reduced-motion` + `:focus-visible` across the hub and all apps.
- Windows High Contrast / `forced-colors: active` mode — see
  [`shared/forced-colors.css`](shared/forced-colors.css). Injected portfolio-wide
  via [`scripts/add_forced_colors.py`](scripts/add_forced_colors.py).
- iOS Safari auto-zoom defeated (`font-size: 16px` on inputs at ≤640 px).

## Testing

- Pytest harness at the repo root (`tests/`) including the cross-tool bus
  contract (`tests/test_ma_studies_v1.py`). Run with `python -m pytest tests/`.
- Per-app pytest in each `<app>/tests/` directory — R-parity, behavioural specs,
  contract drift guards.
- Playwright pre-flight (`tests/playwright/`) screenshots every internal app
  and checks for a rendered plot surface. CI runs on every push.

Screen's staged review workflow has a focused browser suite and an explicit
[capability comparison, decision contract and limitations](screen/UPGRADE-2026-10-18.md).
Run it from `tests/playwright` with
`node node_modules/@playwright/test/cli.js test --config screen-workflow.config.mjs`.

## Roadmap

See [`ROADMAP.md`](ROADMAP.md) for the phased plan toward best-in-class
browser-only evidence-synthesis status.

## Cite

Archived on Zenodo — concept DOI [10.5281/zenodo.20516880](https://doi.org/10.5281/zenodo.20516880)
(version-less; always resolves to the latest release; v1.0.0 is
[10.5281/zenodo.20516881](https://doi.org/10.5281/zenodo.20516881)). See
[`CITATION.cff`](CITATION.cff) for full metadata — "Cite this repository" also
works directly from the GitHub project page.

## Licence

Ahmadmeta is released under the [MIT License](LICENSE), except for the files that contain
code ported from R packages, one file of compiled libraries, and the third-party material
listed below.

54 files contain code ported from GPL-licensed R packages (for example metafor, meta,
netmeta, metasens, gsDesign and RBesT) and carry the licence of those packages, not MIT:
GPL-2.0-only, GPL-2.0-or-later, GPL-3.0-only or GPL-3.0-or-later. Each one says so in its
first lines, and [`NOTICE`](NOTICE) lists every file with its source and licence. The
licence texts are in [`LICENSES/`](LICENSES/). If you reuse such a file, or a page that loads it,
the GPL terms apply. The best known of them is the Kaplan-Meier reconstructor:
[`shared/km-guyot-v1.js`](shared/km-guyot-v1.js) is licensed under the
**GNU General Public License, version 2 (GPL-2.0-only)**. It is a line-by-line
JavaScript translation of `preprocess()` and `getIPD()` from the R package
[IPDfromKM](https://CRAN.R-project.org/package=IPDfromKM) 0.1.10 (Na Liu, J. Jack Lee,
Yanhong Zhou; GPL-2), and it is the default "Guyot 2012" method of the
[Kaplan-Meier reconstructor](km-reconstructor/). Its full licence text is
[`shared/LICENSE-GPL-2.0-km-guyot`](shared/LICENSE-GPL-2.0-km-guyot); the file is served
unminified, so it is its own complete source. If you reuse or redistribute that file,
or the Kaplan-Meier reconstructor together with it, the GPL-2 terms apply to it.

The compiled file is [`shared/rve-eigen.js`](shared/rve-eigen.js), used by
[rve-meta](rve-meta/). It contains LAPACK's eigenvalue routines, compiled from
their source under modified-BSD licences; the wrapper around them is MIT. Details and the
upstream notices are in
[`shared/numerics/LICENSES-rve-eigen.md`](shared/numerics/LICENSES-rve-eigen.md).

Third-party material in the repository keeps its own licence:

- [`shared/vendor/`](shared/vendor/), [`hub/shared/vendor/`](hub/shared/vendor/) and
  [`rct-extractor/vendor/`](rct-extractor/vendor/): bundled JavaScript libraries (for example
  pdf.js and SheetJS are Apache-2.0); `shared/vendor/manifest.json` lists their sources.
- [`shared/fonts/`](shared/fonts/): web fonts under the SIL Open Font License 1.1
  (see `shared/fonts/README.md`).
- [`r-shiny/shinylive/`](r-shiny/shinylive/): the in-browser R runtime (webR, shinylive and the
  R packages they load), many of them GPL (for example MASS is GPL-2 | GPL-3).
- [`benchmark/data/`](benchmark/data/) and [`screen/validate/`](screen/validate/): benchmark
  datasets under their publishers' licences, which differ by dataset (for example the screen/validate corpora are CC-BY 4.0, the Cohen
  2006 corpora are under a custom research licence, Nagtegaal 2019 is CC0 1.0 and the RoB corpus
  is CC-BY-NC 4.0). Each dataset's licence is listed in `benchmark/data/ATTRIBUTION.md`,
  `benchmark/data/rob/SOURCE.md` and `screen/validate/SOURCE-README.md`.

The code written for Ahmadmeta is MIT. [`NOTICE`](NOTICE) lists the exceptions.
