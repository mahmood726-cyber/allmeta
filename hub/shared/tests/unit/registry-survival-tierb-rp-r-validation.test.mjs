// registry-survival: Tier B (median + HR -> parametric pseudo-IPD with a bootstrap envelope) and the
// Royston-Parmar smoother of the vendored engine, against an independent base-R reference
// (registry-survival-tierb-rp-r-validation.R -> .json). The rest of the engine is covered by
// registry-survival-r-validation.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const RIPD = require(path.resolve(here, '../../../../shared/vendor/registry-ipd/engine.js'));
const FIX = JSON.parse(readFileSync(path.join(here, 'registry-survival-tierb-rp-r-validation.json'), 'utf8'));
const E = RIPD._;
const worst = { gamma: 0, pred: 0, time: 0, z: 0 };   // z: worst envelope limit difference as a fraction of R's interval width

test('Royston-Parmar smoother: knots, spline coefficients and S(t) equal lm.fit() on the RP basis', () => {
  for (const c of FIX.rp) {
    const fit = E.fitRoystonParmar(c.t.map((t, i) => ({ t, S: c.S[i] })));
    assert.equal(fit.df, c.df, c.id + ' df');
    fit.knots.forEach((k, j) => assert.ok(Math.abs(k - c.knots[j]) <= 1e-12 * Math.max(1, Math.abs(k)), `${c.id} knot ${j}: ${k} vs ${c.knots[j]}`));
    // The engine adds a ridge of 1e-8 to the normal equations, so coefficients agree to about 2e-4 of the largest and S(t) to 5e-5 (worst seen 2.3e-5), not to rounding.
    const scale = Math.max(...c.gamma.map(Math.abs));
    fit.gamma.forEach((g, j) => { const d = Math.abs(g - c.gamma[j]) / scale; worst.gamma = Math.max(worst.gamma, d);
      assert.ok(d <= 2e-4, `${c.id} gamma ${j}: engine ${g} R ${c.gamma[j]}`); });
    c.tg.forEach((t, j) => { const d = Math.abs(fit.predict(t) - c.pred[j]); worst.pred = Math.max(worst.pred, d);
      assert.ok(d <= 5e-5, `${c.id} S(${t}): engine ${fit.predict(t)} R ${c.pred[j]}`); });
  }
});

test('Tier B arm: times and event indicators from the same uniforms equal R; exactly E events', () => {
  for (const c of FIX.arm) {
    let i = 0;
    const ipd = E.parametricArm({ N: c.u.length, median: c.median, lambda: c.shape === 1 ? Math.log(2) / c.median : null, cutoff: c.cutoff,
      shape: c.shape === 1 ? undefined : c.shape, targetEvents: c.E === null ? undefined : c.E }, () => c.u[i++]);
    assert.equal(ipd.length, c.u.length);
    ipd.forEach((r, j) => {
      assert.equal(r.status, c.status[j], `${c.id} status ${j}`);
      const d = Math.abs(r.time - c.time[j]) / Math.max(1, Math.abs(c.time[j])); worst.time = Math.max(worst.time, d);
      assert.ok(d <= 1e-13, `${c.id} time ${j}: ${r.time} vs ${c.time[j]}`);
    });
    if (c.E !== null) assert.equal(ipd.filter(r => r.status === 1).length, c.E, c.id + ' events');
  }
});

