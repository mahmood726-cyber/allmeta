// HTA Pro partitioned-survival engine against the independent R reference
// (hta-partsa-r-validation.R -> hta-partsa-r-validation.json; 300 models, six distributions).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');   // the page loads it before the engines
const { PartitionedSurvivalEngine } = loadHTA([...CORE, 'engine/partitioned_survival.js'], ['PartitionedSurvivalEngine'], { AlmTail });
const fx = readFixture('hta-partsa-r-validation.json');
const project = c => ({
  settings: { time_horizon: c.cycles * c.cycle_length, cycle_length: c.cycle_length, discount_rate_costs: c.drc, discount_rate_qalys: c.drq, half_cycle_correction: c.hcc },
  parameters: { os_distribution: c.os_distribution, os_params: c.os_params, os_hr: c.os_hr, pfs_distribution: c.pfs_distribution, pfs_params: c.pfs_params, pfs_hr: c.pfs_hr,
    c_pfs: c.c_pfs, c_progressed: c.c_progressed, c_death: c.c_death, u_pfs: c.u_pfs, u_progressed: c.u_progressed } });
const run = c => new PartitionedSurvivalEngine().run(project(c));
function check(cases, label) {
  let max = 0;
  for (const c of cases) {
    const r = run(c);
    assert.equal(r.cycles, c.cycles, c.id);
    for (const k of ['total_costs', 'total_qalys', 'life_years']) {
      const d = relDiff(r[k], c[k]); max = Math.max(max, d);
      assert.ok(d <= 1e-11, `${c.id} ${c.os_distribution}/${c.pfs_distribution} ${k}: page ${r[k]} R ${c[k]} (rel ${d})`);
    }
    const idx = [...new Set([0, 1, Math.ceil(c.cycles / 2), c.cycles])];
    idx.forEach((j, i) => {
      assert.ok(Math.abs(r.trace.os[j] - c.os[i]) <= 1e-13, `${c.id} OS at cycle ${j}: ${r.trace.os[j]} vs ${c.os[i]}`);
      assert.ok(Math.abs(r.trace.pfs[j] - c.pfs[i]) <= 1e-13, `${c.id} PFS at cycle ${j}`);
    });
  }
  console.log(label, cases.length, 'models, max rel diff', max);
}
const trap = fx.cases.filter(c => c.hcc === 'trapezoidal');

test('fixture holds 300 models', () => assert.equal(fx.cases.length, 300));

test('trapezoidal models with positive discount rates and utilities equal R', () => {
  check(trap.filter(c => c.drc > 0 && c.drq > 0 && c.u_progressed > 0), 'baseline:');
});

test('a discount rate of 0 is used as 0, not replaced by 3.5%', () => {
  const cases = trap.filter(c => (c.drc === 0 || c.drq === 0) && c.u_progressed > 0);
  assert.ok(cases.length >= 40);
  check(cases, 'zero discount:');
});

test('a progressed-state utility of 0 is used as 0, not replaced by 0.7', () => {
  const cases = trap.filter(c => c.u_progressed === 0);
  assert.ok(cases.length >= 10);
  check(cases, 'zero utility:');
});

test('start / end / none count exactly N cycles of person-time (as the Markov engine and heemod)', () => {
  const cases = fx.cases.filter(c => c.hcc !== 'trapezoidal');
  assert.equal(cases.length, 100);
  check(cases, 'counting methods:');
});

test('median overall survival equals the R root to 1e-9; RMST is the trapezoidal area and converges to the exact integral', () => {
  let n = 0, maxMed = 0, maxR = 0;
  for (const c of fx.cases) {
    const r = run(c).extrapolation_info;
    if (c.median_os === null) assert.equal(r.median_os, null, c.id + ' median not reached');
    else if (c.median_os > 1e-6) { const d = relDiff(r.median_os, c.median_os); maxMed = Math.max(maxMed, d); n++; assert.ok(d <= 1e-9, `${c.id} median OS ${r.median_os} vs R ${c.median_os}`); }
    if (c.rmst_os_exact !== null) {
      // trapezoid error bound: h/2 * (S(0) - S(H)) <= h/2 for a monotone curve
      const d = Math.abs(r.rmst_os - c.rmst_os_exact); maxR = Math.max(maxR, d / c.cycle_length);
      assert.ok(d <= 0.5 * c.cycle_length + 1e-9, `${c.id} RMST ${r.rmst_os} vs exact ${c.rmst_os_exact}`);
    }
  }
  console.log('median:', n, 'reached, max rel diff', maxMed, '; RMST max |trapezoid - exact| / cycle length', maxR);
});
