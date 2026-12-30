import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {loadPage} from './helpers/page-vm.mjs';
const require=createRequire(import.meta.url), E=require('../../../../shared/survival-reconstruction.js');
const B=JSON.parse(readFileSync(new URL('registry-survival-recon-benchmark.json',import.meta.url)));
const arm=c=>({arm_id:'a',N:c.N,total_events:c.total_events,follow_up_max:c.follow_up_max,km_points:c.t.map((t,i)=>({t,S:c.S[i]})),nar_points:c.trisk.map((t,i)=>({t,n:c.nrisk[i]}))});
function check(a,out){
  const km=E._.kmFromIPD(out.ipd);
  const dev=Math.max(...a.km_points.map(p=>Math.abs(E._.evalKM(km,p.t)-p.S)));
  assert.ok(dev<=.01+1e-12,`curve deviation ${dev}, N=${a.N}, total=${a.total_events}`);
  for(const p of a.nar_points) assert.ok(Math.abs(out.ipd.filter(x=>x.time>=p.t).length-p.n)<=1,`table at ${p.t}`);
  const c=out.constraints.total_events, events=out.ipd.reduce((s,x)=>s+x.status,0);
  assert.equal(c.posted,a.total_events);assert.equal(c.rebuilt,events);assert.equal(c.difference,events-a.total_events);
  assert.equal(c.feasible,c.difference===0);
  if(!c.feasible) assert.match(c.reason,/curve|risk|censor|integer/i);
}
for(const c of B.cases) test(`curve and table first: benchmark ${c.id}`,()=>{const a=arm(c);check(a,E.reconstruct({arms:[a]}).arms[0]);});
test('wrong high and low totals preserve curve and table and disclose misses',()=>{
  for(const c of B.cases) for(const factor of [.5,2]) {
    const a=arm(c),total_events=Math.min(a.N,Math.round(a.total_events*factor));
    const x={...a,total_events},out=E.reconstruct({arms:[x]}).arms[0]; check(x,out);
    assert.equal(out.constraints.total_events.feasible,false);
    assert.notEqual(out.constraints.total_events.difference,0);
  }
});
test('a constructively feasible total is met',()=>{
  const a={arm_id:'a',N:100,total_events:40,follow_up_max:4,km_points:[{t:0,S:1},{t:2,S:.8},{t:4,S:.5}],nar_points:[{t:0,n:100},{t:2,n:60},{t:4,n:30}]};
  const out=E.reconstruct({arms:[a]}).arms[0];check(a,out);assert.equal(out.constraints.total_events.difference,0);
});
for(const tier of ['a','cr']) test(`page example ${tier} preserves every posted point and risk count`,()=>{
  const p=loadPage('registry-survival/index.html',{shared:['shared/survival-reconstruction.js','shared/vendor/registry-ipd/examples.js']});
  p.fire('btn-ex-'+tier); const r=p.ctx.__almRegistryIpd.run(), input=JSON.parse(p.el('f-trial').value);
  r.arms.forEach((out,i)=>check({...input.arms[i],nar_points:input.arms[i].nar_points||input.arms[i].number_at_risk},out));
  assert.match(p.el('verdict-box').innerHTML,/difference/i);
});
test('55 table-only trials remain byte-identical to main',()=>{
  // Offline baseline: cached origin/main @ 559173013 (the branch base).
  // Local main is stale; no fetch or fixture rebaselining during tests.
  const f=JSON.parse(readFileSync(new URL('registry-survival-qp-table-only.json',import.meta.url)));assert.equal(f.length,55);
  for(const x of f) assert.equal(createHash('sha256').update(JSON.stringify(E.reconstruct(x.trial))).digest('hex'),x.sha256);
});
test('integer refinement does not leave a known feasible one-patient event gap',()=>{
  // Independent status-flip review of this synthetic arm found a valid 114th
  // event that the initial integer beam left as a censor.
  const a=arm(B.cases.find(c=>c.id===45)),out=E.reconstruct({arms:[a]}).arms[0];
  check(a,out);assert.equal(out.constraints.total_events.difference,0);
});
test('zero total cannot flatten a falling curve; incompatible curve/table fails closed',()=>{
  const a={...arm(B.cases[0]),total_events:0},out=E.reconstruct({arms:[a]}).arms[0];check(a,out);
  assert.equal(out.constraints.total_events.feasible,false);
  assert.throws(()=>E.reconstruct({arms:[{arm_id:'a',N:10,total_events:1,follow_up_max:2,
    km_points:[{t:0,S:1},{t:.5,S:1},{t:1,S:.95}],nar_points:[{t:0,n:10},{t:2,n:5}]}]}),/Curve.*risk/);
});
test('RMST errors versus synthetic truth and R are measured, not assumed superior',t=>{
  const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
  for(const regime of ['coarse','dense']) {
    const cs=B.cases.filter(c=>c.regime===regime),results=cs.map(c=>{
      const out=E.reconstruct({arms:[arm(c)]}).arms[0];
      return E._.rmst(E._.kmFromIPD(out.ipd),c.tau);
    });
    t.diagnostic(JSON.stringify({regime,meanRelativeRMSTError:mean(cs.map((c,i)=>Math.abs(results[i]-c.truth.rmst)/c.truth.rmst)),
      R_meanRelativeRMSTError:mean(cs.map(c=>Math.abs(c.ipdfromkm.rmst-c.truth.rmst)/c.truth.rmst)),
      meanAbsoluteDifferenceFromR:mean(cs.map((c,i)=>Math.abs(results[i]-c.ipdfromkm.rmst)))}));
    results.forEach(x=>assert.ok(Number.isFinite(x)));
  }
});

test('a large arm stops after a capped number of single-patient corrections and reports the remaining event difference',()=>{
  const c=B.cases[0],f=8000/c.N,x={arm_id:'a',N:8000,total_events:Math.round(c.total_events*f)+7,follow_up_max:c.follow_up_max,km_points:c.t.map((t,i)=>({t,S:c.S[i]})),nar_points:c.trisk.map((t,i)=>({t,n:Math.round(c.nrisk[i]*f)}))};
  const t0=Date.now(),out=E.reconstruct({arms:[x]}).arms[0],ms=Date.now()-t0;
  check(x,out);
  const s=out.constraints.solver;
  assert.ok(s.integer_refinements<=s.max_refinements&&s.max_refinements<=100,JSON.stringify(s));
  assert.ok(s.max_refinements<=5,'cap falls with arm size');
  assert.ok(ms<60000,`took ${ms} ms`);
  if(out.constraints.total_events.difference!==0) assert.equal(s.refinement_capped,true);
  if(s.refinement_capped){const r=out.constraints.total_events.reason;assert.match(r,/stopped at its limit/);assert.match(r,/closer total may exist/);assert.doesNotMatch(r,/bind/);}
});
