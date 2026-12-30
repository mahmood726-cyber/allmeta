// Same engine that index.html loads. Reference: metafor:::.dnchg, not a JS copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/rare-events-glmm.js');
const ref = require('../../../../rare-events-glmm/tests/fixtures/cmel-one-event-oracle.json');
const TOL = 1e-6; // Absolute NLL tolerance; fixed parameters, no optimizer allowance.
const cases = [
  { id: 'balanced-ridge', ridge: true, beta: 0,
    rows: [[1,40,0,40],[0,60,1,60],[1,90,0,90],[0,120,1,120]] },
  { id: 'allocation-offset-ridge', ridge: true, beta: -Math.log(2),
    rows: [[1,80,0,40],[0,120,1,60],[1,180,0,90],[0,240,1,120]] },
  { id: 'varying-allocation', ridge: false, beta: -0.4,
    rows: [[1,30,0,60],[0,100,1,50],[1,75,0,100],[0,150,1,60]] },
];
assert.match(fs.readFileSync(new URL('../../../../rare-events-glmm/index.html', import.meta.url), 'utf8'),
  /<script src="\.\.\/shared\/rare-events-glmm\.js"><\/script>/);
assert.equal(ref.cases.length, cases.length);
assert.equal(ref.tolerance_absolute, TOL);
assert.match(ref.call, /metafor:::\.dnchg/);
assert.match(ref.R, /R version/);
for (const pkg of ['metafor', 'BiasedUrn', 'jsonlite']) assert.ok(ref.packages[pkg]);

for (const [i, c] of cases.entries()) test(`CM.EL one-event likelihood against R: ${c.id}`, () => {
  const r = ref.cases[i];
  assert.equal(r.id, c.id);
  assert.equal(r.ridge, c.ridge);
  assert.deepEqual(r.rows, c.rows); // Prevent reference/input drift.
  assert.equal(r.points.length, 6);
  const rows = c.rows.map(([events_T,n_T,events_C,n_C]) => ({events_T,n_T,events_C,n_C}));
  assert.ok(rows.every(x => x.events_T + x.events_C === 1));
  let maxError = 0;
  const actual = [];
  for (const [j, p] of r.points.entries()) {
    const beta = c.beta + (j < 3 ? 0 : 0.7), tau2 = [0, 0.25, 4][j % 3];
    assert.ok(Math.abs(p.beta - beta) < 1e-14);
    assert.equal(p.tau2, tau2);
    let nll = E.objective('CM.EL', rows, [beta, tau2 === 0 ? null : Math.log(tau2)]);
    // Explicit fail-first probe: perturb the returned NLL by 0.01, in memory only.
    if (process.env.RARE_CMEL_PERTURB_NLL === '1' && i === 0 && j === 0) nll += 0.01;
    const error = Math.abs(nll - p.nll);
    assert.ok(Number.isFinite(nll) && Number.isFinite(p.nll) && error <= TOL,
      `${c.id} beta=${beta} tau2=${tau2}: page=${nll} R=${p.nll} abs_error=${error} tolerance=${TOL}`);
    maxError = Math.max(maxError, error);
    actual.push(nll);
  }
  // These two designs have p(T event)=1/2 at the first beta for every tau2.
  // The off-ridge evaluations must still be sensitive to tau2.
  if (c.ridge) for (const nll of actual.slice(0, 3)) assert.ok(Math.abs(nll - 4 * Math.log(2)) <= TOL);
  assert.ok(Math.abs(actual[3] - actual[5]) > 1e-3, 'off-ridge points must exercise variance integration');
  console.log(`# ${c.id}: 6 evaluations; max absolute NLL error=${maxError}`);
});
