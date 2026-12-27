// Third review of the combined pull request (26 December 2026): for looks close together or very early, the step chosen from the
// distance between two looks was fine enough to run and not fine enough for four decimals. The bounds are now taken again on half
// the step until none moves. Reference: the same recursion at r = 960 (the bounds of 480 and 960 agree to 2e-5).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const G = createRequire(import.meta.url)('../../../../shared/gsdesign.js');
const design = (timing, o = {}) => G.boundaries({ alpha: 0.025, spend: 'LDOF', param: 1, twoSided: false, futility: 'none', beta: 0.1, infoFracs: timing, ...o });
const z = (b) => b.map((r) => r.z_eff);

test('very early looks close together: the interim and the final Z are the converged ones', () => {
  const b = z(design([0.05, 0.0505, 0.051, 1]));
  [9.9551, 9.9244, 9.8786, 1.9600].forEach((v, i) => assert.ok(Math.abs(b[i] - v) < (i === 3 ? 6e-5 : 1.1e-3), `look ${i + 1}: ${b[i]} vs ${v}`));
  const c = z(design([0.05, 0.0501, 1]));
  assert.ok(Math.abs(c[1] - 9.9696) < 1.1e-3 && Math.abs(c[2] - 1.95996) < 3e-5, String(c));
});

test('an interim Z near 10 is right to four decimals when the grid can give it', () => {
  // R (gsDesign's recursion, r = 960): 9.9551 9.9244 1.9600; the second was 9.9234 without a word
  const b = z(design([0.05, 0.0505, 1]));
  [9.9551, 9.9244, 1.9600].forEach((v, i) => assert.ok(Math.abs(b[i] - v) < 1e-4, `look ${i + 1}: ${b[i]} vs ${v}`));
});

test('two-sided alpha 0.05 with looks at 0.05, 0.0501 and 1 is computed, not a script error', () => {
  const b = design([0.05, 0.0501, 1], { alpha: 0.05, twoSided: true });
  assert.equal(b.length, 3);
  for (const r of b) assert.ok(Number.isFinite(r.z_eff));
  assert.ok(Math.abs(b[2].z_eff - 1.95996) < 3e-5);
});

test('looks whose boundary does not settle are refused with what to do', () => {
  assert.throws(() => design([0.05, 0.05005, 1]), /cannot be computed accurately .*merge or drop such looks/);
});

test('looks 0.00003 to 0.001 apart in the middle of the trial', () => {
  for (const [t, last] of [[[0.5, 0.501, 1], 1.96869], [[0.5, 0.50003, 1], 1.96860], [[0.9995, 1], 1.99433]]) {
    const b = z(design(t));
    assert.ok(Math.abs(b.at(-1) - last) < 4e-5, `${t}: ${b.at(-1)}`);
  }
});
