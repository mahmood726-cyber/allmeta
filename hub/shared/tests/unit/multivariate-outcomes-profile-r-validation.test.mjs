// multivariate-outcomes: profile-likelihood CIs (profileCI) against exact profile roots computed in R.
//
// multivariate-outcomes-profile-r-validation.R fixes the target (a between-study SD or correlation) through a
// constrained Cholesky factor, minimises the exact criterion over all other between-study parameters from many starts
// (BFGS on the exact gradient), and finds each bound as the exact root of deviance = qchisq(0.95, 1); a limit
// (tau = 0, rho = -1 / +1) whose deviance is below the cut-off is a boundary. REML and ML on 4 mvmeta datasets and
// 14 simulated datasets with 2 to 4 outcomes (missing outcomes, rank-deficient and zero-variance truths, mixed units).
// The app's own fixture is scored at 1e-4 (tau) and 1e-3 (rho); this one at 1e-6 and 1e-6.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const E = require(path.join(here, '..', '..', '..', '..', 'shared', 'multivariate-outcomes.js'));
const FX = JSON.parse(readFileSync(path.join(here, 'multivariate-outcomes-profile-r-validation.json'), 'utf8'));
const CUT = FX.meta.cut;

test('the R profile bounds sit on the cut-off', () => {
  for (const [nm, c] of Object.entries(FX.cases)) for (const m of ['REML', 'ML']) {
    const sides = [];
    c.fits[m].tau.forEach((t) => sides.push(t.lb, t.ub));
    c.fits[m].rho.filter((r) => r.status === 'estimated').forEach((r) => sides.push(r.lb, r.ub));
    for (const s of sides) {
      if (s.boundary) assert.ok(s.dev < CUT, `${nm} ${m}: boundary with deviance ${s.dev}`);
      else assert.ok(Math.abs(s.dev - CUT) < 1e-6, `${nm} ${m}: root deviance ${s.dev}`);
    }
  }
});

test('app profile CIs for between-study SDs and correlations match the exact R roots', { timeout: 1200000 }, () => {
  let n = 0, nBound = 0, nRoot = 0; const fail = [], max = { tau: 0, rho: 0 };
  for (const [nm, c] of Object.entries(FX.cases)) for (const m of ['REML', 'ML']) {
    const R = c.fits[m], fit = E.fit(c, { method: m }), id = `${nm}/${m}`;
    if (!fit.ok) { n++; fail.push(`${id}: app refused the fit`); continue; }
    const pc = E.profileCI(c, { fit });
    if (!pc.ok) { n++; fail.push(`${id}: no profile CI (${pc.error})`); continue; }
    const side = (what, a, r, scale, tol, key) => {
      n++;
      if (r.boundary) { nBound++; if (!(a && a.boundary && a.value === r.value)) fail.push(`${id} ${what}: R boundary at ${r.value} (deviance ${r.dev}), app ${JSON.stringify(a)}`); return; }
      nRoot++;
      if (!a || a.boundary || a.value == null) { fail.push(`${id} ${what}: R root ${r.value}, app ${JSON.stringify(a)}`); return; }
      const d = Math.abs(a.value - r.value) / scale; max[key] = Math.max(max[key], d);
      if (!(d <= tol)) fail.push(`${id} ${what}: app ${a.value} R ${r.value} (${d})`);
    };
    R.tau.forEach((t, j) => {
      const A = pc.tau[j], sc = Math.max(t.est, t.ub.value - t.est);
      side(`tau[${j}] lower`, A.lb, t.lb, sc, 1e-6, 'tau'); side(`tau[${j}] upper`, A.ub, t.ub, sc, 1e-6, 'tau');
    });
    R.rho.forEach((r) => {
      const A = pc.rho.find((x) => x.a === r.a && x.b === r.b);
      if (r.status !== 'estimated') { n++; if (!A || A.status === 'estimated' || A.lb !== null) fail.push(`${id} rho[${r.a},${r.b}]: R ${r.status}, app ${A && A.status}`); return; }
      if (!A || A.status !== 'estimated') { n++; fail.push(`${id} rho[${r.a},${r.b}]: app ${A && A.status}`); return; }
      side(`rho[${r.a},${r.b}] lower`, A.lb, r.lb, 1, 1e-6, 'rho'); side(`rho[${r.a},${r.b}] upper`, A.ub, r.ub, 1, 1e-6, 'rho');
    });
  }
  console.log(`profile CIs vs exact R roots: ${n - fail.length}/${n} checks (${nRoot} roots, ${nBound} boundaries) on ${Object.keys(FX.cases).length} datasets x 2 methods; max differences ${JSON.stringify(max)}`);
  assert.deepEqual(fail, []);
});
