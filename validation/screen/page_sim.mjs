// The SHIPPED screen ranker on the shared priors. Functions are cut verbatim out of screen/index.html and evaluated unchanged.
//   node validation/screen/page_sim.mjs <workdir> <run name> [--html screen/index.html] [--model nb|svm] [--split tune|test|all]
//        [--sets a,b] [--procs 2] [--priors 10]
// Loop = page's simulateActiveLearning (fit, score the pool, take the first highest score) with priors from priors.json.
// Output format is the same as asreview_sim.py.
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from "fs";
import { fork } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf("--" + k); return i < 0 ? d : args[i + 1]; };
const [work, run] = args;

export function loadPage(html) {
  const src = readFileSync(html, "utf8");
  // The ranker block sits between two fixed comments/functions of the page; take every top-level `var ML_*` and function in it.
  const a = src.indexOf("var ML_STOP"), b = src.indexOf("function mlLabelDefault");
  if (a < 0 || b < a) throw new Error("ranker block not found in " + html);
  const cut = src.slice(a, b).replace(/\/\/ Effective training label[\s\S]*$/, "");
  const p = src.indexOf("function _lgamma"), q = src.indexOf("// Live data-driven stopping signal");
  if (p < 0 || q < p) throw new Error("stopping block not found in " + html);
  const has = (n) => new RegExp("function " + n + "\\b").test(cut);
  return new Function(cut + "\n" + src.slice(p, q) + "\nreturn {mlBuildVocab,mlFit,mlPredict,mlBuscarP" +
    (has("mlScoreAll") ? ",mlScoreAll" : "") + ",setModel:function(m){ML_MODEL_MODE=m;" + (has("mlModeFor") ? "ML_SVM_MAX_RECORDS=Infinity;" : "") + "}};")();
}

function simulate(page, recs, y, prior, state) {
  const N = recs.length, order = prior.slice(), done = new Uint8Array(N);
  for (const i of order) done[i] = 1;
  let left = 0; for (let i = 0; i < N; i++) if (y[i] && !done[i]) left++;
  let model = null;
  while (left) {
    model = page.mlFit(order.map((i) => [recs[i], y[i]]), state.V, model);
    let best = -1, bs = -Infinity;
    const rest = []; for (let i = 0; i < N; i++) if (!done[i]) rest.push(i);
    // A page with mlScoreAll ranks the unread records as one set (its scores are standardised over that set).
    const sc = page.mlScoreAll ? page.mlScoreAll(rest.map((i) => recs[i]), model, state.V) : rest.map((i) => page.mlPredict(recs[i], model, state.V));
    for (let k = 0; k < rest.length; k++) if (sc[k] > bs) { bs = sc[k]; best = rest[k]; }
    order.push(best); done[best] = 1; if (y[best]) left--;
  }
  return order;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ds = JSON.parse(readFileSync(join(HERE, "datasets.json"), "utf8")).datasets;
  if (process.send) {
    const page = loadPage(opt("html", join(HERE, "..", "..", "screen", "index.html")));
    if (opt("model")) page.setModel(opt("model"));
    const priors = JSON.parse(readFileSync(join(HERE, "priors.json"), "utf8")).priors, nP = +opt("priors", 10);
    process.on("message", (set) => {
      if (!set) process.exit(0);
      const out = join(work, "runs", run, set + ".json"), t = Date.now();
      const part = out + ".part"; // resume; a file made with fewer prior sets is extended, not accepted
      const orders = [out, part].filter(existsSync).map((f) => JSON.parse(readFileSync(f, "utf8")).orders).sort((a, b) => b.length - a.length)[0] || [];
      if (orders.length >= nP) return process.send({ set, sec: 0 });
      const d = JSON.parse(readFileSync(join(work, "data", set + ".json"), "utf8"));
      const recs = d.y.map((_, i) => ({ title: d.title[i], abstract: d.abstract[i], keywords: [] }));
      const state = { V: page.mlBuildVocab(recs) };
      mkdirSync(dirname(out), { recursive: true });
      const pack = () => JSON.stringify({ model: run, dataset: set, N: d.y.length, orders });
      for (let k = orders.length; k < nP; k++) { orders.push(simulate(page, recs, d.y, priors[set][k], state)); writeFileSync(part, pack()); }
      writeFileSync(out, pack()); unlinkSync(part);
      process.send({ set, sec: (Date.now() - t) / 1000 });
    });
  } else {
    const split = opt("split", "all");
    const sets = (opt("sets") ? opt("sets").split(",") : Object.keys(ds).filter((k) => split === "all" ? ds[k].split !== "not_run" : ds[k].split === split)).sort((a, b) => (ds[a]?.N || 0) - (ds[b]?.N || 0));
    let bad = 0;
    for (let i = 0; i < +opt("procs", 2); i++) {
      const c = fork(fileURLToPath(import.meta.url), args, { execArgv: ["--max-old-space-size=1500"] });
      const next = () => c.send(sets.shift() || null);
      c.on("message", (r) => { console.log(run, r.set, r.sec.toFixed(0) + "s"); next(); });
      c.on("exit", (code) => { if (code) { bad = 1; console.error("WORKER FAILED", code); process.exitCode = 1; } });
      next();
    }
  }
}
