# Brief for each new-method agent (read fully before starting)

You are building ONE new allmeta app (or one extension) end to end and opening ONE PR. Read
`F:\claude-temp\wt\new1625\docs\new-methods-16-25\INVENTORY.md` for what exists today (it lives in the
orchestrator's worktree, not in your base commit; read it there, do not copy it).

## The bar (from Mahmood)
The app must be BETTER than the R reference, and every claimed advantage needs a test that shows it:
`<slug>/tests/beats-r-*.test.cjs`. Examples of a real advantage: R fails to converge, errors or silently returns a wrong
value on an input where the app is correct against an exact or independent reference; the app reports something the R
function does not (prediction interval with t(k-1), profile CI, refusal with a reason instead of a wrong number); the
app is exact where R is Monte Carlo. Never claim an advantage without its test. If the app is NOT better on some axis,
say so in the README and PR. Parity first: the app must also agree with R where R is right.

## Hard rules
- NEVER edit, checkout, fetch, stash or commit in `F:\allmeta` (another lane's worktree). Create your OWN worktree:
  ```powershell
  cd F:\allmeta
  git worktree add --no-checkout F:\claude-temp\wt\new-<slug> -b new/<slug> 2161cd4b
  cd F:\claude-temp\wt\new-<slug>
  git sparse-checkout init --cone
  git sparse-checkout set shared hub tests/playwright docs/new-methods-16-25 <slug> rare-events-glmm <other apps you read>
  git checkout new/<slug>
  ```
  `2161cd4b` is origin/main at the time of the brief. Do not run `git fetch` (concurrent lanes; F: is slow).
- Scratch files (PR body, logs, oracle outputs in transit) go ONLY in your own `F:\claude-temp\<slug>-tmp\`. The
  session scratchpad is shared by all lanes and files there get overwritten.
- Use the PowerShell tool. The Bash tool has been hanging in this session.
- Disk: C: has 0.3 GB free. Write NOTHING to C: (no npm install, no R library installs, no Playwright downloads on pc2).
  TEMP is already F:\claude-temp. F: has ~11 GB; keep your worktree sparse.
- pc2 is the orchestrator with ~1.6 GB free RAM. Run one browser at a time, short jobs only. Heavy R goes to the nodes.
- Do not edit the root `index.html`, `manifest.json`, `sw.js` or hub registries: the orchestrator adds hub entries in
  one integration PR afterwards, so the per-app PRs do not conflict. Say in your PR that hub listing is pending.
- Root-cause before fixing (no symptom patches). Prediction intervals use t with k-1 df: mu +/- qt(.975,k-1)*sqrt(tau2+se^2);
  undefined for k<2. Pool on the log scale for ratio measures. Continuity correction only when a cell is zero. No DL for
  k<10 as a default (REML or PM). Use `??` not `||` for numeric fallbacks; never write a literal `</script>` inside a script.
- No hardcoded local paths in shipped files. Fully offline page (no CDN).
- Commit after each milestone. End every commit message with:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Repo conventions (copy from `rare-events-glmm` and `shared/rare-events-glmm.js`)
- Engine: `shared/<slug>.js`, UMD-style like the other shared engines (works in the browser and in `require()` from node tests).
- Page: `<slug>/index.html`, same header/back-link/panel/dark-mode look as `rare-events-glmm/index.html`; built-in
  example; input textarea; Run button; results table; plain-language note; a "Verify in R" script export if cheap.
  Refuse with a stated reason rather than show a wrong number; clear stale results when a fit fails.
- Node tests: `<slug>/tests/*.test.cjs`, run with `node --test "<slug>/tests/*.test.cjs"` (Node 24 treats a bare
  folder argument as a file, so `node --test <slug>/tests/` fails).
- R oracle: `<slug>/tests/oracle.R` writes `<slug>/tests/fixtures/oracle.json`, recording R and package versions in the
  JSON. Node tests compare against the committed fixture with stated tolerances.
- Browser: `tests/playwright/<slug>.spec.mjs` plus `tests/playwright/<slug>.config.mjs` with THREE projects
  (chromium, firefox, webkit, via `devices[...]` from @playwright/test, NOT `channel: "chrome"`), webServer
  `npx http-server ../.. -p <PORT> -c-1 --silent` (for CI). Your port is given in your task.
  LOCAL RUNS ON pc2 (tested by the orchestrator, 4 Dec): do NOT create node_modules inside your worktree (it is not
  gitignored) and do NOT use npx (it may download into the full C: cache). A shared junction
  `F:\claude-temp\wt\node_modules` already exists; module resolution finds it by walking up from your worktree.
  Browsers MUST come from F: — the copies under C:\Users\mahmo\AppData\Local\ms-playwright fail (Firefox: "side-by-side
  configuration is incorrect", an ACL problem on that path). Recipe:
  ```powershell
  $nm='F:\claude-temp\wt\node_modules'; $env:PLAYWRIGHT_BROWSERS_PATH='F:\claude-temp\pw-browsers'
  $env:ALM_BASE_URL='http://127.0.0.1:<PORT>'; $env:ALM_REUSE_SERVER='1'
  $srv = Start-Process node -ArgumentList "$nm\http-server\bin\http-server","<your worktree root>","-p","<PORT>","-c-1","--silent" -PassThru -WindowStyle Hidden
  cd <worktree>\tests\playwright
  node "$nm\@playwright\test\cli.js" test -c <slug>.config.mjs --project=chromium   # then firefox, then webkit, one at a time
  Stop-Process $srv.Id
  ```
  This machine is slow (F: HDD, several lanes): in your config use timeout ~300 s per test, navigationTimeout ~240 s,
  actionTimeout ~120 s and `launchOptions: { timeout: 300_000 }`; wait for a ready signal from the page rather than
  fixed sleeps. Report each engine's pass count separately.
  Console-error filters must accept every engine's wording of the CSP meta warning (Chromium: "delivered via a <meta>
  element"; WebKit: "delivered via an HTML meta element"), e.g.
  `/frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)/`. Better: do not put frame-ancestors in a
  meta CSP on a new page. (The existing `hub/shared/tests/rare-events-glmm-parity.spec.mjs` has the Chromium-only
  filter and fails on WebKit for that reason alone; that is reported separately, do not fix it in your PR.)
- README: `<slug>/README.md` with method, citation, what it does not do, how to regenerate the oracle.

## Validation (pre-registered)
1. Before ANY comparison run, write and COMMIT `<slug>/VALIDATION_PROTOCOL.md`: the reference package and version,
   the corpus (open datasets: metadat or other openly licensed data; name each), the quantities compared, tolerances,
   failure classes (app defect / R limitation / specification ambiguity), planted defects to be used, and what counts
   as "beats R". The commit hash is the pre-registration. Later changes go in an "Amendments" section (A1, A2, ...)
   with the reason and which checks they affect; never edit the original text.
2. Run the comparison; report pass counts as n_pass / n_checks with the denominator enumerated (fits, refusals,
   checks), and list failures by class. Never report a reach figure as coverage.
3. Planted defects: `<slug>/tests/planted-defects.test.cjs` applies at least 4 pre-registered mutations to the engine
   source in memory (e.g. wrong df, z for t, dropped zero-event study, sign flip, wrong variance) and asserts the
   comparison detects each. Report detected / planted.
4. Success probes assert a property of the artefact (a value in a JSON file, a PR URL returned by `gh pr view`), never
   an exit code through a pipe.

## Running R on the nodes (pc2 runs only tiny R checks)
Key: `$env:USERPROFILE\.ssh\node2_ed25519`. Nodes run cmd.exe over ssh; avoid nested quoting: copy a `.cmd` wrapper.
```powershell
$k="$env:USERPROFILE\.ssh\node2_ed25519"; $h="user@100.71.119.58"   # desktop-iljmsi3: R 4.6.0, metafor 5.2.1, mvmeta, lme4; C: 39 GB; RAM tight (~0.6 GB free)
ssh -i $k -n -o BatchMode=yes $h "mkdir C:\Users\user\lanes\new-<slug> 2>nul"
scp -i $k -o BatchMode=yes <local files> "${h}:C:/Users/user/lanes/new-<slug>/"
# run.cmd contains:  "C:\Program Files\R\R-4.6.0\bin\Rscript.exe" --vanilla oracle.R out.json
ssh -i $k -n -o BatchMode=yes $h "cd /d C:\Users\user\lanes\new-<slug> && run.cmd"
scp -i $k -o BatchMode=yes "${h}:C:/Users/user/lanes/new-<slug>/out.json" <local>
```
baseimage `user@100.127.107.46` (same key): R 4.5.2 at `C:\Program Files\R\R-4.5.2\bin\Rscript.exe`, brms 2.23.0, rstan,
glmmTMB, cmprsk, metafor 4.8.0; 6.5 GB RAM free but only 1.4 GB disk: small files only.
Missing packages from CRAN (aod, RTSA, frailtypack, bayesmeta, ...) may be installed into the user library on
desktop-iljmsi3 with `install.packages(..., repos="https://cloud.r-project.org")`. Record versions. RoBMA needs a
system JAGS install: do NOT install system software; report it as a limitation instead.
pc2 itself has R 4.6.0 with metafor 5.0.1, glmmTMB, cmprsk, lme4, survival for quick checks.

## Codex for bulk coding (optional, slow: ~5 min per call)
```powershell
cmd /c "codex exec --skip-git-repo-check -C F:\claude-temp\wt\new-<slug> --sandbox workspace-write ""<precise prompt>"" < NUL"
```
Inside its sandbox Codex cannot start node, git or Rscript (0xC0000142): use it only to write or edit files, then
run and verify everything yourself. Read its output before rewriting anything it produced.

## Method source
Fetch and read the primary method paper (or the R package's documentation and source) before writing the engine.
Cite it in the page, README and protocol. If the source cannot be fetched, say so rather than reconstructing from memory.

## PR
Push `new/<slug>` with `git push -u origin new/<slug>` (from your worktree). Open the PR:
`gh pr create --base main --head new/<slug> --title "[NEW] <app name>: <one line>" --body-file <file>`.
Body: method and citation; bundle it joins (given in your task) and that it can be a section of that bundle;
protocol commit hash; results table with denominators; beats-R table (claim -> test file -> result); planted defects
detected/planted; browsers run (chromium/firefox/webkit pass counts); limitations; "hub listing pending (integration PR)".
End the body with: `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
Confirm with `gh pr view new/<slug> --json url,title,state`.

## Report back (final message)
PR URL; pass counts with denominators; beats-R claims and their tests; planted detected/planted; browser results per
engine; anything not done and why. Be plain about failures.
