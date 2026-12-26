// bma-tau-priors (shared/bma-tau.js): the posterior SD of the pooled effect must not change when
// every study estimate is shifted by the same constant. It was computed as E[mu^2] - E[mu]^2, which
// loses every digit once |effect| / SE passes about 1e7 (effects near 1e8 with SE 1 gave SD 0, 4, 2.45...
// for the six default priors; the true values are 0.64 to 1.72). The 95% CrI was not affected (it is
// read from the mixture of conditional normals), so the SD and the interval contradicted each other.
// Found while testing the page against the brms numeric-helper fault classes (variance by raw moments).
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

const base = [1, -1, 0], vi = [1, 1, 1];
// Independent quadrature (Python, trapezoid on log tau, 80,001 nodes) for y = (1, -1, 0), SE 1.
const REF = { 'halfNormal(0.5)': 0.63966218, 'halfNormal(1.0)': 0.75567819, 'halfCauchy(0.5)': 0.7826288, 'halfCauchy(1.0)': 0.93812982, 'uniform(5)': 1.2663995 };

for (const shift of [0, 1e3, 1e6, 1e8, -1e8, 1e10]) {
  test(`per-prior posterior SD is the same after shifting every effect by ${shift}`, () => {
    const yi = base.map((y) => y + shift);
    for (const m of B.defaultModels()) {
      const at0 = B.fitModel(base, vi, m.prior), f = B.fitModel(yi, vi, m.prior);
      assert.ok(f.ok && at0.ok, m.name);
      assert.ok(Math.abs(f.sePost - at0.sePost) <= 1e-6 * at0.sePost, `${m.name}: SD ${f.sePost} after the shift, ${at0.sePost} before`);
      assert.ok(Math.abs((f.muHat - shift) - at0.muHat) <= 1e-6, `${m.name}: mean ${f.muHat}`);
      if (REF[m.name]) assert.ok(Math.abs(f.sePost - REF[m.name]) <= 2e-5 * REF[m.name], `${m.name}: SD ${f.sePost}, quadrature ${REF[m.name]}`);
    }
  });
  test(`model-averaged SD and CrI are the same after shifting every effect by ${shift}`, () => {
    const yi = base.map((y) => y + shift);
    const at0 = B.fit(base, vi, B.defaultModels()), f = B.fit(yi, vi, B.defaultModels());
    assert.ok(Math.abs(f.sePost - at0.sePost) <= 1e-6 * at0.sePost, `SD ${f.sePost} after the shift, ${at0.sePost} before`);
    assert.ok(Math.abs((f.ci_hi - f.ci_lo) - (at0.ci_hi - at0.ci_lo)) <= 1e-5 * (at0.ci_hi - at0.ci_lo), 'CrI width');
    // an SD of 0 beside a CrI of width 3 was the visible symptom
    assert.ok(f.sePost > 0.2 * (f.ci_hi - f.ci_lo) / 3.92, 'SD and CrI width are of the same order');
  });
}
