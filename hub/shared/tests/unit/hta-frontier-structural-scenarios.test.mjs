// HTA frontierMeta.js StructuralUncertainty: scenarios must not leak into one another, and the
// information-criterion weights are exp(-delta / 2) normalised.
// Weight reference (R): w <- exp(-0.5 * (c(100, 102, 110) - 100)); w / sum(w)
//   0.727475157 0.267623154 0.004901689
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));

const makeModel = () => ({
  parameters: { cost: 10000, qaly: 0.5, wtp: 30000 },
  run() { const p = this.parameters; return { icer: p.cost / p.qaly, inmb: p.qaly * p.wtp - p.cost, increQALY: p.qaly, increCost: p.cost }; }
});

test('scenarioAnalysis: each scenario starts from the base case and the base model is left unchanged', () => {
  const base = makeModel();
  const r = new F.StructuralUncertainty().scenarioAnalysis(base, [
    { name: 'dear', description: '', modifications: { cost: 20000 } },
    { name: 'better', description: '', modifications: { qaly: 1 } }
  ]);
  assert.deepEqual(base.parameters, { cost: 10000, qaly: 0.5, wtp: 30000 });
  assert.equal(r.baseCase.icer, 20000);
  assert.equal(r.scenarios[0].icer, 40000);
  // the second scenario changes only the QALY gain: 10000 / 1, not 20000 / 1
  assert.equal(r.scenarios[1].icer, 10000);
  assert.equal(r.scenarios[1].inmb, 20000);
  assert.deepEqual(r.structuralSensitivity.scenariosThatChangesDecision, ['dear']);
});

test('modelAveraging: BIC and AIC weights match R', () => {
  const mk = (ic, inmb) => ({ name: `m${ic}`, bic: ic, aic: ic, run: () => ({ icer: 1, inmb }) });
  const models = [mk(100, 500), mk(102, -200), mk(110, -900)];
  const R = [0.727475157, 0.267623154, 0.004901689];
  for (const weightingMethod of ['bic', 'aic']) {
    const r = new F.StructuralUncertainty().modelAveraging(models, { weightingMethod });
    r.weights.forEach((w, i) => assert.ok(Math.abs(w - R[i]) < 5e-10, `${weightingMethod} weight ${i}: ${w}`));
    assert.ok(Math.abs(r.averagedINMB - (R[0] * 500 - R[1] * 200 - R[2] * 900)) < 1e-6);
    assert.ok(Math.abs(r.decisionUncertainty.probabilityCostEffective - R[0]) < 5e-10);
  }
});
