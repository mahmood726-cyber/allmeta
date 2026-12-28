import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/survival-reconstruction.js');
const B = JSON.parse(readFileSync(new URL('registry-survival-recon-benchmark.json', import.meta.url)));
const R = JSON.parse(readFileSync(new URL('registry-survival-qp-nar-r.json', import.meta.url)));
const arm = c => ({arm_id:'a', N:c.N, total_events:c.total_events, follow_up_max:c.follow_up_max,
  km_points:c.t.map((t,i)=>({t,S:c.S[i]})), nar_points:c.trisk.map((t,i)=>({t,n:c.nrisk[i]}))});
function check(a) {
  const r=E.reconstruct({arms:[a]}), out=r.arms[0], report=out.constraints;
  assert.equal(r.method,'qp');
  assert.equal(out.ipd.length,a.N);
  for(const p of a.nar_points) assert.ok(Math.abs(out.ipd.filter(x=>x.time>=p.t).length-p.n)<=1, `risk at ${p.t}`);
  assert.ok(report,'explicit constraint report');
  assert.equal(report.nar.met,true);
  assert.ok(Math.abs(report.solver.residual)<=1e-4,'iterative constraint residual');
  assert.equal(report.total_events.reconstructed,out.ipd.reduce((s,x)=>s+x.status,0));
  assert.equal(report.total_events.met,report.total_events.reconstructed===a.total_events);
  assert.deepEqual(report.unmet,report.total_events.met?[]:['total_events']);
  assert.equal(JSON.stringify(E.reconstruct({arms:[a]})),JSON.stringify(r),'deterministic');
  return r;
}
test('QP uses every risk table in the stored R benchmark (50 synthetic arms)',()=>{
  for(const c of B.cases) check(arm(c));
});
test('risk counts agree with R 4.6.0 / IPDfromKM when it meets the posted table',()=>{
  let matched=0;
  for(const c of B.cases) {
    const ref=R.cases.find(x=>x.id===c.id), out=E.reconstruct({arms:[arm(c)]}).arms[0];
    assert.equal(ref.events,c.ipdfromkm.events,'live R agrees with the pre-existing stored R comparison');
    assert.ok(Math.abs(ref.rmst-c.ipdfromkm.rmst)<=1e-6,'live R RMST agrees with stored R');
    assert.ok(Math.abs(out.ipd.length-ref.N)<=1e-6);
    if(ref.risk.some((n,i)=>Math.abs(n-c.nrisk[i])>1e-6)) continue;
    out.constraints.nar.points.forEach((p,i)=>assert.ok(Math.abs(p.reconstructed-ref.risk[i])<=1));
    matched++;
  }
  assert.equal(matched,45,'other five R tables differ from the posted counts; do not use them as exact targets');
});
test('total-only existing fixtures retain byte-identical serialized results',()=>{
  const fixtures=JSON.parse(readFileSync(new URL('registry-survival-qp-total-only.json',import.meta.url)));
  for(const f of fixtures) assert.equal(createHash('sha256').update(JSON.stringify(E.reconstruct(f.trial))).digest('hex'),f.sha256);
});
test('off-grid and adjacent risk times, zero total and unattainable total are explicit',()=>{
  const a={arm_id:'a',N:100,follow_up_max:6,total_events:47,
    km_points:[0,1,2,3,4,5,6].map((t)=>({t,S:1-t*.1})),
    nar_points:[{t:0,n:100},{t:2.3,n:70},{t:2.4,n:60},{t:6,n:20}]};
  assert.equal(check(a).arms[0].constraints.total_events.met,true);
  assert.equal(check({...a,total_events:0}).arms[0].constraints.total_events.met,false);
  const r=check({...a,total_events:90});
  assert.deepEqual(r.arms[0].constraints.unmet,['total_events']);
  assert.ok(r.arms[0].constraints.total_events.reconstructed<90);
  assert.ok(r.arms[0].constraints.curve.max_deviation<=.01+1e-12);
  // The old final count (40) conflicts with the curve, even without a total.
  assert.throws(()=>E.reconstruct({arms:[{...a,nar_points:a.nar_points.map(p=>p.t===6?{...p,n:40}:p)}]}),/Curve.*risk/);
});
test('invalid risk tables fail closed in the engine',()=>{
  const a=arm(B.cases[0]);
  for(const nar_points of [[{t:0,n:a.N-2}],[{t:0,n:a.N},{t:1,n:a.N+1}],[{t:1,n:2.5}],[{t:-1,n:3}],[{t:a.follow_up_max+1,n:1}]])
    assert.throws(()=>E.reconstruct({arms:[{...a,nar_points}]}),/risk|follow.up/i);
});
test('HR calibration cannot replace a QP table-constrained arm',()=>{
  const a=arm(B.cases[0]), b={...arm(B.cases[1]),arm_id:'b',role:'comparator'};a.role='experimental';
  const t={arms:[a,b],hr:{value:.7,favors_arm_id:'a'}};
  const r=E.reconstruct(t,{calibrateHR:true});
  assert.equal(r.calibrated,null);
  assert.ok(r.flags.includes('hr_calibration_skipped:qp_nar_constraints'));
  for(let i=0;i<2;i++) for(const p of t.arms[i].nar_points) assert.ok(Math.abs(r.arms[i].ipd.filter(x=>x.time>=p.t).length-p.n)<=1);
});
