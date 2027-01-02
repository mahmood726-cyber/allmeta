'use strict';
// Step 1 of the MBNMAdose reference run: record which fractional-polynomial powers the page's own AICc search selects
// for each agent on each validation data set. The AICc search is the page's algorithm (no R reference); R then fits
// exactly those powers (mbnmadose-r-validation.R) and the test compares coefficients/curves.
// Usage (repo root): node nma-dose-response-app/tests/mbnmadose-page-specs.cjs   -> fixtures/mbnmadose-fp-page-specs.json
const fs = require('node:fs'); const path = require('node:path');
const { runPage } = require('./mbnmadose-page-run.cjs');
const { execFileSync } = require('node:child_process');
async function main() {
  const rscript = process.env.RSCRIPT || 'Rscript';
  const csvs = JSON.parse(execFileSync(rscript, ['-e', 'source("nma-dose-response-app/tests/mbnmadose-datasets.R"); cat(jsonlite::toJSON(DATASETS, auto_unbox=TRUE))'], { encoding: 'utf8' }));
  const out = {};
  for (const [name, csv] of Object.entries(csvs)) { const r = await runPage(csv, 'fp'); out[name] = r.powers; }
  fs.writeFileSync(path.join(__dirname, 'fixtures', 'mbnmadose-fp-page-specs.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify(out));
}
if (require.main === module) main(); else module.exports = { };
