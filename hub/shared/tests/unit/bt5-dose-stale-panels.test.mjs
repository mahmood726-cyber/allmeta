// nma-dose-response-app: P-curve, fail-safe N, Galbraith, meta-regression residuals and the sensitivity line kept the
// previous data's result, on the page and in the exports, after new data were loaded.
// Runs the page's own app.js in the app's Node test harness.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const file = rel => fileURLToPath(new URL(`../../../../nma-dose-response-app/${rel}`, import.meta.url));
const { load } = createRequire(import.meta.url)(file('tests/limitations-helper.cjs'));
const page = await load(readFileSync(file('app.js'), 'utf8').replace(/\r\n/g, '\n'));
const api = page.ctx.__p61;
const el = id => page.document.getElementById(id);
const csv = z => 'study,treatment,dose,effect,se\n' + z.map((v, i) => `S${i},DrugA,${10 + i},${v},1`).join('\n');
const BUTTONS = { runPCurve: 'pcurveResult', runOrwin: 'failsafeResult', runRadialPlot: 'radialResult', runMRResiduals: 'mrDiagResult', runLeaveOneOut: 'sensitivityResult' };

function loadAndRun(z) {
  el('csvInput').value = csv(z);
  el('parseCsv').click();
  const hints = Object.values(BUTTONS).map(id => el(id).textContent);
  Object.keys(BUTTONS).forEach(id => el(id).click());
  Object.values(BUTTONS).forEach((id, i) => assert.notEqual(el(id).textContent, hints[i], `${id} shows a result`));
  return hints;
}

for (const [name, next] of [['new data', csv([0.1, 0.2, -0.3, 0.4, 0.1])], ['a refused file', 'a,b\n1,2']]) {
  test(`${name}: no result of the data before stays on the page or in the exports`, () => {
    const hints = loadAndRun([4, 5, 3.5, 4.2, 6, 0.1]);
    el('csvInput').value = next;
    el('parseCsv').click();
    assert.deepEqual(Object.values(BUTTONS).map(id => el(id).textContent), hints);
    for (const key of ['pcurveResult', 'failsafeResult', 'radialResult', 'mrDiagResult']) assert.equal(api.state[key], null, key);
  });
}

test('the same data keep their results when the tau-squared estimator changes', () => {
  loadAndRun([4, 5, 3.5, 4.2, 6, 0.1]);
  const shown = el('pcurveResult').textContent;
  el('tau2Estimator').value = 'DL';
  el('tau2Estimator')._listeners.change.forEach(fn => fn({}));
  assert.equal(el('pcurveResult').textContent, shown);
});
