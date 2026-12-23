// HTA Pro EVPPI against R (hta-evppi-r-validation.R -> hta-evppi-r-validation.json).
// The fixture's whitespace is stripped after generation; numbers are unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE, readFixture } from './_hta_load.mjs';

const { EVPPICalculator } = loadHTA([...CORE, 'utils/mathUtils.js', 'engine/markov.js', 'engine/psa.js', 'engine/evppi.js'], ['EVPPICalculator']);
const fx = readFixture('hta-evppi-r-validation.json');
const model = fx.cases.filter(c => c.kind === 'model'), exact = fx.cases.filter(c => c.kind === 'exact');
const evppi = (c, set, params) => new EVPPICalculator({ bootstrapIterations: 2 })
  .calculate({ scatter: { incremental_costs: c.dC, incremental_qalys: c.dE } }, set, c.wtp, params).evppiPerPatient;
const scaleOf = c => Math.max(...c.dC.map((v, i) => Math.abs(c.wtp * c.dE[i] - v)));

test('EVPPI for one, two and three parameters equals the lm() spline regression in R', () => {
  let max = 0, n = 0;
  for (const c of model) c.sets.forEach((set, i) => {
    const d = Math.abs(evppi(c, set, c.params) - Math.max(0, c.evppi[i])) / scaleOf(c); max = Math.max(max, d); n++;
    assert.ok(d <= 1e-8, `${c.id} ${set.join('+')}: page ${evppi(c, set, c.params)}, R ${c.evppi[i]}`);
  });
  assert.equal(n, 84);
  console.log('EVPPI vs lm():', n, 'values, max |diff| / max|NMB|', max);
});

test('EVPPI does not depend on the units of the parameters (percent, thousands, shifted)', () => {
  let max = 0;
  for (const c of model) {
    const resc = { p: c.params.p.map(v => 100 * v), rr: c.params.rr.map(v => v * 1000 - 400), c: c.params.c.map(v => v / 1e6), u: c.params.u.map(v => (v - 0.15) * 1e4) };
    c.sets.forEach((set, i) => {
      const d = Math.abs(evppi(c, set, resc) - Math.max(0, c.evppi[i])) / scaleOf(c); max = Math.max(max, d);
      assert.ok(d <= 1e-8, `${c.id} ${set.join('+')} rescaled: page ${evppi(c, set, resc)}, R ${c.evppi[i]}`);
    });
  }
  console.log('rescaled parameters: max |diff| / max|NMB|', max);
});

test('linear-normal model: estimate equals R and lies within Monte Carlo error of the closed-form EVPPI', () => {
  for (const c of exact) {
    const e = evppi(c, ['t1'], c.params);
    assert.ok(Math.abs(e - c.evppi[0]) <= 1e-8 * scaleOf(c), `${c.id}: page ${e}, R ${c.evppi[0]}`);
    assert.ok(Math.abs(e - c.exact) <= 4 * c.mcse, `${c.id}: page ${e}, exact ${c.exact}, MC s.e. ${c.mcse}`);
  }
});
