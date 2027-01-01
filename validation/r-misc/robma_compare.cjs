'use strict';
// Page RoBMA-PSMA engine (shared/robma-psma.js) vs RoBMA 5.0.0 bridge-sampled per-model log marginal likelihoods (robma_r.json).
// Tolerance per model: 3 x Monte Carlo SE of the R value (SE of the mean of the seeded refits) + the page's own quadrature error estimate.
const fs = require('node:fs'), path = require('node:path');
const E = require(path.join(__dirname, '..', '..', 'shared', 'robma-psma.js'));
const P = require('./page_load.cjs');
const R = JSON.parse(fs.readFileSync(process.argv[2] || path.join(__dirname, 'robma_r.json'), 'utf8'));
const num = (x) => (x === 'NA' || x === null ? NaN : +x);
console.log(`RoBMA ${R.robma}: dataset ${R.dataset}, k=${R.yi.length}, ${R.reps} independent fits per model, ${R.chains} chains, ${R.sample} draws after ${R.burnin} burn-in, seed0 ${R.seed0}; bridge sampling`);
const page = E.psma(R.yi, R.sei, {});
const tag = (m) => `e${m.effect}h${m.hetero}:${m.bias}`;
let worst = 0;
page.models.forEach((pm, j) => {
  const rm = R.models[j];
  const rbias = /^[0-9]+$/.test(rm.bias) ? E.WEIGHT_FUNCTIONS[+rm.bias - 1].id : rm.bias;   // robma_r.R numbers the six weight functions in page order
  if (rm.effect !== pm.effect || rm.hetero !== pm.hetero || rbias !== pm.bias) throw new Error('model order differs at ' + j + ': ' + tag(pm) + ' vs ' + rbias);
  const v = [].concat(rm.logml).map(num).filter((x) => isFinite(x));
  if (!v.length) { P.rows.push({ panel: 'PSMA logML', what: tag(pm), page: pm.logML, ref: NaN, diff: NaN, tol: NaN, ok: false, note: 'RoBMA produced no value: ' + (rm.messages || []).join(' | ') }); return; }
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  const sd = v.length > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (v.length - 1)) : NaN;
  const se = v.length > 1 ? sd / Math.sqrt(v.length) : NaN;
  const tol = Math.max(3 * (isFinite(se) ? se : 0) + (pm.err || 0), 1e-6);
  const d = Math.abs(pm.logML - mean); worst = Math.max(worst, d / tol);
  P.check('PSMA logML ' + R.dataset, tag(pm), pm.logML, mean, tol, `R mean of ${v.length} (sd ${sd.toFixed(5)}, MCSE ${se.toFixed(5)}); page quadrature err ${(pm.err || 0).toExponential(1)}; diff/tol ${(d / tol).toFixed(2)}`);
});
const bad = P.report('PSMA logML');
console.log('largest |diff| / tolerance:', worst.toFixed(2));
process.exit(bad ? 1 : 0);
