"use strict";
// Weights of the matcher now in the page (27 features, logistic), refitted without each test set.  node fit_current.cjs <work dir>
const fs = require("fs"), path = require("path"), L = require("./lib.cjs"), [work] = process.argv.slice(2);
const D = {}; for (const s of L.SETS) { const { X, y } = L.loadSet(work, s); D[s] = { X, y }; }
for (const t of L.SETS) {
  const tr = L.SETS.filter(s => s !== t), m = L.trainLR(tr.flatMap(s => D[s].X), tr.flatMap(s => D[s].y), 27);
  fs.writeFileSync(path.join(work, "weights_loso_" + t + ".json"), JSON.stringify({ mu: m.mu, sd: m.sd, w: m.w, b: m.b })); console.log("fitted without", t);
}
