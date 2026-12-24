// Audit lane L3: IPD-Meta-Pro pattern-mixture sensitivity. (1) the tipping point is the delta at which the combined
// mean is 0 (closed form), not the first grid value on the far side of a scan that starts at -2; (2) the Pattern Mixture
// button handler reads the object the model returns instead of calling .forEach on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const mathSrc = fs.readFileSync(process.env.PM_MATH_SRC || path.join(root, 'IPD-Meta-Pro/dev/modules/02_01_math-utils.js'), 'utf8');
const handlerSrc = fs.readFileSync(process.env.PM_HANDLER_SRC || path.join(root, 'IPD-Meta-Pro/dev/modules/02_20_virtual-scroller.js'), 'utf8');

const a = mathSrc.indexOf('function runPatternMixtureModel');
const fnSrc = mathSrc.slice(a, mathSrc.indexOf('function fitJointModel', a));
const jStat = {
  mean: (v) => v.reduce((s, x) => s + x, 0) / v.length,
  stdev: (v) => { const m = jStat.mean(v); return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1)); },
};
const run = new Function('jStat', 'getConfZ', fnSrc + '\nreturn runPatternMixtureModel;')(jStat, () => 1.959963984540054);

function rows(nObs, nMiss, base) {
  const d = [];
  for (let i = 0; i < nObs; i++) d.push({ observed: true, effect: base + ((i % 7) - 3) * 0.1 });
  for (let i = 0; i < nMiss; i++) d.push({ observed: false, effect: NaN });
  return d;
}

test('tipping point is the delta at which the combined mean crosses zero', () => {
  const r = run(rows(60, 40, 0.5), [0]);
  assert.ok(Math.abs(r.observedEffect - 0.49) < 0.02);
  const expected = -r.observedEffect * 100 / 40;   // about -1.23, inside (-2, 0)
  assert.ok(Math.abs(r.tippingPoint - expected) < 1e-12, 'tippingPoint ' + r.tippingPoint + ' vs ' + expected);
});

test('negative observed mean tips at a positive delta; out-of-range tipping gives null', () => {
  const r = run(rows(60, 40, -0.5), [0]);
  assert.ok(Math.abs(r.tippingPoint - (-r.observedEffect * 100 / 40)) < 1e-12);
  assert.ok(r.tippingPoint > 0);
  const far = run(rows(95, 5, 0.5), [0]);   // would need delta of about -9.8
  assert.equal(far.tippingPoint, null);
});

test('the Pattern Mixture handler reads sensitivityResults, not result.forEach', () => {
  const h = handlerSrc.indexOf('function runPatternMixture()');
  const body = handlerSrc.slice(h, handlerSrc.indexOf('modal.className', h));
  assert.ok(!/^\s*result\.forEach\(/m.test(body), 'result is an object; result.forEach throws');
  assert.ok(/result\.sensitivityResults\.forEach/.test(body));
  assert.ok(/r\.pooledEffect/.test(body) && /r\.ci\[0\]/.test(body));
});
