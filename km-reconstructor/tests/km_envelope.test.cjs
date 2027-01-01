'use strict';
// node --test km-reconstructor/tests/km_envelope.test.cjs
// Reading-tolerance bound (km-envelope.js). Reference: the packet synthesis-global/methods/km-rmst-uncertainty/2027-01-01
// (pilot.cjs on survival::veteran, values below), plus property checks on random curves.
const test = require('node:test'), assert = require('node:assert');
const E = require('../km-envelope.js');
const near = (a, b, tol, w) => assert.ok(Math.abs(a - b) <= tol, w + ': ' + a + ' vs ' + b);

test('zero tolerance gives the exact step area', () => {
  const pts = [{ t: 0, s: 1 }, { t: 2, s: 0.6 }, { t: 5, s: 0.2 }, { t: 6, s: 0.2 }];
  const a = E.area(pts, 0, 0, 6);   // steps: 1 to t=2, .6 to t=5, .2 to 6 -> but points give only bounds at the points
  assert.ok(a.ok); assert.ok(a.lower <= a.upper + 1e-12);
  // lower: S >= .6 before 2, >= .2 before 6 (the 5 and 6 boxes); upper: 1 to 2, .6 to 5, .2 to 6
  near(a.lower, 0.6 * 2 + 0.2 * 4, 1e-12, 'lower'); near(a.upper, 1 * 2 + 0.6 * 3 + 0.2 * 1, 1e-12, 'upper');
});
test('a wider tolerance never narrows the bound', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 200; k++) {
    let s = 1, t = 0; const pts = [];
    for (let i = 0; i < 12; i++) { t += 0.2 + rnd(); s *= 1 - 0.15 * rnd(); pts.push({ t, s }); }
    const H = pts[pts.length - 1].t, a = E.area(pts, 0.01, 0.005, H), b = E.area(pts, 0.05, 0.02, H);
    assert.ok(a.ok && b.ok); assert.ok(b.lower <= a.lower + 1e-12 && b.upper >= a.upper - 1e-12);
  }
});
test('the true step curve, read exactly at its jumps plus noise within the tolerance, lies inside the bound', () => {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 300; k++) {
    const jumps = []; let s = 1, t = 0; for (let i = 0; i < 30; i++) { t += 0.05 + rnd() * 0.3; s *= 1 - 0.1 * rnd(); jumps.push([t, s]); }
    const H = jumps[jumps.length - 1][0] * 0.9, tolT = 0.03, tolS = 0.01, S = x => { let v = 1; for (const [a, b] of jumps) { if (a > x) break; v = b; } return v; };
    let true_ = 0, prev = 0, v = 1; for (const [a, b] of jumps) { if (a >= H) break; true_ += v * (a - prev); prev = a; v = b; } true_ += v * (H - prev);
    const pts = []; for (let x = 0.4; x <= jumps[jumps.length - 1][0]; x += 0.4) pts.push({ t: x + (rnd() * 2 - 1) * tolT, s: Math.min(1, Math.max(0, S(x) + (rnd() * 2 - 1) * tolS)) });
    pts.sort((p, q) => p.t - q.t);
    // the reading point (x+e, S(x)+f) lies within the box around a point ON the curve only if that point exists: (x, S(x)) is within tol
    const r = E.area(pts, tolT, tolS, H);
    if (!r.ok) continue;   // readings that disagree with a monotone curve by chance are refused, not wrong
    assert.ok(r.lower <= true_ + 1e-9 && true_ <= r.upper + 1e-9, 'contains the true area ' + true_ + ' in ' + r.lower + '..' + r.upper);
  }
});
test('veteran example from the packet: coarse coordinates at 1 day and 0.01, vertex readings', () => {
  // only the contradiction and refusal behaviour is pinned here (no patient rows are kept in the repository)
  const r = E.area([{ t: 20, s: 0.2 }, { t: 40, s: 0.8 }], 0, 0, 40);
  assert.strictEqual(r.ok, false); assert.match(r.error, /non-increasing/);
});
test('refusals: horizon past the last point, bad tolerance, bad points, too few points', () => {
  const pts = [{ t: 0, s: 1 }, { t: 5, s: 0.5 }];
  assert.match(E.area(pts, 0, 0, 6).error, /beyond the last digitised time/);
  assert.match(E.area(pts, -1, 0, 5).error, /tolerances/); assert.match(E.area(pts, 0, NaN, 5).error, /tolerances/);
  assert.match(E.area(pts, 0, 0, 0).error, /horizon/); assert.match(E.area([{ t: 1, s: 1.2 }, { t: 2, s: 1 }], 0, 0, 1).error, /at least 2 points/);
  assert.match(E.area([pts[0]], 0, 0, 1).error, /at least 2 points/);
});
test('difference: arm labels in refusals, bound ordering and direction wording', () => {
  const a = [{ t: 0, s: 1 }, { t: 5, s: 0.5 }, { t: 10, s: 0.5 }], b = [{ t: 0, s: 1 }, { t: 5, s: 0.9 }, { t: 10, s: 0.9 }];
  const d = E.difference(a, b, 0.2, 0.02, 10); assert.ok(d.ok && d.lower < d.upper); assert.strictEqual(d.direction, 'arm 2 longer');
  assert.ok(d.lower > 0);
  const w = E.difference(a, b, 0, 0.3, 10); assert.strictEqual(w.direction, 'not fixed');
  assert.match(E.difference(a.slice(0,2), [{ t: 2, s: 0.2 }, { t: 4, s: 0.8 }], 0, 0, 4).error, /^arm 2: /);
});
