/* node report.cjs - reads collected/index.json and raw/*.json, writes results.json and RESULTS.md. Says PARTIAL while anything is missing. */
const fs = require("fs"), path = require("path"), { derive, judge } = require("./lib.cjs"), B = process.env.OUT_DIR || __dirname;
const idx = JSON.parse(fs.readFileSync(path.join(B, "collected", "index.json"), "utf8")), apps = new Set(derive(path.join(__dirname, "..", "..", "..")).map(s => s.app));
const want = Object.entries(idx).flatMap(([app, a]) => a.files.map(f => ({ app, file: f.file }))), rec = [], todo = [];
for (const s of want) {
  const f = path.join(B, "raw", s.app + "__" + s.file + ".json"); if (!fs.existsSync(f)) { todo.push(s.app + "/" + s.file); continue; }
  const { stdout, stderr, rows, ...r } = JSON.parse(fs.readFileSync(f, "utf8")); const { cause, ...rest } = r;
  rec.push({ ...rest, ...judge({ ...r, stdout, stderr, timedOut: r.outcome === "timed-out" }), rows: rows.length });   // judged again from the stored output, so a better parser needs no new R run
}
const L = path.join(__dirname, "scripts.json"), notTested = B !== path.join(__dirname, "smoke") && fs.existsSync(L) ? JSON.parse(fs.readFileSync(L, "utf8")).notCollected.filter(s => /^Not tested/.test(s.reason) || !s.reason).map(s => s.app + "/" + s.file) : [];   // offered by a page, but the runner did not reach the download
const unopened = [...apps].filter(a => !idx[a]), n = o => rec.filter(r => r.outcome === o).length;
const S = { status: !todo.length && !unopened.length && !notTested.length ? "COMPLETE" : "PARTIAL", scriptsNotTested: notTested.length, appsExpected: apps.size, appsOpened: Object.keys(idx).length, scriptsCollected: want.length, scriptsRun: rec.length,
  ranWithoutError: rec.length - n("failed") - n("timed-out"), reproduced: n("reproduced"), partlyReproduced: n("partly-reproduced"), disagrees: n("disagrees"), ranNoComparison: n("ran-no-comparison"), ranNoOutput: n("ran-no-output"), failed: n("failed"), timedOut: n("timed-out") };
fs.writeFileSync(path.join(B, "results.json"), JSON.stringify({ summary: S, scripts: rec, notRun: todo, appsNotOpened: unopened, notTested }, null, 1) + "\n");
const c = s => String(s || "").replace(/\|/g, "\\|").replace(/\s+/g, " ");
fs.writeFileSync(path.join(B, "RESULTS.md"), ["# Exported R scripts, run unmodified in desktop R", "",
  `**${S.status}.** Scripts run: ${S.scriptsRun} of ${S.scriptsCollected} collected, from ${S.appsOpened} of ${S.appsExpected} apps. Ran without an error: ${S.ranWithoutError}. Reproduced every number the script compares with the page: ${S.reproduced}. Reproduced what it compared but left part unchecked: ${S.partlyReproduced}. Disagreed with the page: ${S.disagrees}. Ran but prints no comparison: ${S.ranNoComparison + S.ranNoOutput}. Failed: ${S.failed}. Timed out: ${S.timedOut}.`, "",
  "| App | Script | Outcome | Seconds | Cause |", "|---|---|---|---|---|", ...rec.map(r => `| ${r.app} | ${r.file} | ${r.outcome} | ${r.seconds} | ${c(r.cause)} |`), "",
  ...(notTested.length ? ["Offered by a page but not tested, because the runner did not reach the download (" + notTested.length + "): " + notTested.join(", "), ""] : []),
  ...(todo.length ? ["Collected but not run: " + todo.join(", "), ""] : []), ...(unopened.length ? ["Apps not opened: " + unopened.join(", "), ""] : [])].join("\n"));
console.log(JSON.stringify(S));
