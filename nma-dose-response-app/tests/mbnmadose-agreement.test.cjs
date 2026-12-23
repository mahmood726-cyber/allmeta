'use strict';
// Page vs R, asserting AGREEMENT (companion to mbnmadose-r-validation.test.cjs, which recorded the earlier disagreements).
//  (A) Fractional polynomial: the curve has f(0)=0 (the reference arm has no constant of its own). R = independent base-R WLS with
//      f(0)=0 at the powers the page selects (fixtures/fp-constrained-indep-r.json), and, for the 13-row example (one common power),
//      MBNMAdose dfpoly (fixtures/mbnmadose-sample13-fp.json, MBNMAdose 0.5.1).
//  (B) Emax: the page reaches the joint weighted-least-squares optimum. R = independent base-R multi-start L-BFGS-B with the page's
//      documented ED50 bounds [0.01 x lowest positive dose, 5 x highest dose] (fixtures/emax-bounded-indep-r.json), plus the earlier
//      UNBOUNDED R optimum (fixtures/mbnmadose-<ds>-emax.json) to show where the bound, not the optimiser, is what differs.
// Run: node --test nma-dose-response-app/tests/mbnmadose-agreement.test.cjs
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const path = require('node:path');
const { runPage } = require('./mbnmadose-page-run.cjs');
const { load, DATASETS, profileSse } = require('./mbnmadose-compare.cjs');
const FIX = path.join(__dirname, 'fixtures'); const J = f => JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8'));
const powersPinned = J('fp-page-powers.json'), fpR = J('fp-constrained-indep-r.json'), emaxB = J('emax-bounded-indep-r.json');
const num = x => Array.isArray(x) ? x[0] : x;

for (const ds of DATASETS) {
  test(`${ds}: FP selection is the one the R fixtures were computed at`, async () => {
    const pf = await runPage(load(ds, 'loglinear').csv, 'fp');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(pf.powers)), powersPinned[ds]);
  });
  test(`${ds}: FP curves (f(0)=0) agree with independent R to 1e-9`, async () => {
    const pf = await runPage(load(ds, 'loglinear').csv, 'fp'); let mx = 0;
    for (const a of Object.keys(fpR[ds].contrast)) for (const x of Object.keys(fpR[ds].contrast[a])) mx = Math.max(mx, Math.abs(pf.contrast[a][x] - num(fpR[ds].contrast[a][x])));
    assert.ok(mx <= 1e-9, `max |page - R| = ${mx}`);
    assert.ok(pf.placeboFit && pf.placeboFit.betas.every(b => b === 0), 'the reference arm carries no FP constant');
  });
  test(`${ds}: Emax reaches the R optimum under the page's ED50 bounds`, async () => {
    const pe = await runPage(load(ds, 'loglinear').csv, 'emax'); const sse = profileSse(pe.rows, pe.emaxPar); const R = emaxB[ds];
    assert.ok(sse <= R.sse * (1 + 1e-6), `page SSE ${sse} vs R bounded optimum ${R.sse}`);
    assert.ok(sse >= R.sse * (1 - 1e-6), `page SSE ${sse} below R optimum ${R.sse}: R search incomplete`);
    let mx = 0; for (const a of Object.keys(R.contrast)) for (const x of Object.keys(R.contrast[a])) mx = Math.max(mx, Math.abs(pe.contrast[a][x] - num(R.contrast[a][x])));
    assert.ok(mx <= 1e-5, `max contrast difference ${mx}`);
  });
}
test('sample13: FP agrees with MBNMAdose dfpoly (f(0)=0) within Monte-Carlo error', async () => {
  const F = load('sample13', 'fp').fp.mbnma; assert.ok(F && F.contrast, 'MBNMAdose fixture present');
  const pf = await runPage(load('sample13', 'loglinear').csv, 'fp');
  for (const a of Object.keys(F.contrast)) for (const x of Object.keys(F.contrast[a])) { const s = F.contrast[a][x];
    assert.ok(Math.abs(pf.contrast[a][x] - s.mean) <= 4 * s.mcse + 0.01 * s.sd, `${a}@${x}: page ${pf.contrast[a][x]} MBNMAdose ${s.mean} (mcse ${s.mcse})`); }
});
test('sim2: the remaining Emax gap to UNBOUNDED R is the ED50 bound (DrugB sits at 5 x its highest dose)', async () => {
  const csv = load('sim2', 'loglinear').csv; const pe = await runPage(csv, 'emax');
  const top = Math.max(...pe.rows.filter(r => r.treatment === 'DrugB').map(r => r.dose));
  assert.ok(Math.abs(pe.emaxPar.DrugB.ed50 / (5 * top) - 1) < 1e-9, 'page DrugB ED50 at the bound');
  assert.ok(load('sim2', 'emax').emax.indep.ed50.DrugB > 5 * top, 'unbounded R ED50 for DrugB lies beyond the bound');
});
