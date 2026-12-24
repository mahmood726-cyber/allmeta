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
