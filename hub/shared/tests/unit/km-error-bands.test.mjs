import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const B=require('../../../../shared/km-error-bands.js');
const S=JSON.parse(fs.readFileSync(new URL('../../../../benchmark/beyond-r/km-reconstruction/summary.json',import.meta.url)));
const R=JSON.parse(fs.readFileSync(new URL('../../../../benchmark/beyond-r/km-reconstruction/results.json',import.meta.url)));
test('the bands shown on the page equal the benchmark summary (regenerate with summarise.mjs if this fails)',()=>{
  const v=S.byRegime['nar=yes total-events=no']; assert.equal(B.withAtRisk.logHRmae,+v.logHRmae.toFixed(4)); assert.equal(B.withAtRisk.medianMAE,+v.medianMAE.toFixed(3));
  const w=S.byRegime['nar=no total-events=no']; assert.equal(B.noAtRisk.eventsMAE,+w.eventsMAE.toFixed(2));
});
test('the summary is a pure function of results.json (recomputed here from the raw cells)',()=>{
  const rows=R.results.filter(r=>r.nar&&!r.tot), mae=rows.reduce((s,r)=>s+r.logHR.mae,0)/rows.length;
  assert.ok(Math.abs(mae-S.byRegime['nar=yes total-events=no'].logHRmae)<1e-12);
});
test('the benchmark design is what the page text says: 320 cells, 200 replicates, no failed reconstruction',()=>{
  assert.equal(R.results.length,320); assert.equal(R.reps,200); assert.equal(R.results.reduce((s,r)=>s+r.failures,0),0);
});
test('the central claim is in the data: with only N, calibration brings the event-count error from tens to under 1, and the HR error does not get worse',()=>{
  const nc=S.byRegime['nar=no total-events=yes'], c=S.byRegime['nar=no total-events=yes, calibrated'], n0=S.byRegime['nar=no total-events=no'];
  assert.ok(nc.eventsMAE>20&&c.eventsMAE<1); assert.ok(c.logHRmae<=nc.logHRmae&&c.logHRmae<=n0.logHRmae+1e-9);
});
