// Merge the parts of a split oracle-psma.R corpus run (protocol amendment A2) into fixtures/oracle-psma.json,
// in the registered dataset order, without changing any value.
//   node robma/tests/merge-oracle-psma.cjs p1.json p2.json p3.json p4.json
"use strict";
const fs = require("node:fs"), path = require("node:path");
const ORDER = ["lehmann2018", "bangertdrowns2004", "baskerville2012", "raudenbush1985", "hackshaw1998", "S1-no-selection",
  "S2-selection", "S3-null", "S4-small-study", "S5-all-significant", "S6-k3"];
const parts = process.argv.slice(2).map(f => JSON.parse(fs.readFileSync(f, "utf8")));
if (!parts.length) throw new Error("usage: merge-oracle-psma.cjs part.json ...");
const byName = {};
for (const p of parts) for (const d of p.datasets) { if (byName[d.name]) throw new Error("duplicate " + d.name); byName[d.name] = d; }
const missing = ORDER.filter(n => !byName[n]);
if (missing.length) throw new Error("missing datasets: " + missing.join(", "));
const meta = Object.assign({}, parts[0].meta, { only: null, parts: parts.map(p => [].concat(p.meta.only)) });
for (const p of parts) for (const key of ["R", "metafor", "cubature", "metadat", "relTol", "maxEval", "mode"])
  if (JSON.stringify(p.meta[key]) !== JSON.stringify(meta[key])) throw new Error("parts disagree on " + key);
const out = path.join(__dirname, "fixtures", "oracle-psma.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ meta, datasets: ORDER.map(n => byName[n]) }) + "\n");
console.log("wrote", out, ORDER.length, "datasets");
