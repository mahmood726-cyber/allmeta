'use strict';
// Numbers below are R 4.6.2 / metafor 5.2.1 output (CI run of .github/workflows/validation-r-mv-gosh.yml) on the
// synthetic data in validation/r-mv-gosh/inputs.json. Run: node Pairwiseai/tests/r_parity_mv_hr.test.cjs
// BUNDLE=<path> runs it on another copy of the page (used to show the test fails on the pre-fix page).
const assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path');
const { ctx } = require('../../validation/r-mv-gosh/load.cjs');
const inp = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'validation', 'r-mv-gosh', 'inputs.json'), 'utf8'));
let bad = 0;
const near = (name, a, b, tol) => { const ok = Math.abs(a - b) <= tol; if (!ok) { bad++; console.log('FAIL', name, a, b); } else console.log('ok  ', name); };
// rma.mv(yi, V, mods = ~ 0 + outcome, random = ~ outcome | study, struct = "HCS", rho = .5, method = "REML"), V: within-study rho
const c = inp.multivariate[1];
const r = ctx.rma_mv_multivariate(c.yi, c.vi, c.study, c.outcome, { rho: c.rho, struct: 'CS' });
const R = [[0.228125298464399, 0.0627744186472953, 0], [0.36352094484126, 0.0908152783322209, 0.0552276125188762], [0.582817415412192, 0.0919888906185789, 0.0610886748008502]];
r.outcomeResults.forEach((o, i) => { near('mv estimate o' + i, o.estimate, R[i][0], 1e-5); near('mv se o' + i, o.se, R[i][1], 1e-5); near('mv tau2 o' + i, o.tau2, R[i][2], 1e-5); });
// HR 0.5 (95% CI 0.2-1.25): SE = (log hi - log lo) / (2 qnorm(.975)); R: ((log(1.25)-log(.2))/(2*qnorm(.975)))^2
const h = ctx.convertToEffectSizes([{ hr: 0.5, ci_lower: 0.2, ci_upper: 1.25 }], 'HR')[0];
near('HR vi', h.vi, 0.218559860851708, 1e-9);
if (bad) { console.log(bad + ' failed'); process.exit(1); } console.log('all passed');
