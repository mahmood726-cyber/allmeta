// node make-datasets.cjs -> datasets.json: 24 data sets for the R comparison
"use strict";
const fs = require("fs"), path = require("path"), S = require("./simulate.cjs"), R = S.rng(515), out = [];
for (const k of [5, 8, 12, 20]) for (const r2 of [0.1, 0.5, 0.9]) for (const ev of [350, 120]) out.push(S.data(k, r2, ev, R));
fs.writeFileSync(path.join(__dirname, "datasets.json"), JSON.stringify(out));
