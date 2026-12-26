// Fault classes found in the R package crossnma 1.3.1 (run in webR with a stand-in for rjags, 26 Dec 2026) that the
// allmeta engines do not show on the same kind of input. Expected values are closed forms, written at each test.
// The HTA ranking direction, which did share a fault, is in rbug-crossnma-hta-pscore-direction.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const root = '../../../../';
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''}: ${a}, expected ${b}`);
const P = require(root + 'bayesian-nma/mcmc-panel.js');
const M = require(root + 'bayesian-nma/mcmc-engine.js');
const MR = require(root + 'shared/nma-meta-regression.js');
const CD = require(root + 'shared/cross-design.js');
const CN = require(root + 'shared/cross-network-synthesis.js');
const NB = require(root + 'shared/network-bias-adjust.js');

test('bayesian-nma: arm means near 150 with a difference of -0.5 (crossnma default prior: -0.04)', () => {
  const txt = [[150, 149.5], [152, 151.5], [148, 147.5]].map((m, i) => `s${i}, A, ${m[0]}, 0.5\ns${i}, B, ${m[1]}, 0.5`).join('\n');
  const r = P.analyse(txt, 'normal', { nChain: 4, nAdapt: 2000, nIter: 20000, seed: 1, linearModel: 'fixed' });
  const d = r.vsRef[0];
  assert.equal(d.name, 'd.A.B'); // B against A
  near(d.mean, -0.5, 0.02, d.name);
  near(d.sd, Math.sqrt(0.5 / 3), 0.01, 'sd'); // inverse variance: sqrt((0.25 + 0.25) / 3) = 0.408
});

test('bayesian-nma: SUCRA follows the chosen direction (crossnma gives the same SUCRA for both)', () => {
  const rows = [['1', 'A', 0], ['1', 'B', -1], ['2', 'A', 0], ['2', 'C', -2], ['3', 'B', -1], ['3', 'C', -2]];
  const mdl = M.model(P.toData(P.parse(rows.map(r => `${r[0]}, ${r[1]}, ${r[2]}, 0.01`).join('\n'), 'normal')), { likelihood: 'normal', linearModel: 'fixed' });
  const res = M.run(mdl, { nChain: 2, nAdapt: 500, nIter: 2000, seed: 1 });
  const s = dir => Object.fromEntries(M.ranking(res, dir).map(x => [x.treatment, x.sucra]));
  for (const [t, hi, lo] of [['A', 1, 0], ['B', 0.5, 0.5], ['C', 0, 1]]) { near(s('high')[t], hi, 1e-9, t); near(s('low')[t], lo, 1e-9, t); }
});

const slopeRows = () => { // d.B = -1, d.C = -2 at x = 20; both effects against A rise by 0.05 per unit of x
  const out = [];
  [15, 25, 40, 55].forEach((x, i) => {
    out.push({ studyId: 'b' + i, trtA: 'A', trtB: 'B', yi: -1 + 0.05 * (x - 20), sei: 0.1, covariate: x });
    out.push({ studyId: 'c' + i, trtA: 'A', trtB: 'C', yi: -2 + 0.05 * (x - 20), sei: 0.1, covariate: x });
  });
  return out;
};
test('nma-meta-reg: with a common slope the effects against the reference move with the covariate (crossnma: same table at every age)', () => {
  for (const assumption of ['common', 'independent']) {
    const f = MR.fit(slopeRows(), ['A', 'B', 'C'], { method: 'FE', assumption, predictAt: [20, 60] });
    const at = (i, t) => f.predictions[i].perTreatment[t].estimate ?? f.predictions[i].perTreatment[t].est;
    near(at(0, 'B'), -1, 1e-9, 'B at 20'); near(at(0, 'C'), -2, 1e-9, 'C at 20');
    near(at(1, 'B'), 1, 1e-9, 'B at 60'); near(at(1, 'C'), 0, 1e-9, 'C at 60');
    near(at(1, 'A'), 0, 0, 'reference stays 0');
  }
});

test('nma-meta-reg: two studies without events are both left out (crossnma keeps both)', () => {
  const arm = (s, t, e, n) => ({ studyId: s, treatment: t, events: e, n, covariate: 1 });
  const arms = [arm('1', 'A', 10, 100), arm('1', 'B', 15, 100), arm('2', 'A', 12, 100), arm('2', 'B', 20, 100),
    arm('3', 'A', 0, 50), arm('3', 'B', 0, 50), arm('4', 'A', 0, 60), arm('4', 'B', 0, 60), arm('5', 'A', 40, 40), arm('5', 'B', 40, 40)];
  const r = MR.armsToContrasts(arms, { type: 'binary', sm: 'OR' });
  assert.deepEqual(r.excluded.map(x => x.studyId), ['3', '4', '5']);
  assert.deepEqual(r.rows.filter(x => !x.notEstimable).map(x => x.studyId), ['1', '2']);
});

test('nma-meta-reg: MD and SMD from arm data use the SD, not the SE (crossnma: SMD +10.5 or -4.49, MD SE 0.14)', () => {
  const arms = [['1', 'A', 50], ['1', 'B', 45], ['2', 'A', 52], ['2', 'B', 48]].map(([studyId, treatment, mean]) => ({ studyId, treatment, mean, sd: 10, n: 100, covariate: 1 }));
  const smd = MR.armsToContrasts(arms, { type: 'continuous', sm: 'SMD' }).rows, md = MR.armsToContrasts(arms, { type: 'continuous', sm: 'MD' }).rows;
  near(Math.abs(smd[0].yi), 0.5, 1e-12, 'SMD 1'); near(Math.abs(smd[1].yi), 0.4, 1e-12, 'SMD 2');
  near(smd[0].sei, Math.sqrt(2 / 100 + 0.25 / 400), 1e-12, 'SMD SE');
  near(Math.abs(md[0].yi), 5, 1e-12, 'MD'); near(md[0].sei, Math.sqrt(2), 1e-12, 'MD SE');
});

test('cross-design: bias and down-weighting stay with the observational rows in any row order (crossnma indexes the wrong study)', () => {
  const rows = [{ yi: -0.4, vi: 0.02, design: 'rct' }, { yi: -0.3, vi: 0.03, design: 'rct' }, { yi: -0.9, vi: 0.01, design: 'obs' }, { yi: -0.8, vi: 0.012, design: 'obs' }];
  const perm = [rows[2], rows[0], rows[3], rows[1]];
  const a = CD.fitAll(rows, { alpha: 0.3 }), b = CD.fitAll(perm, { alpha: 0.3 });
  near(b.powerPrior.mu, a.powerPrior.mu, 1e-12, 'power prior'); near(b.designBias.mu, a.designBias.mu, 1e-12, 'design bias');
  near(a.designBias.mu, (-0.4 / 0.02 - 0.3 / 0.03) / (1 / 0.02 + 1 / 0.03), 1e-12, 'RCT-anchored estimate'); // tau2 = 0
});

test('cross-design and network bias: down-weighting lowers precision (crossnma divides the precision by q < 1)', () => {
  const rows = [{ yi: -0.5, vi: 0.02, design: 'rct' }, { yi: -0.5, vi: 0.02, design: 'rct' }, { yi: -0.5, vi: 0.01, design: 'obs' }];
  for (const [alpha, w] of [[1, 200], [0.5, 150], [0.1, 110], [0, 100]]) near(CD.fit_powerPrior(rows, alpha).sePost, 1 / Math.sqrt(w), 1e-12, 'alpha ' + alpha);
  const s = bias => NB.poolWithBias([{ y: 0, se: 0.1, bias: 0 }, { y: 1, se: 0.1, bias }]);
  near(s(0).mu, 0.5, 1e-12, 'bias 0'); near(s(0.5).mu, 1 / 3, 1e-12, 'bias 0.5'); near(s(0.5).se, 1 / Math.sqrt(150), 1e-12, 'SE bias 0.5');
});

test('cross-network: the bias of a contrast is attached to its own rows, and a reversed contrast is named (crossnma ignores unfav)', () => {
  const row = (contrast, yi, vi, design) => ({ contrast, yi, vi, design });
  const base = [row('A_vs_B', -0.3, 0.02, 'rct'), row('A_vs_B', -0.3, 0.02, 'rct'), row('A_vs_B', -0.8, 0.01, 'obs'), row('A_vs_C', -0.5, 0.02, 'rct'), row('A_vs_C', -0.1, 0.01, 'obs')];
  for (const rows of [base, base.slice().reverse()]) {
    const c = CN.fit(rows).contrasts;
    near(c.A_vs_B.delta_obs, -0.5, 1e-12, 'A_vs_B bias'); near(c.A_vs_C.delta_obs, 0.4, 1e-12, 'A_vs_C bias');
  }
  const r = CN.fit([...base, row('C_vs_A', 0.1, 0.01, 'obs')]);
  assert.ok(r.warnings.some(w => /A_vs_C/.test(w) && /C_vs_A/.test(w)), r.warnings.join(' | '));
});

test('transported-nma: with three covariates each one is balanced (crossnma drops the second in league tables and SUCRA)', () => {
  const ctx = { console }; ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
  for (const f of ['shared/ma-core.js', 'shared/multiplicative-nma.js', 'shared/transported-nma-v1.js'])
    vm.runInContext(readFileSync(new URL(root + f, import.meta.url), 'utf8'), ctx, { filename: f });
  const X = [[50, 1, 0.2], [60, 3, 0.5], [70, 2, 0.4], [55, 4, 0.3], [65, 1, 0.6], [58, 3, 0.1], [62, 2, 0.7], [68, 4, 0.5]];
  const studies = X.map(x => ({ cov: { age: x[0], bmi: x[1], male: x[2] } }));
  const target = { age: 61, bmi: 2.8, male: 0.42 };
  const w = ctx.AlmTransportedNMA.weights(studies, target, {});
  assert.ok(w.ok && w.converged, w.error);
  const sw = w.weights.reduce((a, b) => a + b, 0);
  ['age', 'bmi', 'male'].forEach((k, j) => near(X.reduce((a, x, i) => a + w.weights[i] * x[j], 0) / sw, target[k], 1e-8, k));
});
