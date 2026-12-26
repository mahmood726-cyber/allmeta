"use strict";
// Scores stored partitions on the same records against the same truth, with a paired bootstrap against ASySD.
//   node rescore.cjs <csv dir> <asysd "full" dir from PR #1401> <work dir> <out.json> <name,name,...>
const fs = require("fs"), path = require("path"), L = require("./lib.cjs");
const [dir, asysdDir, work, outFile, names] = process.argv.slice(2);
const out = { node: process.version, asysd: "0.4.7 (PR #1401)", seed: L.SEED, sets: {} };
for (const s of L.SETS) {
  const recs = L.readRecords(dir, s).map(r => ({ id: r.id, rid: r.rid, g: r.g })), t = recs.map(r => r.g), m = {};
  for (const n of names.split(",")) { const f = path.join(work, "labels_" + n + "_" + s + ".json"); if (fs.existsSync(f)) m[n] = JSON.parse(fs.readFileSync(f, "utf8")); else console.log("MISSING", n, s); }
  m.asysd = L.readGroups(path.join(asysdDir, s + ".groups.tsv"), recs);
  const o = out.sets[s] = { n: recs.length, methods: {}, vsAsysd: {} };
  for (const k of Object.keys(m)) {
    if (m[k].length !== t.length) throw new Error(k + " " + s + ": label count differs from record count");
    const v = o.methods[k] = L.score(m[k], t), c = k === "asysd" ? null : (o.vsAsysd[k] = L.pairedBootstrap(m[k], m.asysd, t));
    console.log(s.padEnd(13), k.padEnd(15), `tp ${v.tp} fp ${v.fp} fn ${v.fn} P ${v.P.toFixed(4)} R ${v.R.toFixed(4)} F1 ${v.F1.toFixed(4)} recF1 ${v.recF1.toFixed(4)}` + (c ? ` dF1 CI ${c.pairDiff.map(x => x.toFixed(4))} rec ${c.recDiff.map(x => x.toFixed(4))}` : ""));
  }
  if (m.nested && m.learnedLoso) { const c = o.nestedVsLearnedLoso = L.pairedBootstrap(m.nested, m.learnedLoso, t); console.log(s.padEnd(13), "nested - learnedLoso dF1 CI", c.pairDiff.map(x => x.toFixed(4)).join(" "), "rec", c.recDiff.map(x => x.toFixed(4)).join(" ")); }
}
fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
