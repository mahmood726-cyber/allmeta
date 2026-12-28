'use strict';
// From the repository root:
// node km-reconstructor/tests/rmst_r_check.cjs .repair-rmst-check.R
// Rscript .repair-rmst-check.R
// Runs the actual downloadable R script on every simulated fixture and boundary cases.
// survival is sufficient offline; survRM2 is also checked when installed.
const fs = require('node:fs');
const path = require('node:path');
const K = require('../rmst-diff.js');
const P = require('../rmst-panel.js');
const data = require('./fixtures/rmst-difference/datasets.json');
const arm = rows => rows.map(([time, event]) => ({ time, event }));
const cases = data.concat([
  { a: arm([[1, 1], [2, 0], [5, 1], [6, 0]]), b: arm([[2, 0], [5, 0], [6, 0]]), tau: 4 },
  { a: arm([[4, 1], [4, 1]]), b: arm([[4, 1], [4, 1]]), tau: 4 },
  { a: arm([[0, 1], [0, 1], [4, 0]]), b: arm([[1, 1], [2, 1], [4, 0]]), tau: 4 },
  { a: arm([[1, 1], [2, 1], [3, 1]]), b: arm([[1, 1], [2, 1], [3, 1]]), tau: 3 }
]);
const scripts = cases.map((d, i) => {
  const r = K.difference(d.a, d.b, d.tau);
  if (!r.ok) throw new Error(r.error);
  return `cat('Case ${i + 1}\n')\nlocal({\n${P.rScript([d.a, d.b], r)}\n})`;
});
// Confirm that the downloaded check also detects a wrong displayed number.
const d = data[7], wrong = K.difference(d.a, d.b, d.tau);
wrong.diff += 1;
scripts.push(`caught <- tryCatch({ local({\n${P.rScript([d.a, d.b], wrong)}\n}); FALSE }, error = function(e) grepl('Page and R differ', conditionMessage(e)))\nstopifnot(caught)`);
scripts.push(`cat('PASS: ${cases.length} RMST R checks and a planted mismatch detected.\n')`);
fs.writeFileSync(path.resolve(process.argv[2] || '.repair-rmst-check.R'), scripts.join('\n\n'));
