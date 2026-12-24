# Paper counts: definitions

Every number the flagship paper (F) quotes about the repository comes from `node scripts/paper-counts.mjs` (add `--json` for the full lists). Nothing is typed in by hand. `hub/shared/tests/unit/paper-counts.test.mjs` re-derives each figure by an independent route (text counts of `hub/projects.js` and `hub/groups.js`, a directory scan, the parity test files) and fails if the script and the files disagree, so the figures cannot drift silently. Re-run the script when you release, and quote its output.

| Quantity | Definition (source) |
|---|---|
| Catalogue entries | entries in `window.HTML_APPS_PROJECTS` (`hub/projects.js`) |
| Hosted in the repository | entries with `mode: "file"` |
| Hosted elsewhere | entries with `mode: "url"` (names printed by the script) |
| Listed in the hub | entries minus `HUB_RETIRED` minus `HUB_UNLISTED` (`hub/groups.js`) |
| Unlisted | `HUB_UNLISTED`: the three R Shiny/Shinylive exports; reachable by link, not shown in the hub |
| Retired | `HUB_RETIRED`: seven standalone pages, folders and URLs kept |
| Folders with an index.html but no catalogue entry | root folders holding `index.html` whose name is not a catalogue folder (`hub/` itself excluded). On this snapshot: courses, diff, finder, nma, protocols, webr-pilot, workflow. This is the only reading under which "pages the hub does not list" is a repo fact distinct from unlisted and retired; say which one is meant |
| Hub groups | `HUB_GROUPS` (10); `groupMembers` lists each group |
| Test files | `parity/parity-ledger.js` `parityTestCount` = `specCount` (browser Playwright specs) + `pyCount` (pytest engine tests run directly). The existing `parity-ledger.spec.mjs` already checks the ledger against the live files |
| Pages with no packaged R reference | `uncovered[]` in the ledger. This is not the page audit's "three pages" measure |
| Pages with a "Verify in R" control | catalogued pages whose `index.html` has a `<button>` labelled "Verify in R…" or the id `btn-verify-in-r`. The stricter figure, pages with the standard injected button (`scripts/add_verify_in_r.py`), is printed as well. Pages that only mention Verify in R in prose are not counted |
| R-layer pages ("nine") | catalogue category "R / WASM" (local-ai, local-install, webr-studio, three r-shiny pages) plus webr-validator, parity (the ledger) and webr-pilot (no catalogue entry) = 9. Strict R-runtime reading (webr-pilot, webr-studio, webr-validator, parity, three r-shiny) = 7: local-ai and local-install are in the category but do not run R in the browser. The paper's wording "an R console, a validator, three R Shiny pages and the ledger" matches the strict seven, so either say seven or say the nine and name them |
| Review start to finish ("nineteen") | no list of 19 exists in the repo. Candidates the script derives: groups 1 and 2 of the hub (plan; screen, extract and appraise) = 25 pages; the pages linked from the five `workflow/` paths = 29 distinct pages (9 to 16 per path); the 11 pages in both. None is 19. Either name one of these sets or drop the number; the choice is the authors' |

Notes: counts describe the checked-out commit. The ledger date is printed in the first line of the script output.
