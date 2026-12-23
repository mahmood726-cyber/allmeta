// 200 datasets for reference.R: k = 6..60, both benefit directions, half rounded to 2 decimals so that effects tie.
"use strict";
const fs = require("fs"), path = require("path"), { rng, trials } = require("./simulate.cjs"), out = [], R = rng(2026);
while (out.length < 200) {
  const i = out.length, k = 6 + Math.floor(R() * 55), t = trials({ h: ["", "h1", "h2", "h3"][i % 4], r2: [0.2, 0.45, 0.7, 0.9][Math.floor(R() * 4)], ev: i % 3 ? 350 : 120 }, k, R);
  const g = i % 2 ? x => Math.round(x * 100) / 100 : x => +x.toPrecision(12), sS = i % 5 ? -1 : 1, sF = i % 7 ? -1 : 1;
  const d = { s: t.y.map(x => g(sS * x)), f: t.f.map(x => g(sF * x)), se: t.se.map(x => +x.toPrecision(8)), sS, sF };
  const n = d.f.filter((x, j) => sF * x / d.se[j] > 1.959963984540054).length;
  if (n > 1 && n < k - 1) out.push(d);   // pROC needs both groups, and DeLong two trials in each
}
fs.writeFileSync(path.join(__dirname, "datasets.json"), JSON.stringify(out));
