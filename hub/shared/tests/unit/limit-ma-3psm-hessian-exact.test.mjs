// limit-ma 3PSM: SE(mu) comes from the exact (analytic) Hessian.
// Reference: limit-ma/validate/3psm-hessian-exact.R -> 3psm-hessian-exact.json. That script
// fits metafor::selmodel(..., type="stepfun", steps=.025, alternative="less") and then
// differentiates the log-likelihood symbolically (stats::deriv3) at metafor's optimum, so
// `se_exact` is free of the finite-difference noise in metafor's own SE (`se_metafor`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const ctx = vm.createContext({ console, Math, Number, Array, Object, JSON, Error, structuredClone });
ctx.globalThis = ctx;
for (const f of ['shared/ma-core.js', 'shared/trimfill.js', 'limit-ma/plus-opt.js',
  'limit-ma/plus-selmodel.js', 'limit-ma/plus.js']) vm.runInContext(read(f), ctx, { filename: f });
const ref = JSON.parse(read('limit-ma/validate/3psm-hessian-exact.json'));
const rsrc = read('limit-ma/validate/3psm-hessian-exact.R');
// The inputs are read from the R script itself, so the test and the reference cannot drift.
const data = new Map([...rsrc.matchAll(/list\(id="([^"]+)",\s*y=c\(([^)]*)\),\s*s=c\(([^)]*)\)\)/g)]
  .map(m => [m[1], { y: m[2].split(',').map(Number), s: m[3].split(',').map(Number) }]));
const rel = (a, r) => Math.abs(a - r) / Math.max(1, Math.abs(r));
const page = d => JSON.parse(JSON.stringify(ctx.AlmLimitPlus.compute({ te: d.y, se: d.s }, null, 0.1, undefined, 'less').selection));

test('reference file covers every embedded dataset', () => {
  assert.equal(ref.cases.length, data.size);
  assert.ok(ref.cases.length >= 15);
  for (const c of ref.cases) assert.ok(data.has(c.id), c.id);
});

test('analytic Hessian at metafor\'s optimum reproduces the symbolic (deriv3) SE to 1e-10', () => {
  let n = 0, worst = 0;
  for (const c of ref.cases) {
    if (c.se_exact === null) continue;
    const d = data.get(c.id), v = d.s.map(s => s * s);
    // "less" on y is "greater" on -y with mu negated (the engine's own identity).
    const H = ctx.AlmLimitPlusSelModel._hessianExact(d.y.map(y => -y), v, [0.025], -c.mu, c.tau2, [1, c.delta]);
    const act = c.tau2 > Math.min(1e-4, Math.min(...v) / 10) ? [0, 1, 2] : [0, 2];
    const A = act.map(a => act.map(b => H[a][b]));
    // SE(mu) = sqrt of the [0][0] element of the inverse, by cofactors
    const det = M => M.length === 2 ? M[0][0] * M[1][1] - M[0][1] * M[1][0]
      : M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
    const minor = A.slice(1).map(r => r.slice(1));
    const se = Math.sqrt((minor.length === 1 ? minor[0][0] : det(minor)) / det(A));
    worst = Math.max(worst, rel(se, c.se_exact));
    assert.ok(rel(se, c.se_exact) <= 1e-10, `${c.id}: ${se} vs symbolic ${c.se_exact}`);
    n++;
  }
  console.log(`analytic vs symbolic Hessian SE: ${n} datasets, max rel diff ${worst.toExponential(2)}`);
  assert.ok(n >= 13, String(n));
});

test('page SE agrees with the exact SE to 1e-6 and is at least as close to it as metafor', () => {
  let worstPage = 0, worstR = 0;
  for (const c of ref.cases) {
    if (c.se_exact === null) continue;
    const a = page(data.get(c.id));
    assert.equal(a.status, 'ok', c.id + ' ' + JSON.stringify(a));
    const dp = rel(a.values.se, c.se_exact), dr = rel(c.se_metafor, c.se_exact);
    worstPage = Math.max(worstPage, dp); worstR = Math.max(worstR, dr);
    assert.ok(dp <= 1e-6, `${c.id}: page SE ${a.values.se} vs exact ${c.se_exact}`);
  }
  console.log(`max rel distance from the exact SE: page ${worstPage.toExponential(2)}, metafor (d = 0.1) ${worstR.toExponential(2)}`);
  // dat.spooner2002: metafor's numerical SE is 9e-7 from exact and moves with the step d.
  const sp = ref.cases.find(c => c.id === 'dat.spooner2002::001');
  assert.ok(rel(page(data.get(sp.id)).values.se, sp.se_exact) < rel(sp.se_metafor, sp.se_exact) / 100);
});

test('no SE is shown where the exact Hessian is not positive definite (metafor: SE NA)', () => {
  const na = ref.cases.filter(c => c.se_exact === null);
  assert.deepEqual(na.map(c => c.id).sort(), ['dat.nielweise2008::001', 'dat.roever2022::001']);
  for (const c of na) {
    assert.equal(c.se_metafor, null);
    assert.ok(c.min_eigen_exact < 0);
    const a = page(data.get(c.id));
    assert.equal(a.status, 'refused', `${c.id}: page shows ${JSON.stringify(a.values)}`);
    assert.equal(a.reason, 'selection-fit-undefined');
  }
});
