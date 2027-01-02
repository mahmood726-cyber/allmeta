// bma-tau-priors: the page engine (shared/bma-tau.js) against bayesmeta 3.5, a published implementation.
// Reference: bma-tau-priors-bayesmeta-r-validation.R -> bma-tau-priors-bayesmeta-r-validation.json
//   5 datasets x 6 tau priors: log marginal likelihood (flat prior on mu), posterior mean and SD of mu, model weights, averaged mean.
// bayesmeta integrates numerically (its own default accuracy, ~1e-5), so the tolerances are looser than the independent-quadrature test.
// Run: node --test hub/shared/tests/unit/bma-tau-priors-bayesmeta-r-validation.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../../../..');
const ctx = { console }; ctx.globalThis = ctx; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'shared/bma-tau.js'), 'utf8'), ctx);
const B = ctx.AlmBMA;
const REF = JSON.parse(fs.readFileSync(path.join(here, 'bma-tau-priors-bayesmeta-r-validation.json'), 'utf8'));

const TOL_LML = 2e-4;    // absolute, log marginal likelihood
const TOL_W = 2e-4;      // absolute, model weights
const TOL_MU = 2e-4;     // relative to max(|y|, sqrt v)
// Posterior SD of mu: bayesmeta's differs from the page by 0.1-0.6% (light-tailed priors) and by up to 2.7% (half-Cauchy) and 26%
// (inverse-gamma, k = 3 with an outlier; 34% relative to bayesmeta) -- and the page agrees with the independent R quadrature in bma-r-validation.json to 1e-10
// in all of those cells (see the extra check below). bayesmeta truncates the tau posterior's support, which clips exactly the heavy
// tails that drive Var(mu). So the SD is compared tightly only for the priors with a Gaussian tail, loosely for heavy-tailed ones.
const TOL_SD = 1e-2;     // relative; half-normal and uniform priors
const TOL_SD_HEAVY = 0.40;   // relative; half-Cauchy and inverse-gamma priors
const worst = { lml: 0, w: 0, mu: 0, sd: 0, sdHeavy: 0 };
const refused = [];

test('fixture covers 5 datasets x 6 priors', () => {
  assert.ok(REF.cases.length >= 5);
  for (const c of REF.cases) assert.equal(c.perModel.length, 6);
  assert.ok(REF.cases.reduce((n, c) => n + c.perModel.filter((m) => !m.error).length, 0) >= 24, 'at least 24 of 30 prior fits compared');
});

for (const c of REF.cases) {
  test(`bma-tau vs bayesmeta: ${c.id}`, () => {
    const models = B.defaultModels();
    const r = B.fit(c.y, c.v, models);
    const scale = Math.max(...c.y.map(Math.abs), ...c.v.map(Math.sqrt));
    c.perModel.forEach((R, i) => {
      assert.equal(models[i].name, R.name);
      if (R.error) { refused.push(`${c.id} / ${R.name}: ${R.error}`); return; }   // bayesmeta declined this prior; nothing to compare
      const f = B.fitModel(c.y, c.v, models[i].prior || models[i]);
      let d = Math.abs(f.logMarginalLik - R.logMarginalLik); worst.lml = Math.max(worst.lml, d);
      assert.ok(d <= TOL_LML, `${c.id} ${R.name} log ML: page ${f.logMarginalLik}, bayesmeta ${R.logMarginalLik}`);
      if (typeof R.weight === 'number') {   // weights exist only when all six priors ran
        d = Math.abs(r.perModel[i].weight - R.weight); worst.w = Math.max(worst.w, d);
        assert.ok(d <= TOL_W, `${R.name} weight: page ${r.perModel[i].weight}, bayesmeta ${R.weight}`);
      }
      d = Math.abs(r.perModel[i].muHat - R.muHat) / scale; worst.mu = Math.max(worst.mu, d);
      assert.ok(d <= TOL_MU, `${R.name} E[mu]: page ${r.perModel[i].muHat}, bayesmeta ${R.muHat}`);
      if (Number.isFinite(r.perModel[i].sePost)) {   // the page reports an infinite SD where the posterior has none
        const heavy = /Cauchy|invGamma/.test(R.name), tol = heavy ? TOL_SD_HEAVY : TOL_SD;
        d = Math.abs(r.perModel[i].sePost - R.sePost) / R.sePost; worst[heavy ? 'sdHeavy' : 'sd'] = Math.max(worst[heavy ? 'sdHeavy' : 'sd'], d);
        assert.ok(d <= tol, `${R.name} SD(mu): page ${r.perModel[i].sePost}, bayesmeta ${R.sePost}`);
      }
    });
    if (typeof c.muHat === 'number') {
      const d = Math.abs(r.muHat - c.muHat) / scale; worst.mu = Math.max(worst.mu, d);
      assert.ok(d <= TOL_MU, `averaged E[mu]: page ${r.muHat}, bayesmeta ${c.muHat}`);
    }
  });
}

test('the comparison can fail (a perturbed reference is rejected)', () => {
  const c = REF.cases[0], f = B.fitModel(c.y, c.v, B.defaultModels()[0].prior || B.defaultModels()[0]);
  assert.ok(Math.abs(f.logMarginalLik - (c.perModel[0].logMarginalLik + 1e-3)) > TOL_LML);
});

test('where bayesmeta and the page differ on SD(mu), the page equals the independent R quadrature', () => {
  const IND = JSON.parse(fs.readFileSync(path.join(ROOT, 'bma-tau-priors/validate/bma-r-validation.json'), 'utf8'));
  let n = 0;
  for (const c of REF.cases) {
    const i = IND.cases.find((x) => x.id === c.id), r = B.fit(c.y, c.v, B.defaultModels());
    r.perModel.forEach((m, j) => { const q = i.perModel[j].sePost; if (Number.isFinite(m.sePost) && typeof q === 'number') { n++; assert.ok(Math.abs(m.sePost - q) <= 1e-9 * q, `${c.id} ${m.name}`); } });
  }
  assert.ok(n >= 25);
});

test('summary', () => {
  if (refused.length) console.log(`bayesmeta refused ${refused.length} fits (not compared):\n  ` + refused.join('\n  '));
  console.log(`bma-tau vs bayesmeta: log ML abs ${worst.lml.toExponential(2)}; weights abs ${worst.w.toExponential(2)}; E[mu] ${worst.mu.toExponential(2)} of scale; SD(mu) rel ${worst.sd.toExponential(2)} (Gaussian-tail priors), ${worst.sdHeavy.toExponential(2)} (heavy-tail priors)`);
});
