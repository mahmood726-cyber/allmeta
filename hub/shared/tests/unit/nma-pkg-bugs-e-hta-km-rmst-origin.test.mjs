// HTA Pro, Survival Analysis panel (Kaplan-Meier import): the RMST and median shown under the imported curve.
// Class: survival summaries that lose the part of the curve before a lower boundary above zero, and RMST horizons that
// are not one number (class reported in the 23 Dec 2026 audit of multinma, rows 61, 62 and 27).
// On main before this change, for a digitised curve without a row at time 0:
//   points (1, 0.9), (2, 0.8): RMST 0.85 (the area from 1 to 2 only). From time 0, where survival is 1, it is 1.8.
//   points (3, 0.4), (5, 0.2): median 3. Interpolated like every other step, from (0, 1), it is 2.5.
// and calculateRestrictedMean(points, horizon) dropped the whole interval that contains the horizon, and read "abc",
// [1, 2] or -1 as a horizon without a message.
// Expected values are closed-form trapezoid areas of the piecewise-linear curve the engine uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const { SurvivalAnalysisEngine } = loadHTA([...CORE, 'engine/survival.js'], ['SurvivalAnalysisEngine'], { AlmTail });
const eng = new SurvivalAnalysisEngine();
const close = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-12, `${msg}: ${a} vs ${b}`);
const P = (...tv) => tv.map(([time, survival]) => ({ time, survival }));

test('RMST of an imported curve runs from time 0 even when the first digitised point is later', () => {
  const noOrigin = eng.importKaplanMeier(P([1, 0.9], [2, 0.8]));
  const withOrigin = eng.importKaplanMeier(P([0, 1], [1, 0.9], [2, 0.8]));
  close(withOrigin.meanSurvival, 0.95 + 0.85, 'with a time-0 row');
  close(noOrigin.meanSurvival, withOrigin.meanSurvival, 'without a time-0 row');
});

test('the same curve gives the same RMST in months and in years (rescaled by 12)', () => {
  const m = eng.importKaplanMeier(P([6, 0.9], [12, 0.75], [24, 0.5], [36, 0.4])).meanSurvival;
  const y = eng.importKaplanMeier(P([0.5, 0.9], [1, 0.75], [2, 0.5], [3, 0.4])).meanSurvival;
  close(m, 3 * 1.9 + 3 * 1.65 + 6 * 1.25 + 6 * 0.9, 'months, closed form');
  assert.ok(Math.abs(m / 12 - y) <= 1e-12);
});

test('median: a first point already at or below 0.5 is interpolated from (0, 1)', () => {
  close(eng.importKaplanMeier(P([3, 0.4], [5, 0.2])).medianSurvival, 2.5, 'median');
  close(eng.importKaplanMeier(P([0, 1], [3, 0.4], [5, 0.2])).medianSurvival, 2.5, 'median with a time-0 row');
  close(eng.importKaplanMeier(P([3, 0.5], [5, 0.2])).medianSurvival, 3, 'median exactly at the first point');
  assert.equal(eng.importKaplanMeier(P([3, 0.9], [5, 0.8])).medianSurvival, null, 'not reached');
});

test('a horizon inside an interval integrates up to the horizon', () => {
  const pts = P([0, 1], [1, 0.9], [2, 0.8], [3, 0.7], [4, 0.6]);
  close(eng.calculateRestrictedMean(pts, 2), 1.8, 'horizon on a point');
  close(eng.calculateRestrictedMean(pts, 2.5), 1.8 + 0.5 * (0.8 + 0.75) / 2, 'horizon between points');
  close(eng.calculateRestrictedMean(pts, 0.5), 0.5 * (1 + 0.95) / 2, 'horizon before the first step');
  close(eng.calculateRestrictedMean(pts, 10), 3.2, 'horizon beyond the curve: no extrapolation');
  close(eng.calculateRestrictedMean(pts), 3.2, 'no horizon: the whole curve');
});

test('a horizon that is not one positive number is refused, not read as something else', () => {
  const pts = P([0, 1], [1, 0.9], [2, 0.8]);
  for (const bad of ['abc', [1, 2], -1, 0, NaN, Infinity, '2']) assert.throws(() => eng.calculateRestrictedMean(pts, bad), /horizon/, String(bad));
});

test('row order does not matter, and survival never rises along the imported curve', () => {
  const a = eng.importKaplanMeier(P([0, 1], [1, 0.9], [2, 0.8], [3, 0.85], [4, 0.6]));
  const b = eng.importKaplanMeier(P([4, 0.6], [2, 0.8], [0, 1], [3, 0.85], [1, 0.9]));
  close(a.meanSurvival, b.meanSurvival, 'RMST');
  for (let i = 1; i < a.points.length; i++) assert.ok(a.points[i].survival <= a.points[i - 1].survival);
});
