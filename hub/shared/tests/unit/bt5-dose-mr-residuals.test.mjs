// nma-dose-response-app, meta-regression Residuals button. The page's own app.js in the app's Node test harness.
// R: rstandard(lm(effect ~ covariate, weights = 1/se^2))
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
const Y = [0.10, 0.22, 0.15, 0.18, 0.12, 1.02, 1.10, 0.95, 2.40, 1.05, 0.05, 0.98];
const X = [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 1];
const D = [5, 80, 10, 40, 20, 60, 15, 30, 25, 50, 70, 35];
const S = [0.1, 0.12, 0.15, 0.1, 0.11, 0.13, 0.1, 0.14, 0.12, 0.1, 0.15, 0.12];

function residuals(header, row) {
  api.state.rawData = api.parseCSV([header, ...Y.map((_, i) => row(i).join(','))].join('\n'));
  api.state.mrDiagResult = null;
  el('runMRResiduals').click();
  return { r: api.state.mrDiagResult?.studentizedResiduals, text: el('mrDiagResult').textContent };
}

test('a 0/1 covariate: 0 is a value, not a missing one', () => {
  const { r, text } = residuals('study,treatment,dose,effect,se,covariate', i => [`S${i}`, 'A', D[i], Y[i], S[i], X[i]]);
  [-0.13858706381, 0.21487118957, 0.01935202315, 0.13323801494, -0.0626355585, -0.5519049309, -0.48716565981, -0.66588516235, 3.13113058815, -0.6566086089, -0.19070223049, -0.71425313588].forEach((v, i) => assert.ok(Math.abs(r[i] - v) < 1e-8, `study ${i}: ${r[i]}, R ${v}`));
  assert.match(text, /^1 residual outliers detected \(regression on covariate\)$/);
});

test('without a covariate: regression on dose', () => {
  const { r, text } = residuals('study,treatment,dose,effect,se', i => [`S${i}`, 'A', D[i], Y[i], S[i]]);
  [-1.258145645, -0.7080353422, -0.6710564345, -0.8779774553, -0.9494770305, 0.489104573, 0.6735744254, 0.2923937916, 2.390416196, 0.6663629429, -0.7037680946, 0.3975182990].forEach((v, i) => assert.ok(Math.abs(r[i] - v) < 1e-8, `study ${i}: ${r[i]}, R ${v}`));
  assert.match(text, /regression on dose/);
});

test('every study at one dose: no line can be fitted, so no verdict', () => {
  const { r, text } = residuals('study,treatment,dose,effect,se', i => [`S${i}`, 'A', 10, Y[i], S[i]]);
  assert.equal(r, undefined);
  assert.match(text, /^Not run: the dose has the same value in every study/);
});
