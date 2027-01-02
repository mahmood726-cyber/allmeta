// Multiplicative-heterogeneity NMA with multi-arm studies (Xu, Biom J 2026, doi:10.1002/bimj.70202: y ~ N(Xd, phi V) with the
// full within-study covariance in V; the paper's own analyses are limited to two-arm studies).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
const require = createRequire(import.meta.url);
const M = require('../../../../multiplicative-nma/multiarm.js');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const row = (study, a, b, y, se) => ({ study, trtA: a, trtB: b, yi: y, sei: se });

// three arms with means m and arm variances v: all contrasts of one study
const study = (id, arms) => arms.flatMap(([a, ma, va], i) => arms.slice(i + 1).map(([b, mb, vb]) => row(id, a, b, mb - ma, Math.sqrt(va + vb))));
const NET = [...study('s1', [['A', 0, 0.02], ['B', 0.4, 0.03], ['C', 0.9, 0.025]]), ...study('s2', [['A', 0, 0.01], ['B', -0.1, 0.02]]),
  ...study('s3', [['B', 0, 0.015], ['C', 0.2, 0.02]]), ...study('s4', [['A', 0, 0.03], ['C', 0.3, 0.02]]), ...study('s5', [['A', 0, 0.02], ['B', 0.7, 0.05]])];

test('one three-arm study: the estimates are its own contrasts and nothing is left for heterogeneity', () => {
  const f = M.fit(study('s', [['A', 0, 0.02], ['B', 0.4, 0.03], ['C', 0.9, 0.025]]), { reference: 'A' });
  near(f.effects.B.estimate, 0.4, 1e-12, 'B'); near(f.effects.C.estimate, 0.9, 1e-12, 'C');
  near(f.effects.C.seCommon, Math.sqrt(0.045), 1e-12, 'SE C');
  assert.equal(f.df, 0); assert.equal(f.phi, null);
});

test('counting the three contrasts of a three-arm study as independent is not the same analysis', () => {
  const right = M.fit(NET, { reference: 'A' }), split = M.fit(NET.map((r, i) => ({ ...r, study: 'x' + i })), { reference: 'A' });
  assert.equal(right.df, 4); assert.equal(split.df, 5);
  assert.ok(split.effects.B.seCommon < right.effects.B.seCommon - 1e-3);
});

test('neither the reference, the row order, the direction nor the units change the fit', () => {
  const f = M.fit(NET, { reference: 'A' });
  const flip = [...NET].reverse().map((r, i) => (i % 2 ? r : row(r.study, r.trtB, r.trtA, -r.yi, r.sei)));
  const g = M.fit(flip, { reference: 'C' }), h = M.fit(NET.map((r) => ({ ...r, yi: 1000 * r.yi, sei: 1000 * r.sei })), { reference: 'A' });
  for (const k of ['Q', 'phi', 'tau2', 'dAIC']) near(g[k], f[k], 1e-9, k);
  near(g.effects.A.estimate, -f.effects.C.estimate, 1e-10, 'C vs A');
  for (const k of ['Q', 'phi', 'dAIC']) near(h[k], f[k], 1e-7, k + ' in other units');
});

test('point estimates are the common-effect ones, standard errors are multiplied by sqrt(phi), phi is never below 1', () => {
  const f = M.fit(NET, { reference: 'A' });
  assert.ok(f.phi > 1); near(f.phi, f.Q / f.df, 1e-12, 'phi');
  for (const t of ['B', 'C']) near(f.effects[t].se, f.effects[t].seCommon * Math.sqrt(f.phi), 1e-12, t);
  const calm = M.fit(NET.map((r) => ({ ...r, yi: { AB: 0.4, BC: 0.5, AC: 0.9 }[r.trtA + r.trtB] })), { reference: 'A' });
  assert.equal(calm.phi, 1); assert.equal(calm.tau2, 0); near(calm.dAIC, 0, 1e-12, 'both are the common-effect model');
});

test('refuses what it cannot use, with the reason', () => {
  assert.throws(() => M.fit(NET.slice(1), { reference: 'A' }), /s1.*every pair/);
  assert.throws(() => M.fit(NET.map((r, i) => (i ? r : { ...r, yi: 0.7 })), { reference: 'A' }), /s1.*do not add up/);
  assert.throws(() => M.fit(NET.map((r, i) => (i ? r : { ...r, sei: 0.9 })), { reference: 'A' }), /s1.*standard errors/);
  assert.throws(() => M.fit([row('a', 'A', 'B', 1, 1), row('b', 'C', 'D', 1, 1)], { reference: 'A' }), /not connected/);
});

