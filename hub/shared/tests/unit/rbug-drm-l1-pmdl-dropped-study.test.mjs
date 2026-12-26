// Found while checking the dosresmeta register rows I054/I055 against the page's older linear-trend path
// (DR.fit / _studySlope / _grl), used for Paule-Mandel and DerSimonian-Laird. That path has its own
// Greenland-Longnecker loop with no failure check: a study it cannot reconstruct was dropped from the pool
// without a word. fit() now says which studies gave no slope; the page refuses (browser spec
// rbug-drm-l1-pmdl-dropped-study.spec.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = vm.createContext({});
for (const f of ['ma-core.js', 'dose-response.js']) vm.runInContext(readFileSync(new URL('../../../../shared/' + f, import.meta.url), 'utf8'), context);
const DR = context.AlmDoseResponse;
const row = (dose, cases, n, logrr, se, type) => ({ dose, cases, n, logrr, se, type });
const A = [row(0, 126, 414, 0, null, 'cc'), row(9.06, 61, 261, -0.223144, 0.223338, 'cc'), row(27, 69, 228, -0.0001, 0.233752, 'cc')];
const B = [row(0, 77, 258, 0, null, 'cc'), row(16.05, 88, 413, -0.430783, 0.221305, 'cc'), row(46.425, 24, 202, -1.07881, 0.297565, 'cc')];
// fitDR reconstructs this study (cases 90.999/15.624/6.377); the old loop's first step leaves the range.
const X = [row(0, 3, 100, 0, null, 'cc'), row(1, 50, 100, -4, Math.sqrt(0.1), 'cc'), row(2, 60, 100, -5, Math.sqrt(0.1), 'cc')];

test('the main engine fits all three studies', () => {
  const r = DR.fitDR([A, B, X].map((rows, i) => ({ id: 'ABX'[i], rows })), { method: 'fixed' });
  assert.equal(r.ok, true, r.error); assert.equal(r.k, 3);
});

test('fit() reports the study it could not use instead of pooling the rest in silence', () => {
  for (const method of ['PM', 'DL']) {
    const all = DR.fit([A, B, X], { method }), two = DR.fit([A, B], { method });
    assert.equal(all.k, 2);
    assert.deepEqual(Array.from(all.dropped), [2], 'the third study is named as dropped');
    assert.equal(all.slope, two.slope, 'the pooled slope is that of the other two studies');
    assert.deepEqual(Array.from(two.dropped), []);
  }
});

test('zero cells, a study without a reference row and cases above n are reported too', () => {
  const zero = [row(0, 0, 100, 0, null, 'cc'), row(1, 50, 100, 0.2, 0.3, 'cc'), row(2, 60, 100, 0.3, 0.3, 'cc')];
  const noRef = A.map((r) => ({ ...r, se: 0.2 }));
  const over = [row(0, 150, 100, 0, null, 'cc'), row(1, 50, 100, 0.2, 0.3, 'cc'), row(2, 60, 100, 0.3, 0.3, 'cc')];
  for (const bad of [zero, noRef, over]) assert.deepEqual(Array.from(DR.fit([A, bad, B], { method: 'DL' }).dropped), [1]);
});

test('nothing changes for data both routines reconstruct', () => {
  const r = DR.fit([A, B], { method: 'DL' });
  assert.deepEqual(Array.from(r.dropped), []);
  // origin/main at 0426cb1
  assert.equal(r.slope, MAIN.slope); assert.equal(r.se, MAIN.se); assert.equal(r.tau2, MAIN.tau2);
});
const MAIN = {"slope":-0.0123678808933075,"se":0.011693193313631601,"tau2":0.00021658993146121615};
