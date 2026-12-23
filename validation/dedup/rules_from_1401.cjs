"use strict";
// Reuses the rules-engine groups stored by PR #1401 (same page file, year tolerance 0) for the two large sets, after checking
// that they equal this folder's own run on the three smaller sets.
//   node rules_from_1401.cjs <csv dir> <#1401 validate/asysd dir> <work dir>
const fs = require("fs"), path = require("path"), L = require("./lib.cjs"), [dir, src, work] = process.argv.slice(2);
const canon = lab => { const m = new Map(); return lab.map(x => { if (!m.has(x)) m.set(x, m.size); return m.get(x); }).join(); };
let same = 0;
for (const s of L.SETS) {
  const lab = L.readGroups(path.join(src, "page-groups-" + s + ".tsv"), L.readRecords(dir, s)), f = path.join(work, "labels_rules_" + s + ".json");
  if (fs.existsSync(f)) { const eq = canon(JSON.parse(fs.readFileSync(f, "utf8"))) === canon(lab); console.log(s, "own run equals #1401:", eq); if (!eq) process.exit(1); same++; }
  else { if (same < 3) throw new Error("run the three smaller sets first"); fs.writeFileSync(f, JSON.stringify(lab)); console.log(s, "reused from #1401"); }
}
