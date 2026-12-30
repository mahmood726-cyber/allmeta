/* Pure helpers for the exported-script replay. Tested in tests/lib.test.cjs. */
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const { classify } = require("../parity-claim/parse.cjs");
// "name.R" as a quoted literal that the page can offer: not a disk path, not a fetch() source.
function fileNames(src) {
  const out = new Set();
  for (const m of src.matchAll(/(fetch\(\s*)?["'`]([\w-]+\.R)["'`]/g)) if (!m[1]) out.add(m[2]);
  return [...out].sort();
}
// Source files on the current commit, without tests, archives, frozen submission copies and benchmark folders.
function derive(root) {
  const found = execFileSync("git", ["-C", root, "grep", "-oE", "(fetch\\([[:space:]]*)?[\"'`][A-Za-z0-9_-]+\\.R[\"'`]", "HEAD", "--", "*.html", "*.js"], { encoding: "utf8", maxBuffer: 1e8 }).split(/\r?\n/), out = new Map();
  for (const l of found) {
    const m = /^HEAD:(.*?\.(?:html|js)):(.*)$/.exec(l); if (!m) continue; const f = m[1];
    if (!f.includes("/") || /(^|\/)(tests?|benchmark|archive|_archive|Submission|e156-submission|node_modules|dev|paper|docs|scripts|tools|lanes|parity|r-shiny|shared|validation)\//i.test(f) || /\.test\.js$|\/run_[^/]*\.js$/.test(f)) continue;
    for (const n of fileNames(m[2])) { const app = f.split("/")[0]; out.set(app + "/" + n, { app, file: n }); }
  }
  return [...out.values()].sort((a, b) => (a.app + a.file < b.app + b.file ? -1 : 1));
}
const looksLikeRScript = t => !/^\s*</.test(t) && /<-|library\(|cat\(|print\(/.test(t);
// Verdict lines that only some scripts print: influence, nma-inconsistency, median-to-mean, multivariate-ma.
function ownVerdict(out) {
  const m = /^(?:ALL|(?:allmeta|Ahmadmeta) check:) (\d+)\/(\d+) (?:app values reproduced|quantities match)\s*$/m.exec(out);
  if (m) return m[1] === m[2] && +m[2] > 0 ? "agree" : "disagree";
  return /^(?:MATCH: \d+ studies agree with |CHECK: MATCH - )/m.test(out) ? "agree" : null;
}
function judge({ code, stdout, stderr, timedOut }) {
  if (timedOut) return { outcome: "timed-out", cause: "no result within the time limit" };
  const state = ownVerdict(stdout) || classify(stdout);
  if (state === "disagree") return { outcome: "disagrees" };
  if (code !== 0) {
    const pkg = /there is no package called .(\w[\w.]*)/.exec(stderr + stdout) || /[Pp]ackages? .?([\w.]+).? (?:is )?(?:required|not installed|needed)/.exec(stderr + stdout);
    const err = /^(Error.*(?:\n.*){0,2})/m.exec(stderr);
    return { outcome: "failed", cause: pkg ? "missing package: " + pkg[1] : err ? err[1].replace(/\s+/g, " ").slice(0, 240) : "exit code " + code };
  }
  if (state === "agree") return { outcome: "reproduced" };
  if (state === "amber") return { outcome: /\bMATCH [1-9]\d*\/\d+/.test(stdout) ? "partly-reproduced" : "ran-no-comparison" };
  return { outcome: stdout.trim() ? "ran-no-comparison" : "ran-no-output" };
}
module.exports = { fileNames, derive, judge, looksLikeRScript };
