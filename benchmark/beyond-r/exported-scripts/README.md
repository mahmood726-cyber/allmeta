# Exported R scripts in desktop R

## Result (BASEIMAGE machine, R 4.6.0, one built-in example per page)

The pages offer 76 scripts. 64 were downloaded and run unmodified; the runner did not reach the other 12, so they are untested (reasons in `not-collected.json`).

- 60 of 64 ran without an error.
- 36 compare themselves with the page, and all 36 reproduced every number they compare. None disagreed.
- 24 ran but print no comparison, so they say nothing about agreement.
- 4 failed. Three are the exports of nma-pro-v2, a fault of the page: with odds ratios selected, it wrote means instead of event counts for a network that has both. The fourth (exact-rare-events) needs gmeta, which was not available for this R version.

Table: `results-BASEIMAGE/RESULTS.md`. The first count had 30 instead of 36, because the parser did not know the verdict line of six scripts. The outcomes were read again from the stored output; R was not run again.

**Question.** Many apps offer a "Download R script" button. If a user downloads the file and runs it, unmodified, in a normal R installation, does it run, and does it give the page's numbers?

## What you need

| | Developed with |
|---|---|
| Windows with R | R 4.6.0 (2026-04-24 ucrt) |
| Node | 24.15.0 |
| playwright-core | 1.60.0 |
| Browser | Microsoft Edge 159, headless (`PW_CHANNEL=msedge`) |
| R packages | run `Rscript packages.R`: it lists every package with its version, and prints the install command for the missing ones |

Ten packages (PublicationBias, pimeta, MuMIn, metapower, metamisc, gmeta, glmmTMB, coxme, aod, Surrogate) were not installed on the development machine. Install them if you can. If one is not available for your R, leave it out: its script is then recorded as failed with "missing package", which is a true result. The list was read from the page sources, so a script may ask for one more; the results will name it.

## Run

From a full clone of this branch, in Git Bash. `TOOLS` is any folder outside the clone.

```
export TOOLS=/path/to/tools
npm install --prefix "$TOOLS" playwright-core@1.60.0
export PW_PACKAGE="$TOOLS/node_modules/playwright-core" PW_CHANNEL=msedge
export RSCRIPT="C:/path/to/Rscript.exe"        # not needed if Rscript is on PATH
export REPLAY_TMP="C:/path/to/temp"            # optional: must exist; each script gets its own empty folder in it
cd benchmark/beyond-r/exported-scripts
Rscript packages.R
node start.cjs --smoke                         # 1. one app, one base-R script; files go to smoke/
node start.cjs                                 # 2. everything
```

Without Edge, leave `PW_CHANNEL` unset and run `node "$PW_PACKAGE/cli.js" install chromium`.

3. `start.cjs` also builds the script ledger, `scripts.json`, from what was collected. If it prints `NEEDS A REASON`, a script named in the source was not reached. Find out why (usually a button that needs one more click), then either fix `collect.cjs` or add the true reason to `not-collected.json`, and run `node ledger.cjs`. After that `node --test tests/lib.test.cjs` should pass completely; the test that turns green is "every script name found in the source is in the ledger". Do not invent a reason to make it pass.

**Resume:** run `node start.cjs` again. Finished apps (in `collected/index.json`) and finished scripts (in `raw/`) are skipped. To redo one app, remove its entry from the index or its files from `raw/`.

**Time:** the 64 scripts took 382 s in R; collecting them from the pages was not timed. The smoke run took 4 min 35 s on a very busy 4-core machine; the R script itself took 9 s. A script that takes longer than 900 s is stopped and recorded as timed out; change that with `node start.cjs --timeout <seconds>`. Some scripts fit Bayesian models and can be slow.

**Parallel jobs:** one. Do not start two copies: they share the same files.

**Memory and disk:** not measured. One headless browser during collection, then one R process at a time. The clone is the main disk use.

## Complete or partial

`node report.cjs` prints `"status":"COMPLETE"` only when every app found in the source was opened and every collected script has a result. Otherwise it prints `PARTIAL` and lists the missing names in `RESULTS.md`.

**Send back:** `RESULTS.md`, `results.json`, `scripts.json`, `not-collected.json`, the folders `raw/` and `collected/` (git ignores them, so zip them), and the output of `Rscript packages.R`.

## How outcomes are decided

The script's own verdict decides, not the exit code.

- *Reproduced*: its last verdict is `MATCH n/n`, or the equivalent line of influence, nma-inconsistency, median-to-mean or multivariate-ma.
- *Partly reproduced*: `MATCH`, but it says some quantities were not checked.
- *Disagrees*: `MISMATCH`.
- *Ran, no comparison*: it finished but never compares itself with the page, so it says nothing about agreement.
- *Failed*: an R error, with its cause.

The rules are tested in `tests/lib.test.cjs`. Limits: one built-in example per page, and the package versions at the time of the run.
