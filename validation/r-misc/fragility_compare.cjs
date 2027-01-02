'use strict';
// Pairwise AI bundle fragilityIndex (meta-analytic) vs an independent metafor implementation (fragility_r.json).
const fs = require('node:fs'), path = require('node:path');
globalThis.__core = require(path.join(__dirname, '..', '..', 'shared', 'ma-core.js'));   // the page loads shared/ma-core.js before the engine
const P = require('./page_load.cjs');
const PRE = `const AlmMaCore=globalThis.__core; const AppState={settings:{dataType:'binary',effectMeasure:'OR',continuityCorrection:'constant'}};
const CONFIG={CONTINUITY_CORRECTION:0.5}; const AlmTail={pnormUpper:(z)=>0.5*erfc(z/Math.SQRT2)};
function erfc(x){const z=Math.abs(x),t=1/(1+0.5*z);const r=t*Math.exp(-z*z-1.26551223+t*(1.00002368+t*(0.37409196+t*(0.09678418+t*(-0.18628806+t*(0.27886807+t*(-1.13520398+t*(1.48851587+t*(-0.82215223+t*0.17087277)))))))));return x>=0?r:2-r;}`;
const NAMES = ['fragilityIndex', 'sum', 'convertToEffectSizes', 'getContinuityCorrection', 'pairwiseNonZeroOR', 'calculateLogOR', 'calculateLogRR', 'calculateRD',
  'estimateTau2_REML', 'estimateTau2_REML_local', 'estimateTau2_DL', 'pairwiseDLCoefficient', 'resolveGenQWeights', 'calculatePooledEstimate'];
const m = P.load(NAMES, ['fragilityIndex'], PRE);
const R = JSON.parse(fs.readFileSync(path.join(__dirname, 'fragility_r.json'), 'utf8'));
console.log('metafor', R.version, 'Fragility Index is an integer: exact match required');
R.cases.forEach((c, i) => {
  const st = c.et.map((_, j) => ({ events_t: c.et[j], n_t: c.nt[j], events_c: c.ec[j], n_c: c.nc[j] }));
  let out; try { out = m.fragilityIndex(st, { p_value: c.p0 }); } catch (e) { out = { available: false, reason: 'THROWS ' + e.message }; }
  const fi = out.available ? out.fragility_index : NaN;
  P.check('Fragility', `synthetic ${i + 1} (k=${st.length}, R p before ${c.p_before}, at FI ${c.p_at_fi})`, fi, c.fi, 0, out.available ? '' : out.reason);
});
process.exit(P.report('Fragility') ? 1 : 0);
