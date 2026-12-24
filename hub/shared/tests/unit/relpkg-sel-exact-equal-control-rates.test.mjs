// exact-rare-events (shared/gmeta-exact.js, port of R gmeta "exact1"): when every study has the same control-arm event
// proportion, the starting values of the weights divide by the variance of those proportions (0), and the page stopped
// with "function cannot be evaluated at initial parameters", which tells the reader nothing about their data.
// Found with the related-package fault register, rma.exact row 211 (exact interval fails when the studies agree).
// Wanted: still no result (the method is R gmeta's, which has no defined start here), but the reason in plain words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const G = require(new URL('shared/gmeta-exact.js', root).pathname);
const msg = (x, n, y, m) => { try { G.exact1(x, n, y, m); return ''; } catch (e) { return e.message; } };

test('equal control-arm proportions: refused with the reason, not with an optimiser message', () => {
  // by hand: y/m = 0.06 in each study, sample variance 0, so b1 = mu (mu (1 - mu) / 0 - 1) is infinite
  for (const [x, n, y, m] of [
    [[3, 3, 3], [100, 100, 100], [6, 6, 6], [100, 100, 100]],
    [[10, 20, 30], [1000, 1000, 1000], [30, 30, 30], [1000, 1000, 1000]],
    [[1, 2], [50, 100], [3, 6], [50, 100]], // 3/50 = 6/100
    [[0, 0, 0], [100, 100, 100], [6, 6, 6], [100, 100, 100]], // no treated events: the one-arm start has the same division
  ]) {
    const e = msg(x, n, y, m);
    assert.notEqual(e, '', 'no result is expected');
    assert.doesNotMatch(e, /initial parameters/, 'optimiser wording reached the reader: ' + e);
    assert.match(e, /same control-arm event proportion in every study/);
    assert.match(e, /variance/);
  }
  assert.match(msg([3, 3, 3], [100, 100, 100], [6, 6, 6], [100, 100, 100]), /0\.06/);
});

// Second review (reviewer D): equality has to be decided on the counts, not on a floating-point variance. For 5/100, 9/100,
// 10/100 or 20/100 the mean of three equal proportions differs from the proportion in the last bit, so the computed variance
// is about 1e-34 instead of 0 and the start is about 1e30 instead of infinite. Then either the optimiser message came back
// (10/100, 20/100, 3/70) or a number was printed whose "fit" is only the starting value passed through (5/100, 9/100).
// In exact arithmetic y1/m1 = y2/m2 = ... is y_i m_1 = y_1 m_i for every i; the variance is 0 and there is no start.
test('equal control-arm proportions are recognised from the counts, whatever the floating-point variance', () => {
  const rep = (v, k) => Array(k).fill(v);
  const cases = [];
  for (const yy of [5, 9, 10, 20]) cases.push([rep(3, 3), rep(100, 3), rep(yy, 3), rep(100, 3)]);
  for (const yy of [11, 21]) cases.push([rep(3, 5), rep(100, 5), rep(yy, 5), rep(100, 5)]);
  cases.push([[1, 2, 3], [10, 30, 70], [1, 3, 7], [10, 30, 70]]); // 1/10 = 3/30 = 7/70
  cases.push([[1, 1, 1], [70, 70, 70], [3, 3, 3], [70, 70, 70]]); // 3/70: not on the integration grid
  cases.push([[1, 3, 8], [100, 200, 400], [5, 10, 20], [100, 200, 400]]);
  cases.push([[0, 0, 0], [100, 100, 100], [9, 9, 9], [100, 100, 100]]); // one-arm start, same division
  cases.push([[0, 0, 0], [100, 100, 100], [10, 10, 10], [100, 100, 100]]);
  for (const [x, n, y, m] of cases) {
    assert.ok(y.every((v, i) => v * m[0] === y[0] * m[i]), 'test input: proportions are equal by cross-multiplication');
    const e = msg(x, n, y, m), tag = y.map((v, i) => v + '/' + m[i]).join(' ');
    assert.notEqual(e, '', tag + ': a number was shown, but the weights fit has no starting point');
    assert.doesNotMatch(e, /initial parameters/, tag + ': optimiser wording reached the reader');
    assert.match(e, /same control-arm event proportion in every study/, tag);
  }
  // the stated proportion is the exact one, not a rounded mean
  assert.match(msg([3, 3, 3], [100, 100, 100], [9, 9, 9], [100, 100, 100]), /\(0\.09\)/);
  assert.match(msg([1, 2, 3], [10, 30, 70], [1, 3, 7], [10, 30, 70]), /\(0\.1\)/);
});

test('proportions that differ, even slightly, are still analysed', () => {
  // 9/100, 9/100, 10/100 and 9/100, 9/100, 9/101: not equal by cross-multiplication, variance > 0, a start exists
  for (const [x, n, y, m] of [
    [[3, 3, 3], [100, 100, 100], [9, 9, 10], [100, 100, 100]],
    [[3, 3, 3], [100, 100, 100], [9, 9, 9], [100, 100, 101]],
  ]) {
    assert.equal(msg(x, n, y, m), '');
    const r = G.exact1(x, n, y, m);
    assert.ok(Number.isFinite(r.mean) && r.ci[0] < r.mean && r.mean < r.ci[1] && r.pvalue > 0 && r.pvalue < 1);
  }
});

test('control-arm proportions more spread out than the method allows: also refused in words', () => {
  // y/m = 0, 1 : mean 0.5, variance 0.5 > mu (1 - mu) = 0.25, so b1 = 0.5 (0.25 / 0.5 - 1) = -0.25 and log(b1) is undefined
  const e = msg([1, 2], [10, 10], [0, 10], [10, 10]);
  assert.notEqual(e, ''); assert.doesNotMatch(e, /initial parameters/); assert.match(e, /differ too much between studies/);
});

test('data that could be analysed before give the same numbers', () => {
  const r = G.exact1([3, 5, 2], [100, 120, 90], [6, 7, 9], [100, 110, 95]);
  // values printed by main before the change
  assert.ok(Math.abs(r.mean - (-0.8136427649525786)) < 1e-12 && Math.abs(r.ci[0] - (-1.6492523762268911)) < 1e-12 && Math.abs(r.ci[1] - (-0.053659727902476764)) < 1e-12);
  assert.ok(Math.abs(r.orHat - 0.41483741563083143) < 1e-12 && Math.abs(r.pvalue - 0.03555451126975773) < 1e-12);
  const src = readFileSync(new URL('exact-rare-events/index.html', root), 'utf8');
  assert.match(src, /No result: " \+ e\.message/); // the page prints the engine's reason
});
