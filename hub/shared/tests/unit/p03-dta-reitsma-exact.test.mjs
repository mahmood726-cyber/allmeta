// P03 DTA: the Reitsma bivariate fit against (a) mada::reitsma and (b) the true REML / ML optimum.
// Reference: dta-sroc/validate/reitsma-exact.R (.json). The optimum is found in R from the exact matrix-form
// gradient (gradient norm ~1e-13). mada stops its optimiser at reltol = sqrt(machine epsilon), so mada itself
// differs from that reference. Check absolute tolerances, not a ranking against mada's error.
// Scope and bounds: dta-sroc/validate/README.md, "Exact-reference checks".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const REF = JSON.parse(fs.readFileSync(path.join(ROOT, 'dta-sroc/validate/reitsma-exact.json'), 'utf8'));
function load(file, name) {
  const ctx = { console }; ctx.globalThis = ctx; ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), ctx);
  return ctx[name];
}
const ENGINES = { 'shared/dta-bivariate.js': load('shared/dta-bivariate.js', 'AlmDTABivariate'), 'dta-sroc/plus-bivariate.js': load('dta-sroc/plus-bivariate.js', 'AlmDTAPlusBivariate') };
const maxd = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
const expit = (x) => 1 / (1 + Math.exp(-x));
const LIMITS = {
  'Both engines vs R optimum: means': 2e-6,
  'Both engines vs R optimum: SEs': 6e-6,
  'Both engines vs R optimum: covariance': 5e-5,
  'Both engines vs R optimum: sensitivity/specificity': 2e-7,
  'Both engines vs mada: means': 2e-6,
  'Both engines vs mada: covariance': 5e-5,
  'Shared engine vs mada: means': 2e-9,
  'Shared engine vs mada: covariance': 4e-8,
};

test('P03 exact-reference documentation states the enforced bounds and limited scope', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'dta-sroc/validate/README.md'), 'utf8');
  const section = doc.split('## Exact-reference checks')[1];
  assert.ok(section, 'document the exact-reference precision contract');
  assert.match(section, /intercept-only fits with default continuity correction/);
  assert.match(section, /does not establish accuracy for boundary fits or meta-regression/);
  assert.match(section, /neither engine is guaranteed to be closer to the optimum than mada/);
  for (const [quantity, limit] of Object.entries(LIMITS)) {
    const row = section.split('\n').find(line => line.startsWith(`| ${quantity} |`));
    assert.ok(row, `missing documented bound: ${quantity}`);
    assert.equal(Number(row.split('|')[2].trim()), limit, quantity);
  }
});

assert.equal(REF.cases.length, 6);

for (const [file, E] of Object.entries(ENGINES)) for (const c of REF.cases) for (const method of ['reml', 'ml']) {
  test(`${file} ${method.toUpperCase()} ${c.id}: within documented absolute tolerances`, () => {
    const rows = c.TP.map((tp, i) => ({ TP: tp, FN: c.FN[i], FP: c.FP[i], TN: c.TN[i], tp, fn: c.FN[i], fp: c.FP[i], tn: c.TN[i] }));
    const r = E.fit(rows, { method }), X = c[method].exact, M = c[method].mada;
    assert.ok(X.gradNorm < 1e-10, 'reference is a stationary point');
    const psi = [r.Psi[0][0], r.Psi[1][1], r.Psi[0][1]];
    const se = [Math.sqrt(r.vcov[0][0]), Math.sqrt(r.vcov[1][1])];
    // against the optimum
    assert.ok(maxd(r.coef, X.mu) <= LIMITS['Both engines vs R optimum: means'], `means vs optimum: ${maxd(r.coef, X.mu)}`);
    assert.ok(maxd(se, X.se) <= LIMITS['Both engines vs R optimum: SEs'], `SEs vs optimum: ${maxd(se, X.se)}`);
    assert.ok(maxd(psi, X.psi) <= LIMITS['Both engines vs R optimum: covariance'], `between-study covariance vs optimum: ${maxd(psi, X.psi)}`);
    assert.ok(maxd([r.sens, r.spec], [expit(X.mu[0]), 1 - expit(X.mu[1])]) <= LIMITS['Both engines vs R optimum: sensitivity/specificity'], 'summary sensitivity and specificity vs optimum');
    // against mada
    assert.ok(maxd(r.coef, M.mu) <= LIMITS['Both engines vs mada: means'] && maxd(psi, M.psi) <= LIMITS['Both engines vs mada: covariance'], 'page vs mada');
    if (file === 'shared/dta-bivariate.js') assert.ok(maxd(r.coef, M.mu) <= LIMITS['Shared engine vs mada: means'] && maxd(psi, M.psi) <= LIMITS['Shared engine vs mada: covariance'], `shared engine vs mada: ${maxd(r.coef, M.mu)}, ${maxd(psi, M.psi)}`);
  });
}
