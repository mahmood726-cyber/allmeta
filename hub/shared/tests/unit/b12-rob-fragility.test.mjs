// Risk-of-bias rating fragility against a brute-force metafor implementation (validation/b12-rob-fragility/gen_reference.R).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const F = createRequire(import.meta.url)(path.join(root, 'shared/rob-fragility.js'));
const ref = JSON.parse(readFileSync(path.join(root, 'validation/b12-rob-fragility/reference.json'), 'utf8'));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const run = (d, extra) => F.analyse({ y: d.y, se: d.v.map(Math.sqrt), keep: d.keep, ci: d.test, d: d.d, ...extra });

test('pooled results before and after exclusion equal metafor', () => {
  assert.ok(ref.data.length >= 20);
  for (const d of ref.data) { const r = run(d, { maxFlips: 1 }); for (const w of ['all', 'base']) for (const q of ['mu', 'lo', 'hi']) near(r[w][q], d[w][q], 1e-5, `${d.name} ${d.test} ${w} ${q}`); }
});
test('fewest rating changes, and the exact sets that do it, equal brute force', () => {
  for (const d of ref.data) {
    const r = run(d, { maxFlips: 3 });
    assert.equal(r.fragility, d.fragility, `${d.name} ${d.test}`);
    if (d.fragility) assert.deepEqual(r.sets, d.sets.map(s => [].concat(s).map(i => i - 1)), `${d.name} ${d.test}`);
  }
});
test('exact probability of a different conclusion equals brute force', () => {
  const c = ref.data.filter(d => d.pChange !== null);
  assert.ok(c.length >= 8);
  for (const d of c) { const r = run(d); assert.equal(r.exact, true); near(r.pChange, d.pChange, 1e-9, d.name); near(r.pNone, d.pNone, 1e-9, d.name); }
});
test('larger sets use a seeded sample with its Monte Carlo error', () => {
  const d = ref.data.find(x => x.y.length > 14 && x.fragility === 1), a = run(d), b = run(d);
  assert.equal(a.exact, false); assert.equal(a.pChange, b.pChange); assert.ok(a.mcse > 0 && a.mcse < 0.02);
});
test('no rating errors means no change; input is validated', () => {
  assert.equal(F.analyse({ y: [0.1, 0.3, 0.2], se: [0.1, 0.1, 0.1], keep: [true, true, false], d: 0 }).pChange, 0);
  assert.throws(() => F.analyse({ y: [0.1, 0.2], se: [0.1, 0.1], keep: [true, false] }), /two studies/);
  assert.throws(() => F.analyse({ y: [0.1, 0.2, 0.3], se: [0.1, 0, 0.1], keep: [true, true, true] }), /standard error/);
  assert.throws(() => F.analyse({ y: [0.1, 0.2, 0.3], se: [0.1, 0.1, 0.1], keep: [true, true, true], d: 1.2 }), /between 0 and 1/);
});
test('R script is complete', () => {
  const s = F.rScript({ y: [0.1, 0.3, 0.2], se: [0.1, 0.1, 0.1], keep: [true, true, false], ci: 'z', labels: ['A "x"', 'B', 'C'] });
  assert.match(s, /metafor/); assert.match(s, /combn/); assert.doesNotMatch(s, /undefined|NaN/);
});
