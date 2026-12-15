// P03 DTA: the Reitsma bivariate fit against (a) mada::reitsma and (b) the true REML / ML optimum.
// Reference: dta-sroc/validate/reitsma-exact.R (.json). The optimum is found in R from the exact matrix-form
// gradient (gradient norm ~1e-13). mada stops its optimiser at reltol = sqrt(machine epsilon), so mada itself
// sits up to 2e-6 (means) and 5e-5 (between-study covariance) from the optimum; the page must be no further.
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

assert.equal(REF.cases.length, 6);

for (const [file, E] of Object.entries(ENGINES)) for (const c of REF.cases) for (const method of ['reml', 'ml']) {
  test(`${file} ${method.toUpperCase()} ${c.id}: at the optimum to within mada's own distance from it`, () => {
    const rows = c.TP.map((tp, i) => ({ TP: tp, FN: c.FN[i], FP: c.FP[i], TN: c.TN[i], tp, fn: c.FN[i], fp: c.FP[i], tn: c.TN[i] }));
    const r = E.fit(rows, { method }), X = c[method].exact, M = c[method].mada;
    assert.ok(X.gradNorm < 1e-10, 'reference is a stationary point');
    const psi = [r.Psi[0][0], r.Psi[1][1], r.Psi[0][1]];
    const se = [Math.sqrt(r.vcov[0][0]), Math.sqrt(r.vcov[1][1])];
    // against the optimum
    assert.ok(maxd(r.coef, X.mu) <= 2e-6, `means vs optimum: ${maxd(r.coef, X.mu)}`);
    assert.ok(maxd(se, X.se) <= 2e-5, `SEs vs optimum: ${maxd(se, X.se)}`);
    assert.ok(maxd(psi, X.psi) <= 6e-5, `between-study covariance vs optimum: ${maxd(psi, X.psi)}`);
    assert.ok(Math.abs(r.sens - expit(X.mu[0])) <= 5e-7 && Math.abs(r.spec - (1 - expit(X.mu[1]))) <= 5e-7, 'summary sensitivity and specificity vs optimum');
    // no further from the optimum than mada is (small slack for rounding)
    assert.ok(maxd(r.coef, X.mu) <= maxd(M.mu, X.mu) + 2e-9, `page ${maxd(r.coef, X.mu)} vs mada ${maxd(M.mu, X.mu)} from the optimum (means)`);
    assert.ok(maxd(psi, X.psi) <= maxd(M.psi, X.psi) + 4e-8, `page ${maxd(psi, X.psi)} vs mada ${maxd(M.psi, X.psi)} from the optimum (covariance)`);
    // against mada
    assert.ok(maxd(r.coef, M.mu) <= 2e-6 && maxd(psi, M.psi) <= 6e-5, 'page vs mada');
    if (file === 'shared/dta-bivariate.js') assert.ok(maxd(r.coef, M.mu) <= 1e-8 && maxd(psi, M.psi) <= 1e-7, `shared engine reproduces mada's stopping point: ${maxd(r.coef, M.mu)}, ${maxd(psi, M.psi)}`);
  });
}
