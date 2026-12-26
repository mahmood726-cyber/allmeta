/* node start.cjs [--want 6] [--tries 30] [--smoke]   The whole benchmark: serve the repository, plant errors page by page, report.
 * Run the same command again to continue after an interruption. --smoke does one page with a base-R check and one code change, and keeps its files in smoke/. */
const { spawn } = require("child_process"), path = require("path"), serve = require("../parity-claim/serve.cjs");
const SMOKE = process.argv.includes("--smoke"), pass = process.argv.slice(2).filter(a => a !== "--smoke"), env = { ...process.env, ...(SMOKE ? { OUT_DIR: path.join(__dirname, "smoke") } : {}) };
const run = (f, a) => new Promise((ok, no) => spawn(process.execPath, [path.join(__dirname, f), ...a], { stdio: "inherit", env }).on("error", no).on("exit", c => c ? no(new Error(f + " stopped with code " + c)) : ok()));
(async () => {
  const s = await serve(path.join(__dirname, "..", "..", ".."), 0);
  try { await run("run.cjs", ["--base", s.base, ...(SMOKE ? ["--only", "benefit-risk", "--want", "1", "--tries", "3"] : pass)]); await run("report.cjs", []); }
  finally { s.close(); }
})().then(() => process.exit(0), e => { console.error(String(e)); process.exit(1); });
