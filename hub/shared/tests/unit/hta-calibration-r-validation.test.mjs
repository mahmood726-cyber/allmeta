// HTA Pro calibration engine against the independent R reference in hta-calibration-r-validation.R
// (fixture: hta-calibration-r-validation.json, regenerate with Rscript).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadHTA, CORE, HTA_SRC, readFixture, relDiff } from './_hta_load.mjs';

const tailSrc = fs.readFileSync(path.join(HTA_SRC, '../../shared/upper-tail.js'), 'utf8');
const AlmTail = vm.runInNewContext(tailSrc + '; AlmTail', { Math });
const { CalibrationEngine } = loadHTA([...CORE, 'utils/mathUtils.js', 'engine/markov.js', 'engine/calibration.js'], ['CalibrationEngine'], { AlmTail });
const fx = readFixture('hta-calibration-r-validation.json');
const STATE = { H: 'healthy', S: 'sick', D: 'dead' };

function project(c, values) {
  const v = { p_hs: c.true[0], p_sd: c.true[1], p_hd: c.true[2], ...values };
  return { version: '0.1', metadata: { id: c.id }, model: { type: 'markov_cohort' },
    settings: { time_horizon: 20, cycle_length: 1, discount_rate_costs: 0, discount_rate_qalys: 0, half_cycle_correction: 'none', starting_age: 50 },
    parameters: { p_hs: { value: v.p_hs }, p_sd: { value: v.p_sd }, p_hd: { value: v.p_hd } },
    states: { healthy: { label: 'Healthy', initial_probability: 1, cost: 0, utility: 1 },
      sick: { label: 'Sick', initial_probability: 0, cost: 0, utility: 0.5 },
      dead: { label: 'Dead', type: 'absorbing', initial_probability: 0, cost: 0, utility: 0 } },
    transitions: { hh: { from: 'healthy', to: 'healthy', probability: 'complement' }, hs: { from: 'healthy', to: 'sick', probability: 'p_hs' },
      hd: { from: 'healthy', to: 'dead', probability: 'p_hd' }, ss: { from: 'sick', to: 'sick', probability: 'complement' },
      sd: { from: 'sick', to: 'dead', probability: 'p_sd' }, dd: { from: 'dead', to: 'dead', probability: 1 } },
    strategies: { base: { label: 'Base', is_comparator: true, parameter_overrides: {} } } };
}
const targets = c => c.targets.map((t, i) => ({ id: 't' + i, type: t.type, time: t.time, observed: t.observed, se: t.se, weight: t.weight, state: t.state ? STATE[t.state] : undefined }));
const params = c => c.free.map((id, j) => ({ id, lower: c.lower[j], upper: c.upper[j], initial: c.initial[j] }));
const asObj = (c, x) => Object.fromEntries(c.free.map((id, j) => [id, x[j]]));
const near = (a, b, tol, what) => { const d = Math.abs(a - b) <= 1e-13 ? 0 : relDiff(a, b); assert.ok(d <= tol, `${what}: page ${a} R ${b} rel ${d}`); return d; };

function checkGof(eng, c, x, g, what) {
  const tg = targets(c), pv = asObj(c, x), pr = project(c);
  let max = 0;
  max = Math.max(max, near(eng.calculateLogLikelihood(pr, pv, tg), g.loglik, 1e-10, what + ' loglik'));
  const got = eng.calculateGoodnessOfFit(pr, pv, tg);
  for (const [k, r] of [['rSquared', g.r2], ['rmse', g.rmse], ['chiSquared', g.chi2], ['aic', g.aic], ['bic', g.bic]]) max = Math.max(max, near(got[k], r, 1e-9, `${what} ${k}`));
  assert.equal(got.degreesOfFreedom, g.df, what + ' df');
  if (g.df > 0) max = Math.max(max, near(got.pValue, g.p, 1e-9, what + ' p')); else assert.equal(got.pValue, null, what + ' p with no degrees of freedom');
  eng.getTargetComparison(pr, pv, tg).forEach((row, i) => { max = Math.max(max, near(row.predicted, g.pred[i], 1e-11, `${what} predicted ${i}`)); });
  return max;
}

