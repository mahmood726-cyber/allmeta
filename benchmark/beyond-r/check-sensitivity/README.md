# Does the in-page R check notice a wrong number?

> **Not finished: the full run has not been done, so there is no result here yet.**

Many apps can check their numbers against R inside the page. This benchmark plants known errors and counts how often that check notices. Errors are planted only in the copy of the page served to the test browser; no shipped file is changed.

- **Reported values:** one page value is moved by 0.5, 2, 10 and 1000 times its tolerance (up to 3 values per check panel).
- **Calculation code:** one operator, constant or function in code the example really executes is changed. It counts only if a displayed number changes and nothing looks broken.
- **Nothing planted:** three untouched runs per page, to count false alarms.

## What you need

| | Developed with |
|---|---|
| Node | 24.15.0 |
| playwright-core | 1.60.0 |
| Browser | Microsoft Edge 159, headless (`PW_CHANNEL=msedge`) |
| R packages | **none, and no desktop R.** R runs in the browser from this repository: webR 0.5.5 (R 4.5.1) with metafor 4.8-0 and the other packages pinned in `r-shiny/shinylive/webr/repo/manifest.json` |

It must be a full clone: the bundled R in `r-shiny/shinylive/webr` (about 175 MB) is required.

## Run

From a full clone of this branch, in Git Bash. `TOOLS` is any folder outside the clone.

```
export TOOLS=/path/to/tools
npm install --prefix "$TOOLS" playwright-core@1.60.0
export PW_PACKAGE="$TOOLS/node_modules/playwright-core" PW_CHANNEL=msedge
cd benchmark/beyond-r/check-sensitivity
node --test tests/plant.test.cjs               # 8 tests, all should pass
node start.cjs --smoke                         # one page, one code change; files go to smoke/
node start.cjs                                 # everything
```

Without Edge, leave `PW_CHANNEL` unset and run `node "$PW_PACKAGE/cli.js" install chromium`.

**Resume:** run `node start.cjs` again. Pages with a file in `raw/` are skipped; the page that was interrupted starts over. To redo a page, delete its file. The random choices use a fixed seed per page, so a repeat plants the same errors.

**Time:** the full run is not measured. The smoke run took 2 min 38 s on a very busy 4-core machine. It covers 52 pages with up to 30 code changes each, and each change needs a fresh page load. For a shorter run use `node start.cjs --want 3 --tries 15`, and use the same settings for every page.

**Parallel jobs:** one. Do not start two copies: they share the same files. R is started once and kept in one hidden page.

**Memory and disk:** not measured. Expect one headless browser with one copy of R in it. Results are small text files.

## Complete or partial

`node report.cjs` prints `"status":"COMPLETE"` when all pages in `../parity-claim/pages.json` have a file in `raw/`, otherwise `PARTIAL`. Pages where the test could not be done are listed in `RESULTS.md` with the reason. A line that starts "runner error" there is a problem with the run, not a finding: delete that page's file and run again.

**Send back:** `RESULTS.md`, `results.json` and the folder `raw/` (git ignores it, so zip it), plus the CPU model and memory of the machine.

## Limits known in advance

- Three pages (mapriors, nma-pro-v2, IPD-Meta-Pro) start their own copy of R instead of the shared runner, so this test cannot stand between them and R. They will be listed as left out.
- One data set per page; few code changes per page, so read the overall rate.
- For the shared validation widget the value is moved on R's side of the comparison by the same amount, which the comparison cannot tell apart from moving the page's side.
