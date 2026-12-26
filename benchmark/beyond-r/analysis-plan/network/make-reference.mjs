// Rebuilds reference.json from R.
//   node make-reference.mjs scripts <dir>    writes one R check script per case (net-ref-<n>.R)
//   (run each with Rscript --vanilla and keep its output as <outdir>/<prefix>net-ref-<n>.txt)
//   node make-reference.mjs collect <outdir> [prefix]   reads R's numbers from those outputs
// The JSON holds what R printed, never the page's own number.
import { readFileSync, writeFileSync } from "node:fs";
import { CASES, P, runCase } from "./cases.mjs";
const [, , what, dir, prefix = ""] = process.argv;
if (what === "scripts") CASES.forEach((k, i) => { const { plan, out } = runCase(k); writeFileSync(`${dir}/net-ref-${i}.R`, P.rCheckScript(plan, out)); });
else {
  const ref = {}; let sum = [0, 0];
  CASES.forEach((k, i) => {
    const t = readFileSync(`${dir}/${prefix}net-ref-${i}.txt`, "utf8"), v = {}, m = /^(MATCH|MISMATCH) (\d+)\/(\d+)/m.exec(t);
    for (const l of t.split("\n")) { const q = /^(.+?)\s+R = *(\S+)\s+page = *(\S+)\s+(ok|DIFFERS)/.exec(l); if (q && q[2] !== "NA") v[q[1]] = Number(q[2]); }
    console.log(k.id, m ? m[0] : "NO RESULT", Object.keys(v).length); if (m) { sum[0] += +m[2]; sum[1] += +m[3]; } ref[k.id] = v;
  });
  console.log("total", sum.join("/")); writeFileSync(new URL("reference.json", import.meta.url), "{\n" + Object.entries(ref).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",\n") + "\n}\n");
}
