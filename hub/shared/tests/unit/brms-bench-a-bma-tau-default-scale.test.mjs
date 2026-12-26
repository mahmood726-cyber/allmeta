// bma-tau-priors: the six default heterogeneity priors have fixed scales (0.5 to 5) in the unit of the outcome.
//
// Class: a default prior that takes no account of the scale of the data (row C023 of the 24 Dec audit of brms;
// brms was not run here). The priors are standard for log ratios and standardised differences, where a typical
// SE is 0.05 to 0.5. For an outcome in larger units they all hold tau below the standard errors and the averaged
// interval narrows with no word to the user: the same five studies gave an SD of 0.0758 per unit in the unit the
// priors suit and 0.0405 per unit when every number was multiplied by 1000.
// Decision of 24 Dec (coordinator, "decide all"): a default copied from the literature is kept; the page says so
// when the data are far from the scale the default suits. This test pins the numbers and requires the caution.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const B = require(path.join(root, 'shared/bma-tau.js'));
const DATA = [[0.25, 0.08], [0.18, 0.10], [0.40, 0.15], [0.30, 0.09], [0.12, 0.07]];
const at = (s) => ({ yi: DATA.map((r) => r[0] * s), vi: DATA.map((r) => (r[1] * s) ** 2) });
const matched = (s) => [B.halfNormal(0.5 * s), B.halfNormal(s), B.halfCauchy(0.5 * s), B.halfCauchy(s), B.invGamma(0.1, 0.1 * s * s), B.uniform(5 * s)].map((prior, i) => ({ name: 'm' + i, prior }));

test('with the prior scales moved with the data the averaged posterior is the same in every unit (1e-6 to 1e6)', () => {
  const ref = B.fit(at(1).yi, at(1).vi, B.defaultModels());
  for (const s of [1e-6, 1e-3, 1e3, 1e6]) {
    const d = at(s), f = B.fit(d.yi, d.vi, matched(s));
    for (const key of ['muHat', 'sePost', 'ci_lo', 'ci_hi']) assert.ok(Math.abs(f[key] / s - ref[key]) <= 1e-6 * Math.abs(ref[key]), `${key} at unit ${s}: ${f[key] / s} vs ${ref[key]}`);
    f.perModel.forEach((m, i) => assert.ok(Math.abs(m.weight - ref.perModel[i].weight) <= 1e-6, `weight ${i} at unit ${s}`));
  }
});

test('the fixed default panel is unit-dependent: numbers pinned (per unit of the outcome)', () => {
  const big = at(1000), f = B.fit(big.yi, big.vi, B.defaultModels()), ref = B.fit(at(1).yi, at(1).vi, B.defaultModels());
  assert.ok(Math.abs(ref.sePost - 0.07581) < 5e-5, String(ref.sePost));
  assert.ok(Math.abs(f.sePost / 1000 - 0.04051) < 5e-5, String(f.sePost / 1000));
});

test('scaleCaution: silent where the defaults suit the data, a caution where they do not', () => {
  assert.equal(typeof B.scaleCaution, 'function', 'AlmBMA.scaleCaution is missing');
  for (const s of [0.3, 1, 3, 9]) assert.equal(B.scaleCaution(at(s).vi), null, `unit ${s} (typical SE ${0.102 * s})`);
  for (const s of [10, 30, 1000, 1e6]) {
    const c = B.scaleCaution(at(s).vi);
    assert.ok(c && /larger than/.test(c) && /narrow/.test(c), `unit ${s}: ${c}`);
  }
  for (const s of [0.1, 0.03, 0.001, 1e-6]) {
    const c = B.scaleCaution(at(s).vi);
    assert.ok(c && /smaller than/.test(c), `unit ${s}: ${c}`);
  }
  assert.equal(B.scaleCaution([]), null);
  assert.equal(B.scaleCaution([NaN, 1]), null);
});

test('scaleCaution does not state an effect the data contradict (tau far above the standard errors)', () => {
  const yi = [0, 20, -20, 12, -9], vi = [1.5, 1.2, 1.8, 1.4, 1.6].map((x) => x * x);
  const f = B.fit(yi, vi, B.defaultModels());
  assert.ok(f.ci_hi - f.ci_lo > 30, 'the averaged interval is wide here: tau is not held below the standard errors');
  const large = B.scaleCaution(vi), small = B.scaleCaution([0.012, 0.011, 0.013].map((x) => x * x));
  assert.doesNotMatch(large, /they hold the heterogeneity|interval is narrow/);
  assert.match(large, /can hold/);
  assert.doesNotMatch(small, /priors are very wide|interval is wider/);
  assert.match(small, /can be wider/);
});

test('the page shows the caution beside the result', () => {
  const html = fs.readFileSync(path.join(root, 'bma-tau-priors/index.html'), 'utf8');
  assert.match(html, /AlmBMA\.scaleCaution\(vi\)/);
  assert.match(html, /id="scale-caution"/);
});
