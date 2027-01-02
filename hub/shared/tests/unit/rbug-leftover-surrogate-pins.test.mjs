// Pins: multivariate-outcomes, cross-design and living-rob-pool run on the fault inputs of surrosurv 1.1.27 (V1: small
// variances raised to 0.01) and jarbes 2.5.0 (B1: a variance counted once per design; M1: a level that depends on where the
// covariate is centred). Expected numbers are mvmeta and metafor 4.8-0 in webR. Not shown by the pages on these inputs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const MV = require('../../../../shared/multivariate-outcomes.js'), CD = require('../../../../shared/cross-design.js'), L = require('../../../../shared/living-rob-pool.js');
const near = (a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${what}: ${a}, R ${b}`);
const s = [-0.250757, -0.233593, -0.329042, -0.061513, -0.285884, -0.371186, -0.213105, -0.16465, -0.120655, -0.244846, -0.077598, -0.217096, -0.286375, -0.485274, -0.152733];
const f = [-0.232054, -0.175642, -0.144384, -0.002077, -0.139758, -0.190505, -0.131086, -0.120522, -0.324116, -0.087222, -0.006665, -0.204682, -0.392343, -0.383383, -0.101379];

test('multivariate-outcomes: small variances are used as given, in every unit (mvmeta REML)', () => {
  for (const u of [1, 0.05]) {
    const r = MV.fit({ outcomes: ['s', 'f'], studies: s.map((v, i) => ({ label: 't' + i, y: [v * u, f[i] * u], S: [[0.003 * u * u, 0.0021 * u * u], [0.0021 * u * u, 0.003 * u * u]] })) }, { method: 'REML' });
    const [[a, b], [, d]] = r.Sigma.map(q => q.map(x => x / u / u));
    near(a, 0.00957181466, 1e-7, 'variance, s'); near(b, 0.00579847105, 1e-7, 'covariance'); near(d, 0.01097899446, 1e-7, 'variance, f');
    near(b * b / a / d, 0.319941178, 1e-6, 'trial-level R2');
  }
});
test('living-rob-pool: small variances are used as given (metafor DL)', () => {
  const [p] = L.poolOverTime(s.map(yi => ({ yi, vi: 0.003, published_date: '2020-01-01', rob_history: [{ date: '2020-01-01', rob: 'low' }] })), ['2021-01-01']);
  near(p.mu, -0.2329538, 1e-9, 'mean'); near(p.se, 0.028950319329, 1e-9, 'SE'); near(p.tau2, 0.00957181483874, 1e-10, 'tau2');
  near(p.pi_lo, -0.451784440548, 1e-7, 'PI'); near(p.pi_hi, -0.0141231594525, 1e-7, 'PI');
});
test('cross-design: naive pool, design-bias fit and prediction interval equal metafor, for either row order', () => {
  const y = [-0.972261163144497, -1.9406630884818, -1.51780758958818, 0.1502, 0.6148, 0.2324, -0.2271, 0.6892, -0.5882, 0.0537, -0.485];
  const e = [0.836722930555044, 1.5124362181365, 1.09654671582899, 0.8998, 0.2615, 0.7584, 0.3342, 0.5161, 0.2687, 0.1712, 0.3416];
  const rows = y.map((yi, i) => ({ yi, vi: e[i] ** 2, design: i < 3 ? 'rct' : 'obs' }));
  for (const d of [rows, rows.slice().reverse()]) {
    const n = CD.fit_naive(d), b = CD.fit_designBias(d);
    near(n.mu, -0.104038548853, 1e-9, 'naive'); near(n.sePost, 0.179588245895, 1e-9, 'naive SE'); near(n.tau2, 0.136305428309, 1e-9, 'tau2');
    near(n.pi_lo, -1.01881740933, 1e-7, 'PI'); near(n.pi_hi, 0.81074031162, 1e-7, 'PI');
    near(b.mu, -1.29743794284, 1e-9, 'RCT effect'); near(b.sePost, 0.608898463253, 1e-9, 'its SE');
    near(b.deltaObs, 1.29108253144, 1e-9, 'design shift'); near(b.deltaSE, 0.634565563617, 1e-9, 'its SE'); near(b.biasVar, 0.116780046128, 1e-9, 'bias variance');
  }
});
