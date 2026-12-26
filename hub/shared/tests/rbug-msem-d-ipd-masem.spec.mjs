// Bug-bench against the metaSEM 2.0 register, lane D (MASEM / mediation): IPD-Meta-Pro > Analysis > MASEM Mediation.
// Classes M7 (standardised indirect / direct effect) and M6 (pooling correlations: units, variable order, SE of an
// average correlation). These pin what the page does NOT get wrong on the tested inputs; the faults it does show
// (missing values, SE of b and c', heterogeneity ignored in SEs, CI label, wording) are on the fix branches.
//
// References are closed forms, computed by hand (no page code):
//   a = r_xm, b = (r_my - r_xm r_xy) / (1 - r_xm^2), c' = (r_xy - r_xm r_my) / (1 - r_xm^2), indirect = a b.
//   r_my=.8, r_xy=.7, r_xm=.7:  b = (.8-.49)/.51 = .6078431, ab = .4254902, c' = (.7-.56)/.51 = .2745098
//     (metaSEM 2.0 indirectEffect() returns .4860 / .3136 for this matrix: register row 1.)
//   r_my=.4, r_xy=.3, r_xm=.5:  b = (.4-.15)/.75 = .3333333, ab = .1666667, c' = (.3-.2)/.75 = .1333333
import { test, expect } from '@playwright/test';
import { csv, openPage, runDialog, engine, num } from './_rbug_msem_d_ipd.mjs';

const same = (id, n, r) => ({ id, n, r });

test('M7: standardised indirect and direct effects equal the closed form (.42549/.27451 and .16667/.13333)', async ({ page }) => {
  await openPage(page);
  // four studies of 100 with identical sample correlations, so the pooled matrix is the input matrix
  let out = await runDialog(page, csv([1, 2, 3, 4].map((i) => same('S' + i, 100, [0.7, 0.7, 0.8]))));
  expect(num(out.cells['Indirect (a×b)'][0])).toBeCloseTo(0.4255, 4);
  expect(num(out.cells["Direct (c')"][0])).toBeCloseTo(0.2745, 4);
  expect(num(out.cells['Total (c)'][0])).toBeCloseTo(0.7, 4);
  let e = await engine(page);
  expect(Math.abs(e.effects.indirect.estimate - 0.42549019607843147)).toBeLessThan(1e-9);
  expect(Math.abs(e.effects.direct.estimate - 0.27450980392156865)).toBeLessThan(1e-9);
  expect(Math.abs(e.paths.b.estimate - 0.6078431372549021)).toBeLessThan(1e-9);
  // not the metaSEM values
  expect(Math.abs(e.effects.indirect.estimate - 0.4860)).toBeGreaterThan(0.05);

  out = await runDialog(page, csv([1, 2, 3, 4].map((i) => same('S' + i, 100, [0.5, 0.3, 0.4]))));
  expect(num(out.cells['Indirect (a×b)'][0])).toBeCloseTo(0.1667, 4);
  expect(num(out.cells["Direct (c')"][0])).toBeCloseTo(0.1333, 4);
  e = await engine(page);
  expect(Math.abs(e.effects.indirect.estimate - 1 / 6)).toBeLessThan(1e-9);
  expect(Math.abs(e.paths.a.estimate - 0.5)).toBeLessThan(1e-9);
  // indirect + direct = total (saturated model)
  expect(Math.abs(e.effects.indirect.estimate + e.effects.direct.estimate - e.effects.total.estimate)).toBeLessThan(1e-12);
});

test('M6: one study in other units and another column order leave the pooled correlations and SEs unchanged', async ({ page }) => {
  await openPage(page);
  const base = [same('S1', 80, [0.5, 0.3, 0.4]), same('S2', 120, [0.4, 0.2, 0.5]), same('S3', 60, [0.6, 0.35, 0.3]), same('S4', 150, [0.45, 0.25, 0.45])];
  await runDialog(page, csv(base));
  const ref = await engine(page);
  // Stage 1 on the page is a univariate DerSimonian-Laird pool of Fisher z per cell. Hand calculation for r_xm
  // (.5, .4, .6, .45; weights n-3 = 77, 117, 57, 147): Q = 2.9971 < df = 3 so tau2 = 0 and
  // z = sum(w atanh r)/sum(w) = 0.509094, r = tanh(z) = 0.469248.
  const w = [77, 117, 57, 147], r = [0.5, 0.4, 0.6, 0.45];
  const z = w.reduce((s, wi, i) => s + wi * Math.atanh(r[i]), 0) / w.reduce((s, x) => s + x, 0);
  expect(Math.abs(ref.pooledCorrelations.matrix[0][1] - Math.tanh(z))).toBeLessThan(1e-9);
  expect(Math.abs(ref.pooledCorrelations.matrix[0][1] - 0.469248)).toBeLessThan(1e-6);

  // study 2 re-expressed: X x 30000 (+5e6), M x 1e-5 (-3), Y x 1e6 (+1e9)
  await runDialog(page, csv(base.map((s, i) => (i === 1 ? { ...s, scale: [30000, 1e-5, 1e6], shift: [5e6, -3, 1e9] } : s))));
  const units = await engine(page);
  // columns in the file in another order (variables are matched by name)
  await runDialog(page, csv(base, ['Y', 'M', 'study', 'X']));
  const order = await engine(page);
  for (const other of [units, order]) {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(Math.abs(other.pooledCorrelations.matrix[i][j] - ref.pooledCorrelations.matrix[i][j])).toBeLessThan(1e-9);
    for (const p of ['a', 'b', 'cPrime']) {
      expect(Math.abs(other.paths[p].estimate - ref.paths[p].estimate)).toBeLessThan(1e-9);
      expect(Math.abs(other.paths[p].se - ref.paths[p].se)).toBeLessThan(1e-9);
    }
    expect(Math.abs(other.effects.indirect.se - ref.effects.indirect.se)).toBeLessThan(1e-9);
    expect(other.totalN).toBe(410);
  }
});

test('M6: the SE printed for a pooled correlation is of the order of the SE of the average, not of one study', async ({ page }) => {
  await openPage(page);
  // 20 studies, n = 100, r = .3 in every cell. SE of the average r: (1 - r^2)/sqrt(sum(n - 3)) = .91/sqrt(1940) = .02066
  // (Fisher z, back-transformed); GLS on raw r gives (1 - r^2)/sqrt(N) = .02035. SE of ONE study = .91/sqrt(97) = .0924
  // (metaSEM uniR1 printed .0914: register row 35). The page prints sqrt((1 - r^2)/(N - 2)) = .02134.
  const out = await runDialog(page, csv(Array.from({ length: 20 }, (_, i) => same('T' + i, 100, [0.3, 0.3, 0.3]))));
  const seA = num(out.cells['X → M'][1]);
  expect(seA).toBeGreaterThan(0.0195); expect(seA).toBeLessThan(0.0225);
  expect(out.text).toContain('20 studies, N = 2,000');
});
