// Synthetic reviewer input; references from R 4.6.0 / metafor 5.2-1:
// yi <- c(-1,0,1,2); vi <- c(.01,.1,1,3)
// fit <- rma(yi,vi,method=m,control=list(threshold=1e-10,tol=1e-12)); coef(fit); leave1out(fit)$estimate
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.TC1_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../Truthcert1');
const app = fs.readFileSync(path.join(ROOT, 'app.min.js'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'TruthCert-PairwisePro-v1.0-production.html'), 'utf8');
const reference = {
  REML: { full: -0.076403506580, loo: [0.311070203769, 0.180631735548, -0.331490425943, -0.284061973026] },
  DL: { full: -0.113307903926, loo: [0.188421973998, 0.207938890267, -0.346234423101, -0.291358699129] },
  PM: { full: -0.071770025613, loo: [0.179590708664, 0.123522976516, -0.253097326590, -0.276232865749] },
};
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) <= 1e-6, `${actual} != ${expected}`);

function run(method, selected = method, omitTau2 = false) {
  const els = {}, plots = [], toasts = [];
  const c = vm.createContext({
    console, CONFIG: { REML_DAMPING: Number(app.match(/REML_DAMPING:([.\d]+)/)[1]) },
    sum: xs => xs.reduce((a, b) => a + b, 0),
    document: { getElementById: id => els[id] ??= { innerHTML: '' } },
    Plotly: { newPlot: (id, data) => plots.push({ id, data }) },
    sanitizeHTML: String, showToast: (...args) => toasts.push(args),
    AppState: { settings: { tau2Method: selected } },
  });
  c.window = c;
  vm.runInContext(fs.readFileSync(path.join(ROOT, '../shared/ma-core.js'), 'utf8'), c);
  vm.runInContext(app.slice(app.indexOf('function estimateTau2_DL('), app.indexOf('function estimateTau2_All(')), c);
  const yi = [-1, 0, 1, 2], vi = [0.01, 0.1, 1, 3];
  const tau2Result = c.estimateTau2(yi, vi, method);
  c.AppState.results = {
    studies: yi.map((y, i) => ({ name: 'ABCD'[i], yi: y, vi: vi[i] })),
    tau2Result, ...(!omitTau2 && { tau2: tau2Result.tau2 }),
  };
  const start = html.indexOf('window.runLeaveOneOutCorrected = function()');
  assert.ok(start >= 0);
  vm.runInContext(html.slice(start, html.indexOf('\n};', start) + 3), c);
  c.runLeaveOneOutCorrected();
  assert.deepEqual(toasts, [['Leave-one-out analysis complete', 'success']]);
  assert.equal(plots.length, 1);
  assert.equal(plots[0].id, 'looPlot');
  return { text: els.looResults.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), data: plots[0].data };
}

function check(method, selected, omitTau2) {
  const { text, data } = run(method, selected, omitTau2), expected = reference[method];
  near(data[1].x[0], expected.full);
  data[0].x.forEach((theta, i) => near(theta, expected.loo[i]));
  assert.equal(data[0].x.length, 4);
  assert.deepEqual(Array.from(data[0].y), ['A', 'B', 'C', 'D']);
  assert.ok(text.includes(`Full model: ${expected.full.toFixed(4)}`), text);
  const changes = expected.loo.map(theta => theta - expected.full);
  const influential = changes.findIndex(change => Math.abs(change) === Math.max(...changes.map(Math.abs)));
  assert.ok(text.includes(`Most influential: ${'ABCD'[influential]}`), text);
  expected.loo.forEach((theta, i) => {
    const change = changes[i];
    assert.ok(text.includes(`${'ABCD'[i]} ${theta.toFixed(4)}`), text);
    assert.ok(text.includes(`${change >= 0 ? '+' : ''}${change.toFixed(4)}`), text);
  });
}

for (const method of Object.keys(reference)) {
  test(`Advanced leave-one-out refits ${method} and matches R estimates and influential study`, () => check(method));
}
test('Advanced leave-one-out retains the fitted REML estimator after the selector changes to DL', () => check('REML', 'DL'));
test('Advanced leave-one-out recomputes a missing full tau2 with the fitted REML estimator', () => check('REML', 'DL', true));