// The engine seeds bootstrap replicate b with seed + b*0x6D2B79F5, and mulberry32 advances its state by that same
// constant on every draw, so replicate b+1 reads replicate b's random numbers shifted by one place. The parameter
// draws (median and HR multipliers) still differ between replicates, but the simulated patients are almost the same
// from one replicate to the next, so the limits move far more from one trial id to another than 1,000 independent
// replicates would. The engine is vendored (NOTICE.md: do not edit in place), so this is recorded, not fixed.
// One call at the default 1,000 replicates takes about 8 s, so two cases get 4 trial ids each and the
// median-not-reached case one. (At 250 replicates the engine's limits are also too narrow: up to 8.6 SEs from R.)
const B = 1000, nSeeds = c => (c.id === 'T1' || c.id === 'T2' ? 4 : c.id === 'T5' ? 1 : 0);
const runs = FIX.tierb.filter(c => nSeeds(c) > 0).map(c => {
  const SEEDS = nSeeds(c);
  const lim = { logHR: [[], []], rmst_diff: [[], []], median_exp: [[], []] };
  let flags, out;
  for (let s = 0; s < SEEDS; s++) {
    const trial = { nct_id: 'NCT' + c.id + '-' + s, hr: { value: c.hr, ci_low: c.hlo, ci_high: c.hhi }, arms: [
      { arm_id: 'c', label: 'Control', role: 'comparator', N: c.Nc, total_events: c.Ec, median: { value: c.cmed, ci_low: c.clo, ci_high: c.chi } },
      { arm_id: 'e', label: 'Experimental', role: 'experimental', N: c.Ne, total_events: c.Ee } ] };
    flags = []; out = E.reconstructTierB(trial, flags, { bootstrap: B });
    for (const k of Object.keys(lim)) if (out.envelope[k]) { lim[k][0].push(out.envelope[k][0]); lim[k][1].push(out.envelope[k][1]); }
  }
  return { c, lim, flags, out, SEEDS };
});
const mean = v => v.reduce((x, y) => x + y, 0) / v.length;
const sd = v => { const m = mean(v); return Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / (v.length - 1)); };
const PAIRS = [['logHR', 'logHR', 'logHR_se'], ['rmst_diff', 'rmst', 'rmst_se'], ['median_exp', 'median', 'median_se']];

test('Tier B envelope: every limit lies within 35% of the interval width of an independent R simulation (coarse)', () => {
  for (const { c, lim, flags, out, SEEDS } of runs) {
    assert.equal(out.arms[0].ipd.filter(r => r.status === 1).length, c.Ec, c.id + ' control events');
    assert.equal(out.arms[1].ipd.filter(r => r.status === 1).length, c.Ee, c.id + ' experimental events');
    assert.ok(flags.includes('assumption:parametric_exponential'));
    if (c.median_reached < 0.5) { assert.equal(out.envelope.median_exp, null, c.id + ': median not reached'); assert.ok(flags.includes('exp_median_not_reached')); }
    // Coarse only: because of the shared random numbers (below) the limits cannot be held to Monte Carlo error.
    for (const [ek, rk] of PAIRS) {
      if (ek === 'median_exp' && c.median_reached < 0.5) continue;
      const width = c[rk][1] - c[rk][0];
      for (const k of [0, 1]) for (const g of lim[ek][k]) {
        const z = Math.abs(g - c[rk][k]) / width; worst.z = Math.max(worst.z, z);
        assert.ok(z <= 0.35, `${c.id} ${ek}[${k}]: engine ${g} R ${c[rk][k]} (${(100 * z).toFixed(0)}% of the R interval width)`);
      }
    }
  }
});

test('mulberry32: a stream seeded seed + 0x6D2B79F5 is the first stream shifted by one draw (why the replicates overlap)', () => {
  const a = E.mulberry32(12345), b = E.mulberry32((12345 + 0x6D2B79F5) >>> 0);
  a(); for (let i = 0; i < 50; i++) assert.equal(a(), b());
});

test('Tier B envelope: limits vary between trial ids no more than independent replicates would allow',
  { todo: 'vendored engine reuses random numbers across bootstrap replicates; not editable here (shared/vendor/registry-ipd/NOTICE.md)' }, () => {
  let worstRatio = 0, where = '';
  for (const { c, lim, SEEDS } of runs) for (const [ek, , sk] of PAIRS) {
    if (SEEDS < 2 || (ek === 'median_exp' && c.median_reached < 0.5)) continue;
    for (const k of [0, 1]) { const iid = c[sk][k] * Math.sqrt(c.B / B), r = sd(lim[ek][k]) / iid;   // R's MC SE rescaled to 1,000 draws
      if (r > worstRatio) { worstRatio = r; where = `${c.id} ${ek}[${k}]: SD between ids ${sd(lim[ek][k]).toPrecision(3)} vs ${iid.toPrecision(3)} expected`; } }
  }
  worst.seedSdRatio = worstRatio; worst.seedSdWhere = where;
  assert.ok(worstRatio <= 2, where);
});

test('report worst differences', () => { console.log('worst', JSON.stringify(worst)); });
