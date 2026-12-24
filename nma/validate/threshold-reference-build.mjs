// Builds threshold-reference.json from the output of threshold-reference.R and writes the panel's
// examples into ../threshold.js.   node threshold-reference-build.mjs thr.out
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const src = process.argv[2];
if (!src) { console.error("usage: node threshold-reference-build.mjs <R output>"); process.exit(1); }
const lines = fs.readFileSync(src, "utf8").split(/\r?\n/);
if (!lines.some((l) => l.trim() === "DONE")) { console.error("R output is incomplete (no DONE line)"); process.exit(1); }
const out = { source: "nmathresh 0.1.6 nma_thresh(); netmeta (network estimates); R 4.5.1 (webR). Infinite thresholds are the strings \"Inf\" and \"-Inf\"; a new choice of \"NA\" means none.",
              sets: [], nm: [], th: [], exIn: null, ex: [], synIn: [], syn: [] };
const key = { SET: "sets", NM: "nm", TH: "th", EX: "ex", SYNIN: "synIn", SYN: "syn" };
for (const l of lines) {
  const m = /^(SET|NM|TH|EXIN|EX|SYNIN|SYN) (.*)$/.exec(l);
  if (!m) continue;
  const o = JSON.parse(m[2]);
  if (m[1] === "EXIN") out.exIn = o; else out[key[m[1]]].push(o);
}
const arr = (a) => "[\n" + a.map((x) => JSON.stringify(x)).join(",\n") + "\n]";
fs.writeFileSync(path.join(here, "threshold-reference.json"),
  "{\n\"source\": " + JSON.stringify(out.source) + ",\n\"sets\": " + arr(out.sets) + ",\n\"nm\": " + arr(out.nm) + ",\n\"th\": " + arr(out.th) +
  ",\n\"exIn\": " + JSON.stringify(out.exIn) + ",\n\"ex\": " + arr(out.ex) + ",\n\"synIn\": " + arr(out.synIn) + ",\n\"syn\": " + arr(out.syn) + "\n}\n");

const want = [["Senn2013", "Glucose-lowering drugs: change in HbA1c (lower is better)", false], ["smokingcessation", "Smoking cessation: log odds ratio of quitting (higher is better)", true], ["Dong2013", "Inhaled drugs in COPD: log odds ratio of death (lower is better)", false]];
const r10 = (x) => Number(Number(x).toPrecision(10));
const ex = {};
for (const [name, title, optMax] of want) {
  const s = out.sets.find((x) => x.name === name);
  if (!s) { console.error("example set missing: " + name); process.exit(1); }
  ex[name] = { title, optMax, study: s.study, t1: s.t1, t2: s.t2, te: s.te.map(r10), se: s.se.map(r10) };
}
const corePath = path.join(here, "..", "threshold.js");
const core = fs.readFileSync(corePath, "utf8");
const a = core.indexOf("/*EXAMPLES*/"), b = core.indexOf("/*/EXAMPLES*/");
if (a < 0 || b < 0) { console.error("EXAMPLES markers not found"); process.exit(1); }
fs.writeFileSync(corePath, core.slice(0, a) + "/*EXAMPLES*/\n  var EXAMPLES = " + JSON.stringify(ex) + ";\n  " + core.slice(b));
const errs = (a2) => a2.filter((x) => x.error).length;
console.log(`sets ${out.sets.length}, network fits ${out.nm.length} (${errs(out.nm)} errors), thresholds: networks ${out.th.length} (${errs(out.th)} R errors), package example ${out.ex.length} (${errs(out.ex)}), synthetic ${out.syn.length} (${errs(out.syn)})`);
