import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const P=require('../../../../shared/prior-sensitivity.js'), B=require('../../../../shared/bma-tau.js'), A=require('../../../../shared/analyse-my-data.js'), EX=require('../../../../analyse-my-data/examples.js');
// Frozen reference: benchmark/beyond-r/prior-sensitivity/reference.json, made by reference.R in real WebR (base R integrate()/uniroot(), no shared code).
const R=JSON.parse(fs.readFileSync(new URL('../../../../benchmark/beyond-r/prior-sensitivity/reference.json',import.meta.url)));
const bcg=(()=>{const t=A.parseTable(EX['binary-bcg'].text),d=A.detect(t),fx=A.toEffects(t,d,{measure:'RR'});return {y:fx.studies.map(s=>s.yi),v:fx.studies.map(s=>s.vi)};})();
const D={demo5:{y:[-0.42,-0.25,-0.55,-0.18,-0.38],v:[0.012,0.018,0.025,0.030,0.022]},het6:{y:[0.9,-0.2,0.5,1.4,0.1,0.7],v:[0.04,0.05,0.03,0.09,0.02,0.06]},two:{y:[0.30,0.55],v:[0.04,0.09]},bcg13:bcg};

test('posterior mean, SD and 95% CrI equal the independent R integration in all 32 cases (4 datasets x 4 priors x flat/normal effect prior) to 1e-8',()=>{
  assert.equal(R.cases.length,32); let worst=0;
  for(const c of R.cases){const d=D[c.data], f=P.fit(d.y,d.v,{family:c.family,scale:c.scale,mu:c.mu==='flat'?null:{m0:0,sd:1}});
    assert.ok(f.ok,JSON.stringify(c));
    const diffs=[Math.abs(f.mean-c.mean),Math.abs(f.lo-c.lo),Math.abs(f.hi-c.hi),c.sd===null?(f.sd===null?0:1):Math.abs(f.sd-c.sd)]; worst=Math.max(worst,...diffs);
    assert.ok(Math.max(...diffs)<1e-8,c.data+' '+c.family+' '+c.scale+' '+c.mu+' '+diffs);}
  assert.ok(worst<1e-8);
});
test('with k = 2, a flat effect prior and a half-Cauchy tau prior the posterior SD does not exist and is reported as such, but the interval is still given',()=>{
  const f=P.fit(D.two.y,D.two.v,{family:'halfCauchy',scale:0.5}); assert.equal(f.sd,null); assert.match(f.note,/does not exist/); assert.ok(f.lo<f.mean&&f.mean<f.hi);
  assert.notEqual(P.fit(D.two.y,D.two.v,{family:'halfCauchy',scale:0.5,mu:{m0:0,sd:1}}).sd,null);
});
test('agrees with the shared BMA engine used by the page on the flat-prior mean and SD',()=>{
  for(const [fam,mk,s] of [['halfCauchy',B.halfCauchy,0.5],['halfNormal',B.halfNormal,1],['uniform',B.uniform,2]]){
    const a=P.fit(D.het6.y,D.het6.v,{family:fam,scale:s}), b=B.fitModel(D.het6.y,D.het6.v,mk(s)); assert.ok(Math.abs(a.mean-b.muHat)<1e-7,fam); assert.ok(Math.abs(a.sd-b.sePost)<1e-7,fam);}
});
test('tipping points equal R uniroot on the CrI limit (weak5 data: half-Cauchy and half-normal) to 1e-6, and the curve flips exactly there',()=>{
  const y=[0.62,0.15,0.48,-0.05,0.33],v=[0.05,0.04,0.06,0.03,0.05];
  for(const t of R.tips){const r=P.tipping(y,v,{family:t.family}); assert.equal(r.points.length,1); assert.ok(Math.abs(r.points[0].scale-t.scale)<1e-6,t.family+' '+r.points[0].scale); assert.equal(r.points[0].becomes,'includes 0');
    const below=P.fit(y,v,{family:t.family,scale:t.scale*0.999}), above=P.fit(y,v,{family:t.family,scale:t.scale*1.001}); assert.ok(below.lo>0); assert.ok(above.lo<0);}
});
test('refusals: one study, bad scale, bad effect-prior SD, non-positive variance; each says why',()=>{
  assert.match(P.fit([0.1],[0.1],{family:'halfCauchy',scale:1}).error,/at least 2/); assert.match(P.fit(D.demo5.y,D.demo5.v,{family:'halfCauchy',scale:0}).error,/positive/);
  assert.match(P.fit(D.demo5.y,D.demo5.v,{family:'halfCauchy',scale:1,mu:{m0:0,sd:-1}}).error,/SD/); assert.match(P.fit([0.1,0.2],[0.1,0],{family:'halfCauchy',scale:1}).error,/positive variance/);
  assert.match(P.fit(D.demo5.y,D.demo5.v,{family:'x',scale:1}).error,/Unknown/);
});
test('a tighter effect prior pulls the posterior mean towards m0, a wider tau prior widens the interval (direction checks)',()=>{
  const flat=P.fit(D.het6.y,D.het6.v,{family:'halfCauchy',scale:0.5}), tight=P.fit(D.het6.y,D.het6.v,{family:'halfCauchy',scale:0.5,mu:{m0:0,sd:0.1}});
  assert.ok(Math.abs(tight.mean)<Math.abs(flat.mean)); const small=P.fit(D.het6.y,D.het6.v,{family:'halfNormal',scale:0.05}), big=P.fit(D.het6.y,D.het6.v,{family:'halfNormal',scale:2});
  assert.ok(big.hi-big.lo>small.hi-small.lo);
});
test('a fit is fast enough for a slider (median under 100 ms on 13 studies, generous bound)',()=>{
  const ts=[];for(let i=0;i<9;i++){const t=process.hrtime.bigint();P.fit(bcg.y,bcg.v,{family:'halfCauchy',scale:0.3+i*0.01});ts.push(Number(process.hrtime.bigint()-t)/1e6);} ts.sort((a,b)=>a-b); assert.ok(ts[4]<100,'median '+ts[4]);
});
