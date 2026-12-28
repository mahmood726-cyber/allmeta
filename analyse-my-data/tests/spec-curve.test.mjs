import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const M=require('../multiverse-view.js');
const data=require('./spec-data.cjs');

test('adjustments and inclusion rules are covered with repository and artificial data',()=>{
  const seen=new Set(),inc=new Set();
  for(const {studies,minN} of Object.values(data)) {
    const f=M.enumerateFull(studies,{minN});
    f.specs.forEach(s=>{seen.add(s.adjust);inc.add(s.inclusion.replace(/ \d+$/,''));});
  }
  for(const a of ['none','trimfill','PET','PEESE']) assert.ok(seen.has(a),a);
  for(const i of ['all','high risk of bias removed','n at least','outliers removed (leave-one-out |z| > 3.5)']) assert.ok(inc.has(i),i);
});
test('rob and n inclusion rules only appear when supplied',()=>{
  const studies=data.bcgRR.studies.map(({label,yi,vi})=>({label,yi,vi}));
  assert.deepEqual(M.enumerateFull(studies,{minN:5000}).inclusions,['all']);
});
test('leave-one-out outlier is removed without changing the original studies',()=>{
  const studies=data.artificial.studies, before=JSON.stringify(studies);
  const f=M.enumerateFull(studies);
  assert.deepEqual(f.flags,[false,false,false,false,false,true]);
  assert.equal(f.subsets.find(s=>s.name.startsWith('outliers')).labels.length,5);
  assert.equal(JSON.stringify(studies),before);
  assert.equal(M.outlierFlags(data.bcgRR.studies).filter(Boolean).length,0);
});
test('summary orders descriptive factors, counts significant fits, and never pools',()=>{
  const f=M.enumerateFull(data.artificial.studies,{minN:100}), S=M.summariseFull(f);
  for(let i=1;i<S.factors.length;i++) assert.ok(S.factors[i-1].moves>=S.factors[i].moves);
  assert.equal(S.significantCount,f.specs.filter(s=>s.lo>0||s.hi<0).length);
  assert.equal(S.n,f.specs.length);
  assert.ok(!('pooled' in S));
});
test('different measures are compared separately',()=>{
  const c=M.compareMeasures({OR:data.bcgOR.studies,RR:data.bcgRR.studies});
  assert.equal(c.length,2);
  c.forEach(x=>assert.ok(x.sameDirectionShare>0&&x.n>0));
});
test('near-equal SEs are refused at different scales; too-small subsets are disclosed',()=>{
  for(const scale of [.0001,1,10000]) {
    const studies=data.equalSE.studies.map((s,i)=>({...s,vi:s.vi*scale*(1+i*1e-12)}));
    assert.equal(M.enumerateFull(studies).specs.filter(s=>/^PE/.test(s.adjust)).length,0);
  }
  const f=M.enumerateFull(data.artificial.studies,{minN:180});
  assert.ok(f.skipped.some(s=>s.inclusion==='n at least 180'&&s.k===1));
});
test('single-arm proportions have no null value: 50% is never treated as "no effect"',()=>{
  const p=[[3,100],[4,90],[8,110],[95,120],[100,110]].map(([e,n],i)=>({label:'p'+i,yi:Math.log(e/(n-e)),vi:1/e+1/(n-e)}));
  const f=M.enumerateFull(p), S=M.summariseFull(f,{nullValue:null});
  assert.equal(S.hasNull,false); assert.equal(S.janus,false); assert.equal(S.mainSignificanceFlipsIn,0); assert.equal(S.significantCount,0); assert.equal(S.significantShare,null);
  assert.equal(M.summariseFull(f,{nullValue:0}).janus,true); // what the page said before: "clearly beneficial and others clearly harmful"
});
test('PET and PEESE are left out when every study has the same standard error (intercept not estimable)',()=>{
  const s=[.1,.3,.5,.2,.35,.9].map((y,i)=>({label:'e'+i,yi:y,vi:.09}));
  assert.equal(M.enumerateFull(s).specs.filter(x=>/^PE/.test(x.adjust)).length,0);
});
test('serious and critical risk of bias count as high; some concerns stays in',()=>{
  const rob=['serious','critical','low','some concerns','low','low'], s=rob.map((r,i)=>({label:'r'+i,yi:.1*i,vi:.04+.01*i,rob:r}));
  assert.deepEqual(M.enumerateFull(s).subsets.find(x=>x.name==='high risk of bias removed').labels,['r2','r3','r4','r5']);
});
