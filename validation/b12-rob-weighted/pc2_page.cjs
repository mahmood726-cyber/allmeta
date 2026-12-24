// pc2 R comparison, step 2: run the page's shared/rob-weighted.js on the CSVs written by pc2_gen.R.
"use strict";
const fs = require("fs"), path = require("path"), RW = require("../../shared/rob-weighted.js");
const dir = process.argv[2], M = { "low": "low", "some concerns": "some", "high": "high", "no information": "unclear" };
const out = {};
for (let id = 1; id <= 5; id++) {
  const rows = fs.readFileSync(path.join(dir, "ds" + id + ".csv"), "utf8").trim().split(/\r?\n/).slice(1).map(l => l.replace(/"/g, "").split(","));
  const S = rows.map(r => ({ label: r[0], ratings: r.slice(1, 7).map(x => M[x.toLowerCase()]), yi: +r[7], vi: +r[8] }));
  const dom = ["D1", "D2", "D3", "D4", "D5", "Overall"], o = {};
  for (const method of ["DL", "REML"]) {
    const ws = RW.weightedSummary(S, dom, { method });
    const c = {};
    for (const contrast of ["rest", "low"]) for (const floor of [false, true]) c[contrast + (floor ? "_floor" : "")] = RW.biasContrast(S, dom, { method, contrast, knhaFloor: floor });
    o[method] = { tau2: ws.tau2, weights: ws.weights, perDomain: ws.perDomain.map(d => ({ name: d.name, share: d.share })), overall: ws.overall.share, contrast: c };
  }
  out[id] = o;
}
fs.writeFileSync(path.join(dir, "page_out.json"), JSON.stringify(out));
console.log("ok");
