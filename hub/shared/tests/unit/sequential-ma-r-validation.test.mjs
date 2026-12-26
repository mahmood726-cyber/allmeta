// shared/sequential-ma.js (sequential-ma page; boundary engine of the tsa page) against R
// (fixture written by sequential-ma-r-validation.R):
//   exact         independent R implementation: exact recursion + uniroot, every family / sidedness / convention
//   rtsa          RTSA 0.2.2 boundaries(): efficacy, non-binding futility, information inflation root
//   page_default  the page's own design (two-sided, "total" convention, beta 0.20, non-binding futility):
//                 RTSA's beta_boundary() / inf_warp() applied to the exact total-convention efficacy boundaries
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('../../../../shared/sequential-ma.js');
const FIX = JSON.parse(readFileSync(new URL('./sequential-ma-r-validation.json', import.meta.url), 'utf8'));
const val = x => (x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const looks = t => t.map(x => ({ t: x, z: 0 }));

test('fixture: reference self-check against mvtnorm, RTSA 0.2.2', () => {
  assert.ok(FIX.pmvnorm_max_abs_diff < 1e-10, String(FIX.pmvnorm_max_abs_diff));
  assert.equal(FIX.RTSA, '0.2.2');
  assert.ok(FIX.exact.length >= 130 && FIX.rtsa.length >= 90 && FIX.page_default.length >= 20, `${FIX.exact.length} ${FIX.rtsa.length} ${FIX.page_default.length}`);
});

// measured: 585 boundaries, max |page - R| 1.2e-8. Before the mesh was kept fine beyond |z| = 3 it was 2.4e-6 (a boundary
// of 16.4 at 2% information) and 1.0e-6 at looks 2% apart.
test('efficacy boundaries and alpha spent equal the exact R solution (1e-7 in z) for OBF / Pocock / linear, 1- and 2-sided, both conventions', () => {
  let n = 0, worst = 0, worstSpend = 0;
  for (const c of FIX.exact) {
    const r = M.computeBoundary(looks(c.t), { alpha: c.alpha, family: c.family, sided: c.sided, spendingConvention: c.convention });
    r.looks.forEach((l, k) => {
      const w = val(c.b[k]);
      if (!Number.isFinite(w)) assert.ok(!Number.isFinite(l.alpha_boundary), `t ${c.t} look ${k + 1}: page ${l.alpha_boundary}, R Inf`);
      else { const d = Math.abs(l.alpha_boundary - w); worst = Math.max(worst, d); n++;
        assert.ok(d < 1e-7, `${c.family} sided ${c.sided} ${c.convention} alpha ${c.alpha} t [${c.t}] look ${k + 1}: page ${l.alpha_boundary}, R ${w}`); }
      const ds = Math.abs(l.spend_alpha - c.spend[k]); worstSpend = Math.max(worstSpend, ds);
      assert.ok(ds < 1e-15 + 1e-10 * c.spend[k], `alpha spent, look ${k + 1}: page ${l.spend_alpha}, R ${c.spend[k]}`);
    });
  }
  console.log(`exact: ${FIX.exact.length} designs, ${n} finite boundaries, max |page - R| ${worst.toExponential(2)}; alpha spent max ${worstSpend.toExponential(2)}`);
  assert.ok(n >= 500, String(n));
});

test('per-side convention equals RTSA 0.2.2 boundaries(): efficacy, non-binding futility and inflation root', () => {
  let nE = 0, nF = 0, n20 = 0, wE = 0, wF = 0, wR = 0;
  for (const c of FIX.rtsa) {
    const tag = `t [${c.t}] alpha ${c.alpha} beta ${c.beta} sided ${c.sided} ${c.family}/${c.futilityFamily} futility ${c.futility}`;
    const r = M.computeBoundary(looks(c.t), { alpha: c.alpha, beta: c.beta, family: c.family, futilityFamily: c.futilityFamily, sided: c.sided,
      futility: c.futility, spendingConvention: 'per-side' });
    r.looks.forEach((l, k) => {
      // RTSA writes 20 where its search does not reach the boundary (early O'Brien-Fleming looks, e.g. the exact 6.23 at
      // t = 0.125); the page's value there is covered by the exact test above
      if (c.efficacy[k] === 20) { assert.ok(l.alpha_boundary > 6, `${tag} look ${k + 1}`); n20++; }
      else { const d = Math.abs(l.alpha_boundary - c.efficacy[k]); wE = Math.max(wE, d); nE++;
        assert.ok(d < 2e-5, `${tag} look ${k + 1}: efficacy page ${l.alpha_boundary}, RTSA ${c.efficacy[k]}`); }
      if (!c.futility) return;
      const w = c.fut[k];
      if (w === null) assert.ok(l.futility_boundary === null, `${tag} look ${k + 1}: RTSA has no futility boundary, page ${l.futility_boundary}`);
      else { assert.ok(l.futility_boundary !== null, `${tag} look ${k + 1}: page has no futility boundary, RTSA ${w}`);
        const df = Math.abs(l.futility_boundary - w); wF = Math.max(wF, df); nF++;
        assert.ok(df < 1e-5, `${tag} look ${k + 1}: futility page ${l.futility_boundary}, RTSA ${w}`); }
    });
    if (c.futility) { const dr = Math.abs(r.infoInflation - c.root); wR = Math.max(wR, dr); assert.ok(dr < 1e-5, `${tag}: root page ${r.infoInflation}, RTSA ${c.root}`); }
  }
  console.log(`RTSA: ${FIX.rtsa.length} designs; efficacy ${nE} looks max ${wE.toExponential(2)}; futility ${nF} looks max ${wF.toExponential(2)}; root max ${wR.toExponential(2)}; ${n20} looks where RTSA has no boundary`);
  assert.ok(nE >= 300 && nF >= 100, `${nE} ${nF}`);
});

test('page default (total convention, beta 0.20, futility on): efficacy exact, futility as RTSA\'s rule on those boundaries', () => {
  let nF = 0, wE = 0, wF = 0, wR = 0;
  for (const c of FIX.page_default) {
    const tag = `t [${c.t}] alpha ${c.alpha} ${c.family}`;
    const r = M.computeBoundary(looks(c.t), { alpha: c.alpha, family: c.family, futility: true, beta: 0.20 });
    r.looks.forEach((l, k) => {
      const d = Math.abs(l.alpha_boundary - c.efficacy[k]); wE = Math.max(wE, d);
      assert.ok(d < 1e-6, `${tag} look ${k + 1}: efficacy page ${l.alpha_boundary}, R ${c.efficacy[k]}`);
      const w = c.fut[k];
      if (w === null || w <= 0) assert.ok(l.futility_boundary === null, `${tag} look ${k + 1}: no futility boundary in R, page ${l.futility_boundary}`);
      else { assert.ok(l.futility_boundary !== null, `${tag} look ${k + 1}: page has no futility boundary, R ${w}`);
        const df = Math.abs(l.futility_boundary - w); wF = Math.max(wF, df); nF++;
        assert.ok(df < 5e-6, `${tag} look ${k + 1}: futility page ${l.futility_boundary}, R ${w}`); }
    });
    const dr = Math.abs(r.infoInflation - c.root); wR = Math.max(wR, dr);
    assert.ok(dr < 5e-6, `${tag}: root page ${r.infoInflation}, R ${c.root}`);
  }
  console.log(`page default: ${FIX.page_default.length} designs; efficacy max ${wE.toExponential(2)}; futility ${nF} looks max ${wF.toExponential(2)}; root max ${wR.toExponential(2)}`);
  assert.ok(nF >= 40, String(nF));
});

test('decisions follow the boundaries: first crossing wins, later looks are "after-stop"', () => {
  // z paths built from the R boundaries: just inside / just outside at a chosen look
  let n = 0;
  for (const c of FIX.page_default.filter((_, i) => i % 5 === 0)) {     // every call re-solves the design: six designs
    const K = c.t.length;
    for (let stop = 0; stop < K; stop++) for (const kind of ['reject', 'futility']) {
      const f = c.fut[stop]; if (kind === 'futility' && (f === null || f <= 1e-3)) continue;
      const z = c.t.map((_, k) => {
        const mid = c.fut[k] !== null && c.fut[k] > 0 ? (c.fut[k] + c.efficacy[k]) / 2 : c.efficacy[k] / 2;
        if (k !== stop) return mid;
        return kind === 'reject' ? -(c.efficacy[k] + 1e-3) : f - 1e-3;
      });
      if (z.some((v, k) => k < stop && c.fut[k] !== null && c.fut[k] > 0 && Math.abs(c.fut[k] - c.efficacy[k]) < 2e-3)) continue;
      const r = M.computeBoundary(c.t.map((t, k) => ({ t, z: z[k] })), { alpha: c.alpha, family: c.family, futility: true, beta: 0.20 });
      const want = c.t.map((_, k) => (k < stop ? 'continue' : k === stop ? (kind === 'reject' ? 'reject-H0' : 'futility') : 'after-stop'));
      assert.deepEqual(r.looks.map(l => l.decision), want, `t [${c.t}] ${c.family} alpha ${c.alpha} ${kind} at look ${stop + 1}`);
      assert.equal(r.decision, kind === 'reject' ? 'reject-H0' : 'futility'); n++;
    }
  }
  assert.ok(n >= 15, String(n));
});
