// Stopping rules applied to finished screening orders.
//   node validation/screen/stopping.mjs <workdir> <run>[,<run>...] [--split tune|test|all] [--json out.json]
// The hypergeometric rule is the page's own mlBuscarP, cut verbatim from screen/index.html.
// Priors are excluded (N = records - 2), as in analyse.py. After the last relevant record every record is irrelevant,
// so the label sequence is fully known even though the run stops there.
import { readFileSync, writeFileSync, existsSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { loadPage } from "./page_sim.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf("--" + k); return i < 0 ? d : args[i + 1]; };
const [work, runs] = args, split = opt("split", "all");
const page = loadPage(join(HERE, "..", "..", "screen", "index.html"));
const ds = JSON.parse(readFileSync(join(HERE, "datasets.json"), "utf8")).datasets;
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

function consecutive(s, k) { let run = 0; for (let i = 0; i < s.length; i++) { run = s[i] ? 0 : run + 1; if (run >= k) return i + 1; } return s.length; }
function hyper(s) {
  const N = s.length, step = Math.max(1, Math.round(N / 100));
  for (let n = step; n < N; n += step) if (page.mlBuscarP(s, N, 0.95, n) < 0.05) return n;
  return N;
}
const RULES = {
  "50 consecutive irrelevant": (s) => consecutive(s, 50),
  "100 consecutive irrelevant": (s) => consecutive(s, 100),
  "5% of N consecutive irrelevant": (s) => consecutive(s, Math.ceil(0.05 * s.length)),
  "hypergeometric (page mlBuscarP, 95%/95%)": hyper,
};
const out = {};
for (const run of runs.split(",")) {
  out[run] = {};
  const names = Object.keys(ds).filter((n) => (split === "all" ? ds[n].split !== "not_run" : ds[n].split === split));
  const acc = Object.fromEntries(Object.keys(RULES).map((r) => [r, []])); let covered = 0, nRuns = 0;
  for (const n of names) {
    const f = [".json", ".json.part"].map((e) => join(work, "runs", run, n + e)).find(existsSync); if (!f) continue;
    const y = JSON.parse(readFileSync(join(work, "data", n + ".json"), "utf8")).y, orders = JSON.parse(readFileSync(f, "utf8")).orders;
    covered++; nRuns += orders.length;
    const per = Object.fromEntries(Object.keys(RULES).map((r) => [r, []]));
    for (const o of orders) {
      const s = new Array(y.length - 2).fill(0); for (let i = 2; i < o.length; i++) s[i - 2] = y[o[i]];
      const P = s.reduce((a, b) => a + b, 0);
      for (const [r, fn] of Object.entries(RULES)) { const at = fn(s), tp = s.slice(0, at).reduce((a, b) => a + b, 0); per[r].push({ recall: tp / P, missed: P - tp, saved: 1 - at / s.length, ok: tp / P >= 0.95 ? 1 : 0 }); }
    }
    for (const r of Object.keys(RULES)) acc[r].push(Object.fromEntries(["recall", "missed", "saved", "ok"].map((k) => [k, mean(per[r].map((x) => x[k]))]).concat([["min", Math.min(...per[r].map((x) => x.recall))]])));
  }
  console.log(`\n${run} | split ${split} | sets ${covered}/${names.length} | runs ${nRuns}`);
  if (!covered) continue;
  for (const [r, a] of Object.entries(acc)) {
    const row = { recall: mean(a.map((x) => x.recall)), minRecall: Math.min(...a.map((x) => x.min)), missed: mean(a.map((x) => x.missed)), reach95: mean(a.map((x) => x.ok)), saved: mean(a.map((x) => x.saved)) };
    out[run][r] = row;
    console.log(`${r.padEnd(42)} recall ${row.recall.toFixed(3)} (lowest run ${row.minRecall.toFixed(3)})  missed/set ${row.missed.toFixed(1)}  runs>=95% ${(100 * row.reach95).toFixed(0)}%  work saved ${(100 * row.saved).toFixed(1)}%`);
  }
  out[run].covered = covered; out[run].expected = names.length; out[run].runs = nRuns;
}
if (opt("json")) writeFileSync(opt("json"), JSON.stringify({ split, out }, null, 1));
