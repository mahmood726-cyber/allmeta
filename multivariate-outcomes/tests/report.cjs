// Writes multivariate-outcomes/tests/fixtures/comparison-results.json: every check with its verdict, and counts per
// group/reference. Run: node multivariate-outcomes/tests/report.cjs
"use strict";
const fs = require("fs");
const path = require("path");
const E = require("../../shared/multivariate-outcomes.js");
const { runComparison, summarise, ORACLE } = require("./compare.cjs");

const checks = runComparison(E);
const out = { generated_from: { oracle_meta: ORACLE.meta, engine: "shared/multivariate-outcomes.js" },
  counts: summarise(checks),
  failures: checks.filter((c) => c.pass === false),
  unscored: checks.filter((c) => c.pass === null),
  checks };
const file = path.join(__dirname, "fixtures", "comparison-results.json");
fs.writeFileSync(file, JSON.stringify(out, null, 1) + "\n");
console.log(JSON.stringify(out.counts));
