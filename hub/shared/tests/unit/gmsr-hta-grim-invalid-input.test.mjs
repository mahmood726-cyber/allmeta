// HTA fabrication screen: GRIM and GRIMMER must not report an input problem as an inconsistency.
// scrutiny 1.0.0 stops on such input; the HTA screen used to return INCONSISTENT for n = 0, a fractional n or a
// missing mean, which reads as evidence against the study. Found while testing the page against the scrutiny audit
// (register rows SC1, SC2, 24 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const F = createRequire(import.meta.url)(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const det = new F.DataFabricationDetection();

test('GRIM: n = 0, fractional n, negative n and a missing mean are NOT_CHECKED; real checks are unchanged', () => {
  const r = det.grim([{ id: 'a', mean: 5.19, n: 0 }, { id: 'b', mean: 5.19, n: 28.5 }, { id: 'c', mean: NaN, n: 28 }, { id: 'd', mean: 5.19, n: -3 },
    { id: 'ok', mean: 3.33, n: 3 }, { id: 'bad', mean: 5.19, n: 28 }], { decimals: 2 });
  assert.deepEqual(r.results.map((x) => x.flag), ['NOT_CHECKED', 'NOT_CHECKED', 'NOT_CHECKED', 'NOT_CHECKED', 'OK', 'INCONSISTENT']);
  assert.equal(r.summary.inconsistent, 1); assert.equal(r.summary.notChecked, 4); assert.equal(r.summary.consistent, 1);
});

test('GRIMMER: the same inputs, and a missing or negative SD, are NOT_CHECKED', () => {
  const r = det.grimmer([{ id: 'a', mean: 3.0, sd: 1.0, n: 0 }, { id: 'b', mean: 3.0, sd: NaN, n: 5 }, { id: 'c', mean: 3.0, sd: -1, n: 5 },
    { id: 'ok', mean: 3.0, sd: 1.0, n: 5 }, { id: 'grim', mean: 5.19, sd: 1.0, n: 28 }], { decimals: 2 });
  assert.deepEqual(r.results.map((x) => x.flag), ['NOT_CHECKED', 'NOT_CHECKED', 'NOT_CHECKED', 'OK', 'GRIM_FAIL']);
  assert.equal(r.summary.grimFails, 1); assert.equal(r.summary.grimmerFails, 0);
});
