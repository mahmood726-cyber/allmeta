const fs = require("fs"), path = require("path");
const d = JSON.parse(fs.readFileSync(path.join(__dirname, "results.json"), "utf8")), R = d.results;
const by = s => R.filter(r => r.status === s);
const ran = R.filter(r => r.clicks !== null), t = ran.map(r => r.seconds).sort((a, b) => a - b), med = t.length ? t[t.length >> 1] : null;
const L = [];
L.push("# Parity replay: one-click in-browser R check", "", `Run ${d.ranAt} against ${d.base} (Chromium, real WebR, one page at a time, built-in example of each page).`, "",
  `Pages with a row below: ${R.length}. Check pressed: ${ran.length}. **MATCH (every compared quantity): ${by("match").length}.** Partial match (everything compared agrees, some quantities not checked): ${by("partial-match").length}. Cannot run in the browser: ${by("unavailable").length}. Mismatch: ${by("mismatch").length}. Refused or error: ${by("refused-or-error").length + by("error").length}. Timeout: ${by("timeout").length}. Control disabled: ${by("disabled").length}. No control on the page: ${by("no-control").length}.`,
  med === null ? "" : `Time from click to verdict: median ${med} s, range ${t[0]} to ${t[t.length - 1]} s (WebR is downloaded and started on each fresh page load; nothing cached between pages here).`, "",
  "| Page | Kind | Clicks | Seconds | Result | Verdict line |", "|---|---|---|---|---|---|");
for (const r of R) L.push(`| ${r.page} | ${r.kind} | ${r.clicks ?? ""} | ${r.seconds ?? ""} | ${r.status}${r.failRows ? " (" + r.failRows + " FAIL rows)" : ""} | ${String(r.verdict).replace(/\|/g, "/")}${r.note ? " (" + r.note + ")" : ""}${r.pageErrors ? " [page errors: " + r.pageErrors.join("; ").replace(/\|/g, "/") + "]" : ""} |`);
L.push("", "Clicks = clicks from opening the page to a verdict, counting loading the example only where the page does not pre-fill it. A page that matches on what it compared but says some quantities were \"NOT CHECKED\" is listed as partial-match, never as match. Pages whose R check is only on an open pull request branch (heterogeneity and pubbias-tests Check-in-R panels, PRs 1231, 1232, 1265) are not on main and are not in this table; heterogeneity and pubbias-tests are listed here through their shared validate widget, which is a different panel.");
fs.writeFileSync(path.join(__dirname, "RESULTS.md"), L.join("\n") + "\n");
console.log(L.slice(0, 6).join("\n"));
