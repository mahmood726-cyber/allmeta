'use strict';
// Pairwiseai bundle calculateEVPI / calculateEVPPI vs voi and an independent linear-metamodel EVPPI (evppi_r.json).
const fs = require('node:fs'), path = require('node:path');
const P = require('./page_load.cjs');
const m = P.load(['calculateEVPI', 'calculateEVPPI'], ['calculateEVPI', 'calculateEVPPI']);
const R = JSON.parse(fs.readFileSync(path.join(__dirname, 'evppi_r.json'), 'utf8'));
const num = (x) => (x === 'NA' ? NaN : +x);
console.log('voi', R.version);
const TOL = 1e-6;
for (const [nm, s] of Object.entries(R.sets)) {
  const raw = s.theta1.map((_, i) => ({ parameters: { th1: s.theta1[i], th2: s.theta2[i] }, outputs: { effect: s.effect[i], cost: s.cost[i] } }));
  const psa = { rawResults: raw };
  P.check('EVPI', nm + ' vs voi::evpi', m.calculateEVPI(psa, s.lambda).evpiPerPatient, num(s.evpi_voi), TOL, 'NB in currency units; 1e-6 absolute');
  for (const p of ['th1', 'th2']) {
    const v = m.calculateEVPPI(psa, p, s.lambda).evppiPerPatient;
    P.check('EVPPI', `${nm} ${p} vs linear-metamodel EVPPI (independent R)`, v, num(s['evppi_lm_' + p]), TOL, 'mean(max(fitted,0)) - max(mean(fitted),0)');
    const vv = num(s['evppi_voi_' + p]);
    if (nm.startsWith('linear')) P.check('EVPPI', `${nm} ${p} vs voi::evppi (gam)`, v, vv, 1e-3, 'exactly linear NB: GAM reproduces the line; 1e-3 absolute on a scale of thousands');
    else console.log(`INFO ${nm} ${p} voi gam EVPPI ${vv} (smooth vs linear metamodel, not scored); page ${v}`);
  }
}
process.exit(P.report('EVPI/EVPPI') ? 1 : 0);
