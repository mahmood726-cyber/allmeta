/* node report.cjs - reads raw/*.json, writes results.json and RESULTS.md. */
const fs = require("fs"), path = require("path"), { wilson } = require("./plant.cjs");
const D = process.env.OUT_DIR || __dirname, RAW = path.join(D, "raw"), { pages, excluded } = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "parity-claim", "pages.json"), "utf8"));
const id = html => html.replace(/\/index\.html$/, "").replace(/[/\\]/g, "__");
const pct = (x, n) => { if (!n) return "none planted"; const [l, h] = wilson(x, n); return `${x} of ${n} (${(100 * x / n).toFixed(0)}%, 95% CI ${(100 * l).toFixed(0)} to ${(100 * h).toFixed(0)}%)`; };
const cell = s => String(s).replace(/\|/g, "\\|").replace(/`/g, "'").replace(/\s+/g, " ");
const tested = [], left = [];
for (const p of pages) {
  const f = path.join(RAW, id(p.html) + ".json"); if (!fs.existsSync(f)) { left.push({ page: id(p.html), reason: "not reached by the runner" }); continue; }
  const r = JSON.parse(fs.readFileSync(f, "utf8")); if (r.excluded) { left.push({ page: r.page, reason: r.excluded }); continue; }
  const sw = r.engine.filter(e => e.kind === "silent-wrong"), n = o => sw.filter(e => e.outcome === o).length;
  tested.push({ page: r.page, seed: r.seed, clean: r.clean.map(c => c.state), values: r.values, engineTried: r.engine.length, tally: r.tally, engineWrong: sw.length, caught: n("caught"), missed: n("missed"), blocked: n("blocked"), silent: sw.map(({ file, line, op, from, to, context, maxRel, changed, outcome, inputChanged, verdicts }) => ({ file, line, op, from, to, context, maxRel, changed, outcome, inputChanged, verdict: verdicts && verdicts.join(" || ").slice(0, 160) })) });
}
const sum = f => tested.reduce((a, t) => a + f(t), 0), SIZES = [0.5, 2, 10, 1000], val = tested.flatMap(t => t.values.map(v => ({ ...v, pageName: t.page })));
const bySize = SIZES.map(s => { const v = val.filter(x => x.size === s && x.outcome !== "blocked"); return { size: s, planted: v.length, flagged: v.filter(x => x.outcome === "caught").length }; });
const clean = tested.flatMap(t => t.clean), falseAlarm = clean.filter(s => s === "disagree").length, sw = tested.flatMap(t => t.silent), ran = sw.filter(e => e.outcome !== "blocked");
const BINS = [["below 0.1%", 0, 0.001], ["0.1% to 1%", 0.001, 0.01], ["1% to 10%", 0.01, 0.1], ["10% or more", 0.1, Infinity]].map(([label, a, b]) => { const e = ran.filter(x => x.maxRel >= a && x.maxRel < b); return { label, n: e.length, caught: e.filter(x => x.outcome === "caught").length }; });
const S = { status: left.some(x => x.reason === "not reached by the runner") ? "PARTIAL" : "COMPLETE", pagesTested: tested.length, pagesLeftOut: left.length, cleanRuns: clean.length, falseAlarms: falseAlarm, bySize, engineTried: sum(t => t.engineTried), engineWrong: sw.length, engineJudged: ran.length, engineCaught: ran.filter(e => e.outcome === "caught").length, engineMissed: ran.filter(e => e.outcome === "missed").length, engineBlocked: sw.length - ran.length, byChange: BINS };
fs.writeFileSync(path.join(D, "results.json"), JSON.stringify({ summary: S, pages: tested, leftOut: left }, null, 1) + "\n");
const o = (t, s) => { const v = t.values.filter(x => x.size === s && x.outcome !== "blocked"); return v.length ? `${v.filter(x => x.outcome === "caught").length}/${v.length}` : "-"; };
const L = ["# Does the in-page R check notice a wrong number?", "",
  `**${S.status}.** Tested on **${S.pagesTested}** pages, in real Chromium with real webR. Errors were planted only in the copy served to the test browser; no shipped file was changed.`, "",
  "| What was planted | The check flagged it |", "|---|---|",
  `| Nothing (false alarms) | ${pct(falseAlarm, clean.length)} |`,
  ...bySize.map(b => `| One reported value moved by ${b.size} times its tolerance${b.size < 1 ? " (inside tolerance: should pass)" : ""} | ${pct(b.flagged, b.planted)} |`),
  `| One line of the page's calculation code changed, so that a displayed number is wrong and nothing looks broken | ${pct(S.engineCaught, S.engineJudged)} |`, "",
  `Code changes tried: ${S.engineTried}. Only ${S.engineWrong} silently changed a displayed number; the others changed nothing for the example, broke the page visibly, or changed its layout, and are not counted either way. In ${S.engineBlocked} of the ${S.engineWrong} the check gave no verdict, so the page was neither cleared nor flagged; those are left out of the rate.`, "",
  "By the largest relative change in a displayed number:", "", "| Largest change | Flagged |", "|---|---|", ...BINS.map(b => `| ${b.label} | ${pct(b.caught, b.n)} |`), "",
  "## Compared with using R alone", "",
  "Someone who runs the analysis once in R gets no signal of this kind: there is one answer and nothing to compare it with, so none of these errors, if made in their own code or data entry, would be flagged. That is a fact about running one calculation, not a weakness of R's arithmetic. **R does as well or better** when the analyst checks one package against another by hand: that comparison can cover any quantity, while the in-page check covers only the quantities its authors listed. CRAN packages such as metafor also have their own test suites, which this test does not measure.", "",
  "## Page by page", "", "Flagged / planted.", "", "| Page | False alarms | 0.5x | 2x | 10x | 1000x | Code changes flagged | Missed | No verdict |", "|---|---|---|---|---|---|---|---|---|",
  ...tested.map(t => `| ${t.page} | ${t.clean.filter(s => s === "disagree").length}/${t.clean.length} | ${SIZES.map(s => o(t, s)).join(" | ")} | ${t.caught}/${t.caught + t.missed} | ${t.missed} | ${t.blocked} |`), "",
  "A dash means no single page value with a readable tolerance could be moved without touching another value in the script.", "",
  "## Code changes the check missed", "", ...(ran.some(e => e.outcome === "missed") ? tested.flatMap(t => t.silent.filter(e => e.outcome === "missed").map(e => `- **${t.page}** \`${e.file}\` line ${e.line}: \`${e.from}\` to \`${e.to}\` in \`${cell(e.context)}\`; ${e.changed} displayed number(s) changed, largest ${(100 * e.maxRel).toPrecision(2)}%${e.inputChanged ? "; the data sent to R changed too, so both sides agreed on the wrong input" : ""}`)) : ["None."]), "",
  "A miss usually means the wrong number is one the check does not compare. These are the places to widen each page's check.", "",
  "## Pages left out", "", ...(left.length ? left.map(x => `- **${x.page}**: ${cell(x.reason)}`) : ["None."]), "",
  "## Limits", "", "- Code changes are single edits of one operator, constant or function chosen at random with a fixed seed from code the example executes. Real mistakes can be larger or subtler.", "- One data set per page.", "- For the shared validation widget the value was moved on R's side of the comparison by the same amount, which the comparison cannot tell apart from moving the page's side.", "- Small numbers per page: read the overall rate, not one page's.", "",
  "Regenerate: serve the repository, then `PW_PACKAGE=<playwright-core folder> node run.cjs --base http://localhost:<port>` and `node report.cjs`.", ""];
fs.writeFileSync(path.join(D, "RESULTS.md"), L.join("\n")); console.log(JSON.stringify(S));
