// gsdesign page: a design with a very early first look must not stop with a root-finder message.
// With O'Brien-Fleming-type spending the first look at 5% to 15% of the information spends less than 1e-9, so the
// group-sequential design IS the fixed design to rounding: the information needed equals the fixed-design value and
// the search for it starts exactly on its answer, where rounding decided the sign. The page then showed
// "f() values at end points not of opposite sign" for, e.g., looks at 10% and 100%.
// Independent reference: _gs-exact-oracle.mjs-style recursion (inline, so this file stands alone on its branch).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const G = require('../../../../shared/gsdesign.js');

const Z975 = 1.959963984540054;
const TIMINGS = [[0.1, 1], [0.05, 1], [0.01, 1], [0.15, 1], [0.05, 0.1, 1]];

for (const twoSided of [false, true]) {
  test(`OBF-type spending, ${twoSided ? 'two' : 'one'}-sided: early first looks give the fixed design, not an error`, () => {
    for (const infoFracs of TIMINGS) {
      const rows = G.boundaries({ alpha: twoSided ? 0.05 : 0.025, infoFracs, spend: 'obf', twoSided, futility: 'none', beta: 0.1 });
      const d = rows.design, K = infoFracs.length;
      assert.ok(Math.abs(rows[K - 1].z_eff - Z975) < 1e-6, `${infoFracs}: final bound ${rows[K - 1].z_eff}`);
      assert.ok(d.nI[K - 1] >= 1 && d.nI[K - 1] < 1 + 1e-6, `${infoFracs}: inflation ${d.nI[K - 1]}`);
      assert.ok(rows[0].z_eff > Z975 / Math.sqrt(infoFracs[0]), `${infoFracs}: first bound ${rows[0].z_eff}`);
      // power at the design effect is the stated 90% (final look only: the early spend is below 1e-9)
      const pw = d.upper.prob[1].reduce((x, y) => x + y, 0);
      assert.ok(Math.abs(pw - 0.9) < 1e-6, `${infoFracs}: power ${pw}`);
    }
  });
}

test('designs whose first look does spend are unchanged (gsDesign 4.0.0 values)', () => {
  // gsDesign(k = 2, test.type = 1, alpha = 0.025, beta = 0.1, timing = c(0.2, 1), sfu = sfLDOF)
  const rows = G.boundaries({ alpha: 0.025, infoFracs: [0.2, 1], spend: 'obf', twoSided: false, futility: 'none', beta: 0.1 });
  assert.ok(Math.abs(rows[0].z_eff - 4.8769) < 5e-5); assert.ok(Math.abs(rows[1].z_eff - 1.9600) < 5e-5);
  assert.ok(Math.abs(rows.design.nI[1] - 1.000001197) < 1e-8);
});

test('the root finder still refuses a bracket that does not hold the answer', () => {
  assert.throws(() => G.uniroot(x => x * x + 1, 0, 1, 1e-6), /not of opposite sign/);
});

// second check, 26 December 2026: with two early looks close together (8% and 8.1%) the grid error at r = 18 (3e-6 to
// 5e-6 in power) is above the 1e-6 tolerance, and the root-finder message came back. The design now restarts on a finer grid.
test('two early looks close together give the fixed design too', () => {
  for (const twoSided of [false, true]) for (const beta of [0.1, 0.2]) for (const infoFracs of [[0.08, 0.081, 1], [0.05, 0.0505, 1], [0.05, 0.06, 1]]) {
    const rows = G.boundaries({ alpha: twoSided ? 0.05 : 0.025, infoFracs, spend: 'obf', twoSided, futility: 'none', beta });
    assert.ok(Math.abs(rows[2].z_eff - Z975) < 1e-6, String(rows[2].z_eff)); assert.ok(Math.abs(rows.design.inflation - 1) < 1e-6);
    assert.ok(Math.abs(rows.design.upper.prob[1].reduce((x, y) => x + y, 0) - (1 - beta)) < 1e-5);
  }
});
