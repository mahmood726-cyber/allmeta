// Builds user-weights-reference.json from the output of user-weights-reference.R and writes the
// panel's example data into ../user-weights.js.   node user-weights-reference-build.mjs uw.out
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const src = process.argv[2];
if (!src) { console.error("usage: node user-weights-reference-build.mjs <R output>"); process.exit(1); }
const lines = fs.readFileSync(src, "utf8").split(/\r?\n/);
if (!lines.some((l) => l.trim() === "DONE")) { console.error("R output is incomplete (no DONE line)"); process.exit(1); }
// R prints Inf, -Inf and NaN, which JSON does not have: they are kept as strings
const sig = (x) => (x === null || typeof x === "string" ? x : Number(Number(x).toPrecision(15)));
const sets = [], fits = [], rob = [], fix = [], hs = [], hIndex = new Map();
for (const l of lines) {
  const m = /^(SET|FIT|ROB|FIX) (.*)$/.exec(l);
  if (!m) continue;
  const o = JSON.parse(m[2].replace(/(?<=[\[,])(-?Inf|NaN)(?=[,\]])/g, '"$1"'));
  if (m[1] === "SET") sets.push(o);
  else if (m[1] === "FIT") {
    const f = { set: o.set, scheme: o.scheme, method: o.method, test: o.test, level: sig(o.level) };
    if (o.error) f.error = o.error;
    else {
      f.v = o.v.map(sig);
      const h = JSON.stringify(o.h.map(sig));
      if (!hIndex.has(h)) { hIndex.set(h, hs.length); hs.push(JSON.parse(h)); }
      f.h = hIndex.get(h);
      f.pi = o.pi.map(sig);
      if (o.warn.length) f.warn = o.warn;
    }
    fits.push(f);
  } else if (m[1] === "ROB") rob.push({ set: o.set, scheme: o.scheme, weights: o.weights.map(sig), rob: Array.isArray(o.rob) ? o.rob.map(sig) : o.rob });
  else fix.push({ set: o.set, scheme: o.scheme, tau2: o.tau2, v: o.v.map(sig) });
}
const out = {
  source: "metafor 4.8-0, R 4.5.1 (webR): rma(yi, vi, weights = , method = , test = , level = , control = list(tol = 1e-13, threshold = 1e-12, maxiter = 10000)), predict(), weights(), robust(cluster = study)",
  fields: { v: ["beta", "se", "zval", "pval", "ci.lb", "ci.ub", "s2w"], h: ["tau2", "I2", "H2", "QE", "QEp"], pi: ["pi.lb", "pi.ub"], rob: ["se", "tval", "pval", "ci.lb", "ci.ub", "dfs"], fix: ["beta", "se", "zval", "pval", "ci.lb", "ci.ub"] },
  sets, hs, fits, rob, fix
};
const lineJson = (a) => "[\n" + a.map((x) => JSON.stringify(x)).join(",\n") + "\n]";
fs.writeFileSync(path.join(here, "user-weights-reference.json"),
  "{\n\"source\": " + JSON.stringify(out.source) + ",\n\"fields\": " + JSON.stringify(out.fields) + ",\n\"sets\": " + lineJson(sets) +
  ",\n\"hs\": " + lineJson(hs) + ",\n\"fits\": " + lineJson(fits) + ",\n\"rob\": " + lineJson(rob) + ",\n\"fix\": " + lineJson(fix) + "\n}\n");

// examples for the panel (values as R gives them, rounded to 6 significant digits for display)
const r6 = (x) => Number(Number(x).toPrecision(6));
const want = [["bcg", "BCG vaccine trials (log risk ratio)", "iv"], ["dorn2007", "Trials with a Jadad quality score (log risk ratio)", "custom"], ["molloy2014", "Correlations with sample sizes and a quality score (Fisher z)", "n"]];
const ex = {};
for (const [name, title, scheme] of want) {
  const s = sets.find((x) => x.name === name);
  if (!s) { console.error("example set missing: " + name); process.exit(1); }
  ex[name] = { title, scheme, labels: s.labels, yi: s.yi.map(r6), vi: s.vi.map(r6), ni: s.ni, weight: name === "bcg" ? null : s.cw };
}
const corePath = path.join(here, "..", "user-weights.js");
const core = fs.readFileSync(corePath, "utf8");
const a = core.indexOf("/*EXAMPLES*/"), b = core.indexOf("/*/EXAMPLES*/");
if (a < 0 || b < 0) { console.error("EXAMPLES markers not found"); process.exit(1); }
fs.writeFileSync(corePath, core.slice(0, a) + "/*EXAMPLES*/\n  var EXAMPLES = " + JSON.stringify(ex) + ";\n  " + core.slice(b));
console.log(`sets ${sets.length}, fits ${fits.length} (${fits.filter((f) => f.error).length} R errors), heterogeneity rows ${hs.length}, rob ${rob.length}, fix ${fix.length}`);
