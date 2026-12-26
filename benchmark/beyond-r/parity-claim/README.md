# In-page R check: run every one and count

Opens every page that has a live "Check in R", presses the button in real Chromium with real webR, and reads the verdict from the page's own status element. Results: [RESULTS.md](RESULTS.md).

## Findings

- No page disagreed with R, and no page showed a green verdict over a failing row.
- **nma-pro-v2: the check cannot finish.** Its R code calls `library(jsonlite)`, but the page installs only netmeta (or metafor), so R stops with "there is no package called 'jsonlite'". Same result in 3 of 3 runs. The page reports the failure honestly but suggests other causes.
- evalue, gsdesign and km-reconstructor compare nothing in the browser, because the one R package each check needs is not bundled with the site. Each says so and offers a script for desktop R.
- mapriors and nma-dose-response-app check a simpler pooled analysis, not the page's main model, and say so. They count as partial.

## Run

Needs Node 24, a playwright-core folder and a Chromium-family browser; no desktop R. mapriors, nma-pro-v2 and IPD-Meta-Pro download webR and R packages from the internet.

```
node serve.cjs ../../.. 8219 &
export PW_PACKAGE=/path/to/node_modules/playwright-core PW_CHANNEL=msedge
node run.cjs --base http://localhost:8219 --timeout 1500      # continues where it stopped; --only a,b redoes pages
node report.cjs
node --test tests/parse.test.cjs tests/population.test.cjs
```

`tests/population.test.cjs` derives the page list from the source and fails if `pages.json` differs.

## How this run was made

The numbers come from several passes on one busy 4-core Windows machine. Pages that timed out at 420 s, or that the runner had pressed wrongly, were run again with a 1500 s limit, and the last run of each page is reported. During the work the runner once read an old verdict on IPD-Meta-Pro (the page checks reference data by itself first). It now accepts a verdict only if the page wrote it after the press. IPD-Meta-Pro and webr-validator were run again with that rule; for the other pages the check starts from an empty or "ready" status.
