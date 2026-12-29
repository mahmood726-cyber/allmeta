// Registry survival pins use only simulated patient rows and the engine loaded by the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const RIPD = createRequire(import.meta.url)('../../shared/vendor/registry-ipd/engine.js');
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

const { kmFromIPD, medianFromKM, rmst } = RIPD._;
const ipd = (...rows) => rows.map(([time, status]) => ({ time, status }));

test('registry-survival: RMST runs from time 0 and stops at the horizon (multinma 61, 62)', () => {
  const km = kmFromIPD(ipd([2, 1], [4, 1], [6, 0], [8, 1]));   // S: 0.75 at 2, 0.5 at 4, 0 at 8
  close(rmst(km, 8), 2 * 1 + 2 * 0.75 + 4 * 0.5, 1e-12, 'whole curve');
  close(rmst(km, 3), 2 * 1 + 1 * 0.75, 1e-12, 'horizon inside a step');
  close(rmst(km, 1), 1, 1e-12, 'horizon before the first event');
  close(rmst(km, 4), 2 + 1.5, 1e-12, 'horizon on an event time');
});

test('registry-survival: tied event times and tied event/censoring times give the Kaplan-Meier steps (multinma 64)', () => {
  const km = kmFromIPD(ipd([3, 1], [3, 1], [3, 0], [5, 1], [5, 0], [7, 0]));
  assert.deepEqual(km.map(s => [s.t, s.nRisk, s.d, s.c]), [[3, 6, 2, 1], [5, 3, 1, 1], [7, 1, 0, 1]]);
  close(km[0].S, 4 / 6, 1e-15, 'S(3)'); close(km[1].S, (4 / 6) * (2 / 3), 1e-15, 'S(5)');
  const shuffled = kmFromIPD(ipd([7, 0], [5, 0], [3, 1], [5, 1], [3, 0], [3, 1]));
  assert.deepEqual(shuffled, km, 'row order does not matter');
});

test('registry-survival: an arm with no events has S = 1, no median, and RMST equal to the horizon (multinma 63)', () => {
  const km = kmFromIPD(ipd([3, 0], [5, 0], [9, 0]));
  assert.ok(km.every(s => s.S === 1));
  assert.equal(medianFromKM(km), null);
  assert.equal(medianFromKM(km, { interpolate: true }), null);
  close(rmst(km, 6), 6, 1e-15, 'RMST');
});

test('registry-survival: the time unit rescales median and RMST and nothing else (BUGSnet B07, B08)', () => {
  const rows = [[2, 1], [4, 1], [5, 0], [6, 1], [8, 1], [9, 0], [11, 1], [12, 0]];
  const a = kmFromIPD(ipd(...rows)), b = kmFromIPD(ipd(...rows.map(([t, s]) => [t * 30.44, s])));
  a.forEach((s, i) => close(b[i].S, s.S, 1e-15, 'S'));
  close(medianFromKM(b) / 30.44, medianFromKM(a), 1e-12, 'median');
  close(medianFromKM(b, { interpolate: true }) / 30.44, medianFromKM(a, { interpolate: true }), 1e-12, 'interpolated median');
  close(rmst(b, 10 * 30.44) / 30.44, rmst(a, 10), 1e-12, 'RMST');
});
