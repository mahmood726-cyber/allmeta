// Main page RCS fit, not the separate parity utilities. Synthetic inputs only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { loadPage } = require('../../../../nma-dose-response-app/tests/p61_page.cjs');

const cases = [
  { id: 'three-knots-fixed', freeBaseline: false,
    dose: [0, 0, 2, 2, 5, 5], value: [0.1, -0.1, 0.7, 0.9, 1.4, 1.1],
    weight: [1, 3, 2, 5, 4, 2], knots: [0, 2, 5], predictDose: [0, 1, 2, 3, 5, 7] },
  { id: 'four-knots-fixed', freeBaseline: false,
    dose: [0, 1, 2, 3, 4, 5, 6, 8, 10], value: [0.05, 0.4, 0.65, 0.6, 1.0, 0.9, 0.7, 0.6, 0.45],
    weight: [3, 1, 4, 2, 6, 3, 2, 5, 1], knots: [0, 2, 5, 8], predictDose: [0, 0.5, 2, 4, 8, 10, 12] },
  { id: 'four-knots-free', freeBaseline: true,
    dose: [0, 1, 2, 3, 4, 5, 6, 8, 10], value: [-0.6, -0.1, 0.3, 0.5, 0.65, 0.6, 0.3, 0.1, -0.2],
    weight: [2, 4, 1, 3, 5, 2, 6, 1, 4], knots: [0, 2, 5, 8], predictDose: [0, 0.5, 2, 4, 8, 10, 12] }
];

// R reads these exact inputs; exporting them neither loads the page nor runs tests.
if (process.argv.includes('--inputs')) {
  process.stdout.write(JSON.stringify(cases));
} else {
  const reference = JSON.parse(fs.readFileSync(new URL('../../../../nma-dose-response-app/tests/fixtures/rcs-curve-reference.json', import.meta.url), 'utf8'));
  assert.deepEqual(reference.cases.map(c => c.input), cases, 'reference inputs must match the test');
  const TOL = 1e-6; // Absolute tolerance: deterministic weighted least squares.
  let pagePromise;
  for (const [index, input] of cases.entries()) {
    test(`main RCS curve vs R: ${input.id}`, async () => {
      const page = await (pagePromise ||= loadPage(fileURLToPath(new URL('../../../../nma-dose-response-app', import.meta.url))));
      assert.ok(page.loaded.includes('app.js'), 'load the actual page engine');
      const api = page.ctx.__p61;
      api.state.freeBaseline = input.freeBaseline;
      const points = input.dose.map((dose, i) => ({ dose, value: input.value[i], weight: input.weight[i] }));
      const fit = api.fitModel(points, 'rcs');
      assert.ok(fit, 'fit must exist');
      assert.equal(fit.model, 'rcs');
      assert.equal(fit.includeIntercept, input.freeBaseline);
      assert.deepEqual(Array.from(fit.knots), input.knots);
      const ref = reference.cases[index];
      assert.equal(fit.betas.length, ref.coefficients.length);
      let maxError = 0;
      const close = (label, actual, expected) => {
        const error = Math.abs(actual - expected);
        assert.ok(Number.isFinite(actual) && Number.isFinite(expected) && error <= TOL,
          `${input.id} ${label}: page=${actual}, R=${expected}, absError=${error}, tolerance=${TOL}`);
        maxError = Math.max(maxError, error);
      };
      // Negative control: a realistic coefficient-transcription error, applied only
      // to the returned value. Never write or mutate the production source.
      const coefficients = Array.from(fit.betas);
      if (process.env.NMA_RCS_PERTURB === '1' && index === 0) coefficients[0] += 0.01;
      coefficients.forEach((v, i) => close(`coefficient[${i}]`, v, ref.coefficients[i]));
      close('weighted SSE', fit.sse, ref.sse);
      input.predictDose.forEach((dose, i) => close(`prediction(${dose})`, api.predictModel(fit, dose), ref.predictions[i]));
      console.log(`${input.id}: max absolute error ${maxError}`);
    });
  }
}