const file = new URL('../../../../multiplicative-nma/validate/multiarm-reference.json', import.meta.url);
test('real networks: netmeta common-effect fit and Q, DL tau2, and lm() on the whitened data', () => {
  assert.ok(existsSync(file), 'reference not generated');
  const ref = JSON.parse(readFileSync(file, 'utf8'));
  assert.ok(ref.cases.length >= 10);
  for (const c of ref.cases) {
    const f = M.fit(c.rows.map(([s, a, b, y, e]) => row(s, a, b, y, e)), { reference: c.reference });
    near(f.Q, c.Q, 1e-7 * Math.max(1, c.Q), c.id + ' Q'); assert.equal(f.df, c.df, c.id + ' df');
    near(f.tau2, c.tau2, 1e-7 * Math.max(1, c.tau2), c.id + ' tau2');
    if (c.dAIC !== null) near(f.dAIC, c.dAIC, 1e-6, c.id + ' dAIC');
    near(f.dAICpage, c.dAICml, 1e-6, c.id + ' Delta AIC of the page, both models at maximum likelihood');
    // The page's text tests for exactly 0, so a rounding leftover such as 7e-17 is wrong. The maximum can be at 0 with Q above df.
    const atZero = ['Linde2016', 'parkinson', 'dietaryfat', 'Gurusamy2011', 'Baker2009', 'Woods2010'].includes(c.id);
    assert.ok(atZero ? f.tau2ML === 0 : f.tau2ML > 0.01, `${c.id} maximum-likelihood tau2: ${f.tau2ML}`);
    for (const [t, est, se, lmSe] of c.effects) {
      near(f.effects[t].estimate, est, 1e-7 * Math.max(1, Math.abs(est)), `${c.id} ${t}`);
      near(f.effects[t].seCommon, se, 1e-7 * Math.max(1, se), `${c.id} ${t} SE`);
      near(f.effects[t].seCommon * Math.sqrt(f.Q / f.df), lmSe, 1e-7 * Math.max(1, lmSe), `${c.id} ${t} lm SE`);
    }
  }
});

test("two-arm networks: same result as the page's two-arm engine", () => {
  const core = require('../../../../shared/multiplicative-nma.js'), rows = NET.filter((r) => r.study !== 's1').concat(row('s6', 'B', 'C', 0.5, 0.2));
  const a = core.fit(rows, ['A', 'B', 'C']), b = M.pageFit(rows, ['A', 'B', 'C']);
  assert.ok(a.ok && b.ok, a.error || b.error);
  for (const t of ['B', 'C']) for (const k of ['estimate', 'seFE', 'se']) near(b.effects[t][k], a.effects[t][k], 1e-10, t + ' ' + k);
  for (const k of ['Q', 'df', 'phi', 'I2', 'n', 'p']) near(b[k], a[k], 1e-8, k);
  near(b.additive.tau2, a.additive.tau2, 1e-10, 'tau2');
  near(b.multiplicative.aic, a.multiplicative.aic, 1e-8, 'multiplicative AIC');
  near(b.aicDiff, b.additive.aic - b.multiplicative.aic, 1e-12, 'Delta AIC');
  // -2 log L + 2 (p + 1) of the additive model for two-arm rows, B and C against A
  const aic = (tau2) => {
    let bb = 0, cc = 0, bc = 0, yb = 0, yc = 0;
    const d = rows.map((r) => ({ y: r.yi, v: r.sei ** 2 + tau2, b: (r.trtB === 'B') - (r.trtA === 'B'), c: (r.trtB === 'C') - (r.trtA === 'C') }));
    for (const r of d) { bb += r.b * r.b / r.v; cc += r.c * r.c / r.v; bc += r.b * r.c / r.v; yb += r.b * r.y / r.v; yc += r.c * r.y / r.v; }
    const det = bb * cc - bc * bc, eb = (cc * yb - bc * yc) / det, ec = (bb * yc - bc * yb) / det;
    return d.reduce((s, r) => s + Math.log(2 * Math.PI * r.v) + (r.y - eb * r.b - ec * r.c) ** 2 / r.v, 2 * 3);
  };
  let best = Infinity, at = null;
  for (let t = 0; t <= 2; t += 1e-5) { const x = aic(t); if (x < best) { best = x; at = t; } }
  near(b.additive.aic, best, 1e-6, 'additive AIC at the maximum-likelihood tau2');
  near(b.additive.tau2ML, at, 2e-5, 'maximum-likelihood tau2, in the units of the data');
  const calm = M.pageFit(NET.map((r) => ({ ...r, yi: { AB: 0.4, BC: 0.5, AC: 0.9 }[r.trtA + r.trtB] })), ['A', 'B', 'C']);
  assert.equal(calm.additive.tau2ML, 0, 'exactly 0 without heterogeneity');
  assert.ok(aic(b.additive.tau2) - best > 0.1, 'the Paule-Mandel tau2 is not the maximum-likelihood one here');
  // the two-arm engine may still evaluate its additive AIC at the Paule-Mandel tau2; nothing else is accepted
  if (Math.abs(a.additive.aic - aic(a.additive.tau2)) > 1e-8) {
    near(b.additive.aic, a.additive.aic, 1e-6, 'additive AIC'); near(b.aicDiff, a.aicDiff, 1e-6, 'aicDiff'); assert.equal(b.prefer, a.prefer);
  }
});
