// Runs a list of ranker configs over all 19 labelled sets (run_headless.mjs, shipped code) in parallel.
// usage: node benchmark/grid_heldout.mjs <outdir> <seeds> name:ENV=val,ENV=val ...
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { existsSync } from "fs";
const here = dirname(fileURLToPath(import.meta.url));
const [outdir, seeds, ...cfgs] = process.argv.slice(2);
const queue = cfgs.slice(); let running = 0; const MAXP = Number(process.env.PAR || 4);
function next() {
  while (running < MAXP && queue.length) {
    const c = queue.shift(); const [name, envs] = c.split(":");
    const out = join(outdir, name + ".json");
    if (existsSync(join(here, out))) { console.log("skip", name); continue; }
    const env = { ...process.env, SEEDS: seeds, OUT: out };
    for (const kv of (envs || "").split(",").filter(Boolean)) { const [k, v] = kv.split("="); env[k] = v; }
    running++; const p = spawn("node", [join(here, "run_headless.mjs")], { env, stdio: "ignore" });
    p.on("exit", () => { running--; console.log("done", name); next(); });
  }
}
next();
