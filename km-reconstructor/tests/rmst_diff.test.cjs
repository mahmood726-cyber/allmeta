'use strict';
// node --test km-reconstructor/tests/rmst_diff.test.cjs
// RMST difference of the two stored arms: equal to survRM2::rmst2 on 120 data sets; the small-sample interval equals an
// independent R calculation; refusals. Seeded simulated data from draft #1459.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const K = require('../rmst-diff.js'), P = require('../rmst-panel.js');
const V = path.join(__dirname, 'fixtures', 'rmst-difference'), read = f => JSON.parse(fs.readFileSync(path.join(V, f), 'utf8'));
const D = read('datasets.json'), REF = read('reference.json').results;
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), what + ': ' + a + ' vs ' + b);
const arm = (...t) => t.map(([time, event]) => ({ time, event }));

test('RMST, SE, difference and usual interval equal survRM2', () => {
  assert.strictEqual(REF.length, 120); let refused = 0;
  D.forEach((d, i) => {
    const r = K.difference(d.a, d.b, d.tau), q = REF[i]; assert.ok(r.ok, r.error);
    near(r.arm1.rmst, q.rmst[0], i + ' rmst1'); near(r.arm2.rmst, q.rmst[1], i + ' rmst2'); near(r.arm1.se, q.se[0], i + ' se1'); near(r.arm2.se, q.se[1], i + ' se2'); near(r.diff, q.diff, i + ' diff');
    if (r.refused) { refused++; assert.strictEqual(q.small, null); return; }
    near(r.wald[0], q.wald[0], i + ' lower'); near(r.wald[1], q.wald[1], i + ' upper');
  });
  assert.ok(refused < 20);
});
test('small-sample interval equals the R calculation and brackets the difference', () => {
  let n = 0; D.forEach((d, i) => { const r = K.difference(d.a, d.b, d.tau); if (r.refused) return; n++; near(r.ci[0], REF[i].small[0], i + ' lower'); near(r.ci[1], REF[i].small[1], i + ' upper'); assert.ok(r.ci[0] < r.diff && r.diff < r.ci[1]); });
  assert.ok(n > 100);
});
test('swapping the arms mirrors the interval, and a new time unit only rescales it', () => {
  const d = D[7], r = K.difference(d.a, d.b, d.tau), s = K.difference(d.b, d.a, d.tau), m = K.difference(d.a.map(x => ({ time: 12 * x.time, event: x.event })), d.b.map(x => ({ time: 12 * x.time, event: x.event })), 12 * d.tau);
  near(s.ci[0], -r.ci[1], 'mirror'); near(s.ci[1], -r.ci[0], 'mirror'); near(m.ci[0], 12 * r.ci[0], 'unit'); near(m.ci[1], 12 * r.ci[1], 'unit');
});
test('refusals: horizon beyond the shorter arm, bad horizon, no event, bad rows', () => {
  const a = arm([1, 1], [2, 0], [5, 1], [6, 0]), b = arm([2, 1], [3, 1], [4, 0], [4.5, 0]);
  assert.match(K.difference(a, b, 5).error, /must not exceed 4\.5/); for (const t of [0, -1, NaN, Infinity, '3']) assert.strictEqual(K.difference(a, b, t).ok, false);
  const r = K.difference(a, arm([2, 0], [5, 0], [6, 0]), 4); assert.ok(r.ok && r.refused && r.ci === null && r.wald === null); assert.match(P.text(r), /No interval/);
  assert.strictEqual(K.difference(a, arm([1, 1]), 1).ok, false); assert.strictEqual(K.difference(a, arm([1, 1], [2, 2]), 1).ok, false);
  for (const time of [null, '', '2', true, NaN, Infinity, -1]) assert.strictEqual(K.difference(a, arm([time, 1], [4, 0]), 2).ok, false);
});

test('events only at the horizon give no interval; events at zero with usable variance remain finite', () => {
  const a = arm([4, 1], [4, 1]), end = K.difference(a, a, 4);
  assert.ok(end.refused && end.ci === null && end.wald === null);
  const r = K.difference(arm([0, 1], [0, 1], [4, 0]), arm([1, 1], [2, 1], [4, 0]), 4);
  assert.ok(r.ok && r.ci.every(Number.isFinite));
});
