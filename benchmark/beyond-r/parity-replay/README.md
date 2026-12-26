# Parity replay (flagship platform claim)

Claim under test: "an R user can check any validated page against R, in the browser, in one click". `run.cjs` opens each page that has an in-page R check, presses the check in real WebR (metafor 4.8-0, netmeta 3.4-0 etc. from the repo's own WebR bundle) on the page's built-in example, and records the verdict, the time and the click count. `report.cjs` writes `RESULTS.md` from `results.json`. Not part of CI (it downloads R for every page, 5 to 50 s each).

```
python3 -m http.server 8107 &              # from the repo root
cd benchmark/beyond-r/parity-replay
NODE_PATH=/opt/node-tools/node_modules node run.cjs --base http://localhost:8107     # all pages; --only a,b re-runs and merges
node report.cjs
```

Three kinds of in-page R control exist on main: the shared "Validate this analysis in R" widget (`shared/alm-validate.js`, 17 pages that mount it), per-page `r-check.js` panels (13 pages, "Verify this analysis in R (WebR)"), and the Analyse my data "Check in R". Pages whose check exists only on an unmerged pull request branch are not in the table.

## Findings (read RESULTS.md for the table)
- Nothing mismatched. Every verdict that was produced agrees with R.
- Pages with no live R check although the widget is mounted: multivariate-ma (the widget says live comparison is unavailable; only corpus replay) and screen (replay only).
- evalue cannot run its check in the browser: the R package EValue is not in the pinned WebR repository, so the page says so and offers the script. This is stated honestly on the page; it is not a pass.
- effect-size-converter, median-to-mean and fragility report MATCH on what they compare and say that some quantities were NOT CHECKED (package unavailable in WebR). Counted as partial, not as match.
- inspect-sr has no built-in example: with empty input the check says "Nothing to check" (correct behaviour; the page offers no one-click example).
- Time to verdict is dominated by starting WebR; a new browser context was used per page, so nothing was cached between pages. A user who runs a second check on the same page load does not pay that cost again (not measured here).
- Click count is 1 for every page that pre-fills an example, 2 for Analyse my data (choose example, then check).

## Limits
- Chromium only, one run, one example per page; "match" means every quantity that page compares agrees within that page's own tolerance. It does not say the page's examples are representative, nor that quantities the page does not compare are right.
- The runner reads the verdict text the page itself prints. Two false positives in my first runner (the page's help text mentions MISMATCH) were fixed by restricting to the page's own status elements; a future page with unusual wording could be misread, so check results.json verdict lines.
