// Writes multivariate-outcomes/tests/fixtures/profile-comparison-results.json: every A7 profile-CI check with its
// verdict, counts per group/reference, failures and unscored checks. Run: node multivariate-outcomes/tests/report-profile.cjs
"use strict";
const fs = require("fs");
const path = require("path");
const E = require("../../shared/multivariate-outcomes.js");
const { runProfileComparison, summarise, PROF } = require("./compare-profile.cjs");

const checks = runProfileComparison(E);
const fitsCompared = [];
for (const grp of ["datasets", "edges"]) for (const [id, byM] of Object.entries(PROF[grp])) for (const m of Object.keys(byM)) fitsCompared.push(`${id}/${m}`);
const out = { generated_from: { oracle_profile_meta: PROF.meta, engine: "shared/multivariate-outcomes.js" },
  fits_compared: fitsCompared,
  counts: summarise(checks),
  failures: checks.filter((c) => c.pass === false),
  unscored: checks.filter((c) => c.pass === null),
  checks };
fs.writeFileSync(path.join(__dirname, "fixtures", "profile-comparison-results.json"), JSON.stringify(out, null, 1) + "\n");
console.log(JSON.stringify({ fits: fitsCompared, counts: out.counts, failures: out.failures.map((c) => c.id), unscored: out.unscored.map((c) => c.id + ": " + c.note) }, null, 1));
