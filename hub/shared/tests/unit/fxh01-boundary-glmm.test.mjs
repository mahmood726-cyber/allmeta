import test from 'node:test';
import assert from 'node:assert/strict';
import {require,loaded} from './fxh01-boundary-engines.mjs';
loaded('rare-events-glmm','../shared/rare-events-glmm.js');
const G=require('../../../../shared/rare-events-glmm.js');
const rows=k=>Array.from({length:k},(_,i)=>({label:`Study ${i}`,events_T:2+i,n_T:100,events_C:4+i,n_C:100}));
for(const model of ['UM.FS','CM.EL']) {
  for(const k of [0,1,2,3])test(`${model} boundary k=${k}`,()=>{
    const r=G.fitModel(model,rows(k));assert.equal(r.ok,k>=2,r.error);
    if(k>=2)for(const key of ['theta','se_theta','OR','tau2'])assert.ok(Number.isFinite(r[key]),key);
    else assert.match(r.error,/at least 2/);
  });
  test(`${model} zero events both arms or complete separation refuses`,()=>{
    for(const both of [true,false]) {
      const r=G.fitModel(model,rows(3).map(s=>({...s,events_T:0,events_C:both?0:s.events_C})));
      assert.equal(r.ok,false);assert.match(r.error,both?/at least 2/:/separat|infinite/i);
    }
  });
  test(`${model} duplicate labels and reversed order preserve estimate`,()=>{
    const x=rows(3).map(s=>({...s,label:'Duplicate'})),a=G.fitModel(model,x),b=G.fitModel(model,[...x].reverse());
    assert.equal(a.ok,true,a.error);assert.equal(b.ok,true,b.error);assert.equal(a.k,3);
    for(const key of ['theta','se_theta','tau2'])assert.ok(Math.abs(a[key]-b[key])<=1e-6,`${key}: ${a[key]} != ${b[key]}`);
  });
}
