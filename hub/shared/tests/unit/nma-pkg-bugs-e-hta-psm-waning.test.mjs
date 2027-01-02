// HTA Pro partitioned survival model: overall survival when the treatment effect wanes
// (project parameters waning_start_year, waning_duration, os_hr).
// Class: survival predictions that are not a survival curve, or that mix two curves (classes reported in the
// 23 Dec 2026 audit of multinma, rows 9-11 and 61: predictions averaged over the wrong thing, curves that jump upwards).
// On main before this change the engine used S0(t)^HR(t) with the CURRENT hazard ratio on the whole cumulative hazard:
//   os_hr 2,   waning from year 2 over 5 years, exponential 0.2/year: OS rose in 12 monthly cycles (0.2466 at year 7,
//              above 0.2460 a month earlier); a hazard-based curve gives 0.10026 at year 7.
//   os_hr 0.5, same waning: OS at year 7 was 0.24660, exactly the comparator curve (all benefit accrued in years 0-7
//              removed); the hazard-based curve gives 0.38674.
//   The median and RMST in extrapolation_info ignored waning (RMST 7.77 years next to 5.38 life years in the same result).
// Expected values: closed form for a constant baseline hazard lam and a linear hazard-ratio path,
//   H(t) = lam * [ hr * min(t, s) + hr * a + (1 - hr) * a^2 / (2 D) + max(t - s - D, 0) ],  a = min(max(t - s, 0), D);
// for a Weibull baseline, an independent Simpson integration of HR(u) h0(u).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const { PartitionedSurvivalEngine } = loadHTA([...CORE, 'engine/partitioned_survival.js'], ['PartitionedSurvivalEngine'], { AlmTail });
const eng = new PartitionedSurvivalEngine();
const LAM = 0.2, S = 2, D = 5;
const project = (os, extra = {}, settings = {}) => ({
  settings: { time_horizon: 15, cycle_length: 1 / 12, discount_rate_costs: 0, discount_rate_qalys: 0, ...settings },
  parameters: { pfs_distribution: 'exponential', pfs_params: { rate: 0.5 }, pfs_hr: 1, ...os, ...extra },
});
const expo = hr => ({ os_distribution: 'exponential', os_params: { rate: LAM }, os_hr: hr });
const waning = { waning_start_year: S, waning_duration: D };
const exactH = (t, hr) => { const a = Math.min(Math.max(t - S, 0), D); return LAM * (hr * Math.min(t, S) + hr * a + (1 - hr) * a * a / (2 * D) + Math.max(t - S - D, 0)); };

for (const hr of [0.5, 2, 0.25, 1.5]) {
  test(`exponential baseline, os_hr ${hr}: the trace is exp(-integral of HR(u) h0(u)) at every cycle`, () => {
    const r = eng.run(project(expo(hr), waning));
    r.trace.time.forEach((t, i) => assert.ok(Math.abs(r.trace.os[i] - Math.exp(-exactH(t, hr))) <= 1e-12, `t=${t}: ${r.trace.os[i]} vs ${Math.exp(-exactH(t, hr))}`));
  });
  test(`os_hr ${hr}: survival never rises and nobody returns from the dead state`, () => {
    const r = eng.run(project(expo(hr), waning));
    for (let i = 1; i < r.trace.os.length; i++) {
      assert.ok(r.trace.os[i] <= r.trace.os[i - 1] + 1e-15, `OS rises at cycle ${i}`);
      assert.ok(r.trace.dead[i] >= r.trace.dead[i - 1] - 1e-15, `dead falls at cycle ${i}`);
    }
  });
}

test('a benefit accrued before and during waning is kept: the treated curve stays above the comparator curve', () => {
  const r = eng.run(project(expo(0.5), waning));
  const at = y => r.trace.os[Math.round(y * 12)];
  assert.ok(Math.abs(at(7) - 0.386741) < 1e-6, `year 7: ${at(7)}`);
  for (const y of [3, 5, 7, 10, 15]) assert.ok(at(y) > Math.exp(-LAM * y) + 1e-3, `year ${y}`);
  // after waning the two curves have the same hazard: their ratio stays constant
  const ratio = y => at(y) / Math.exp(-LAM * y);
  assert.ok(Math.abs(ratio(8) - ratio(15)) < 1e-12);
});

test('before waning starts, with os_hr 1, and with no waning, the numbers are the ones the engine gave before', () => {
  const plain = eng.run(project(expo(0.5)));
  plain.trace.time.forEach((t, i) => assert.equal(plain.trace.os[i], Math.exp(-LAM * 0.5 * t)));
  const w = eng.run(project(expo(0.5), waning));
  w.trace.time.forEach((t, i) => { if (t <= S) assert.equal(w.trace.os[i], plain.trace.os[i]); });
  const hr1 = eng.run(project(expo(1), waning));
  hr1.trace.time.forEach((t, i) => assert.ok(Math.abs(hr1.trace.os[i] - Math.exp(-LAM * t)) <= 1e-13));
});

test('Weibull baseline: the trace agrees with an independent Simpson integration of HR(u) h0(u)', () => {
  const scale = 6, shape = 1.4, hr = 0.6;
  const r = eng.run(project({ os_distribution: 'weibull', os_params: { scale, shape }, os_hr: hr }, waning));
  const h0 = u => (shape / scale) * Math.pow(u / scale, shape - 1);
  const hrAt = u => (u <= S ? hr : hr + Math.min(1, (u - S) / D) * (1 - hr));
  const simpson = (f, a, b, n = 4000) => { const h = (b - a) / n; let s = f(a) + f(b); for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
  for (const y of [2, 3, 4.5, 7, 9, 15]) {
    const H = hr * Math.pow(Math.min(y, S) / scale, shape) + (y > S ? simpson(u => hrAt(u) * h0(u), S, Math.min(y, S + D)) + (y > S + D ? Math.pow(y / scale, shape) - Math.pow((S + D) / scale, shape) : 0) : 0);
    const got = r.trace.os[Math.round(y * 12)];
    assert.ok(Math.abs(got - Math.exp(-H)) <= 2e-6, `year ${y}: ${got} vs ${Math.exp(-H)}`);
  }
});

test('median, RMST and landmark survival in extrapolation_info describe the waned curve of the trace', () => {
  const r = eng.run(project(expo(0.5), waning));
  const info = r.extrapolation_info;
  assert.ok(Math.abs(info.rmst_os - r.life_years) < 1e-9, `RMST ${info.rmst_os} vs undiscounted life years ${r.life_years}`);
  assert.ok(Math.abs(info.survival_at_timepoints['10y'].os - r.trace.os[120]) < 1e-12);
  // median: H(t) = log 2 inside the waning window, solved from the closed form
  let lo = S, hi = S + D; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (exactH(m, 0.5) < Math.LN2) lo = m; else hi = m; }
  assert.ok(Math.abs(info.median_os - lo) < 1e-9, `median ${info.median_os} vs ${lo}`);
});

test('the result does not depend on the cycle length beyond the trapezoid rule (weekly vs monthly cycles)', () => {
  const m = eng.run(project(expo(0.5), waning));
  const w = eng.run(project(expo(0.5), waning, { cycle_length: 1 / 48 }));
  for (const y of [3, 7, 12]) assert.ok(Math.abs(m.trace.os[Math.round(y * 12)] - w.trace.os[Math.round(y * 48)]) <= 1e-12);
});
