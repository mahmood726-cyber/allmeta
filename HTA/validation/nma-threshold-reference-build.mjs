// Builds hub/shared/tests/unit/hta-nma-threshold-r.json from the output of nma-threshold-reference.R.
//   node nma-threshold-reference-build.mjs thr.out
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const src = process.argv[2];
if (!src) { console.error("usage: node nma-threshold-reference-build.mjs <R output>"); process.exit(1); }
const lines = fs.readFileSync(src, "utf8").split(/\r?\n/);
if (!lines.some((l) => l.trim() === "DONE")) { console.error("R output is incomplete (no DONE line)"); process.exit(1); }
const sets = [], th = [];
for (const l of lines) {
  const m = /^(SET|TH) (.*)$/.exec(l);
  if (!m) continue;
  (m[1] === "SET" ? sets : th).push(JSON.parse(m[2]));
}
const arr = (a) => "[\n" + a.map((x) => JSON.stringify(x)).join(",\n") + "\n]";
const source = "nmathresh 0.1.6 nma_thresh(); netmeta 3.4-0 (network estimates d, sed at the common-effect model and dR, sedR at its DerSimonian-Laird tau2); R 4.5.1 (webR). " +
  "Infinite thresholds are the strings \"Inf\" and \"-Inf\"; a new choice of \"NA\" means none.";
fs.writeFileSync(path.join(here, "../../hub/shared/tests/unit/hta-nma-threshold-r.json"),
  "{\n\"source\": " + JSON.stringify(source) + ",\n\"sets\": " + arr(sets) + ",\n\"th\": " + arr(th) + "\n}\n");
console.log(`sets ${sets.length}, threshold runs ${th.length} (${th.filter((c) => c.error).length} R errors)`);
