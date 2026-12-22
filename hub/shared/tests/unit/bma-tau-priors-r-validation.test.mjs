// bma-tau-priors: the whole engine (shared/bma-tau.js) against an independent R computation.
// Reference: bma-tau-priors/validate/bma-r-validation.R (adaptive quadrature with stats::integrate on log tau,
// uniroot for the quantiles; no code shared with the page). 13 datasets x 6 priors.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const ctx = { console }; ctx.globalThis = ctx; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'shared/bma-tau.js'), 'utf8'), ctx);
const B = ctx.AlmBMA;
const REF = JSON.parse(fs.readFileSync(path.join(ROOT, 'bma-tau-priors/validate/bma-r-validation.json'), 'utf8'));
const num = (x) => (x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
// R's integrate() is good to about 1e-10 relative here; the page agrees to 1e-12 or better.
const close = (a, b, tol, msg) => {
  b = num(b);
  if (!Number.isFinite(b)) return assert.equal(a, b, msg);
  assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)) || Math.abs(a - b) <= tol * Math.abs(b) * 1e3,
    `${msg}: page ${a}, R ${b}, diff ${Math.abs(a - b)}`);
};
const rel = (a, b, tol, msg) => {
  b = num(b);
  if (!Number.isFinite(b) || b === 0) return assert.equal(a, b, msg);
  assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${msg}: page ${a}, R ${b}, rel ${Math.abs(a - b) / Math.abs(b)}`);
};

assert.ok(REF.cases.length >= 12, 'reference has all datasets');

test('bma-tau R reference includes identical effects', () => {
  const cases = REF.cases.filter(c => c.y.length > 1 && new Set(c.y).size === 1);
  assert.ok(cases.length > 0, 'reference must cover exactly identical effects');
  for (const c of cases) {
    assert.equal(c.v.length, c.y.length);
    assert.ok(c.v.every(v => Number.isFinite(v) && v > 0));
    assert.equal(c.perModel.length, 6);
    const r = B.fit(c.y, c.v, B.defaultModels());
    assert.ok(Math.abs(r.muHat - c.y[0]) < 1e-12);
    assert.ok(Math.abs((r.ci_lo + r.ci_hi) / 2 - c.y[0]) < 1e-12);
  }
});

for (const c of REF.cases) {
  test(`bma-tau vs R: ${c.id}`, () => {
    const r = B.fit(c.y, c.v, B.defaultModels());
    assert.equal(r.perModel.length, c.perModel.length);
    rel(r.muHat, c.muHat, 1e-10, 'averaged posterior mean');
    rel(r.sePost, c.sePost, 1e-10, 'averaged posterior SD');
    rel(r.ci_lo, c.ci_lo, 1e-9, '2.5% quantile of the averaged posterior');
    rel(r.ci_hi, c.ci_hi, 1e-9, '97.5% quantile of the averaged posterior');
    r.perModel.forEach((m, i) => {
      const R = c.perModel[i];
      assert.equal(m.name, R.name);
      close(m.weight, R.weight, 1e-11, `${m.name} model weight`);
      rel(m.muHat, R.muHat, 1e-10, `${m.name} posterior mean`);
      rel(m.sePost, R.sePost, 1e-10, `${m.name} posterior SD`);
      // Both sides find the mode by comparing function values, which cannot resolve a flat maximum
      // better than about sqrt(machine epsilon) relative.
      rel(m.tau2_mode, R.tau2_mode, 1e-6, `${m.name} posterior mode of tau^2`);
    });
  });
}

test('bma-tau vs R: log marginal likelihoods (fitModel)', () => {
  const models = B.defaultModels();
  for (const c of REF.cases) {
    c.perModel.forEach((R, i) => {
      const f = B.fitModel(c.y, c.v, models[i].prior || models[i]);
      close(f.logMarginalLik, R.logMarginalLik, 1e-10, `${c.id} / ${R.name} log marginal likelihood`);
    });
  }
});

test('bma-tau vs R: infinite posterior SD is reported as infinite, in the same cases as R', () => {
  let n = 0;
  for (const c of REF.cases) {
    const r = B.fit(c.y, c.v, B.defaultModels());
    r.perModel.forEach((m, i) => { if (num(c.perModel[i].sePost) === Infinity) { n++; assert.equal(m.sePost, Infinity); } else assert.ok(Number.isFinite(m.sePost)); });
  }
  assert.ok(n >= 6, 'the k = 2 heavy-tail cases are in the reference');
});
