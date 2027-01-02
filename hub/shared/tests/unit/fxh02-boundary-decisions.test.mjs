// Synthetic reproductions against engines loaded by the named pages.
// Enable the deliberately failing assertions with FXH02_DEMONSTRATE=1.
// No numerical corrections are authorised by this bug hunt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url);
const root = process.env.FXH02_ENGINE_ROOT
  ? pathToFileURL(path.resolve(process.env.FXH02_ENGINE_ROOT) + path.sep)
  : new URL('../../../../', import.meta.url);
const B = require(fileURLToPath(new URL('shared/bma-tau.js', root)));
const G = require(fileURLToPath(new URL('gosh/estimators.js', root)));
const decision = process.env.FXH02_DEMONSTRATE === '1' ? {} : { skip: 'decision needed: fix changes numbers' };
const near = (a, b, label) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.abs(b), `${label}: observed ${a}, expected ${b}`);

test('fxH02 engine wiring: BMA and GOSH decision tests use page-loaded files', () => {
  assert.match(readFileSync(new URL('bma-tau-priors/index.html', root), 'utf8'), /src="\.\.\/shared\/bma-tau\.js"/);
  assert.match(readFileSync(new URL('gosh/index.html', root), 'utf8'), /src="estimators\.js"/);
});

test('fxH02 BMA tiny units: default-panel credible limits respect a change of units', decision, () => {
  const c = 1e-12, y = [-.2, .3, .8], v = [.04, .04, .04];
  // The actual default page calculation, including all six priors.
  const tiny = B.fit(y.map(x => x * c), v.map(x => x * c * c), B.defaultModels());
  // Same statistical model expressed in ordinary outcome units: tau scales by
  // 1/c and the inverse-gamma scale (a variance) by 1/c^2. No reference fit
  // is hardcoded and no model is changed by this transformation.
  const mapped = B.fit(y, v, [
    { name: 'HN .5/c', prior: B.halfNormal(.5 / c) },
    { name: 'HN 1/c', prior: B.halfNormal(1 / c) },
    { name: 'HC .5/c', prior: B.halfCauchy(.5 / c) },
    { name: 'HC 1/c', prior: B.halfCauchy(1 / c) },
    { name: 'IG .1/c^2', prior: B.invGamma(.1, .1 / (c * c)) },
    { name: 'U 5/c', prior: B.uniform(5 / c) },
  ]);
  assert.equal(tiny.ok, true); assert.equal(mapped.ok, true);
  near(tiny.ci_lo / c, mapped.ci_lo, 'default BMA lower credible limit / unit');
  near(tiny.ci_hi / c, mapped.ci_hi, 'default BMA upper credible limit / unit');
  near(tiny.sePost / c, mapped.sePost, 'default BMA posterior SD / unit');
});

test('fxH02 BMA tiny units: half-normal posterior SD respects a change of units', decision, () => {
  const fit = c => B.fit([-.2, .3, .8].map(x => x * c), [.04, .04, .04].map(x => x * c * c),
    [{ name: 'half-normal', prior: B.halfNormal(.5 * c) }]);
  const ordinary = fit(1), tiny = fit(1e-12);
  assert.equal(tiny.ok, true);
  near(tiny.sePost / 1e-12, ordinary.sePost, 'half-normal posterior SD / unit');
});

test('fxH02 BMA k=2: default half-normal SD changes the four-decimal page number', decision, () => {
  const c=1e-12;
  const tiny=B.fit([0,0],[.04*c*c,.04*c*c],B.defaultModels());
  const mapped=B.fitModel([0,0],[.04,.04],B.halfNormal(.5/c));
  assert.equal(tiny.ok,true);assert.equal(mapped.ok,true);
  // The default per-model table displays sePost with fmt(value,4).
  // This is finite even though the BMA mixture SD is legitimately infinite
  // for k=2 because one of its other priors has an infinite second moment.
  const observed=tiny.perModel[0].sePost,expected=mapped.sePost*c;
  assert.equal(observed.toFixed(4),expected.toFixed(4),
    `default halfNormal(0.5) SD: observed ${observed}, expected ${expected}`);
});

for (const method of ['ML', 'REML', 'EB']) {
  test(`fxH02 GOSH ${method}: unequal-variance subset estimates respect tiny units`, decision, () => {
    const y = [-.2, .3, .8], se = [.1, .2, .3], c = 1e-12;
    const ordinary = G.enumerate(y, se, method);
    const tiny = G.enumerate(y.map(x => x * c), se.map(x => x * c), method);
    const i = Array.from(tiny.mask).indexOf(7), j = Array.from(ordinary.mask).indexOf(7);
    assert.ok(i >= 0 && j >= 0); assert.equal(tiny.fit[i], 1);
    near(tiny.estimate[i] / c, ordinary.estimate[j], `${method} full-subset estimate / unit`);
    near(tiny.tau2[i] / (c * c), ordinary.tau2[j], `${method} full-subset tau2 / unit^2`);
  });
}
