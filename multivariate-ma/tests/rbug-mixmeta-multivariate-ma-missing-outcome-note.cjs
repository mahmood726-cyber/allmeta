'use strict';
// mixmeta 1.2.2 fault register rows 2-3 (a missing outcome), the analogue on this page. The page never reads a missing
// outcome as 0 (pinned elsewhere): it leaves the whole row out and lists it. But the row's reported outcome is lost
// too, and the page did not say so, while it describes its model as mvmeta's. mvmeta and mixmeta keep the study.
// Berkey 1998 with AL of trial 2 missing (R 4.5.1 under webR, mixmeta 1.2.2 and mvmeta, reltol 1e-14):
//   study kept (mixmeta = mvmeta): PD 0.36693283 (SE 0.06233210), AL -0.26450776 (SE 0.06560311)
//   complete rows only (this page): PD 0.40523331 (SE 0.06310988), AL -0.26223149 (SE 0.06527011)
// The PD estimates differ by 0.038 (0.6 standard errors). Partial-missing fitting is not added here; the page now says
// what it leaves out.
const { test } = require('node:test'), assert = require('node:assert/strict');
const input = require('../input.js');
require('../../shared/multivariate-ma.js');
const { page } = require('./page-harness.cjs');
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, what + ': ' + a + ' vs ' + b);
function run(p, data, mode, o1, o2) {
  p.w.AlmMvPage.load(data, mode || 'cov', o1 || 'PD', o2 || 'AL');
  const note = p.d.getElementById('omitted-partial');
  return { last: p.w._almLastMultivariate(), omitted: p.d.getElementById('omitted').textContent, note: note.textContent, hidden: note.hidden, methods: p.d.getElementById('plus-methods').value, interp: p.d.getElementById('plus-interpretation').textContent };
}
const FULL = 'Trial 2, 0.20, 0.0057, -0.60, 0.0008, 0.0009';

test('parser: an omitted row records which outcome it does report', () => {
  const g = (line) => input.parse('Trial 1, 0.47, 0.0075, -0.32, 0.0077, 0.0030\n' + line + '\nTrial 3, 0.40, 0.0021, -0.12, 0.0014, 0.0007', 'cov').omitted[0];
  assert.deepEqual(g('Trial 2, 0.20, 0.0057, NA, NA, NA').observed, [0]);
  assert.deepEqual(g('Trial 2, 0.20, 0.0057, , 0.0008, 0.0009').observed, [0]);       // variance typed, value blank
  assert.deepEqual(g('Trial 2, NA, NA, -0.60, 0.0008, NA').observed, [1]);
  assert.deepEqual(g('Trial 2, NA, 0.0057, NA, 0.0008, 0.0009').observed, []);        // nothing usable
  assert.deepEqual(g('Trial 2, 0.20, 0.0057, -0.60, 0.0008, NA').observed, [0, 1]);   // both reported, covariance missing
  assert.deepEqual(g('Trial 2, 0.20, -1, NA, NA, NA').observed, []);                  // a non-positive variance is not a report
});

test('page: a study with one reported outcome is left out whole, and the page now says that its reported outcome is not used', () => {
  const p = page(), B = p.w.AlmMvPage.EXAMPLE;
  let r = run(p, B);
  assert.equal(r.note, ''); assert.equal(r.hidden, true); assert.doesNotMatch(r.methods, /complete-case/);
  for (const miss of ['Trial 2, 0.20, 0.0057, NA, NA, NA', 'Trial 2, 0.20, 0.0057, , 0.0008, 0.0009', 'Trial 2, 0.20, 0.0057, NA, 0.0008, 0.0009']) {
    r = run(p, B.replace(FULL, miss));
    assert.equal(r.omitted, 'k used = 4; 1 row omitted: line 3 (missing or non-numeric value).');
    assert.equal(r.hidden, false, miss);
    assert.match(r.note, /^Information not used: line 3 \(Trial 2\) reports PD but not AL\. This page fits only studies that report both outcomes, so the reported outcome of this study is left out as well \(complete-case analysis\)\. mvmeta and mixmeta keep such a study/);
    assert.match(r.methods, /1 input row was omitted \(line 3: missing or non-numeric value\)\. 1 of the omitted rows reported one of the two outcomes; that outcome was not used \(complete-case analysis\)\./);
    assert.match(r.interp, /complete-case analysis/);
    // the fit is the complete-case fit, not mvmeta's fit with the study kept, and not a fit with AL = 0
    assert.equal(r.last.k, 4);
    near(r.last.mu[0], 0.40523331, 2e-7, 'PD, complete rows'); near(r.last.mu[1], -0.26223149, 2e-7, 'AL, complete rows');
    near(r.last.muSE[0], 0.06310988, 2e-7, 'SE PD'); near(r.last.muSE[1], 0.06527011, 2e-7, 'SE AL');
    assert.ok(Math.abs(r.last.mu[0] - 0.36693283) > 0.03, 'the page does not claim the fit that keeps the study');
  }
  r = run(p, B.replace(FULL, 'Trial 2, NA, NA, -0.60, 0.0008, NA'));
  assert.match(r.note, /line 3 \(Trial 2\) reports AL but not PD/);
  // two such studies; outcome names are the user's
  r = run(p, B.replace(FULL, 'Trial 2, 0.20, 0.0057, NA, NA, NA').replace('Trial 5, 0.56, 0.0148, -0.39, 0.0304, 0.0072', 'Trial 5, NA, NA, -0.39, 0.0304, NA'), 'cov', 'Depth', 'Level');
  assert.match(r.note, /line 3 \(Trial 2\) reports Depth but not Level; line 6 \(Trial 5\) reports Level but not Depth\. .* of these studies is left out as well/);
  assert.match(r.methods, /2 of the omitted rows reported one of the two outcomes/);
});

test('page: no such note when the omitted row reports nothing usable, both outcomes, or the data are complete again', () => {
  const p = page(), B = p.w.AlmMvPage.EXAMPLE;
  for (const miss of ['Trial 2, NA, NA, NA, NA, NA', 'Trial 2, 0.20, 0.0057, -0.60, 0.0008, NA', 'Trial 2, 0.20, 0, -0.60, 0.0008, 0.0009', 'Trial 2, 0.20, 0.0057']) {
    const r = run(p, B.replace(FULL, miss));
    assert.equal(r.last.k, 4); assert.equal(r.note, '', miss); assert.equal(r.hidden, true); assert.doesNotMatch(r.methods, /complete-case/);
  }
  run(p, B.replace(FULL, 'Trial 2, 0.20, 0.0057, NA, NA, NA'));
  const back = run(p, B); assert.equal(back.note, ''); assert.equal(back.hidden, true); assert.equal(back.last.k, 5);
  near(back.last.mu[0], 0.35342817, 2e-7, 'default PD unchanged'); near(back.last.mu[1], -0.33921518, 2e-7, 'default AL unchanged');
});
