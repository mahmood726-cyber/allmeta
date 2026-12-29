import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const T=require('../../../../shared/tipping-point.js');
const studies=[{yi:.3,vi:.04},{yi:.5,vi:.04},{yi:.4,vi:.04}]; // synthetic algebra fixture only
test('fixed variance Wald fit and no mutation',()=>{
  const before=JSON.stringify(studies), r=T.pool(studies,{tau2:.08,d:1});
  assert.ok(Math.abs(r.mu-.4)<1e-12); assert.ok(Math.abs(r.se-.2)<1e-12);
  assert.equal(JSON.stringify(studies),before);
});
test('reject invalid data and assumptions',()=>{
  for(const s of [[],[{yi:0,vi:0}], [{yi:NaN,vi:1},studies[0]]]) assert.throws(()=>T.pool(s,{tau2:0,d:1}));
  for(const opt of [{tau2:-1,d:1},{tau2:0,d:0},{tau2:0,d:1.1}]) assert.throws(()=>T.pool(studies,opt));
});
test('nearest crossing, both directions, already crossing and zero-width range',()=>{
  const fit=x=>({lo:1-x,hi:2+x});
  const r=T.find({fit,from:0,min:0,max:3,target:0});
  assert.ok(Math.abs(r.value-1)<1e-8); assert.equal(r.direction,'increase');
  assert.equal(T.find({fit,from:1.5,min:0,max:3,target:0}).status,'already');
  assert.equal(T.find({fit,from:0,min:0,max:0,target:0}).status,'none');
  assert.equal(T.find({fit:x=>({lo:x,hi:x+1}),from:2,min:-2,max:3,target:0}).direction,'decrease');
});
test('search detects an interior crossing even when endpoints agree',()=>{
  const r=T.find({fit:x=>({lo:(x-.3)*(x-.7),hi:2}),from:0,min:0,max:1,target:0});
  assert.ok(Math.abs(r.value-.3)<1e-8);
});
test('compares both directions and returns the smaller change',()=>{
  const r=T.find({fit:x=>({lo:(x-.2)*(.9-x),hi:2}),from:.6,min:0,max:1,target:0});
  assert.equal(r.direction,'increase');assert.ok(Math.abs(r.value-.9)<1e-8);
});
test('invalid intervals during a search fail closed rather than becoming no tipping point',()=>{
  assert.throws(()=>T.find({fit:x=>({lo:NaN,hi:1}),from:0,min:0,max:1,target:0}));
  assert.throws(()=>T.find({fit:x=>({lo:1,hi:2}),from:2,min:0,max:1,target:0}));
});
const reference=JSON.parse(readFileSync(new URL('./tipping-point-r-validation.json',import.meta.url)));
for(const c of reference.cases) {
  const s=c.yi.map((yi,i)=>({yi,vi:c.vi[i]}));
  for(const [name,grid] of [['tau',c.tauGrid],['selection',c.selectionGrid]]) {
    test(`${c.id}: 101 ${name} grid points agree with native metafor to 1e-6`,()=>{
      for(const r of grid) {
        const got=T.pool(s,{tau2:name==='tau'?r.value:c.tau2,d:name==='tau'?1:r.value});
        for(const key of ['mu','se','lo','hi']) assert.ok(Math.abs(got[key]-r[key])<1e-6,`${name}=${r.value}, ${key}: ${got[key]} vs ${r[key]}`);
      }
    });
  }
  test(`${c.id}: null and MCID crossings agree with R uniroot`,()=>{
    const base=T.pool(s,{tau2:c.tau2,d:1});
    const mt=T.find({fit:m=>({lo:base.lo-m,hi:base.hi-m}),from:c.mcid,min:c.mcidRange[0],max:c.mcidRange[1],target:0});
    assert.equal(mt.status,c.mcidTip.status);assert.equal(mt.direction,c.mcidTip.direction);
    if(mt.value!==null) assert.ok(Math.abs(mt.value-c.mcidTip.value)<1e-6);
    for(const r of c.tips) for(const name of ['tau','selection']) {
      const tau=name==='tau';
      const got=T.find({fit:x=>T.pool(s,{tau2:tau?x:c.tau2,d:tau?1:x}),from:tau?c.tau2:1,min:tau?0:.05,max:tau?3*c.tau2:1,target:r.target});
      assert.equal(got.status,r[name].status);assert.equal(got.direction,r[name].direction);
      if(got.value!==null) assert.ok(Math.abs(got.value-r[name].value)<1e-6,`${name}: ${got.value} vs ${r[name].value}`);
    }
  });
}
test('what-if fits do not change the existing primary analysis',()=>{
  const A=require('../../../../shared/analyse-my-data.js');
  const c=reference.cases[0],fx={scale:'log',measure:'RR',studies:c.yi.map((yi,i)=>({yi,vi:c.vi[i]}))};
  const before=A.analyse(fx), data=JSON.stringify(fx);
  T.pool(fx.studies,{tau2:before.tau2*3,d:.05});
  assert.equal(JSON.stringify(fx),data);assert.deepEqual(A.analyse(fx),before);
});
