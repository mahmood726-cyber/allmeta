// Related-package register row 119 (metapower mpower, test_type = "one-tailed", odds ratio below 1): a protective
// effect gets a power of 0 without a word. The power page copies metapower: for d and r it refuses negative sizes,
// but a 2x2 table with an odds ratio below 1 is accepted and the one-sided power is shown as 0.0% in both columns.
// Kept (it is what R returns); this test asks for a visible note with the power in the direction of the effect.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const M = createRequire(import.meta.url)(join(here, '..', '..', '..', '..', 'powerma', 'metapower.js'));
// 5 15 10 10: OR = 5 * 10 / (15 * 10) = 1/3; its mirror 10 10 5 15 has OR = 3 and the same variance
const prot = { studySize: 40, k: 4, i2: 0.5, esType: 'or', conTable: [5, 15, 10, 10], testType: 'one-tailed' };
const mirror = { ...prot, conTable: [10, 10, 5, 15] };

test('row 119: one-sided power for an odds ratio of 1/3 is shown as R returns it (0), and the mirror table gives the real power', () => {
  const a = M.mpower(prot), b = M.mpower(mirror);
  assert.ok(a.r.fixed < 1e-6 && a.exact.fixed < 1e-6 && a.exact.random < 1e-3, 'kept as metapower: ' + a.exact.fixed);
  // by hand: ln 3 = 1.0986, v = 1/5 + 1/15 + 1/10 + 1/10 = 0.4667, ncp = 1.0986 / sqrt(0.4667 / 4) = 3.216, power = Phi(3.216 - 1.645) = 0.942
  assert.ok(Math.abs(b.exact.fixed - 0.942) < 0.001);
  assert.ok(Math.abs(a.exact.effect + b.exact.effect) < 1e-12 && Math.abs(a.exact.variance - b.exact.variance) < 1e-15);
});

test('row 119: a note says that the one-sided test looks for an odds ratio above 1 and gives the power in the direction of the effect', () => {
  const a = M.mpower(prot), b = M.mpower(mirror), note = a.notes.find((t) => /odds ratio above 1/.test(t));
  assert.ok(note, 'note present: ' + JSON.stringify(a.notes));
  assert.match(note, /odds ratio is 0\.333/); assert.match(note, /94\.2%/);
  assert.ok(a.direction, 'result carries the power in the direction of the effect');
  assert.ok(Math.abs(a.direction.fixed - b.exact.fixed) < 1e-12 && Math.abs(a.direction.random - b.exact.random) < 1e-12);
  // no note when the odds ratio is above 1, or when the test is two-sided (where the direction does not matter)
  assert.equal(b.notes.some((t) => /odds ratio above 1/.test(t)), false);
  const two = M.mpower({ ...prot, testType: 'two-tailed' }), twoM = M.mpower({ ...mirror, testType: 'two-tailed' });
  assert.equal(two.notes.some((t) => /odds ratio above 1/.test(t)), false);
  assert.ok(Math.abs(two.exact.fixed - twoM.exact.fixed) < 1e-12 && Math.abs(two.exact.random - twoM.exact.random) < 1e-12);
});

// Second review (reviewer A), nits 1 and 2: with an odds ratio just below 1 the power in the wrong direction is not
// "close to 0" (it is about the significance level), the odds ratio must not be printed as "1 (below 1)", and the note
// must say that the table "Power by number of studies" uses the same direction.
test('row 119: odds ratio just below 1 (20000 20001 20001 20000): the note does not say "close to 0" or "is 1 (below 1)", and names the table by number of studies', async () => {
  const { createRequire } = await import('node:module'); const { fileURLToPath } = await import('node:url'); const { dirname, join } = await import('node:path');
  const MP = createRequire(import.meta.url)(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'powerma', 'metapower.js'));
  const r = MP.mpower({ studySize: 80002, k: 4, i2: 0.5, esType: 'or', conTable: [20000, 20001, 20001, 20000], testType: 'one-tailed' });
  // by hand: ln OR = 2 ln(20000 / 20001) = -1.0e-4, v = 2 / 20000 + 2 / 20001 = 2.0e-4, ncp = -1e-4 / sqrt(5e-5) = -0.0141,
  // power = 1 - Phi(1.6449 + 0.0141) = 0.0486: about the level, not close to 0
  assert.ok(Math.abs(r.exact.fixed - 0.0486) < 0.0005, String(r.exact.fixed));
  const note = r.notes.find((t) => /One-sided test/.test(t)); assert.ok(note, JSON.stringify(r.notes));
  assert.doesNotMatch(note, /close to 0/); assert.doesNotMatch(note, /is 1 \(below 1\)/); assert.match(note, /0\.9999 \(below 1\)/);
  assert.match(note, /at most about the significance level/); assert.match(note, /Power by number of studies/);
  // the strongly protective table keeps its values
  const s = MP.mpower({ studySize: 40, k: 4, i2: 0.5, esType: 'or', conTable: [5, 15, 10, 10], testType: 'one-tailed' });
  const n2 = s.notes.find((t) => /One-sided test/.test(t)); assert.match(n2, /0\.333 \(below 1\)/); assert.match(n2, /94\.2%/); assert.match(n2, /72\.4%/); assert.doesNotMatch(n2, /close to 0/);
});
