import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { models, rTolerance } from '../fixtures/hfpef/fixture.mjs';

const require = createRequire(import.meta.url);
require('../../../../shared/stats-qt.js');
const { pool } = require('../../../../shared/ma-core.js');
const tail = require('../../../../shared/upper-tail.js');

for (const model of models) {
  test(`HFpEF shared pool matches both R references for ${model.id}`, () => {
    const fit = pool(model.studies.map(row => row.effect), model.studies.map(row => row.se ** 2), {
      method: model.method,
      knha: model.inference !== 'z',
      knhaFloor: model.inference === 'adhoc',
      level: 0.95,
    });
    assert.equal(fit.method, model.method);
    assert.equal(fit.knha, model.inference !== 'z');
    assert.equal(fit.k, model.studies.length);
    const df = fit.k - 1;
    const stat = fit.mu / fit.se;
    const actual = {
      tau2: fit.tau2, mu: fit.mu, se: fit.se, lower: fit.ciLo, upper: fit.ciHi, stat,
      p: fit.knha ? tail.p2t(stat, df) : tail.p2norm(stat),
      Q: fit.Q, p_Q: tail.pchisqUpper(fit.Q, df),
      I2_Q: Math.max(0, 100 * (fit.Q - df) / fit.Q), I2_model: fit.I2,
    };

    assert.deepEqual(model.references.map(row => row.engine), ['base_R', 'metafor']);
    for (const reference of model.references) {
      for (const [metric, value] of Object.entries(actual)) {
        const target = Number(reference[metric]);
        assert.ok(Math.abs(value - target) <= rTolerance(metric, target),
          `${reference.engine}/${metric}: Ahmad Meta ${value}, R ${target}`);
      }
    }
  });
}
