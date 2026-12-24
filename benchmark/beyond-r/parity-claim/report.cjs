/* node report.cjs - reads raw/*.json and pages.json, writes results.json and RESULTS.md. Rows are parsed again from what R printed. */
const fs = require("fs"), path = require("path"), { fromStdout, fromGrid, recheck, toleranceOf } = require("./parse.cjs");
const D = __dirname, RAW = path.join(D, "raw"), led = JSON.parse(fs.readFileSync(path.join(D, "pages.json"), "utf8"));
const id = html => html.replace(/\/index\.html$/, "").replace(/[/\\]/g, "__");
const med = a => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const RANK = ["disagree", "not-run", "timeout", "no-verdict", "amber", "agree"];
// Steps, one rule for both sides: one step = one thing the person does (open, click, choose, type or paste one block, issue one command, compare by eye).
// allmeta: open the page + every step the runner took to show the built-in example + press the check in each panel.
// R (a lower bound, in R's favour): open R + install and load each package the check used + enter the data + ONE call for everything + compare with the reported numbers.
const rSteps = p => ({ first: 4 + 2 * p, later: 4 + p });
const out = [];
for (const cfg of led.pages) {
  const name = id(cfg.html), f = path.join(RAW, name + ".json");
  if (!fs.existsSync(f)) { out.push({ page: name, html: cfg.html, state: "not-run", verdict: "the runner has no record for this page", comparisons: 0, seconds: null }); continue; }
  const r = JSON.parse(fs.readFileSync(f, "utf8")), rows = [], said = []; let green = [], partial = false;
  for (const c of r.checks) {
    const calls = c.calls || [], script = calls.map(k => k.script).join("\n");
    let R = cfg.kind === "validate" ? c.rows || [] : calls.flatMap(k => fromStdout(k.stdout)); if (c.grids) R = R.concat(c.grids.flatMap(fromGrid));
    const extra = /not in (?:this site's|the) pinned|not installed|optional [^.]*skipped|did not run/i.exec((c.verdict || "") + "\n" + calls.map(k => k.stdout).join("\n")); if (extra) partial = true;
    R = R.map(x => ({ ...x, tol: toleranceOf(x, script) ?? (/\(tol ([\d.e-]+)\)/.exec(c.verdict) || [])[1] * 1 })); rows.push(...R); green.push(...recheck(c.state, R));
    const m = /(?:MATCH |^|: )(\d+)\/(\d+)/.exec(c.verdict || ""); if (m) said.push(+m[2]);
  }
  const state = r.checks.map(c => c.state === "amber" && !/MATCH [1-9]|incomplete/i.test(c.verdict) ? "not-run" : c.state === "agree" && /are not checked|Not this page's model/.test(c.verdict + (c.text || "")) ? "amber" : c.state).sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))[0], ran = ["agree", "amber", "disagree"].includes(state);
  const pk = [...new Set(r.checks.flatMap(c => (c.calls || []).flatMap(k => k.packages)))], stated = said.reduce((a, b) => a + b, 0);
  const ds = rows.map(x => x.diff).filter(Number.isFinite), ts = [...new Set(rows.map(x => x.tol).filter(Number.isFinite))].sort((a, b) => a - b), ratio = rows.filter(x => Number.isFinite(x.diff) && x.tol > 0).map(x => x.diff / x.tol);
  out.push({ page: name, html: cfg.html, state, panels: r.checks.length, comparisons: ran ? Math.max(stated, rows.length) : 0, rowsRead: rows.length, stated,
    maxAbsDiff: ds.length ? Math.max(...ds) : null, tolMin: ts[0] ?? null, tolMax: ts[ts.length - 1] ?? null, maxShareOfTolerance: ratio.length ? Math.max(...ratio) : null,
    seconds: ran ? r.checks.reduce((a, c) => a + (c.seconds || 0), 0) : null, cpuBusy: r.checks[0].cpuBusy ?? null, packages: pk, ranAt: r.ranAt, note: r.note,
    steps: { allmeta: 1 + (r.setup ? r.setup.actions : 0) + r.checks.length, r: rSteps(pk.length) }, extraCheckNotRun: partial, greenButFails: green.map(g => g.label), verdict: r.checks.map(c => c.verdict).join(" || ").slice(0, 300) });
}
const is = s => out.filter(x => x.state === s), ran = out.filter(x => x.seconds !== null), K = ran.reduce((a, x) => a + x.comparisons, 0), secs = ran.map(x => x.seconds), notRun = out.filter(x => x.seconds === null);
const S = { pagesWithCheck: out.length, excluded: led.excluded.length, ran: ran.length, agree: is("agree").length, amber: is("amber").length, disagree: is("disagree").length, notRun: notRun.length, comparisons: K, medianSeconds: Math.round(10 * med(secs)) / 10, minSeconds: Math.min(...secs), maxSeconds: Math.max(...secs), greenButFails: out.filter(x => x.greenButFails && x.greenButFails.length).length,
  medianStepsAllmeta: med(ran.map(x => x.steps.allmeta)), medianStepsRFirst: med(ran.map(x => x.steps.r.first)), medianStepsRLater: med(ran.map(x => x.steps.r.later)), medianCpuBusy: med(ran.map(x => x.cpuBusy).filter(x => x !== null)) };
fs.writeFileSync(path.join(D, "results.json"), JSON.stringify({ summary: S, pages: out, excluded: led.excluded }, null, 1) + "\n");
const e = x => x === null || x === undefined ? "" : x === 0 ? "0" : Number(x).toPrecision(2).replace(/e([-+])0?/, "e$1"), cell = s => String(s).replace(/\|/g, "\\|").replace(/\s+/g, " ");
const short = ran.filter(x => x.rowsRead < x.comparisons);
const L = ["# In-page R check: every page that has one", "",
  `Pages with a live in-page R check, found from the source: **${S.pagesWithCheck}**. The check gave a verdict on **${S.ran}**; **${S.agree} agree** on every quantity they compare, ${S.amber} agree on what they compared but say part was not checked, **${S.disagree} disagree**, ${S.notRun} gave no verdict.`,
  `Comparisons made: **${S.comparisons}**. Median time from click to verdict: **${S.medianSeconds} s** (range ${S.minSeconds} to ${S.maxSeconds} s), with the machine's processors a median ${S.medianCpuBusy}% busy with other work, so these times are an upper bound for an idle computer. Pages showing a green verdict while one of their own rows fails: **${S.greenButFails}**.`, "",
  "Each page was opened in real Chromium with its built-in example, the check was pressed, and the verdict was read from the page's own status element. R ran in the page (webR). One page at a time, nothing cached between pages.", "",
  "| Page | Verdict | Comparisons | Largest absolute difference | Tolerance | Largest share of tolerance | Seconds | CPU busy % |", "|---|---|---|---|---|---|---|---|",
  ...ran.map(x => `| ${x.page} | ${x.state} | ${x.comparisons} | ${e(x.maxAbsDiff)} | ${x.tolMin === null ? "see script" : x.tolMin === x.tolMax ? e(x.tolMin) : e(x.tolMin) + " to " + e(x.tolMax)} | ${x.maxShareOfTolerance === null ? "" : e(x.maxShareOfTolerance)} | ${x.seconds} | ${x.cpuBusy ?? ""} |`), "",
  "IPD-Meta-Pro starts R and runs its reference data by itself when the panel opens, so its seconds do not include starting R.", "",
  "\"See script\" means the check rounds to the displayed digits or states its tolerance in words, so no single number was read.", "",
  ...(short.length ? ["The largest difference is taken over the numeric rows R printed one by one. These pages also compare words or print a summary per block, which the check counts but we did not re-read: " + short.map(x => `${x.page} (${x.rowsRead} of ${x.comparisons} re-read)`).join(", ") + ".", ""] : []),
  "## No verdict", "", ...(notRun.length ? notRun.map(x => `- **${x.page}** (${x.state}): ${cell(x.verdict) || "no status text appeared"}`) : ["None."]), "",
  "## Agree only in part", "", ...(is("amber").length ? is("amber").map(x => `- **${x.page}**: ${cell(x.verdict)}`) : ["None."]), "",
  "## Agree, but an extra cross-check with another R package did not run in the browser", "", out.filter(x => x.state === "agree" && x.extraCheckNotRun).map(x => x.page).join(", ") || "None.", "", "Their verdict covers the comparisons counted above; the extra package is only used by the downloaded script.", "",
  "## Pages that call the R runner but were not counted", "", ...led.excluded.map(x => `- \`${x.html}\`: ${x.reason}`), "",
  "## Steps to verify one result", "",
  "Rule, the same for both: one step is one thing the person does (open, click, choose, type or paste one block, issue one command, compare by eye). For R we count the fewest steps that could work: open R, install and load each package the check used, enter the data, **one** call for everything, and compare with the reported numbers by eye.", "",
  `Median over the ${S.ran} pages: **allmeta ${S.medianStepsAllmeta}**, R ${S.medianStepsRFirst} the first time and ${S.medianStepsRLater} once the packages are installed. The allmeta count uses the built-in example; pasting your own data adds a step, and typing it by hand adds more on either side. Steps are not minutes: someone with a saved R script re-runs it in one command.`, "",
  "## Limits", "",
  "- One data set per page: the built-in example. Agreement there is not agreement for every input.",
  "- The checks agree with the R version and packages shipped with the site (webR 0.5.5, R 4.5.1), which are older than current CRAN for some packages.",
  "- A page can only be checked on the quantities its authors chose to compare. How often a wrong number elsewhere on the page would be missed is measured separately, in `check-sensitivity`.", "",
  "Regenerate: serve the repository, then `PW_PACKAGE=<playwright-core folder> node run.cjs --base http://localhost:<port>` and `node report.cjs`.", ""];
fs.writeFileSync(path.join(D, "RESULTS.md"), L.join("\n"));
console.log(JSON.stringify(S)); for (const x of ran) if (x.rowsRead !== x.stated) console.log("rows read", x.rowsRead, "stated", x.stated, x.page); for (const x of out) if (x.greenButFails && x.greenButFails.length) console.log("GREEN BUT FAILS", x.page, x.greenButFails.slice(0, 5));
