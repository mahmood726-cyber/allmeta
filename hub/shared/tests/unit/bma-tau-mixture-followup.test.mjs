// R generator: bma-tau-priors/validate/mixture-followup.R (direct tau integration).
// Run normally with node --test; --fail-first replaces posterior weights with
// equal weights in an in-memory engine copy, never in a production file.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), 'utf8');
const html = read('bma-tau-priors/index.html');
assert.match(html, /<script src="\.\.\/shared\/bma-tau\.js"><\/script>/);
const reference = JSON.parse(read('bma-tau-priors/validate/mixture-followup.json'));
const cases = [
  { id: 'dominant-precision', y: [0, 0.65, -0.25, 0.30], v: [0.0004, 0.04, 0.09, 0.025] },
  { id: 'two-study-unequal-precision', y: [-0.75, 0.55], v: [0.015, 0.12] },
  { id: 'symmetric-null', y: [-0.4, 0, 0.4], v: [0.04, 0.04, 0.04] },
];
assert.equal(reference.cases.length, cases.length);
let source = read('shared/bma-tau.js');
if (process.argv.includes('--fail-first')) {
  const correct = 'var weights = unnorm.map(function (u) { return u / sumW; });';
  assert.equal(source.split(correct).length, 2, 'mutation must match exactly once');
  source = source.replace(correct, 'var weights = unnorm.map(function () { return 1 / unnorm.length; });');
}
const context = vm.createContext({});
vm.runInContext(source, context, { filename: 'shared/bma-tau.js' });
const B = context.AlmBMA;
const tolerance = 1e-6; // Absolute tolerance for these deterministic, moderate-scale outputs.
const near = (actual, expected, label) => {
  assert.ok(Number.isFinite(actual) && Number.isFinite(expected), `${label}: must be finite`);
  const error = Math.abs(actual - expected);
  assert.ok(error <= tolerance, `${label}: page=${actual}, R=${expected}, abs_diff=${error}, tolerance=${tolerance}`);
  return error;
};
for (const input of cases) {
  test(`BMA mixture vs R: ${input.id}`, (t) => {
    const saved = reference.cases.find((c) => c.id === input.id);
    assert.ok(saved, 'case is present in R reference');
    assert.deepEqual({ id: saved.id, y: saved.y, v: saved.v }, input, 'same explicit synthetic inputs');
    const fit = B.fit(input.y, input.v, B.defaultModels());
    assert.equal(fit.ok, true);
    assert.deepEqual(Array.from(fit.perModel, (m) => m.name), reference.model_names);
    assert.equal(saved.weights.length, fit.perModel.length);
    const errors = fit.perModel.map((m, i) => near(m.weight, saved.weights[i], `${m.name} weight`));
    errors.push(near(fit.ci_lo, saved.ci_lo, 'mixture 2.5% quantile'));
    errors.push(near(fit.ci_hi, saved.ci_hi, 'mixture 97.5% quantile'));
    t.diagnostic(`8 comparisons; maximum absolute difference=${Math.max(...errors)}; ${reference.R}`);
  });
}