test('fixture holds 48 calibration problems and 7 sampler problems', () => {
  assert.equal(fx.cases.length, 48); assert.equal(fx.mcmc.length, 7);
});

test('log-likelihood, predictions and fit statistics equal R at the starting and best values', () => {
  const eng = new CalibrationEngine(); let max = 0;
  for (const c of fx.cases) { max = Math.max(max, checkGof(eng, c, c.initial, c.gof_init, c.id + ' initial'), checkGof(eng, c, c.opt, c.gof_opt, c.id + ' best')); }
  console.log(`  fit statistics: ${fx.cases.length * 2} parameter sets, max rel diff ${max.toExponential(2)}`);
});

test('Nelder-Mead reaches the maximum R finds from many starts', async () => {
  let worstLL = 0, worstPar = 0;
  for (const c of fx.cases) {
    const eng = new CalibrationEngine();
    const r = await eng.calibrate(project(c, asObj(c, c.initial)), params(c), targets(c), { method: 'nelder-mead', maxIterations: 5000, tolerance: 1e-12 });
    const gap = c.opt_loglik - r.logLikelihood;                    // > 0 means the page stopped below R's maximum
    assert.ok(gap <= 1e-6, `${c.id}: page log-likelihood ${r.logLikelihood} below R ${c.opt_loglik} by ${gap}`);
    worstLL = Math.max(worstLL, gap);
    c.free.forEach((id, j) => { const d = Math.abs(r.parameters[id] - c.opt[j]); assert.ok(d <= 2e-4, `${c.id} ${id}: page ${r.parameters[id]} R ${c.opt[j]}`); worstPar = Math.max(worstPar, d); });
    assert.ok(r.converged, c.id + ' converged');
  }
  console.log(`  Nelder-Mead: ${fx.cases.length} problems, largest log-likelihood shortfall ${worstLL.toExponential(2)}, largest parameter difference ${worstPar.toExponential(2)}`);
});

test('grid search picks the same grid point as an exhaustive R grid', async () => {
  let n = 0, max = 0;
  for (const c of fx.cases.filter(c => c.grid)) {
    const eng = new CalibrationEngine();
    const r = await eng.calibrate(project(c, asObj(c, c.initial)), params(c), targets(c), { method: 'grid', gridPoints: 7 });
    c.free.forEach((id, j) => { max = Math.max(max, near(r.parameters[id], c.grid.par[j], 1e-12, `${c.id} grid ${id}`)); });
    max = Math.max(max, near(r.logLikelihood, c.grid.loglik, 1e-10, c.id + ' grid loglik')); n++;
  }
  console.log(`  grid search: ${n} problems, max rel diff ${max.toExponential(2)}`);
});

