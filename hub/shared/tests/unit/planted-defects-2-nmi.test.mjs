import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const N = require('../../../../shared/nmi.js');
const close = (got, want, label = '') => assert.ok(Number.isFinite(got) && Math.abs(got - want) < 1e-6,
  `${label}: ${got} vs ${want}`);

test('PD2 NMI: exported inverse has the analytic 2x2 inverse, including a pivot swap', () => {
  for (const [a, b, c, d] of [[4, 1, 2, 3], [0, 2, 3, 4]]) {
    const det = a * d - b * c;
    const got = N._invert([[a, b], [c, d]]);
    [[d / det, -b / det], [-c / det, a / det]].forEach((row, i) => row.forEach((v, j) => close(got[i][j], v)));
  }
});

test('PD2 NMI: IPD Pearson matrix has unit diagonals and the hand-calculated correlation -1/2', () => {
  // Centred columns: (-1,0,1), (0,1,-1); dot product -1, both sums of squares 2.
  const r = N.pearson([{ x: 0, y: 1 }, { x: 1, y: 2 }, { x: 2, y: 0 }], ['x', 'y']);
  close(r[0][0], 1); close(r[1][1], 1); close(r[0][1], -0.5); close(r[1][0], -0.5);
});

test('PD2 NMI: triangular covariance vector reconstructs all eight dimensions', () => {
  const diagonal = Array.from({ length: 8 }, (_, i) => i + 1);
  const upper = Array.from({ length: 28 }, (_, i) => 20 + i);
  const got = N.sigmaVecToMat([...diagonal, ...upper]);
  assert.equal(got.length, 8);
  let k = 0;
  for (let i = 0; i < 8; i++) {
    assert.equal(got[i].length, 8); assert.equal(got[i][i], diagonal[i]);
    for (let j = i + 1; j < 8; j++) {
      assert.equal(got[i][j], upper[k]); assert.equal(got[j][i], upper[k++]);
    }
  }
});

test('PD2 NMI: raw subgroup summaries recover an independently constructed two-modifier response plane', () => {
  // Analytic fixture, not clinical data. Cov(X1,X2)=rho*SD1*SD2;
  // E[Xj | Xi=l] = mean_j + cov/var_i * (l-mean_i).
  const means = [0.25, 0.6], variance = means.map(x => x * (1 - x)), rho = 0.3;
  const y = x => 0.7 + 1.3 * x[0] - 0.8 * x[1];
  const subgroups = [];
  for (const em of [0, 1]) for (const level of [0, 1]) {
    const x = means.slice(), other = 1 - em;
    x[em] = level;
    x[other] += rho * Math.sqrt(variance[0] * variance[1]) / variance[em] * (level - means[em]);
    subgroups.push({ em, level, TE: y(x), se: 0.2 });
  }
  const study = { study: 'analytic', t1: 'A', t2: 'B', n: 100,
    overall: { x: means, TE: y(means), se: 0.2 }, subgroups };
  const target = [0.4, 0.45];
  const got = N.fit([study], target, { ref: 'A', model: 'fe', rho: [[1, rho], [rho, 1]] });
  assert.ok(got.ok, got.error);
  close(got.interpolated[0].est, y(target), 'interpolated response');
  close(got.contrasts[0].est, y(target), 'network response');
});

test('PD2 NMI: confidence limits and z statistic follow analytic independent subgroup pooling at two alpha levels', () => {
  const studies = ['analytic-1', 'analytic-2'].map(study => ({ study, t1: 'A', t2: 'B',
    X: [[0], [1]], TE: [0.2, 0.8], se: [0.2, 0.4] }));
  // Each study: mean .5, variance (.2^2+.4^2)/4=.05; two equal independent studies: .025.
  // Standard normal quantiles (inverse integral of exp(-x^2/2)/sqrt(2*pi)).
  for (const [alpha, critical] of [[0.05, 1.959963984540054], [0.10, 1.6448536269514722]]) {
    const got = N.fit(studies, [0.5], { ref: 'A', model: 'fe', points: 'subgroups', alpha });
    assert.ok(got.ok, got.error);
    const c = got.contrasts[0], se = Math.sqrt(0.025);
    close(c.est, 0.5); close(c.se, se);
    close(c.lo, 0.5 - critical * se, 'lower'); close(c.hi, 0.5 + critical * se, 'upper');
    close(c.z, 0.5 / se, 'z');
  }
});

function withoutMaCore() {
  // Browser fallback is a supported path. No require or AlmMaCore is provided.
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(new URL('../../../../shared/nmi.js', import.meta.url), 'utf8'), ctx);
  return ctx.AlmNMI;
}
test('PD2 NMI: fallback normal quantile handles the lower tail without ma-core', () => {
  close(withoutMaCore()._qnorm(0.01), -2.3263478740408408);
});
test('PD2 NMI: fallback normal quantile handles the upper tail without ma-core', () => {
  close(withoutMaCore()._qnorm(0.99), 2.3263478740408408);
});
