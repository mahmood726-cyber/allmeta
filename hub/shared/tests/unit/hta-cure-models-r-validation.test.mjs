// HTA cureModels.js against an independent R reference (hta-cure-models-r-validation.R -> .json):
// 28 data sets x 4 distributions x mixture / non-mixture = 224 fits.
// flexsurvcure is not available in webR. The reference maximises the same two likelihoods
// (mixture: S = pi + (1 - pi) Su; non-mixture: S = exp(-theta F), the models of flexsurvcure) in base R:
// optim (BFGS then Nelder-Mead) from 9 starts, then Newton steps on numDeriv derivatives.
// "interior" marks fits whose cure fraction is inside (0.001, 0.998). The other 14 have no finite maximum
// (no plateau in the data: the cure fraction runs to 0), so only the log-likelihood and the curve are compared.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const H = loadHTA([...CORE, 'engine/cureModels.js'], ['CureModelEngine'], { AlmTail });
const fx = readFixture('hta-cure-models-r-validation.json');
const eng = new H.CureModelEngine();
const cache = new Map();   // each model is fitted once
const each = (mixture, fn) => {
  for (const c of fx.cases) {
    const data = c.time.map((t, i) => ({ time: t, event: c.event[i] }));
    for (const f of c.fits.filter(q => q.mixture === mixture)) {
      const key = `${c.id} ${f.dist} ${mixture}`;
      if (!cache.has(key)) cache.set(key, mixture ? eng.mixtureCure(data, { distribution: f.dist }) : eng.nonMixtureCure(data, { distribution: f.dist }));
      fn(c, f, cache.get(key), `${c.id} ${f.dist}`);
    }
  }
};

test('fixture: 224 fits, R gradient at the optimum below 1e-5 for interior fits', () => {
  const fits = fx.cases.flatMap(c => c.fits);
  assert.equal(fits.length, 224);
  assert.ok(fits.filter(f => f.interior).length >= 200);
  assert.ok(Math.max(...fits.filter(f => f.interior).map(f => f.grad)) < 1e-5);
});

for (const mixture of [true, false]) {
  const name = mixture ? 'mixtureCure' : 'nonMixtureCure';
  test(`${name}: log-likelihood reaches R's maximum`, () => {
    each(mixture, (c, f, m, tag) => {
      const tol = f.interior ? 1e-8 : 0.05;
      assert.ok(Math.abs(m.logLik - f.ll) < tol, `${tag}: ${m.logLik} vs ${f.ll}`);
      assert.ok(Math.abs(m.aic - (-2 * f.ll + 6)) < 2 * tol + 1e-9, `${tag} aic`);
    });
  });
  test(`${name}: cure fraction and parameters equal R (interior fits)`, () => {
    each(mixture, (c, f, m, tag) => {
      if (!f.interior) { assert.ok(m.cureFraction < 0.002 || m.cureFraction > 0.997, `${tag} boundary cure ${m.cureFraction}`); return; }
      assert.equal(m.convergence, true, tag);
      assert.ok(Math.abs(m.cureFraction - f.cure) < 1e-6, `${tag} cure ${m.cureFraction} vs ${f.cure}`);
      if (!mixture) assert.ok(Math.abs(m.theta - f.theta) < 1e-6 * Math.max(1, f.theta), `${tag} theta`);
      Object.values(mixture ? m.uncuredParams : m.baselineParams).forEach((v, i) =>
        assert.ok(Math.abs(v - f.p[i]) < 1e-5 * Math.max(Math.abs(f.p[i]), 1e-9), `${tag} par ${i}: ${v} vs ${f.p[i]}`));
    });
  });
  test(`${name}: predicted survival equals R`, () => {
    each(mixture, (c, f, m, tag) => {
      const S = eng.predict(m, c.tgrid);
      S.forEach((r, i) => assert.ok(Math.abs(r.survival - f.S[i]) < (f.interior ? 1e-7 : 5e-3), `${tag} S(${c.tgrid[i]}) ${r.survival} vs ${f.S[i]}`));
    });
  });
}