test('Metropolis sampler reproduces the posterior mean and SD from quadrature (Monte Carlo bound)', async () => {
  let worst = 0;
  for (const c of fx.mcmc.filter(c => c.id !== 'mcmc-two-modes')) {
    const eng = new CalibrationEngine({ seed: 4242 });
    const ps = params(c); if (c.prior) ps[0].prior = c.prior;
    const r = await eng.calibrate(project(c, asObj(c, c.initial)), ps, targets(c), { method: 'mcmc', samples: 17000, burnin: 2000 });   // 4 chains x 15,000 kept
    const S = Array.from(r.chainSamples, s => Array.from(s)), B = 60, L = Math.floor(S.length / B);
    c.free.forEach((id, j) => {
      const bm = [], bv = [];
      for (let b = 0; b < B; b++) { let m = 0, v = 0; for (let i = b * L; i < (b + 1) * L; i++) { m += S[i][j]; v += (S[i][j] - c.mean[j]) ** 2; } bm.push(m / L); bv.push(v / L); }
      const stat = a => { const m = a.reduce((s, x) => s + x, 0) / B; return [m, Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (B - 1) / B)]; };
      const [m, mse] = stat(bm), [v, vse] = stat(bv);
      const z1 = Math.abs(m - c.mean[j]) / mse, z2 = Math.abs(v - c.sd[j] ** 2) / vse;
      assert.ok(z1 <= 5, `${c.id} ${id} mean: page ${m} R ${c.mean[j]} z ${z1.toFixed(2)}`);
      assert.ok(z2 <= 5, `${c.id} ${id} SD: page ${Math.sqrt(v)} R ${c.sd[j]} z ${z2.toFixed(2)}`);
      near(r.posteriorMeans[id], m, 1e-9, c.id + ' reported posterior mean');
      worst = Math.max(worst, z1, z2);
    });
    assert.ok(S.every(s => s.every((x, j) => x >= c.lower[j] && x <= c.upper[j])), c.id + ' samples inside the bounds');
    assert.equal(S.length, 60000); assert.equal(r.converged, true, c.id + ' chains agree');
    c.free.forEach(id => assert.ok(r.rHat[id] < 1.02, `${c.id} ${id} R-hat ${r.rHat[id]}`));
  }
  console.log(`  Metropolis: ${fx.mcmc.length - 1} posteriors, worst z ${worst.toFixed(2)}`);
});

test('a posterior with two separated modes is reported as not converged', async () => {
  // A random-walk chain cannot cross the valley between the modes (density 3e-5 of the peak), so its
  // mean depends on where it started. The engine used to return converged: true whatever happened.
  const c = fx.mcmc.find(c => c.id === 'mcmc-two-modes');
  for (const seed of [4242, 7, 99]) {
    const r = await new CalibrationEngine({ seed }).calibrate(project(c, asObj(c, c.initial)), params(c), targets(c), { method: 'mcmc', samples: 6000, burnin: 1000 });
    assert.equal(r.converged, false, `seed ${seed}`); assert.ok(r.rHat.p_hs > 1.5, `seed ${seed} R-hat ${r.rHat.p_hs}`);
  }
  const one = await new CalibrationEngine().calibrate(project(c, asObj(c, c.initial)), params(c), targets(c), { method: 'mcmc', samples: 3000, burnin: 1000, chains: 1 });
  assert.equal(one.converged, null);
});

test('calibrate refuses inputs it cannot use instead of returning the starting values', async () => {
  const c = fx.cases[0], eng = new CalibrationEngine(), pr = project(c, asObj(c, c.initial));
  const bad = t => assert.rejects(() => eng.calibrate(pr, params(c), t, {}));
  await bad(targets(c).map(t => ({ ...t, type: 'incidence' })));          // a type the engine has no output for
  await bad(targets(c).map(t => ({ ...t, state: 'no_such_state', type: 'prevalence' })));
  await bad(targets(c).map(t => ({ ...t, se: -1 })));
  await assert.rejects(() => eng.calibrate(pr, [{ id: 'p_hs', lower: 0.3, upper: 0.1 }], targets(c), {}));
  await assert.rejects(() => eng.calibrate(pr, [{ id: 'not_a_parameter' }], targets(c), {}));
  // targets given without weight or SE get weight 1 and SE 10% of the observed value
  const loose = targets(c).map(({ weight, se, ...t }) => t);
  const r1 = await eng.calibrate(pr, params(c), loose, { tolerance: 1e-12 });
  const r2 = await new CalibrationEngine().calibrate(pr, params(c), loose.map(t => ({ ...t, weight: 1, se: Math.abs(t.observed) * 0.1 })), { tolerance: 1e-12 });
  assert.ok(Number.isFinite(r1.logLikelihood)); assert.equal(r1.logLikelihood, r2.logLikelihood);
});
