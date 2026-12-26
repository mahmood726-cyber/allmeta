import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs';
const require=createRequire(import.meta.url);
const D=require('../../../../pubbias-tests/bias-dashboard.js');

const base={k:20,binary:false,
  egger:{p:0.01,stat:-3.1,dir:-1},begg:{p:0.20,stat:-0.2},thompson:{p:0.30,stat:1.0},sel:{p:0.60,mu:0.30},
  unadjusted:{est:0.30,lo:0.2,hi:0.4},trimfill:{k0:3,est:0.22},pet:{est:0.12,p:0.03},peese:{est:0.20,p:0.001},conditional:{choice:'PEESE',est:0.20}};
const mk=(o)=>D.build({...base,...o});

test('one test flagging is a disagreement, not a finding; two is a flag; none is none (rule: at least 2 of the tests)',()=>{
  const one=mk({}); assert.equal(one.nFlag,1); assert.equal(one.state,'disagree'); assert.match(one.headline,/disagree/i);
  const two=mk({begg:{p:0.03,stat:-2}}); assert.equal(two.nFlag,2); assert.equal(two.state,'flag');
  const none=mk({egger:{p:0.5,stat:0.1}}); assert.equal(none.nFlag,0); assert.equal(none.state,'none');
});
test('trim-and-fill and PET/PEESE are never counted as flags, however large the adjustment',()=>{
  const r=mk({egger:{p:0.5,stat:0.1},trimfill:{k0:9,est:0.0},pet:{est:-0.5,p:0.0001},peese:{est:-0.5,p:0.0001}});
  assert.equal(r.nFlag,0); assert.equal(r.state,'none'); assert.ok(r.tests.every(t=>!/trim|pet/i.test(t.id)));
  const ids=r.adjustments.map(a=>a.id); assert.ok(ids.includes('trimfill')&&ids.includes('pet')&&ids.includes('peese'));
});
test('adjusted estimates carry their change from the unadjusted pooled estimate',()=>{
  const r=mk({}); const tf=r.adjustments.find(a=>a.id==='trimfill'); assert.ok(Math.abs(tf.delta-(0.22-0.30))<1e-12); assert.match(tf.note,/3 stud/);
});
test('binary data uses Peters in place of Egger and says the rule was not simulated for binary',()=>{
  const r=D.build({...base,binary:true,egger:{p:0.001,stat:5},peters:{p:0.4,stat:0.5}});
  assert.ok(!r.tests.some(t=>t.id==='egger')); assert.ok(r.tests.some(t=>t.id==='peters')); assert.equal(r.nFlag,0);
  assert.ok(r.notes.some(n=>/binary/i.test(n)&&/not simulated/i.test(n)));
});
test('refused or missing tests are listed as not computed and do not count either way',()=>{
  const r=mk({thompson:null,sel:null,egger:{p:0.01,stat:-3}}); assert.equal(r.nTests,2); assert.equal(r.nFlag,1); assert.equal(r.state,'disagree');
  assert.equal(r.tests.find(t=>t.id==='thompson').flag,null);
  const lone=mk({thompson:null,sel:null,begg:null}); assert.equal(lone.state,'insufficient');
});
test('k below 10 keeps the small-sample caution on a flag, and the rule text states the simulated error rates',()=>{
  const r=mk({k:8,begg:{p:0.03,stat:-2}}); assert.equal(r.state,'flag'); assert.match(r.headline,/fewer than 10/i);
  assert.match(r.rule,/at least 2/i);
});
test('the committed simulation supports the rule: at least 2 of 4 stays at or below about 5% under the null, any-of-4 does not',()=>{
  const res=JSON.parse(fs.readFileSync(new URL('../../../../benchmark/beyond-r/bias-dashboard/results.json',import.meta.url),'utf8'));
  const nulls=res.cells.filter(c=>c.bias===false);
  assert.ok(nulls.length>=6);
  for(const c of nulls){ assert.ok(c.rules['at least 2 of 4 at 0.05']<=0.055,'k='+c.k+' tau='+c.tau); assert.ok(c.rules['any of 4 tests at 0.05']>0.09,'any-of-4 should be inflated'); }
});
