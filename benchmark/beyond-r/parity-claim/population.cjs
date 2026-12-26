/* Which pages have an in-page R check? Derived from the committed source, never from a list.
 *   node population.cjs            prints the pages found at HEAD and the script that runs R for each
 * Rule: an HTML page counts when it, or a script it loads (followed through any number of steps), CALLS an R runner:
 *   AlmWebR.runR / runMetafor / attachLiveButton, AlmValidate.mount, WebRAdapter, or its own `new WebR()`.
 * Loading shared/webr-runner.js or linking to the validator page is not enough. Test and benchmark folders and the
 * vendored Shiny/WebR runtime are not pages of the platform and are left out. */
const { execFileSync } = require("child_process"), path = require("path").posix;
const CALL = "\\.runR\\(|\\.runMetafor(FromBus)?\\(|attachLiveButton\\(|AlmValidate\\.mount\\(|new [A-Za-z0-9_.]*WebR(Ctor)?\\(|WebRAdapter\\.";
const callsRunner = text => new RegExp(CALL).test(text);
const SKIP = [":!*/tests/*", ":!tests", ":!benchmark", ":!r-shiny", ":!shared/webr-runner.js", ":!shared/alm-validate.js", ":!hub/webr-adapter.js", ":!*.mjs"];
function grep(rev, args) {
  try { return execFileSync("git", ["grep", ...args], { encoding: "utf8", maxBuffer: 1 << 28, cwd: __dirname + "/../../.." }).split("\n").filter(Boolean).map(l => l.slice(rev.length + 1)); }
  catch (e) { if (e.status === 1) return []; throw e; }          // 1 = no match
}
function derive(rev) {
  const seeds = grep(rev, ["-lE", CALL, rev, "--", "*.html", "*.js", ...SKIP]);
  const pages = new Map(), seen = new Set(seeds);
  let frontier = seeds.map(f => ({ file: f, via: f }));
  while (frontier.length) {
    const next = [], scripts = frontier.filter(f => !f.file.endsWith(".html"));
    for (const f of frontier) if (f.file.endsWith(".html")) { if (!pages.has(f.file)) pages.set(f.file, new Set()); pages.get(f.file).add(f.via); }
    if (!scripts.length) break;
    const names = [...new Set(scripts.map(s => path.basename(s.file)))];
    const lines = grep(rev, ["-nF", ...names.flatMap(n => ["-e", n]), rev, "--", "*.html", "*.js", ...SKIP]);
    for (const l of lines) {
      const m = /^([^:]+):\d+:(.*)$/.exec(l); if (!m) continue;
      const dir = path.dirname(m[1]);
      for (const s of scripts) {
        const base = path.basename(s.file).replace(/[.]/g, "\\.");
        for (const q of m[2].matchAll(new RegExp("[\"'`]([^\"'`<>\\s]*?" + base + ")(?:\\?[^\"'`]*)?[\"'`]", "g"))) {
          const isTag = /\.html$/.test(m[1]) ? new RegExp("<script[^>]*src=[\"']" + q[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(m[2]) || /import|Worker\(|\.src\s*=/.test(m[2]) : /import|\.src\s*=|load/i.test(m[2]);
          if (!isTag || path.normalize(path.join(dir, q[1])) !== s.file) continue;
          const key = m[1] + "<" + s.via; if (seen.has(key)) continue; seen.add(key);
          next.push({ file: m[1], via: s.via });
        }
      }
    }
    frontier = next;
  }
  return [...pages].map(([html, via]) => ({ html, via: [...via].sort() })).sort((a, b) => a.html < b.html ? -1 : 1);
}
module.exports = { derive, callsRunner };
if (require.main === module) for (const p of derive(process.argv[2] || "HEAD")) console.log(p.html + "\t" + p.via.join(" "));
