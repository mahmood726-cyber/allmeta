/* node start.cjs [--rscript path] [--timeout 900] [--smoke]   The whole benchmark: serve the repository, collect, replay, ledger, report.
 * Run the same command again to continue after an interruption. --smoke does one app with a base-R script and keeps its files in smoke/. */
const { spawn } = require("child_process"), path = require("path"), serve = require("../parity-claim/serve.cjs");
const SMOKE = process.argv.includes("--smoke"), pass = process.argv.slice(2).filter(a => a !== "--smoke"), env = { ...process.env, ...(SMOKE ? { OUT_DIR: path.join(__dirname, "smoke") } : {}) };
const run = (f, a) => new Promise((ok, no) => spawn(process.execPath, [path.join(__dirname, f), ...a], { stdio: "inherit", env }).on("error", no).on("exit", c => c ? no(new Error(f + " stopped with code " + c)) : ok()));
(async () => {
  const s = await serve(path.join(__dirname, "..", "..", ".."), 0), only = SMOKE ? ["--only", "powerma"] : [];
  try { await run("collect.cjs", ["--base", s.base, ...only]); await run("replay.cjs", [...pass, ...only]); if (!SMOKE) await run("ledger.cjs", []); await run("report.cjs", []); }
  finally { s.close(); }
})().then(() => process.exit(0), e => { console.error(String(e)); process.exit(1); });
