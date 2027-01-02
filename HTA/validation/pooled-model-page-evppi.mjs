// EVPPI of the pooled log effect from the page's own engine (HTA/src/engine/evppi.js), on the PSA draws stored in
// hub/shared/tests/unit/hta-pooled-model-r-validation.json. Used by pooled-model-real-packages.R to compare with voi::evppi.
//   node HTA/validation/pooled-model-page-evppi.mjs [wtp=30000]      -> JSON array, one value per PSA case (same order as the fixture)
import { readFileSync } from 'node:fs';
import { loadHTA, CORE } from '../../hub/shared/tests/unit/_hta_load.mjs';
const { EVPPICalculator } = loadHTA([...CORE, 'utils/mathUtils.js', 'engine/markov.js', 'engine/psa.js', 'engine/evppi.js'], ['EVPPICalculator']);
const fx = JSON.parse(readFileSync(new URL('../../hub/shared/tests/unit/hta-pooled-model-r-validation.json', import.meta.url), 'utf8'));
const wtp = Number(process.argv[2] || 30000);
const out = fx.psa.map(q => {
  if (!(q.draws.length > 0 && q.dC.length === q.draws.length && q.dQ.length === q.draws.length)) throw new Error('PSA case with inconsistent draw counts');
  const r = new EVPPICalculator({ bootstrapIterations: 2 }).calculate({ scatter: { incremental_costs: q.dC, incremental_qalys: q.dQ } }, ['logEffect'], wtp,
    { logEffect: q.draws.map(d => d.logEffect) });
  return { wtp, n: r.iterations, evppi: r.evppiPerPatient, rSquared: r.rSquared };
});
process.stdout.write(JSON.stringify(out));
