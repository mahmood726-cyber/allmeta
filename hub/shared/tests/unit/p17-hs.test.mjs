// Hunter-Schmidt panel engine (correlation-ma/hs-core.js) against psychmeta 2.7.0 ma_r
// (p17-hs-reference.R -> p17-hs-reference.json): bare-bones and individual correction for
// measurement error, every reported quantity, 57 inputs (psychmeta and synthetic datasets).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const HS = require('../../../../correlation-ma/hs-core.js');
const ref = JSON.parse(readFileSync(new URL('./p17-hs-reference.json', import.meta.url)));
const TOL = 1e-10;
const close = (a, b, what) => {
  if (b === null) return assert.ok(a === null || a === undefined || Number.isNaN(a), what + ': expected null, got ' + a);
  assert.ok(Math.abs(a - b) <= TOL * Math.max(1, Math.abs(b)), `${what}: app ${a} vs psychmeta ${b}`);
};
const BB = { k: 'k', N: 'N', mean_r: 'mean_r', var_r: 'var_r', var_e: 'var_e', var_res: 'var_res', sd_r: 'sd_r', se_r: 'se_r', sd_e: 'sd_e', sd_res: 'sd_res', CI_LL_95: 'ci_lo', CI_UL_95: 'ci_hi', CR_LL_80: 'cr_lo', CR_UL_80: 'cr_hi' };
const TS = { mean_rho: 'mean_rho', var_r_c: 'var_r_c', var_e_c: 'var_e_c', var_rho: 'var_rho', sd_r_c: 'sd_r_c', se_r_c: 'se_r_c', sd_e_c: 'sd_e_c', sd_rho: 'sd_rho', CI_LL_95: 'ci_lo', CI_UL_95: 'ci_hi', CR_LL_80: 'cr_lo', CR_UL_80: 'cr_hi' };

test('reference corpus is the full set', () => {
  assert.equal(ref.cases.length, 57);
  assert.equal(ref.psychmeta, '2.7.0');
});
for (const c of ref.cases) {
  test('psychmeta ma_r: ' + c.id, () => {
    const studies = c.r.map((r, i) => ({ label: 'S' + (i + 1), r, n: c.n[i], rxx: c.rxx ? c.rxx[i] : undefined, ryy: c.ryy ? c.ryy[i] : undefined }));
    const o = HS.analyse(studies);
    assert.equal(o.refused, false);
    for (const [rk, ak] of Object.entries(BB)) close(o.barebones[ak], c.barebones[rk], 'barebones.' + rk);
    if (c.true_score) {
      assert.ok(o.corrected && !o.corrected.refused, 'corrected result expected');
      for (const [rk, ak] of Object.entries(TS)) close(o.corrected[ak], c.true_score[rk], 'true_score.' + rk);
    } else assert.equal(o.corrected, null);
  });
}

test('refusals: fewer than 2 studies; missing reliabilities give bare-bones only; corrected |rho| >= 1 is kept and counted', () => {
  assert.equal(HS.analyse([{ label: 'A', r: 0.3, n: 40 }]).refused, true);
  const part = HS.analyse([{ label: 'A', r: 0.3, n: 40, rxx: 0.8, ryy: 0.8 }, { label: 'B', r: 0.2, n: 50 }]);
  assert.equal(part.corrected, null); assert.deepEqual(part.missing, ['B']);
  const big = HS.analyse([{ label: 'A', r: 0.9, n: 40, rxx: 0.5, ryy: 0.6 }, { label: 'B', r: 0.2, n: 50, rxx: 0.8, ryy: 0.8 }]);
  assert.equal(big.corrected.refused, false); assert.equal(big.corrected.n_beyond_1, 1);
});

test('reliability box: label, rxx, ryy; bad and repeated lines are named', () => {
  const p = HS.parseReliabilities('# label, rxx, ryy\nSmith, Jones (2010), 0.8, 0.9\nB, 1, 0.7\nC, 0, 0.7\nB, 0.8, 0.8\nD, .8');
  assert.deepEqual(p.map['Smith, Jones (2010)'], { rxx: 0.8, ryy: 0.9 });
  assert.deepEqual(p.map.B, { rxx: 1, ryy: 0.7 });
  assert.deepEqual(p.rejected.map(x => x.line), [4, 5, 6]);
});

test('R script reproduces the analysis with psychmeta', () => {
  const s = HS.rScript([{ label: 'A "x"', r: 0.3, n: 40, rxx: 0.8, ryy: 0.9 }, { label: 'B', r: 0.2, n: 50, rxx: 0.7, ryy: 1 }]);
  assert.match(s, /library\(psychmeta\)/);
  assert.match(s, /label = c\("A \\"x\\"", "B"\)/);
  assert.match(s, /rxx = c\(0.8, 0.7\)/);
  assert.match(s, /ma_method = "ic"/);
  assert.match(HS.rScript([{ label: 'A', r: 0.3, n: 40 }, { label: 'B', r: 0.2, n: 50 }]), /ma_method = "bb"/);
});
