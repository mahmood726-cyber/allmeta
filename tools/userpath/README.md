# User-path check (real Chrome)

Drives an app the way a user does: loads its default example, runs it, presses every
R-related control ("Verify in R", "Validate (R)", "Validate this analysis in R",
"Download/Export R script"), follows new tabs into the WebR validator, ticks its consent
box, runs WebR to completion, and saves the displayed text, the R output, downloaded
.R scripts, the console and failed requests.

Added 2026-11-11 after a user saw "wr.captureR is not a function" in the WebR validator
and R results that differed from the app. The Node/linkedom harness never exercised
these paths.

    npm install playwright-core            # drives the system Chrome; no browser download
    node tools/userpath/serve.cjs . 8765    # optional: serve a worktree (r-shiny/ proxied from the live site)
    node tools/userpath/userpath.cjs <app> <outdir> [--base http://127.0.0.1:8765/] [--pasted data.txt]

Run downloaded scripts with `Rscript --vanilla` and compare with `<outdir>/default-displayed.txt`.
Release rule: every app whose paper is with co-authors or a journal is re-run before release.
Static guards that run in CI: webr-validator/tests/test_user_path.py.

Pasted data (added 2026-11-12, lane up2): `--steps runs.json` replays each run on a fresh load,
then presses every R control again. Each run is `{"tag", "expectRows", "steps": [...]}` with steps
`{"select": "#id", "value": v}`, `{"fill": "#id", "file": path}`, `{"click": "#id"}`, `{"wait": ms}`.
`expectRows` is the number of studies the page holds; a validator tab that opens with a different
number (stale shared-bus data) is a FAIL even when it reports MATCH. Every run writes
`verdict.json`; the exit code is 2 if any R control FAILs (alert instead of a tab, validator
without MATCH, failed or refused in-page quantity). UNKNOWN verdicts must be read by hand.

`--textarea <css>` (2026-11-12, lane up3) names the data box for `--pasted` when it is not
`#src`/`#f-data`/`#data`/`#f-input`. `bus-handoff.cjs ... expect-method=DL expect-test=z`
(lane integ) also fails a control whose validator opens with a different estimator/test.
An in-page pass count counts only if it appeared after that control was pressed and covers more
than 0 quantities; a panel still busy when the wait runs out is a FAIL; a control that could not
be pressed is a FAIL; exit 3 means no R control was exercised. bus-handoff.cjs fails a hand-over
with a stale study in any row, and fails with 0 runs.

Lane split637 (2026-11-20; the parts of PR #637 reviewed as sound, without its in-page scoring):
`--entry <file>` opens `<base><app>/<file>` instead of the folder index; a built-in map opens
`IPD-Meta-Pro/ipd-meta-pro.html` (its `index.html` is a landing page with no R control, so the
folder run ended with exit 3). The entry is resolved with `new URL()` and must stay inside the
app folder (encoded dots/slashes, schemes, absolute and UNC paths refused). After every page
load, known onboarding overlays (HTA tutorial and welcome) are closed by their own close
controls, never by removing DOM; generic close buttons are pressed only in dialog-like elements
(role=dialog, aria-modal, modal/overlay/... ids or classes), never in a fixed full-screen app shell
(recorded in `overlays.json` as `coveringNonDialog`). Any overlay left up is written to
`overlays.json` and to `verdict.json` (`overlay: true`; a known one is a FAIL, an unknown dialog
UNKNOWN); overlay entries are not counted as R controls. How a "Verify in R" result is scored
is unchanged. Tests (browser tests skip without PLAYWRIGHT_CORE; Node 24 takes no bare directory):
`node --test tools/userpath/tests/userpath.test.cjs tools/userpath/tests/rev637b-entry.test.cjs tools/userpath/tests/rev637b-overlay.test.cjs`
