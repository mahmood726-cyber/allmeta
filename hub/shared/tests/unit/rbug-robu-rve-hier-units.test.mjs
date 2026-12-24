// rve-meta HIER model: the answer must not depend on the unit of the effect size.
// Register: robumeta 2.1 row 1 (robu.R 438-450). robumeta takes the inverse square root of the HIER
// adjustment matrices with a fixed cut-off (eigenvalue < 1e-10 -> 0). The eigenvalues carry squared
// variance units, so in small units real directions are dropped and the standard errors shrink
// (hierdat x 0.006: SE down to 11% of the true value; x 0.004: SE exactly 0), with no message.
// Before this change the page did not return those numbers, but it refused every such data set
// ("not estimable at the absolute eigenvalue cutoff"), and it refused ordinary data in which one
// cluster alone identifies a coefficient, where robumeta's generalised inverse gives a valid result.
// Reference (rbug-robu-rve-hier-units.R -> .json): robumeta 2.1's robu() with the cut-off made
// relative to the largest eigenvalue of each block; identical to robumeta 2.1 at ordinary scale.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../../shared/stats-qt.js');
const RVE = require('../../../../shared/rve.js');
const REF = JSON.parse(readFileSync(new URL('./rbug-robu-rve-hier-units.json', import.meta.url), 'utf8'));
const PIN = JSON.parse(readFileSync(new URL('./rve-hier-r-validation.json', import.meta.url), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const scaled = (rows, s) => rows.map(r => ({ cluster: r.cluster, yi: r.yi * s, vi: r.vi * s * s, X: r.X.slice() }));
function same(f, ref, label, tol) {
  ref.b.forEach((b, j) => {
    assert.ok(rel(f.beta[j], b) < tol, `${label} b${j}: ${f.beta[j]} vs ${b}`);
    assert.ok(rel(f.se_robust[j], ref.se[j]) < tol, `${label} se${j}: ${f.se_robust[j]} vs ${ref.se[j]}`);
    assert.ok(rel(f.df[j], ref.df[j]) < tol, `${label} df${j}: ${f.df[j]} vs ${ref.df[j]}`);
  });
}

test('HIER: robumeta data in smaller units give the rescaled answer (relative cut-off reference)', () => {
  let n = 0, robuWrong = 0;
  for (const c of REF.cases.filter(x => x.scale1)) {
    for (const s of c.scaled) {
      const f = RVE.fitHIER(scaled(c.rows, s.scale));
      same(f, s.relative, `${c.name} x${s.scale}`, 1e-8);
      // and it is the scale-1 answer on the new scale
      c.scale1.se.forEach((se, j) => assert.ok(rel(f.se_robust[j] / s.scale, se) < 1e-8, `${c.name} x${s.scale} se${j} rescaled`));
      c.scale1.df.forEach((df, j) => assert.ok(rel(f.df[j], df) < 1e-8, `${c.name} x${s.scale} df${j} unchanged`));
      n++;
      if (!s.robu21 || s.robu21.se.some((se, j) => se === null || rel(se, s.relative.se[j]) > 1e-6)) robuWrong++;
    }
  }
  assert.equal(n, 21);
  // what robumeta 2.1 itself returns on these inputs: a wrong or zero SE in 13 of the 21
  // (hierdat example at x0.01 and below: 5; hierdat intercept-only at x0.006 and below: 4;
  //  corrdat with two moderators at x0.006 and below: 4). Counted from the recorded robu21 values.
  assert.equal(robuWrong, 13);
});

test('HIER: data recorded in small units (sampling SE 0.001-0.01) fit, and times 100 is the same analysis', () => {
  const small = REF.cases.filter(x => !x.scale1);
  assert.equal(small.length, 6);
  for (const c of small) {
    const [u1, u100] = c.scaled;
    const f1 = RVE.fitHIER(scaled(c.rows, 1)), f100 = RVE.fitHIER(scaled(c.rows, 100));
    same(f1, u1.relative, `${c.name}`, 1e-8);
    same(f100, u100.relative, `${c.name} x100`, 1e-8);
    f1.se_robust.forEach((se, j) => {
      assert.ok(rel(f100.se_robust[j] / 100, se) < 1e-9, `${c.name} se${j}: x100 rescaled`);
      assert.ok(rel(f100.df[j], f1.df[j]) < 1e-9, `${c.name} df${j}: x100`);
    });
  }
});

test('HIER: one cluster alone identifying a coefficient gives robumeta\'s generalised-inverse result', () => {
  const f = RVE.fitHIER(REF.dummy.rows);
  same(f, REF.dummy.robu21, 'one-cluster dummy', 1e-8);
});

test('HIER: the 43 pinned robumeta cases are unchanged, and unit-free from 1e-6 to 1e6', () => {
  for (const c of PIN.cases) {
    const base = RVE.fitHIER(scaled(c.rows, 1));
    same(base, c, c.name, 1e-9);
    for (const s of [1e-6, 1e-4, 1e-3, 1e-2, 0.1, 10, 100, 1e3, 1e6]) {
      const f = RVE.fitHIER(scaled(c.rows, s));
      base.se_robust.forEach((se, j) => {
        assert.ok(rel(f.se_robust[j] / s, se) < 1e-9, `${c.name} x${s} se${j}`);
        assert.ok(rel(f.df[j], base.df[j]) < 1e-9, `${c.name} x${s} df${j}`);
        assert.ok(rel(f.beta[j] / s, base.beta[j]) < 1e-9, `${c.name} x${s} b${j}`);
      });
      assert.ok(rel(f.tau2 / (s * s), base.tau2) < 1e-9 || (f.tau2 === 0 && base.tau2 === 0), `${c.name} x${s} tau2`);
      assert.ok(rel(f.omega2 / (s * s), base.omega2) < 1e-9 || (f.omega2 === 0 && base.omega2 === 0), `${c.name} x${s} omega2`);
    }
  }
});

test('HIER: an adjustment matrix with no positive direction is still refused', () => {
  assert.throws(() => RVE._invSqrtSym([[0, 0], [0, 0]], true), /not estimable/);
  assert.throws(() => RVE._invSqrtSym([[NaN, 0], [0, 1]], true), /./);
});
