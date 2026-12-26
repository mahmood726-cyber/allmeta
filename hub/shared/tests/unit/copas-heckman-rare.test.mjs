// Copas-Heckman-type sensitivity analysis for rare-event GLMMs (rare-events-glmm/copas-heckman.js), Zhou et al. 2026,
// doi 10.1002/sim.70595. Checked against the paper's tables, a separate base-R likelihood, and properties of the model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const require = createRequire(import.meta.url), root = new URL('../../../../', import.meta.url);
const C = require('../../../../rare-events-glmm/copas-heckman.js'), G = require('../../../../shared/rare-events-glmm.js');
const DATA = require('../../../../validation/copas-heckman-rare/data.cjs');
const read = f => readFileSync(new URL(f, root), 'utf8');
const PAPER = JSON.parse(read('validation/copas-heckman-rare/paper-tables.json')), REF = JSON.parse(read('validation/copas-heckman-rare/reference.json'));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const row = (label, a, n1, c, n2) => ({ label, events_T: a, n_T: n1, events_C: c, n_C: n2 });

test('log Phi agrees with R pnorm(log.p = TRUE)', () => {
  for (const [x, v] of [[-50, -1254.83136114], [-30, -454.321243956], [-5, -15.064998394], [-2.013, -3.81411100071], [0, -0.69314718056], [1.7, -0.0455890291701], [6, -9.86587645524e-10]])
    near(C.logPhi(x) / v, 1, 1e-8, `logPhi(${x})`);
});
test('paper tables: theta, CI, tau, rho and the number of unpublished studies, both examples and both models', () => {
  let n = 0;
  for (const set of ['crbsi', 'magnesium']) for (const model of ['HN', 'CBN']) {
    const D = C.setup(DATA[set], model); let warm = [];
    for (const [pmin, M, theta, lo, hi, tau, rho] of PAPER[set + '_' + model]) {
      const r = C.fit(D, pmin, 0.999, warm), w = `${set} ${model} Pmin ${pmin}`; warm = [r.x];
      assert.equal(Math.round(r.M), M, w + ' M');
      for (const [a, b, name] of [[r.theta, theta, 'theta'], [r.wald.lo, lo, 'lower'], [r.wald.hi, hi, 'upper'], [r.tau, tau, 'tau'], [r.rho, rho, 'rho']]) { near(a, b, 0.0011, `${w} ${name}`); n++; }
    }
  }
  assert.equal(n, 200);
});
test('separate base-R likelihood: estimates, standard errors, likelihood and profile limits', () => {
  let limits = 0;
  for (const set of ['crbsi', 'magnesium', 'page']) for (const model of ['HN', 'CBN']) {
    const D = C.setup(DATA[set], model), R = REF[set + '_' + model];
    for (const p of [0.9, 0.5, 0.2]) {
      const r = C.fit(D, p, 0.999), q = R['p' + p], w = `${set} ${model} ${p}`;
      near(r.nll - q.nll, 0, 2e-5, w + ' nll'); near(r.M, q.M, 1e-6, w + ' M'); near(r.theta, q.theta, 5e-4, w + ' theta'); near(r.tau, q.tau, 1e-3, w + ' tau'); near(r.rho, q.rho, 1e-3, w + ' rho');
      near(r.se, q.se, 1e-3, w + ' se');
      if (q.profile[0] !== null) { near(r.profile.lo, q.profile[0], 1e-3, w + ' profile lower'); near(r.profile.hi, q.profile[1], 1e-3, w + ' profile upper'); limits++; }
    }
  }
  assert.ok(limits >= 4);
});
test('without selection it is the page fit: the first row, and the optimum of the same likelihood at rho = 0', () => {
  for (const set of ['crbsi', 'magnesium', 'page']) {
    const D = C.setup(DATA[set], 'HN'), p = G.fitCMEL(DATA[set]), f = x => C.nll(D, D.n, x[0], x[1], 0), m = C.maximise(f, [[p.theta, 0.4, 0]], D.rmax, [0, 1]);
    near(m.x[0], p.theta, 2e-5, set + ' theta'); near(C.nll(D, D.n, p.theta, Math.sqrt(p.tau2), 0), m.f, 1e-7, set + ' nll');
  }
  const r = C.analyse(DATA.crbsi, { floor: 0.8 }), p = G.fitCMEL(DATA.crbsi);
  assert.equal(r.base.theta, p.theta); assert.equal(r.base.wald.lo, p.ci_lb); assert.equal(r.base.wald.hi, p.ci_ub);
  // and nearly so when every study is almost sure to be published
  near(C.fit(C.setup(DATA.crbsi, 'HN'), 0.9999, 0.99999).theta, p.theta, 1e-3, 'Pmin -> 1');
});
test('the likelihood given publication is a probability: it sums to 1 over all possible counts', () => {
  for (const model of ['HN', 'CBN']) for (const [th, tau, rho, a] of [[-1, 0.8, 0.6, -0.7], [0.5, 1.5, -0.999, 0.4], [-3, 0.05, 0.9, -2], [2, 3, 0.3, 1]]) {
    let s = 0; for (let k = 0; k <= 9; k++) s += Math.exp(-C.studyNll(C.study({ a: k, b: 40 - k, c: 9 - k, d: 21 + k, n1: 40, n2: 30 }, model), a, th, tau, rho) + (model === 'CBN' ? Math.log([1, 9, 36, 84, 126, 126, 84, 36, 9, 1][k]) : 0));
    near(s, 1, 1e-9, `${model} ${th} ${tau} ${rho} ${a}`);
  }
});
test('swapping the arms mirrors the result; the order of the studies does not matter', () => {
  const a = C.analyse(DATA.crbsi, { floor: 0.5 });
  const b = C.analyse(DATA.crbsi.map(r => row(r.label, r.events_C, r.n_C, r.events_T, r.n_T)), { floor: 0.5 });
  const c = C.analyse(DATA.crbsi.slice().reverse(), { floor: 0.5 });
  a.rows.forEach((r, i) => {
    const s = b.rows[i], o = c.rows[i];
    near(s.theta, -r.theta, 1e-5, 'theta'); near(s.rho, -r.rho, 1e-4, 'rho'); near(s.profile.lo, -r.profile.hi, 1e-4, 'profile'); near(s.wald.hi, -r.wald.lo, 1e-4, 'wald'); near(s.M, r.M, 1e-9, 'M');
    near(o.theta, r.theta, 1e-5, 'order theta'); near(o.profile.lo, r.profile.lo, 1e-4, 'order profile');
  });
});
test('a study with no events in both arms is a published study (M) but leaves the likelihood alone', () => {
  const none = DATA.crbsi.filter(r => r.events_T + r.events_C > 0), a = C.fit(C.setup(DATA.crbsi, 'HN'), 0.5, 0.999), b = C.fit(C.setup(none, 'HN'), 0.5, 0.999);
  assert.equal(DATA.crbsi.length - none.length, 1);
  near(a.theta, b.theta, 1e-8, 'theta'); near(a.nll, b.nll, 1e-9, 'nll'); assert.ok(a.M > b.M);
});
test('the point where the conclusion changes is a change point', () => {
  const r = C.analyse(DATA.magnesium, {}), D = C.setup(DATA.magnesium, 'HN');
  for (const kind of ['profile', 'wald']) {
    const t = r.tips[kind]; assert.equal(t.from, 'below'); assert.equal(t.to, 'includes');
    assert.equal(C.verdict(C.fit(D, t.at.pmin + 0.011, 0.999)[kind]), 'below'); assert.equal(C.verdict(C.fit(D, t.at.pmin, 0.999)[kind]), 'includes');
  }
  assert.ok(r.tips.profile.at.pmin > 0.4 && r.tips.profile.at.pmin < 0.5);      // the paper: 19 unpublished studies (Wald, on its grid)
  assert.ok(r.tips.wald.at.pmin > 0.3 && r.tips.wald.at.pmin < 0.4 && r.tips.wald.at.M > 19);
  assert.equal(C.analyse(DATA.crbsi, { floor: 0.6 }).tips.profile.at, null);
});
test('trials with exactly the same odds (tau estimated near 0) finish: the mode search used to loop for ever', () => {
  // in a child process, because an endless loop cannot be stopped from inside
  const code = `const C = require('./rare-events-glmm/copas-heckman.js');
    const rows = [1, 2, 3, 4, 5].map(i => ({ label: 'S' + i, events_T: i + 1, n_T: 50 * (i + 1), events_C: 2 * (i + 1), n_C: 50 * (i + 1) }));
    const r = C.analyse(rows, { model: 'CBN', pmax: 0.99 });
    console.log(JSON.stringify(r.rows.map(q => [q.ok, q.theta])));`;
  const p = spawnSync(process.execPath, ['-e', code], { cwd: root, timeout: 60000, encoding: 'utf8' });
  assert.equal(p.status, 0, 'did not finish: ' + (p.error || p.stderr));
  for (const [ok, theta] of JSON.parse(p.stdout)) { assert.ok(ok); near(theta, Math.log(0.5), 1e-2, 'theta'); }
  // the likelihood itself near tau = 0 is that of tau = 0
  const T = C.study({ a: 6, b: 294, c: 12, d: 288, n1: 300, n2: 300 }, 'CBN');
  near(C.studyNll(T, 2, -0.69, 2e-9, 0.99), C.studyNll(T, 2, -0.69, 0, 0.99), 1e-6, 'nll');
});
test('unusable input is refused with a reason', () => {
  const D = DATA.crbsi, bad = (rows, opt, re) => assert.throws(() => C.analyse(rows, opt), re);
  bad(D, { pmax: 1 }, /largest study/); bad(D, { pmax: NaN }, /largest study/); bad(D, { floor: 0 }, /smallest study/); bad(D, { floor: NaN }, /smallest study/); bad(D, { floor: 0.9995 }, /smallest study/);
  bad(D.slice(0, 3), {}, /at least 4/); bad([], {}, /at least 2/);
  bad(D.map(r => row(r.label, r.events_T, 400, r.events_C, 400)), {}, /same size/);
  bad(D.slice(0, 6).map(r => row(r.label, 0, 100 + r.n_T, 3, 100)), {}, /Complete separation/);
  bad(D, { model: 'nope' }, /Unknown model/);
});
