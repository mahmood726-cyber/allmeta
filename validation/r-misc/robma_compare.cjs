'use strict';
// Page RoBMA-PSMA engine (shared/robma-psma.js) vs RoBMA 5.0.0 bridge-sampled per-model log marginal likelihoods (robma_r.json).
// Tolerance per model: 3 x Monte Carlo SE of the R value (SE of the mean of the seeded refits) + the page's own quadrature error estimate.
const fs = require('node:fs'), path = require('node:path');
const E = require(path.join(__dirname, '..', '..', 'shared', 'robma-psma.js'));
const P = require('./page_load.cjs');
const args = process.argv.slice(2), FLAG = args.includes('--flag'), files = args.filter((a) => !a.startsWith('--'));
const R = JSON.parse(fs.readFileSync(files[0] || path.join(__dirname, 'robma_r.json'), 'utf8'));
// Stage 2 (optional second file): models whose stage-1 difference exceeded 3 x MCSE are refitted with more refits and more draws;
// the refit replaces the stage-1 R value for those models. Both stages are printed.
const refit = {}; if (files[1] && fs.existsSync(files[1])) { const X = JSON.parse(fs.readFileSync(files[1], 'utf8')); (X.models || []).filter(Boolean).forEach((m) => { refit[m.index] = m; });
  console.log(`stage 2 refits: ${X.reps} fits per model, ${X.chains} chains, ${X.sample} draws after ${X.burnin} burn-in, seed0 ${X.seed0}, models ${Object.keys(refit).join(',')}`); }
const num = (x) => (x === 'NA' || x === null ? NaN : +x);
console.log(`RoBMA ${R.robma}: dataset ${R.dataset}, k=${R.yi.length}, ${R.reps} independent fits per model, ${R.chains} chains, ${R.sample} draws after ${R.burnin} burn-in, seed0 ${R.seed0}; bridge sampling`);
const page = E.psma(R.yi, R.sei, {});
const tag = (m) => `e${m.effect}h${m.hetero}:${m.bias}`;
let worst = 0;
const flagged = [];
page.models.forEach((pm, j) => {
  const rm = R.models[j], rf = refit[rm.index];
  const rbias = /^[0-9]+$/.test(rm.bias) ? E.WEIGHT_FUNCTIONS[+rm.bias - 1].id : rm.bias;   // robma_r.R numbers the six weight functions in page order
  if (rm.effect !== pm.effect || rm.hetero !== pm.hetero || rbias !== pm.bias) throw new Error('model order differs at ' + j + ': ' + tag(pm) + ' vs ' + rbias);
  const stat = (m) => { const v = [].concat(m.logml).map(num).filter((x) => isFinite(x)); const mean = v.reduce((a, b) => a + b, 0) / v.length;
    const sd = v.length > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (v.length - 1)) : NaN; return { v, mean, sd, se: v.length > 1 ? sd / Math.sqrt(v.length) : NaN }; };
  const s1 = stat(rm), t1 = Math.max(3 * (isFinite(s1.se) ? s1.se : 0) + (pm.err || 0), 1e-6);
  if (s1.v.length && Math.abs(pm.logML - s1.mean) > t1) {
    flagged.push(`${pm.effect},${pm.hetero},${/^[0-9]+$/.test(rm.bias) ? rm.bias : rbias === 'none' || rbias === 'PET' || rbias === 'PEESE' ? rbias : E.WEIGHT_FUNCTIONS.findIndex((w) => w.id === rbias) + 1}`);
    if (rf) console.log(`STAGE1 ${tag(pm)}: page ${pm.logML.toFixed(6)} vs R ${s1.mean.toFixed(6)} (MCSE ${s1.se.toFixed(5)}, ${s1.v.length} fits): outside 3 x MCSE, refitted in stage 2`);
  }
  if (FLAG) return;
  const v = (rf ? stat(rf) : s1).v;
  if (!v.length) { P.rows.push({ panel: 'PSMA logML', what: tag(pm), page: pm.logML, ref: NaN, diff: NaN, tol: NaN, ok: false, note: 'RoBMA produced no value: ' + (rm.messages || []).join(' | ') }); return; }
  const sx = rf ? stat(rf) : s1, mean = sx.mean, sd = sx.sd, se = sx.se;
  const tol = Math.max(3 * (isFinite(se) ? se : 0) + (pm.err || 0), 1e-6);
  const d = Math.abs(pm.logML - mean); worst = Math.max(worst, d / tol);
  P.check('PSMA logML ' + R.dataset, tag(pm) + (rf ? ' (stage-2 refit)' : ''), pm.logML, mean, tol, `R mean of ${v.length} (sd ${sd.toFixed(5)}, MCSE ${se.toFixed(5)}); page quadrature err ${(pm.err || 0).toExponential(1)}; diff/tol ${(d / tol).toFixed(2)}`);
});
if (FLAG) { console.log(flagged.join(';')); process.exit(0); }
const bad = P.report('PSMA logML');
console.log('largest |diff| / tolerance:', worst.toFixed(2));
process.exit(bad ? 1 : 0);
