// Tuning runs. Refuses to touch anything but the tuning half.
//   node validation/screen/tune.mjs <workdir> <name> '<json cfg>' [--priors 5] [--procs 2] [--sets a,b]
// Appends one line per config to validation/screen/tuning_log.jsonl.
import { readFileSync, appendFileSync, mkdirSync, writeFileSync, existsSync } from "fs";
import { fork } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { DEFAULTS, prepare, simulate, metrics } from "./engine.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf("--" + k); return i < 0 ? d : args[i + 1]; };
const [work, name, cfgText] = args;
const cfg = { ...DEFAULTS, ...JSON.parse(cfgText || "{}") }, nPriors = +opt("priors", 5);
const ds = JSON.parse(readFileSync(join(HERE, "datasets.json"), "utf8")).datasets;
const priors = JSON.parse(readFileSync(join(HERE, "priors.json"), "utf8")).priors;
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

if (process.send) {
  process.on("message", (set) => {
    if (!set) process.exit(0);
    const t = Date.now(), d = JSON.parse(readFileSync(join(work, "data", set + ".json"), "utf8"));
    const f = join(work, "runs", "tune_" + name, set + ".json"), old = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).orders : [];
    const P = old.length >= nPriors ? null : prepare(d, cfg, set);
    const orders = priors[set].slice(0, nPriors).map((p, i) => old[i] || simulate(P, d.y, p, cfg, i + 1)); // resume
    const m = orders.map((o) => metrics(o, d.y));
    mkdirSync(join(work, "runs", "tune_" + name), { recursive: true });
    writeFileSync(join(work, "runs", "tune_" + name, set + ".json"), JSON.stringify({ model: "tune_" + name, dataset: set, N: d.y.length, orders }));
    process.send({ set, sec: (Date.now() - t) / 1000, wss95: mean(m.map((x) => x.wss95)), loss: mean(m.map((x) => x.loss)), atd: mean(m.map((x) => x.atd)) });
  });
} else {
  const sets = (opt("sets") ? opt("sets").split(",") : Object.keys(ds).filter((k) => ds[k].split === "tune")).sort((a, b) => ds[b].N - ds[a].N);
  for (const s of sets) if (ds[s].split !== "tune") throw new Error("refusing: " + s + " is not a tuning dataset");
  const res = {}, queue = sets.slice(), procs = +opt("procs", 2); let live = 0; const t0 = Date.now();
  for (let i = 0; i < procs; i++) {
    const c = fork(fileURLToPath(import.meta.url), args, { execArgv: ["--max-old-space-size=1500"] }); live++;
    const next = () => c.send(queue.shift() || null);
    c.on("message", (r) => { res[r.set] = r; next(); });
    c.on("exit", (code) => {
      if (code) throw new Error("worker failed: " + code);
      if (--live) return;
      const v = Object.values(res), line = { name, cfg: JSON.parse(cfgText || "{}"), priors: nPriors, sets: v.length, of: sets.length, wss95: +mean(v.map((x) => x.wss95)).toFixed(4), loss: +mean(v.map((x) => x.loss)).toFixed(4), per: Object.fromEntries(v.map((x) => [x.set, [+x.wss95.toFixed(4), +x.loss.toFixed(4)]])) };
      line.J = +(line.wss95 - line.loss).toFixed(4);
      appendFileSync(join(HERE, "tuning_log.jsonl"), JSON.stringify(line) + "\n");
      console.log(`${name.padEnd(28)} J=${line.J} wss95=${line.wss95} loss=${line.loss} sets=${v.length}/${sets.length} ${((Date.now() - t0) / 1000).toFixed(0)}s  slowest ${v.sort((a, b) => b.sec - a.sec).slice(0, 3).map((x) => x.set + ":" + x.sec.toFixed(0) + "s").join(" ")}`);
    });
    next();
  }
}
