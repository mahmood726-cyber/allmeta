"use strict";
// Nested leave-one-set-out of the learned matcher (PROTOCOL.md).
//   node nested_loso.cjs <dir with *_duplicates_labelled.csv> <work dir>
// Writes <work>/nested_loso.json (choices, held-out scores), <work>/labels_nested_<Set>.json and <work>/model_nested_<Set>.json.
const fs = require("fs"), path = require("path"), L = require("./lib.cjs");
const [dir, work] = process.argv.slice(2); fs.mkdirSync(work, { recursive: true });
const D = {};
for (const s of L.SETS) {
  const recs = L.readRecords(dir, s), R = L.prep(recs), C = L.candidates(R), X = C.map(([i, j]) => L.feats(R[i], R[j]));
  const truth = recs.map(r => r.g), y = C.map(([i, j]) => (truth[i] === truth[j] ? 1 : 0));
  D[s] = { R: R.map(r => ({ doi: r.doi })), C, X, y, truth };
  console.log(s, "records", recs.length, "candidate pairs", C.length, "true", y.reduce((a, b) => a + b, 0));
}
const grid = [];
for (const nf of [27, 41]) for (const type of ["lr", "gbt"]) for (const veto of ["strict", "soft", "none"]) for (const tau of [0.3, 0.5, 0.7]) grid.push({ nf, type, veto, tau });
const cache = new Map();
function fit(train, nf, type) {
  const k = [...train].sort().join("+") + nf + type; if (cache.has(k)) return cache.get(k);
  const X = [], y = []; for (const s of L.SETS) if (train.includes(s)) { for (const x of D[s].X) X.push(x); for (const v of D[s].y) y.push(v); }
  const t0 = Date.now(), m = (type === "lr" ? L.trainLR : L.trainGBT)(X, y, nf); console.log("  fit", k, X.length, "pairs", (Date.now() - t0) / 1000, "s"); cache.set(k, m); return m;
}
const probs = new Map();
const labels = (train, s, g) => { const k = [...train].sort().join("+") + g.nf + g.type + ">" + s; if (!probs.has(k)) { const m = fit(train, g.nf, g.type); probs.set(k, D[s].X.map(x => L.predict(m, x))); } return L.cluster(D[s].R, D[s].C, probs.get(k), g.tau, g.veto); };
const out = { seed: L.SEED, grid, folds: {} };
for (const test of L.SETS) {
  const train = L.SETS.filter(s => s !== test);
  const inner = grid.map(g => train.reduce((a, v) => a + L.score(labels(train.filter(s => s !== v), v, g), D[v].truth).F1, 0) / train.length);
  let best = 0; inner.forEach((f, k) => { if (f > inner[best]) best = k; });
  const g = grid[best], lab = labels(train, test, g), sc = L.score(lab, D[test].truth);
  out.folds[test] = { train, chosen: g, innerMeanF1: inner, heldOut: sc };
  fs.writeFileSync(path.join(work, "labels_nested_" + test + ".json"), JSON.stringify(lab));
  fs.writeFileSync(path.join(work, "model_nested_" + test + ".json"), JSON.stringify({ config: g, model: fit(train, g.nf, g.type) }));
  // The matcher already in the page (27 features, logistic, one DOI per cluster, 0.5), refitted on the same four sets.
  out.folds[test].currentLearned = L.score(labels(train, test, { nf: 27, type: "lr", veto: "strict", tau: 0.5 }), D[test].truth);
  console.log("HELD OUT", test, JSON.stringify(g), "F1", sc.F1.toFixed(4), "current learned", out.folds[test].currentLearned.F1.toFixed(4));
}
fs.writeFileSync(path.join(work, "nested_loso.json"), JSON.stringify(out, null, 1));
