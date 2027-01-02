// Writes fixtures/app-shr.json: the app's per-study log sHR for every oracle study with cause-1 events in both arms
// (amendment A3). oracle-root.R then evaluates crr's own score and variance at these estimates.
"use strict";
const fs = require("fs"), path = require("path");
const api = require("../../shared/competing-risks-ma.js");
const o = require("./fixtures/oracle.json");
const out = [];
for (const s of o.sets) s.studies.forEach((st, i) => {
  const ps = s.per_study[i];
  if (!(ps.n_cause1[0] > 0 && ps.n_cause1[1] > 0)) return;
  const f = api.fineGray(st);
  out.push({ set: s.id, label: st.label, b: f.ok ? f.coef : null, se: f.ok ? f.se : null });
});
fs.writeFileSync(path.join(__dirname, "fixtures", "app-shr.json"), JSON.stringify(out));
console.log("app-shr.json rows:", out.length);
